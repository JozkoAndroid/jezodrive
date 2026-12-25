// SPDX-License-Identifier: AGPL-3.0-or-later
// Word, Excel and PowerPoint documents made in JezoDrive's Office editors.
// A document is its last checkpoint (an encrypted file) plus the change
// messages saved after it in its realtime channel. Claude reads it through
// the OnlyOffice engine (engine.js, in a child process) and writes by
// sending one change message, exactly like a second person editing: open
// editors show the change within a second, nothing is uploaded. The process
// keeps the last documents open: the next call only replays newer messages.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');
const { Hash, Crypto } = require('../cryptpad');
const Pads = require('../pads');
const Files = require('../files');
const M = require('./markdown');
const Css = require('../css');
const Place = require('../place');
const { available, cached } = require('./engine');

const VERSION = 9; // src/common/onlyoffice/current-version.js
const ENGINE_TIMEOUT = 90000;
const CHANNEL_TIMEOUT = 20000;
const NAMES = { doc: 'word', sheet: 'excel', presentation: 'powerpoint' };
const APP_OF = { word: 'doc', excel: 'sheet', powerpoint: 'presentation' };
const digits = (n) => Array.from(crypto.randomBytes(n), (b) => String(b % 10)).join('').replace(/^0/, '1');

// ---------- engine process: started when needed, kept warm for a while

const SMALL = os.totalmem() < 2e9; // the 1 GB server
const WARM_MS = (Number(process.env.JD_OFFICE_WARM_MIN) || (SMALL ? 6 : 20)) * 60000;
const KEEP_DOCS = SMALL ? 1 : 4;
const MIN_FREE_MB = 120; // below this the process ends right after the call
const freeMb = () => {
    try { return Math.round(Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024); } catch (e) { return Infinity; }
};

const NOT_INSTALLED = 'The Office editors are not installed on this JezoDrive server, so Word, Excel and PowerPoint documents cannot be opened here.';

const engine = {
    child: null,
    jobs: new Map(),
    docs: new Map(), // realtime channel -> { app, count, last, text }: what the process has open
    ids: 0,
    idle: null,
    stop(err) {
        const c = engine.child;
        engine.child = null;
        engine.docs.clear();
        clearTimeout(engine.idle);
        const waiting = Array.from(engine.jobs.values());
        engine.jobs.clear();
        waiting.forEach((j) => { clearTimeout(j.timer); j.reject(err || new Error('The Office engine stopped. Try again.')); });
        if (c) { try { c.kill('SIGKILL'); } catch (e) { /* gone */ } }
    },
    start() {
        if (engine.child) { return engine.child; }
        const child = fork(path.join(__dirname, 'worker.js'), [], {
            serialization: 'advanced',
            execArgv: ['--max-old-space-size=768', '--max-semi-space-size=32'],
            stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        });
        let stderr = '';
        child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
        child.on('message', (m) => {
            const j = m && engine.jobs.get(m.id);
            if (!j) { return; }
            engine.jobs.delete(m.id);
            clearTimeout(j.timer);
            if (m.error) { j.reject(Object.assign(new Error(m.error), { clean: m.clean })); } else { j.resolve(m.result); }
        });
        const gone = (why) => { if (engine.child === child) { engine.stop(new Error(`The Office engine stopped (${why}). ${stderr.trim().split('\n').pop() || ''}`.trim())); } };
        child.on('error', (e) => gone(e.message));
        child.on('exit', (code, signal) => gone(code === null ? signal : code));
        child.unref();
        child.channel.unref();
        child.stderr.unref();
        engine.child = child;
        return child;
    },
    run(op, job = {}) {
        if (!available()) { return Promise.reject(new Error(NOT_INSTALLED)); }
        const child = engine.start();
        const id = ++engine.ids;
        clearTimeout(engine.idle);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => engine.stop(new Error('The Office engine took too long. Try again.')), ENGINE_TIMEOUT);
            engine.jobs.set(id, { resolve, reject, timer });
            child.send(Object.assign({ id, op }, job));
        });
    },
    // after a call: keep it warm, unless the server needs the memory
    rest() {
        clearTimeout(engine.idle);
        if (!engine.child || engine.jobs.size) { return; }
        engine.idle = setTimeout(() => engine.stop(), freeMb() < MIN_FREE_MB ? 0 : WARM_MS);
        engine.idle.unref();
    },
};

