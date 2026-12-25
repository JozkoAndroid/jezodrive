// SPDX-License-Identifier: AGPL-3.0-or-later
// Claude's view of JezoDrive: one shared folder (the owner's "Claude"
// folder) plus any document link the owner hands over.
'use strict';
const { Hash, UserObject, Netflux, Listmap, ChainPad, Crypto } = require('./cryptpad');
const Pads = require('./pads');
const Files = require('./files');
const F = require('./formats');
const Office = require('./office');
const Diagram = require('./diagram');
const OFFICE_APPS = ['sheet', 'doc', 'presentation']; // JezoDrive's Office editors

const LOAD_TIMEOUT = 30000;

const withTimeout = (p, ms, msg) => Promise.race([
    p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms).unref()),
]);

class Drive {
    // origin: public URL of the site, e.g. https://jezodrive.duckdns.org
    // wsUrl: CryptPad's websocket, e.g. ws://127.0.0.1:3000/cryptpad_websocket
    // folderLink: edit link of the shared folder Claude works in (optional)
    // httpUrl: CryptPad's HTTP server for file downloads (default: from wsUrl)
    constructor({ origin, wsUrl, httpUrl, folderLink, log = () => {} }) {
        this.origin = String(origin).replace(/\/+$/, '');
        this.wsUrl = wsUrl;
        this.httpUrl = String(httpUrl || String(wsUrl).replace(/^ws/, 'http').replace(/\/cryptpad_websocket$/, '')).replace(/\/+$/, '');
        this._fileCache = new Map();
        this.folderLink = folderLink;
        this.log = log;
        this._network = null;
        this._folder = null;
    }

    network() {
        if (!this._network) {
            this._network = withTimeout(Netflux.connect(this.wsUrl), LOAD_TIMEOUT, 'Cannot reach the JezoDrive server.')
                .catch((e) => { this._network = null; throw e; });
        }
        return this._network;
    }

    folder() {
        if (!this.folderLink) {
            return Promise.reject(new Error('No Claude folder is set up on the server yet. The owner runs "jezodrive-connector set-folder" there.'));
        }
        if (!this._folder) {
            this._folder = withTimeout(this._loadFolder(), LOAD_TIMEOUT, 'The Claude folder did not load in time.')
                .catch((e) => { this._folder = null; throw e; });
        }
        return this._folder;
    }

    async _loadFolder() {
        const parsed = Hash.parsePadUrl(this.folderLink);
        if (parsed.type !== 'drive' || !parsed.hash) { throw new Error('The saved folder link is not a shared folder link.'); }
        const secret = Hash.getSecrets('drive', parsed.hash, parsed.password);
        const editKey = secret.keys.secondaryKey;
        const network = await this.network();
        return new Promise((resolve, reject) => {
            const rt = Listmap.create({
                data: {},
                channel: secret.channel,
                readOnly: !editKey,
                crypto: Crypto.createEncryptor(secret.keys),
                userName: 'claude',
                logLevel: 0,
                ChainPad,
                classic: true,
                network,
                metadata: { validateKey: secret.keys.validateKey || undefined },
            });
            rt.proxy.on('error', (info) => {
                if (info && info.type === 'EDELETED') { this._folder = null; }
                reject(new Error(`The Claude folder cannot be opened (${(info && info.type) || 'error'}).`));
            });
            rt.proxy.on('ready', () => {
                const proxy = rt.proxy;
                if (editKey) {
                    if (typeof proxy.root !== 'object') { proxy.root = {}; }
                    if (typeof proxy.filesData !== 'object') { proxy.filesData = {}; }
                    if (typeof proxy.static !== 'object') { proxy.static = {}; }
                    if (!proxy.metadata) { proxy.metadata = { title: 'Claude' }; }
                }
                const uo = UserObject.init(proxy, {
                    editKey, readOnly: !editKey, sharedFolder: true, outer: true, loggedIn: true,
                    log: () => {}, debug: () => {}, logError: (...a) => this.log('folder', ...a),
                });
                resolve({ rt, proxy, uo, readOnly: !editKey });
            });
        });
    }

    async _synced(rt) {
        const chain = rt.realtime;
        if (!chain) { return; }
        let late = false;
        await new Promise((res) => setTimeout(res)); // the change reaches ChainPad first
        await withTimeout(Pads.settled(chain, () => late), LOAD_TIMEOUT, 'Saving to the Claude folder timed out.')
            .finally(() => { late = true; });
    }

