// SPDX-License-Identifier: AGPL-3.0-or-later
// Word, Excel and PowerPoint documents made in JezoDrive's Office editors.
// A document is its last checkpoint (an encrypted file) plus the change
// messages saved after it in its realtime channel. Claude reads it through
// the OnlyOffice engine (engine.js, in a child process) and writes by
// sending one change message, exactly like a second person editing: open
// editors show the change within a second, nothing is uploaded.
'use strict';
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');
const { Hash, Crypto } = require('../cryptpad');
const Pads = require('../pads');
const Files = require('../files');
const M = require('./markdown');
const { available } = require('./engine');

const VERSION = 9; // src/common/onlyoffice/current-version.js
const ENGINE_TIMEOUT = 90000;
const CHANNEL_TIMEOUT = 20000;
const NAMES = { doc: 'word', sheet: 'excel', presentation: 'powerpoint' };
const APP_OF = { word: 'doc', excel: 'sheet', powerpoint: 'presentation' };
const digits = (n) => Array.from(crypto.randomBytes(n), (b) => String(b % 10)).join('').replace(/^0/, '1');

// ---------- engine (one at a time: it needs about 250 MB)

let queue = Promise.resolve();
const spawn = (job) => new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'worker.js'), [], {
        serialization: 'advanced',
        execArgv: ['--max-old-space-size=768'],
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    let done = false;
    let stderr = '';
    let timer = null;
    const finish = (err, value) => {
        if (done) { return; }
        done = true;
        clearTimeout(timer);
        try { child.kill(); } catch (e) { /* gone */ }
        if (err) { reject(err); } else { resolve(value); }
    };
    timer = setTimeout(() => finish(new Error('The Office engine took too long. Try again.')), ENGINE_TIMEOUT);
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    child.on('message', (m) => (m && m.error ? finish(new Error(m.error)) : finish(null, m && m.result)));
    child.on('error', finish);
    child.on('exit', (code) => finish(new Error(`The Office engine stopped (${code}). ${stderr.trim().split('\n').pop() || ''}`.trim())));
    child.send(job);
});
const NOT_INSTALLED = 'The Office editors are not installed on this JezoDrive server, so Word, Excel and PowerPoint documents cannot be opened here.';
const runEngine = async (job) => {
    if (!available()) { throw new Error(NOT_INSTALLED); }
    const p = queue.then(() => spawn(job));
    queue = p.catch(() => {});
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

const load = async (network, httpUrl, app, hash) => {
    const secret = Hash.getSecrets(app, hash);
    if (!secret || !secret.channel || !secret.keys) { throw new Error('This link is not a valid document link.'); }
    const raw = await Pads.read(network, hash);
    if (!raw) { throw new Error('This document is empty or does not exist any more.'); }
    let pad;
    try { pad = JSON.parse(raw); } catch (e) { throw new Error('This document is damaged (not readable).'); }
    const content = (pad && pad.content) || {};
    const cp = lastCp(content);
    const version = Number((cp && cp.version) || content.version || 0);
    let bin = null;
    if (cp && cp.file) {
        let blob;
        try { blob = await Files.download(httpUrl, Hash.parsePadUrl(cp.file).hash); } catch (e) {
            throw new Error(`The saved version of this document cannot be loaded (${e.message}). Open it once in JezoDrive, then try again.`);
        }
        bin = isText(blob.content) ? blob.content.toString('latin1') : new Uint8Array(blob.content);
    }
    const channel = (cp && cp.rtChannel) || content.channel;
    const out = { pad, content, secret, version, bin, channel, canEdit: Boolean(secret.keys.signKey), count: 0, changes: [], wc: null };
    if (!channel) { return out; } // never opened: the empty document
    const box = Crypto.createEncryptor(secret.keys);
    const { wc, msgs } = await openChannel(network, channel, cp && cp.hash, secret.keys.validateKey, secret.channel);
    out.wc = wc;
    out.box = box;
    out.count = msgs.length;
    msgs.forEach((m) => {
        if (/^cp\|/.test(m)) { return; }
        let msg;
        try { msg = JSON.parse(box.decrypt(m, secret.keys.validateKey)); } catch (e) { return; }
        ((msg && msg.changes) || []).forEach((c) => {
            let s;
            try { s = JSON.parse(c.change); } catch (e) { return; }
            if (typeof s === 'string') { out.changes.push(s); }
        });
    });
    return out;
};

const leave = (st) => { try { if (st && st.wc) { st.wc.leave(); } } catch (e) { /* gone */ } };

// ---------- public

const read = async (network, httpUrl, app, hash) => {
    const st = await load(network, httpUrl, app, hash);
    leave(st);
    return runEngine({ op: 'read', app, bin: st.bin, changes: st.changes });
};

// Sends Claude's change. arg: { edits } or { write } (from prepare()).
const send = async (network, httpUrl, app, hash, arg) => {
    for (let attempt = 0; attempt < 3; attempt++) {
        const st = await load(network, httpUrl, app, hash);
        try {
            if (!st.canEdit) { throw new Error('This is a view-only link: it cannot be changed.'); }
            if (st.version && st.version !== VERSION) {
                throw new Error('This document was made with an older Office editor. Open it once in JezoDrive (it updates itself), then try again.');
            }
            if (!st.channel) { throw new Error('This document has never been opened. Open it once in JezoDrive, then try again.'); }
            let later = 0;
            st.wc.on('message', () => { later++; });
            const changes = await runEngine({ op: 'change', app, bin: st.bin, changes: st.changes, arg: Object.assign({ uid: digits(15) }, arg) });
            if (!changes || !changes.length) { return false; }
            if (later) { continue; } // someone edited meanwhile: redo it on the newest version
            const ooid = digits(16);
            const msg = {
                type: 'saveChanges',
                changes: changes.map((c) => ({ docid: 'fresh', change: `"${c}"`, time: Date.now(), user: `${ooid}1`, useridoriginal: ooid })),
                changesIndex: st.count,
                locks: [],
                excelAdditionalInfo: null,
                startSaveChanges: true,
                endSaveChanges: true,
            };
            await st.wc.bcast(st.box.encrypt(JSON.stringify(msg)));
            return true;
        } finally { leave(st); }
    }
    throw new Error('The document kept changing while Claude was saving (someone is typing). Try again in a moment.');
};

// Tool arguments to engine data (markdown.js does the parsing).
const lines = (t) => String(t || '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
const prepareEdit = (app, e) => {
    const oldText = String(e.old_text || '');
    const newText = String(e.new_text || '');
    if (app === 'sheet') {
        if (e.cell) { return { cell: M.cellRef(e.cell), grid: M.grid(newText) }; }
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

const edit = (network, httpUrl, app, hash, edits) => send(network, httpUrl, app, hash, { edits: edits.map((e) => prepareEdit(app, e)) });
const write = (network, httpUrl, app, hash, text) => send(network, httpUrl, app, hash, { write: prepareWrite(app, text) });

// A new Office document: the pad (like the browser makes it), then the text
// as the first change message in its channel. Returns the pad hash and channel.
const create = async (network, httpUrl, type, title, text) => {
    const app = APP_OF[type];
    if (!available()) { throw new Error(NOT_INSTALLED); }
    const writeArg = prepareWrite(app, text);
    const hash = Hash.createRandomHash(app);
    const channel = Hash.createChannelId();
    const pad = {
        content: { hashes: {}, ids: {}, mediasSources: {}, version: VERSION, originalVersion: VERSION, channel, ctime: Date.now() },
        metadata: { title, defaultTitle: title, type: 'oo' },
    };
    await Pads.modify(network, hash, () => JSON.stringify(pad));
    if (String(text || '').trim()) { await send(network, httpUrl, app, hash, { write: writeArg }); }
    return { app, hash, rtChannel: channel };
};

module.exports = { read, edit, write, create, NAMES, APP_OF, available };