// One Office call at a time: a second one must not push the first one's
// document out of the engine halfway.
let queue = Promise.resolve();
const alone = (app, fn) => {
    // the editor starts while the document is still on its way
    if (available() && !engine.docs.size) { engine.run('boot', { app }).catch(() => {}); }
    const p = queue.then(fn);
    queue = p.catch(() => {}).then(() => engine.rest());
    return p;
};

// ---------- realtime channel

// Joins the channel and collects its stored messages (after lastKnownHash).
const openChannel = (network, channel, lastKnownHash, validateKey, padChannel) => new Promise((resolve, reject) => {
    const txid = Math.floor(Math.random() * 1e9);
    const msgs = [];
    let wc;
    let done = false;
    let timer = null;
    let onMsg = null;
    const hk = network.historyKeeper;
    const finish = (err) => {
        if (done) { return; }
        done = true;
        clearTimeout(timer);
        network.off('message', onMsg);
        if (err) {
            try { if (wc) { wc.leave(); } } catch (e) { /* gone */ }
            return void reject(err);
        }
        resolve({ wc, msgs });
    };
    timer = setTimeout(() => finish(new Error('JezoDrive did not send the document in time. Try again.')), CHANNEL_TIMEOUT);
    onMsg = (raw, sender) => {
        if (sender !== hk) { return; }
        let p;
        try { p = JSON.parse(raw); } catch (e) { return; }
        if (!p) { return; }
        if (p.channel === channel && p.validateKey) { return; }
        if (p.channel === channel && p.state === 1) { return void finish(); }
        if (p.channel === channel && p.error) {
            return void finish(p.error === 'ENOENT' ? null : new Error(p.error === 'EDELETED' ? 'This document was deleted.' : `JezoDrive refused this document (${p.error}).`));
        }
        if (Array.isArray(p) && p[0] === txid && p[3] === channel && typeof p[4] === 'string') { msgs.push(p[4]); }
    };
    network.on('message', onMsg);
    network.join(channel).then((w) => {
        wc = w;
        const cfg = { txid, lastKnownHash, metadata: { validateKey, linked: padChannel } };
        return network.sendto(hk, JSON.stringify(['GET_HISTORY', wc.id, cfg]));
    }).catch((e) => finish(new Error(`Cannot open the document channel (${(e && (e.type || e.message)) || e}).`)));
});

// ---------- load

const lastCp = (content) => {
    const hashes = content.hashes || {};
    const idx = Object.keys(hashes).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
    return idx.length ? hashes[idx[idx.length - 1]] : null;
};

const isText = (buf) => /^(DOCY|XLSY|PPTY|VSDY);/.test(buf.slice(0, 5).toString('latin1'));
const hashOf = (m) => m.replace(/^cp\|(([A-Za-z0-9+/=]+)\|)?/, '').slice(0, 64); // as the server indexes messages

const leave = (st) => { try { if (st && st.wc) { st.wc.leave(); } } catch (e) { /* gone */ } };

const readPad = async (network, hash) => {
    const raw = await Pads.read(network, hash);
    if (!raw) { throw new Error('This document is empty or does not exist any more.'); }
    try { return JSON.parse(raw); } catch (e) { throw new Error('This document is damaged (not readable).'); }
};