    // Every document in the folder, with its folder path.
    async list() {
        const { proxy, uo } = await this.folder();
        const out = [];
        const walk = (folder, path) => {
            Object.keys(folder || {}).forEach((name) => {
                const el = folder[name];
                if (uo.isFolder(el)) { return void walk(el, path.concat(name)); }
                if (typeof el !== 'number' && typeof el !== 'string') { return; }
                const link = !(proxy.filesData || {})[el] && (proxy.static || {})[el]; // a saved web link
                const data = (proxy.filesData || {})[el] || link;
                if (!data) { return; }
                const href = this._decrypt(uo, data.href) || data.roHref || data.href;
                if (!href) { return; }
                let app = link ? 'link' : '';
                if (!link) { try { app = Hash.parsePadUrl(href).type || 'unknown'; } catch (e) { app = 'unknown'; } }
                out.push({
                    id: String(el), title: data.title || data.filename || 'Untitled', app,
                    path: path.join('/'), atime: data.atime || data.ctime || 0,
                    href, roHref: data.roHref, editable: Boolean(data.href),
                });
            });
        };
        walk(proxy.root, []);
        return out.sort((a, b) => b.atime - a.atime);
    }

    _decrypt(uo, href) {
        if (!href) { return ''; }
        if (href.indexOf('#') !== -1) { return href; }
        try { return uo.cryptor.decrypt(href) || ''; } catch (e) { return ''; }
    }

    // A folder id from list() or a document link from this site.
    async resolve(ref) {
        if (ref && typeof ref === 'object' && ref.hash) { return ref; } // already resolved
        const r = String(ref || '').trim();
        if (/^\d+$/.test(r)) {
            const doc = (await this.list()).find((d) => d.id === r);
            if (!doc) { throw new Error(`No document with id ${r} in the Claude folder. List the documents again.`); }
            return Object.assign({}, doc, { hash: Hash.parsePadUrl(doc.href).hash });
        }
        if (r.indexOf('#') === -1) { return this._byTitle(r); }
        let url;
        try { url = new URL(r, this.origin); } catch (e) { throw new Error('This is not a valid link.'); }
        if (url.origin !== new URL(this.origin).origin) {
            throw new Error(`Only links from ${this.origin} can be opened.`);
        }
        const parsed = Hash.parsePadUrl(url.pathname + url.hash);
        if (!parsed.hash) { throw new Error('This link does not point to a document.'); }
        if (parsed.hashData && parsed.hashData.password) {
            throw new Error('Password-protected documents are not supported.');
        }
        const known = (await this.list().catch(() => [])).find((d) => Hash.parsePadUrl(d.href).hash === parsed.hash);
        if (known) { return Object.assign({}, known, { hash: parsed.hash }); }
        return { id: null, app: parsed.type, href: url.pathname + url.hash, hash: parsed.hash, title: '', path: null, editable: Pads.canEdit(parsed.hash) };
    }

