// SPDX-License-Identifier: AGPL-3.0-or-later
// Claude's view of JezoDrive: one shared folder (the owner's "Claude"
// folder) plus any document link the owner hands over.
'use strict';
const { Hash, UserObject, Netflux, Listmap, ChainPad, Crypto } = require('./cryptpad');
const Pads = require('./pads');
const Files = require('./files');
const F = require('./formats');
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
        await withTimeout(new Promise((res) => setTimeout(() => {
            if (chain.getAuthDoc() === chain.getUserDoc()) { return res(); }
            chain.onSettle(res);
        })), LOAD_TIMEOUT, 'Saving to the Claude folder timed out.');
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
                const data = (proxy.filesData || {})[el] || (proxy.static || {})[el];
                if (!data) { return; }
                const href = this._decrypt(uo, data.href) || data.roHref || data.href;
                if (!href) { return; }
                let app = '';
                try { app = Hash.parsePadUrl(href).type; } catch (e) { /* unknown */ }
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
        const r = String(ref || '').trim();
        if (/^\d+$/.test(r)) {
            const doc = (await this.list()).find((d) => d.id === r);
            if (!doc) { throw new Error(`No document with id ${r} in the Claude folder. List the documents again.`); }
            return Object.assign({}, doc, { hash: Hash.parsePadUrl(doc.href).hash });
        }
        if (r.indexOf('#') === -1) { throw new Error('Give a document id from list_documents or a full document link.'); }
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

    _checkApp(app) {
        if (!F.SUPPORTED_APPS.includes(app)) {
            if (app === 'file') { throw new Error('Uploaded files can be read but not changed. Create a new document instead.'); }
            if (OFFICE_APPS.includes(app)) { throw new Error(`This ${app} was made in JezoDrive's Office editor: Claude can read it but not change it. Create a new document instead.`); }
            throw new Error(`This is a ${app || 'unknown'} document; Claude can read and write slides, Markdown, code, rich text and kanban documents, and read uploaded files.`);
        }
    }

    links(href) {
        const parsed = Hash.parsePadUrl(href);
        const secret = Hash.getSecrets(parsed.type, parsed.hash);
        const h = Hash.getHashes(secret);
        const mk = (hash) => hash ? `${this.origin}/${parsed.type}/#${hash}` : undefined;
        return { edit: secret.keys.signKey ? mk(h.editHash) : undefined, view: mk(h.viewHash) };
    }

    // opts.office(viewUrl, app): exports a JezoDrive Office document (render.js).
    async read(ref, opts = {}) {
        const doc = await this.resolve(ref);
        if (doc.app === 'file') { return this._readFile(doc); }
        if (OFFICE_APPS.includes(doc.app)) { return this._readOffice(doc, opts.office); }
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
            links: this.links(doc.href),
        };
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

    // Office documents made in JezoDrive: exported by the real editor, then
    // read like an uploaded .xlsx/.docx/.pptx. Kept for a minute for paging.
    async _readOffice(doc, office) {
        if (!office) {
            const ext = { sheet: 'xlsx', doc: 'docx', presentation: 'pptx' }[doc.app];
            throw new Error(`Reading a ${doc.app} made in JezoDrive needs the Office editor running on the server, which is switched off here (JD_RENDER=off, set on servers with less than 2 GB of memory). ` +
                `Ask the owner to export it (File > Export > .${ext}) and upload the file to the Claude folder; uploaded Office files can be read.`);
        }
        const key = `office:${doc.hash}`;
        let out = this._fileCache.get(key);
        if (!out || out.at < Date.now() - 60000) {
            const links = this.links(doc.href);
            const { buffer, ext } = await office(links.view, doc.app);
            const ex = await Files.extract({ metadata: { name: `document.${ext}`, type: '' }, content: buffer });
            out = { at: Date.now(), id: doc.id, path: doc.path, title: doc.title, type: doc.app, info: `made in JezoDrive's Office editor, read-only for Claude`, text: ex.text || '', links };
            this._fileCache.set(key, out);
            if (this._fileCache.size > 8) { this._fileCache.delete(this._fileCache.keys().next().value); }
        }
        return out;
    }

    async _change(ref, fn) {
        const doc = await this.resolve(ref);
        this._checkApp(doc.app);
        let missing = false;
        await Pads.modify(await this.network(), doc.hash, (raw) => {
            if (!raw) { missing = true; return undefined; }
            return JSON.stringify(fn(doc.app, F.parse(raw)));
        });
        if (missing) { throw new Error('This document is empty or does not exist any more.'); }
        if (doc.id) { await this._touch(doc.id); }
        return doc;
    }

    write(ref, text) { return this._change(ref, (app, obj) => F.fromText(app, obj, text)); }

    edit(ref, edits) { return this._change(ref, (app, obj) => F.applyEdits(app, obj, edits)); }

    async _touch(id) {
        try {
            const { proxy, rt, readOnly } = await this.folder();
            if (readOnly || !proxy.filesData[id]) { return; }
            proxy.filesData[id].atime = Date.now();
            await this._synced(rt);
        } catch (e) { this.log('touch', e.message); }
    }

    async create({ type, title, text, folder, language }) {
        const f = await this.folder();
        if (f.readOnly) { throw new Error('The Claude folder link on the server is view-only, so Claude cannot add documents.'); }
        const app = F.APP[type];
        if (!app) { throw new Error(`Unknown type "${type}". Use one of: ${F.TYPES.join(', ')}.`); }
        const cleanTitle = String(title || '').trim().slice(0, 200) || 'Untitled';
        const content = JSON.stringify(F.newDocument(type, cleanTitle, text, { language }));

        const hash = Hash.createRandomHash(app);
        const secret = Hash.getSecrets(app, hash);
        await Pads.modify(await this.network(), hash, () => content);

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
        }, (err, newId) => (err ? reject(new Error(String(err))) : resolve(newId))));
        f.uo.add(id, ['root'].concat(path));
        await this._synced(f.rt);
        return { id: String(id), title: cleanTitle, type, path: path.join('/'), links: this.links(`/${app}/#${hash}`) };
    }

    close() {
        if (this._network) { this._network.then((n) => n.disconnect()).catch(() => {}); }
        this._network = null;
        this._folder = null;
    }
}

module.exports = { Drive };