// Joins the document and brings the engine to its newest state. pad: the
// document's content when the caller already has it (just created).
const load = async (network, httpUrl, app, hash, pad) => {
    const secret = Hash.getSecrets(app, hash);
    if (!secret || !secret.channel || !secret.keys) { throw new Error('This link is not a valid document link.'); }
    const obj = pad || await readPad(network, hash);
    const content = (obj && obj.content) || {};
    const cp = lastCp(content);
    const version = Number((cp && cp.version) || content.version || 0);
    // every checkpoint starts a new channel, so the channel names the version
    const channel = (cp && cp.rtChannel) || content.channel;
    const key = channel || secret.channel;
    const box = Crypto.createEncryptor(secret.keys);
    const st = { key, version, channel, box, canEdit: Boolean(secret.keys.signKey), wc: null };
    let warm = engine.docs.get(key);
    let joined = { wc: null, msgs: [] };
    let since = warm ? warm.last : cp && cp.hash;
    if (channel) {
        const join = () => openChannel(network, channel, since, secret.keys.validateKey, secret.channel);
        joined = await join().catch((e) => {
            if (!warm) { throw e; }
            engine.docs.delete(key); // the server does not know our last message any more: start over
            warm = null;
            since = cp && cp.hash;
            return join();
        });
    }
    st.wc = joined.wc;
    // The server repeats the message we named: it is in the document already.
    const msgs = joined.msgs.filter((m) => !since || hashOf(m) !== since);
    const changes = [];
    try {
        msgs.forEach((m) => {
            if (/^cp\|/.test(m)) { return; }
            let msg;
            // skip the signature check: the server made it when the message came in
            try { msg = JSON.parse(box.decrypt(m, secret.keys.validateKey, true)); } catch (e) { return; }
            ((msg && msg.changes) || []).forEach((c) => {
                let t;
                try { t = JSON.parse(c.change); } catch (e) { return; }
                if (typeof t === 'string') { changes.push(t); }
            });
        });
        if (warm) {
            if (changes.length) { warm.text = null; await engine.run('apply', { key, changes }); }
        } else {
            let bin = null;
            if (cp && cp.file) {
                let blob;
                try { blob = await Files.download(httpUrl, Hash.parsePadUrl(cp.file).hash); } catch (e) {
                    throw new Error(`The saved version of this document cannot be loaded (${e.message}). Open it once in JezoDrive, then try again.`);
                }
                bin = isText(blob.content) ? blob.content.toString('latin1') : new Uint8Array(blob.content);
            }
            while (engine.docs.size >= KEEP_DOCS) { engine.docs.delete(engine.docs.keys().next().value); }
            await engine.run('open', { key, app, bin, changes, keep: KEEP_DOCS });
            warm = { count: 0, last: since || undefined, text: null };
        }
    } catch (e) {
        engine.docs.delete(key);
        leave(st);
        throw e;
    }
    warm.count += msgs.length;
    if (msgs.length) { warm.last = hashOf(msgs[msgs.length - 1]); }
    engine.docs.delete(key); // newest last
    engine.docs.set(key, warm);
    st.doc = warm;
    return st;
};

// ---------- public

const read = (network, httpUrl, app, hash) => alone(app, async () => {
    const st = await load(network, httpUrl, app, hash);
    leave(st);
    if (typeof st.doc.text !== 'string') { st.doc.text = await engine.run('read', { key: st.key }); }
    return st.doc.text;
});

// Sends Claude's change. arg: { edits } or { write } (from prepare()).
const send = (network, httpUrl, app, hash, arg, pad) => alone(app, async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
        const st = await load(network, httpUrl, app, hash, attempt ? undefined : pad);
        try {
            if (!st.canEdit) { throw new Error('This is a view-only link: it cannot be changed.'); }
            if (st.version && st.version !== VERSION) {
                throw new Error('This document was made with an older Office editor. Open it once in JezoDrive (it updates itself), then try again.');
            }
            if (!st.channel) { throw new Error('This document has never been opened. Open it once in JezoDrive, then try again.'); }
            let later = 0;
            st.wc.on('message', () => { later++; });
            let changes;
            try {
                ({ changes, notes: st.notes } = await engine.run('change', { key: st.key, arg: Object.assign({ uid: digits(15) }, arg) }));
            } catch (e) {
                if (!e.clean) { engine.docs.delete(st.key); }
                throw e;
            }
            if (!changes || !changes.length) { return { saved: false, notes: st.notes || [] }; }
            // from here the engine has the change; it must match what is stored
            st.doc.text = null;
            engine.docs.delete(st.key);
            if (later) { continue; } // someone edited meanwhile: redo it on the newest version
            const ooid = digits(16);
            const msg = {
                type: 'saveChanges',
                changes: changes.map((c) => ({ docid: 'fresh', change: `"${c}"`, time: Date.now(), user: `${ooid}1`, useridoriginal: ooid })),
                changesIndex: st.doc.count,
                locks: [],
                excelAdditionalInfo: null,
                startSaveChanges: true,
                endSaveChanges: true,
            };
            const enc = st.box.encrypt(JSON.stringify(msg));
            await st.wc.bcast(enc);
            if (!later) { // nobody wrote in between: our copy is the stored one
                st.doc.count++;
                st.doc.last = hashOf(enc);
                engine.docs.set(st.key, st.doc);
            }
            return { saved: true, notes: st.notes || [] };
        } finally { leave(st); }
    }
    throw new Error('The document kept changing while Claude was saving (someone is typing). Try again in a moment.');
});