    // A title or part of one: the one document it names, else an error that
    // lists the candidates (so Claude needs no list_documents call first).
    async _byTitle(r) {
        const q = r.replace(/^["'“„«]+|["'”“»]+$/g, '').trim().toLowerCase();
        if (!q) { throw new Error('Give a document id, title or link.'); }
        const all = await this.list();
        const name = (d) => String(d.title || '').toLowerCase();
        const full = (d) => (d.path ? `${d.path}/${d.title}` : String(d.title || '')).toLowerCase();
        const bare = (s) => s.replace(/\.[a-z0-9]{2,5}$/, '');
        let hits = all.filter((d) => name(d) === q || full(d) === q || bare(name(d)) === q);
        if (!hits.length) { hits = all.filter((d) => full(d).includes(q)); }
        if (hits.length === 1) { return Object.assign({}, hits[0], { hash: Hash.parsePadUrl(hits[0].href).hash }); }
        if (!hits.length) { throw new Error(`No document called "${r}" in the Claude folder. Check the title with list_documents, or ask the owner for its link.`); }
        const rows = hits.slice(0, 10).map((d) => `${d.id} | ${d.app} | ${d.title}${d.path ? ` | ${d.path}` : ''}`);
        throw new Error(`"${r}" fits ${hits.length} documents; ask the owner which one if unsure, then use its id:\n${rows.join('\n')}${hits.length > 10 ? '\n...' : ''}`);
    }

    _checkApp(app) {
        if (!F.SUPPORTED_APPS.includes(app)) {
            if (app === 'file') {
                throw new Error('This is an uploaded file: it can be read, not changed. If it is a Word, Excel or PowerPoint file, the owner opens it once in JezoDrive (one click), which turns it into an editable document in the same folder with all its formatting; then change that one. Otherwise create a new document from its text.');
            }
            throw new Error(`This is a ${app || 'unknown'} document; Claude can read and write slides, Markdown, code, rich text, kanban, diagrams, Word, Excel and PowerPoint documents, and read uploaded files.`);
        }
    }

    links(href) {
        const parsed = Hash.parsePadUrl(href);
        const secret = Hash.getSecrets(parsed.type, parsed.hash);
        const h = Hash.getHashes(secret);
        const mk = (hash) => hash ? `${this.origin}/${parsed.type}/#${hash}` : undefined;
        return { edit: secret.keys.signKey ? mk(h.editHash) : undefined, view: mk(h.viewHash) };
    }

    // looks: also how it is formatted (colours, fonts, sizes)
    async read(ref, { looks } = {}) {
        const doc = await this.resolve(ref);
        if (doc.app === 'link') { return { id: doc.id, path: doc.path, title: doc.title, type: 'link', text: `Saved link: ${doc.href}`, links: {} }; }
        if (doc.app === 'file') { return this._readFile(doc); }
        if (OFFICE_APPS.includes(doc.app)) { return this._readOffice(doc, looks); }
        this._checkApp(doc.app);
        const raw = await Pads.read(await this.network(), doc.hash);
        if (!raw) { throw new Error('This document is empty or does not exist any more.'); }
        const obj = F.parse(raw);
        return {
            id: doc.id, path: doc.path,
            title: F.titleOf(doc.app, obj) || doc.title,
            type: F.typeOf(doc.app, obj),
            language: doc.app === 'code' ? obj.highlightMode : undefined,
            text: F.toText(doc.app, obj),
            ...(looks ? { looks: F.looks(doc.app, obj) } : {}),
            links: this.links(doc.href),
        };
    }

    // A diagram as stored: the quick check and draw.io XML for the picture.
    async diagram(ref) {
        const doc = await this.resolve(ref);
        if (doc.app !== 'diagram') { return null; }
        const raw = await Pads.read(await this.network(), doc.hash);
        if (!raw) { throw new Error('This document is empty or does not exist any more.'); }
        const obj = F.parse(raw);
        return { title: F.titleOf(doc.app, obj) || doc.title, check: Diagram.checkDiagram(obj), xml: Diagram.toXml(obj), pages: Math.max(1, Diagram.pageCount(obj)) };
    }

    // Uploaded files: decrypted and converted once, then kept for paging.
    async _readFile(doc) {
        let out = this._fileCache.get(doc.hash);
        if (!out) {
            const blob = await Files.download(this.httpUrl, doc.hash);
            const ex = await Files.extract(blob);
            const name = blob.metadata.name || doc.title || 'file';
            out = Object.assign({ id: doc.id, path: doc.path, title: name, type: 'file', mime: blob.metadata.type || '', size: blob.content.length }, ex);
            this._fileCache.set(doc.hash, out);
            if (this._fileCache.size > 8) { this._fileCache.delete(this._fileCache.keys().next().value); }
        }
        return Object.assign({ links: { view: `${this.origin}${doc.href.replace(/^https?:\/\/[^/]+/, '')}` } }, out);
    }

    // Word, Excel and PowerPoint documents made in JezoDrive (lib/office
    // keeps the open document and its text, always checked for newer changes).
    async _readOffice(doc, looks) {
        const text = await Office.read(await this.network(), this.httpUrl, doc.app, doc.hash);
        return { id: doc.id, path: doc.path, title: doc.title, type: Office.NAMES[doc.app], text: text || '', ...(looks ? { looks: await Office.looks(await this.network(), this.httpUrl, doc.app, doc.hash) } : {}), links: this.links(doc.href) };
    }

    async _changeOffice(ref, fn) {
        const doc = Object.assign({}, await this.resolve(ref));
        const r = await fn(await this.network(), doc);
        doc.notes = (r && r.notes) || [];
        if (doc.id) { this._touch(doc.id); } // the "last change" date, in the background
        return doc;
    }

    async _change(ref, fn) {
        const doc = await this.resolve(ref);
        this._checkApp(doc.app);
        let missing = false;
        let obj; // the document as saved: the caller can check it without reading it again
        await Pads.modify(await this.network(), doc.hash, (raw) => {
            if (!raw) { missing = true; return undefined; }
            obj = fn(doc.app, F.parse(raw));
            return JSON.stringify(obj);
        });
        if (missing) { throw new Error('This document is empty or does not exist any more.'); }
        if (doc.id) { this._touch(doc.id); } // the "last change" date, in the background
        return Object.assign({}, doc, { obj });
    }

    async write(ref, text) {
        const doc = await this.resolve(ref);
        if (OFFICE_APPS.includes(doc.app)) { return this._changeOffice(doc, (n, d) => Office.write(n, this.httpUrl, d.app, d.hash, text)); }
        return this._change(doc, (app, obj) => F.fromText(app, obj, text));
    }

    async edit(ref, edits) {
        const doc = await this.resolve(ref);
        if (OFFICE_APPS.includes(doc.app)) { return this._changeOffice(doc, (n, d) => Office.edit(n, this.httpUrl, d.app, d.hash, edits)); }
        const notes = [];
        const done = await this._change(doc, (app, obj) => { notes.length = 0; return F.applyEdits(app, obj, edits, notes); });
        return Object.assign({}, done, { notes });
    }

    async _touch(id) {
        try {
            const { proxy, rt, readOnly } = await this.folder();
            if (readOnly || !proxy.filesData[id]) { return; }
            proxy.filesData[id].atime = Date.now();
            await this._synced(rt);
        } catch (e) { this.log('touch', e.message); }
    }

    async create({ type, title, text, folder, language, edits }) {
        const f = await this.folder();
        if (f.readOnly) { throw new Error('The Claude folder link on the server is view-only, so Claude cannot add documents.'); }
        const office = Office.APP_OF[type];
        const app = office || F.APP[type];
        if (!app) { throw new Error(`Unknown type "${type}". Use one of: ${F.TYPES.concat(Object.keys(Office.APP_OF)).join(', ')}.`); }
        const cleanTitle = String(title || '').trim().slice(0, 200) || 'Untitled';
        let hash;
        let rtChannel;
        const notes = [];
        let obj;
        if (office) {
            const made = await Office.create(await this.network(), this.httpUrl, type, cleanTitle, text, edits);
            ({ hash, rtChannel } = made);
            notes.push(...made.notes);
        } else {
            hash = Hash.createRandomHash(app);
            obj = F.newDocument(type, cleanTitle, text, { language });
            if (edits && edits.length) { obj = F.applyEdits(app, obj, edits, notes); }
            try {
                await Pads.modify(await this.network(), hash, () => JSON.stringify(obj));
            } catch (e) {
                // sent but not confirmed: still file it, so a retry cannot make a second copy
                if (!e.maybeSaved) { throw e; }
                notes.push('JezoDrive did not confirm the content in time; it has probably been saved. Read the document to check it; do not create it again.');
            }
        }
        const secret = Hash.getSecrets(app, hash);

        const path = String(folder || '').split('/').map((s) => s.trim()).filter(Boolean);
        let el = f.proxy.root;
        for (const name of path) {
            if (el[name] === undefined) { el[name] = {}; }
            if (!f.uo.isFolder(el[name])) { throw new Error(`"${name}" is not a folder.`); }
            el = el[name];
        }
        const now = Date.now();
        const id = await new Promise((resolve, reject) => f.uo.pushData({
            href: `/${app}/#${hash}`,
            roHref: `/${app}/#${Hash.getHashes(secret).viewHash}`,
            channel: secret.channel,
            title: cleanTitle,
            atime: now,
            ctime: now,
            // Office: the owner's drive keeps the changes channel too (pinned)
            ...(rtChannel ? { rtChannel } : {}),
        }, (err, newId) => (err ? reject(new Error(String(err))) : resolve(newId))));
        f.uo.add(id, ['root'].concat(path));
        try {
            await this._synced(f.rt);
        } catch (e) {
            // the folder keeps sending it in the background; never report a failure that invites a duplicate
            notes.push('The Claude folder has not confirmed the new entry yet; it is still being sent. Do not create the document again.');
        }
        return { id: String(id), title: cleanTitle, type, path: path.join('/'), links: this.links(`/${app}/#${hash}`), notes, obj };
    }

    close() {
        if (this._network) { this._network.then((n) => n.disconnect()).catch(() => {}); }
        this._network = null;
        this._folder = null;
    }
}

module.exports = { Drive };
