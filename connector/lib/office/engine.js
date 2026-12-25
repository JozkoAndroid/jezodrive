// SPDX-License-Identifier: AGPL-3.0-or-later
// The OnlyOffice editor core (sdkjs) without a browser: its "native" build
// runs in a Node vm context. Opens an Office document from its last
// checkpoint, replays the changes saved after it, and lets ops.js read or
// edit it through OnlyOffice's own document API. Runs in a child process
// (worker.js). Starting it means compiling 22 MB of JavaScript, so the
// compiled code is kept: in memory while the process lives, and on disk (V8
// code cache) for the next one.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');
const { unzipSync, zipSync } = require('fflate');
const { ROOT } = require('../cryptpad');

const DIST = process.env.JD_OO_DIST || path.join(ROOT, 'www', 'common', 'onlyoffice', 'dist', 'v9');
const SDK = path.join(DIST, 'sdkjs');
// Font files sit in dist/v9/fonts/fonts in the downloaded build
const FONTS = [path.join(DIST, 'fonts', 'fonts'), path.join(DIST, 'fonts')].find((d) => fs.existsSync(path.join(d, 'arial.ttf'))) || path.join(DIST, 'fonts');
const BASES = path.join(ROOT, 'www', 'common', 'onlyoffice');
const KIND = { doc: ['word', 'document'], sheet: ['cell', 'spreadsheet'], presentation: ['slide', 'presentation'] };

const available = () => fs.existsSync(path.join(SDK, 'word', 'sdk-all.js'));

const read = (f) => fs.readFileSync(path.join(SDK, f), 'utf8');

const CACHE = process.env.JD_OO_CACHE || path.join(process.env.JD_CONNECTOR_DATA || os.tmpdir(), 'office-cache');
const compiled = new Map(); // file -> { script, cacheFile, fresh }
const stamp = (file) => { const s = fs.statSync(path.join(SDK, file)); return `${s.size}-${Math.round(s.mtimeMs)}`; };
const cacheFileOf = (file) => path.join(CACHE, `${file.replace(/[^\w]+/g, '_')}.${crypto.createHash('sha256').update(`${stamp(file)} ${process.version} ${process.arch}`).digest('hex').slice(0, 16)}`);
const compile = (file, patch) => {
    let c = compiled.get(file);
    if (!c) {
        const code = patch ? patch(read(file)) : read(file);
        const cacheFile = cacheFileOf(file);
        let cachedData;
        try { cachedData = fs.readFileSync(cacheFile); } catch (e) { /* first time */ }
        const script = new vm.Script(code, { filename: file, cachedData });
        c = { script, cacheFile, fresh: !cachedData || script.cachedDataRejected };
        compiled.set(file, c);
    }
    return c.script;
};
// After a document was opened and used: what was compiled on the way is in
// the cache too, so the next process starts in a fraction of the time.
const saveCache = () => {
    const todo = Array.from(compiled.values()).filter((c) => c.fresh);
    if (!todo.length) { return false; }
    try {
        fs.mkdirSync(CACHE, { recursive: true, mode: 0o700 });
        const keep = new Set(Array.from(compiled.values()).map((c) => path.basename(c.cacheFile)));
        todo.forEach((c) => {
            const name = path.basename(c.cacheFile);
            // versions of the same file from an older editor or Node.js
            fs.readdirSync(CACHE).filter((f) => f !== name && !keep.has(f) && f.replace(/\.[^.]*$/, '') === name.replace(/\.[^.]*$/, ''))
                .forEach((f) => fs.rmSync(path.join(CACHE, f), { force: true }));
            fs.writeFileSync(`${c.cacheFile}.${process.pid}`, c.script.createCachedData(), { mode: 0o600 });
            fs.renameSync(`${c.cacheFile}.${process.pid}`, c.cacheFile);
            c.fresh = false;
        });
        return true;
    } catch (e) { return false; }
};
const cached = (app) => { try { return fs.existsSync(cacheFileOf(`${KIND[app][0]}/sdk-all.js`)); } catch (e) { return false; } };

// Empty documents, as the browser starts them (www/common/onlyoffice/oo*_base.js)
const base = (app) => {
    const file = { doc: 'oodoc_base.js', sheet: 'oocell_base.js', presentation: 'ooslide_base.js' }[app];
    let make;
    new Function('define', fs.readFileSync(path.join(BASES, file), 'utf8'))((f) => { make = f(); });
    return make(true);
};