// Tool arguments to engine data (markdown.js does the parsing).
const lines = (t) => String(t || '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
const prepareEdit = (app, e) => {
    const oldText = String(e.old_text || '');
    const newText = String(e.new_text || '');
    if (app === 'sheet') {
        if (e.cell) { return { cell: M.cellRef(String(e.cell).replace(/:[A-Za-z]+\d+$/, '')), grid: M.grid(newText) }; }
        if (!oldText) { throw new Error('For sheets give cell (for example B3) and new_text, or old_text copied from one cell.'); }
        return { oldLines: [oldText], newRaw: newText };
    }
    if (app === 'presentation') {
        if (e.slide) { return { slide: Number(e.slide), slides: M.slides(newText).slice(0, 20) }; }
        if (!oldText) { throw new Error('Give old_text (text on a slide), or slide (number) with new_text in the slide format.'); }
        return { oldLines: lines(oldText).map(M.plainLine), newInline: M.plainLine(newText.split('\n')[0] || '') };
    }
    if (!oldText.trim()) { throw new Error('old_text is empty.'); }
    const newBlocks = M.blocks(newText);
    const PREFIX = /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/;
    const firstNew = newText.trim().split('\n')[0] || '';
    return {
        oldLines: lines(oldText).map((l) => M.plainLine(l).trim()).filter(Boolean),
        oldPrefix: PREFIX.test(oldText.trim()),
        newPrefix: PREFIX.test(firstNew),
        newBlocks,
        newMd: newBlocks.map((b) => b.src || null),
        newRuns: (newBlocks[0] && newBlocks[0].runs) || [],
        // Markdown formatting in old_text or new_text: apply it exactly
        explicit: M.styled(M.inline(oldText)) || M.styled(M.inline(firstNew)),
        newInline: M.plainInline(newText),
    };
};
const prepareWrite = (app, text) => {
    if (app === 'sheet') {
        const list = M.sheets(text);
        if (!list.length) { throw new Error('No table found. Write "## Sheet name" and a Markdown table (see read_document).'); }
        return list;
    }
    return app === 'presentation' ? M.slides(text) : M.blocks(text);
};

// An edit with style, action or target: what look.js needs (see css.js, place.js).
const prepareLook = (app, e) => {
    const L = {};
    const oldText = String(e.old_text || '');
    const newText = e.new_text === undefined ? null : String(e.new_text);
    if (e.style) { L.st = Css.parse(e.style); }
    if (e.action) { L.act = Place.action(e.action, app); }
    if (e.target) { L.place = Place.place(e.target, app); }
    if (e.slide) { L.slide = Number(e.slide); }
    if (e.cell && app === 'sheet') { L.ranges = Place.ranges(e.cell); }
    if (oldText.trim()) { L.needles = lines(oldText).map((l) => M.plainLine(l).trim()).filter(Boolean); }
    if (!L.st && !L.act && newText === null) { throw new Error('Give new_text, style or action.'); }
    const act = L.act && L.act.act;
    if (act === 'chart' || act === 'add' || act === 'addSheet') {
        const all = lines(newText || '');
        const table = all.filter((l) => /^\s*\|/.test(l));
        const rest = all.filter((l) => !/^\s*\|/.test(l));
        if (table.length) { L.table = M.tableRows(table).map((r) => r.map((c) => M.plainInline(c))); }
        if (rest.length && act !== 'add') { L.title = M.plainLine(rest[0]).trim(); }
        if (act === 'add') { L.paras = all.map((l) => ({ runs: M.inline(l.replace(/^\s*[-*]\s+/, '')), level: 0 })); }
        return { look: L };
    }
    if (app === 'sheet') {
        if (!L.ranges && !L.place && !L.needles) {
            if (!act || !/^(rename|move|hide|show|autofit|filter|unfilter|sort|table|unfreeze|delete)$/.test(act)) { throw new Error('For Excel give cell, for example A1:D1.'); }
        }
        if (newText !== null && !act) {
            if (!L.ranges) { L.edit = prepareEdit(app, e); return { look: L }; }
            const r = L.ranges[0];
            const from = /^([A-Z]*)(\d*)/.exec(r.a1);
            const start = `${from[1] || 'A'}${from[2] || '1'}`;
            L.edit = prepareEdit(app, { cell: `${r.sheet ? `'${r.sheet.replace(/'/g, "''")}'!` : ''}${start}`, new_text: newText });
            // one cell given, a table written: the style covers the table
            const w = Math.max(...L.edit.grid.map((x) => x.length)), h = L.edit.grid.length;
            if (!r.a1.includes(':') && (w > 1 || h > 1)) { r.a1 = `${start}:${M.colName(M.colNum(from[1]) + w - 1)}${Number(from[2]) + h - 1}`; }
        }
        return { look: L };
    }
    if (newText !== null && L.place && /^(header|footer)$/.test(L.place.what)) { L.lines = lines(newText).map((l) => M.plainLine(l).trim()); return { look: L }; }
    if (newText !== null) {
        if (!L.needles && !(app === 'presentation' && L.slide && !L.place)) { throw new Error('new_text needs old_text (or slide for a whole slide). target is only for style and action.'); }
        L.edit = prepareEdit(app, e);
        if (app === 'doc') { L.newLines = lines(newText).filter((l) => !/^\s*\|/.test(l)).map((l) => M.plainLine(l).trim()).filter(Boolean); }
    }
    if (!L.needles && !L.place && !L.slide) { throw new Error(`Say where: old_text${app === 'presentation' ? ', slide' : ''} or target (${Place.HELP[app]}).`); }
    return { look: L };
};
const prepare = (app, e) => (e.style || e.action || e.target ? prepareLook(app, e) : prepareEdit(app, e));

const edit = (network, httpUrl, app, hash, edits) => send(network, httpUrl, app, hash, { edits: edits.map((e) => prepare(app, e)) });

// How the document looks now (colours, fonts, sizes), in the words style uses.
const looks = (network, httpUrl, app, hash) => alone(app, async () => {
    const st = await load(network, httpUrl, app, hash);
    leave(st);
    return engine.run('looks', { key: st.key });
});
const write = (network, httpUrl, app, hash, text) => send(network, httpUrl, app, hash, { write: prepareWrite(app, text) });

// A new Office document: the pad (like the browser makes it), then the text
// as the first change message in its channel. Returns the pad hash and channel.
const create = async (network, httpUrl, type, title, text, edits) => {
    const app = APP_OF[type];
    if (!available()) { throw new Error(NOT_INSTALLED); }
    const arg = { write: prepareWrite(app, text) };
    if (edits && edits.length) { arg.edits = edits.map((e) => prepare(app, e)); }
    const hash = Hash.createRandomHash(app);
    const channel = Hash.createChannelId();
    const pad = {
        content: { hashes: {}, ids: {}, mediasSources: {}, version: VERSION, originalVersion: VERSION, channel, ctime: Date.now() },
        metadata: { title, defaultTitle: title, type: 'oo' },
    };
    await Pads.modify(network, hash, () => JSON.stringify(pad));
    let notes = [];
    if (String(text || '').trim()) { ({ notes } = await send(network, httpUrl, app, hash, arg, pad)); }
    return { app, hash, rtChannel: channel, notes };
};

// The memory goes back at once (a diagram picture needs it on a small server)
const release = () => { if (!engine.jobs.size) { engine.stop(); } };
// Compiles the editors ahead, so the first call after an update is not slow.
const warmUp = async () => {
    if (!available()) { return; }
    for (const app of Object.keys(NAMES)) {
        if (!cached(app)) { await alone(app, () => engine.run('warm', { app })); }
    }
};

module.exports = { read, looks, edit, write, create, release, warmUp, NAMES, APP_OF, available, _engine: engine };
