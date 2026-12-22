// SPDX-License-Identifier: AGPL-3.0-or-later
// The OnlyOffice editor core (sdkjs) without a browser: its "native" build
// runs in a Node vm context. Opens an Office document from its last
// checkpoint, replays the changes saved after it, and lets ops.js read or
// edit it through OnlyOffice's own document API. Runs in a child process
// (worker.js) so its memory is given back after every call.
'use strict';
const fs = require('fs');
const path = require('path');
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

// bin: the checkpoint (string or bytes) or null for a new document;
// changes: the saved change strings to replay.
const open = (app, bin, changes) => {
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
    const load = (f, patch) => vm.runInContext(patch ? patch(read(f)) : read(f), ctx, { filename: f });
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
    ctx.__bin = bin || base(app);
    vm.runInContext('NativeOpenFileData(__bin, undefined); delete window.__bin;', ctx);
    if (changes && changes.length) {
        ctx.__changes = changes;
        vm.runInContext('(window.editor || Asc.editor).asc_nativeApplyChanges(__changes); delete window.__changes;', ctx);
    }
    ctx.__app = app;
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'ops.js'), 'utf8'), ctx, { filename: 'ops.js' });
    return { logs, call: (fn, arg) => { ctx.__arg = arg; return vm.runInContext(`JD.${fn}(__arg)`, ctx); }, eval: (code) => vm.runInContext(code, ctx) };
};

module.exports = { open, available, DIST };