// Emscripten: instantiate the wasm at once instead of fetching it later
const syncWasm = (file) => (imports, receive) => {
    const inst = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(file)), imports);
    receive(inst);
    return inst.exports;
};

// The zip engine the native build asks its host for (only used for built-in styles)
function Zip() { this.files = {}; }
Zip.prototype.open = function (buf) { try { this.files = unzipSync(new Uint8Array(buf)); return true; } catch (e) { return false; } };
Zip.prototype.create = function () { this.files = {}; return true; };
Zip.prototype.getFile = function (p) { return this.files[p] || null; };
Zip.prototype.addFile = function (p, d) { this.files[p] = new Uint8Array(d); return true; };
Zip.prototype.removeFile = function (p) { delete this.files[p]; return true; };
Zip.prototype.getPaths = function () { return Object.keys(this.files); };
Zip.prototype.save = function () { return zipSync(this.files); };
Zip.prototype.close = function () { this.files = {}; };
Zip.prototype.getImageBuffer = function () { return null; };

const font = (id) => {
    const name = path.basename(String(id));
    try { return new Uint8Array(fs.readFileSync(path.join(FONTS, name))); } catch (e) { return new Uint8Array(0); }
};

// The editor for one type of document, without a document yet.
const prepare = (app) => {
    const kind = KIND[app];
    if (!kind) { throw new Error(`Not an Office document type: ${app}`); }
    const logs = [];
    const host = {
        ConsoleLog: (s) => logs.push(String(s).slice(0, 300)),
        GetDevicePixelRatio: () => 1,
        GetEditorType: () => kind[1],
        GetFontBinary: font,
        CheckNextChange: () => true,
        SaveChanges() {},
        Save_End() {},
    };
    const native = new Proxy(host, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => undefined : undefined)) });
    const ctx = {
        native, Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array,
        Float32Array, Float64Array, ArrayBuffer, DataView, Math, Date, JSON, Promise, Map, Set, WeakMap,
        Symbol, Proxy, Reflect, TextDecoder, TextEncoder, WebAssembly, atob, btoa,
    };
    ctx.window = ctx;
    ctx.self = ctx;
    ctx.globalThis = ctx;
    ctx.CreateEmbedObject = (name) => (name === 'CZipEmbed' ? new Zip() : {});
    vm.createContext(ctx);
    const load = (f, patch) => compile(f, patch).runInContext(ctx);
    load('common/Native/native.js');
    ctx.console = { log: (...a) => logs.push(a.join(' ').slice(0, 300)), error: (...a) => logs.push(a.map(String).join(' ').slice(0, 300)), warn() {}, info() {}, time() {}, timeEnd() {} };
    load('common/Native/jquery_native.js');
    load('common/AllFonts.js');
    load('../web-apps/vendor/xregexp/xregexp-all-min.js');
    load('vendor/polyfill.js');
    load(`${kind[0]}/sdk-all-min.js`);
    load(`${kind[0]}/sdk-all.js`);
    ctx.__fontsModule = { instantiateWasm: syncWasm(path.join(SDK, 'common/libfont/engine/fonts.wasm')) };
    load('common/libfont/engine/fonts.js', (s) => s.replace('var Module=typeof Module!="undefined"?Module:{};', 'var Module=window.__fontsModule||{};'));
    ctx.__app = app;
    return { app, ctx, logs };
};

let ops = null;
// bin: the checkpoint (string or bytes) or null for a new document;
// changes: the saved change strings to replay.
const open = (app, bin, changes, ready) => {
    const { ctx, logs } = ready && ready.app === app ? ready : prepare(app);
    ctx.__bin = bin || base(app);
    vm.runInContext('NativeOpenFileData(__bin, undefined); delete window.__bin;', ctx);
    const apply = (list) => {
        if (!list || !list.length) { return; }
        ctx.__changes = list;
        vm.runInContext('(window.editor || Asc.editor).asc_nativeApplyChanges(__changes); delete window.__changes;', ctx);
    };
    apply(changes);
    ops = ops || ['ops.js', 'look.js'].map((f) => new vm.Script(fs.readFileSync(path.join(__dirname, f), 'utf8'), { filename: f }));
    ops.forEach((s) => s.runInContext(ctx));
    return { logs, apply, call: (fn, arg) => { ctx.__arg = arg; return vm.runInContext(`JD.${fn}(__arg)`, ctx); }, eval: (code) => vm.runInContext(code, ctx) };
};

module.exports = { open, prepare, saveCache, cached, available, DIST };
