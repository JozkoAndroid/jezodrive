// JezoDrive: compile the pages' LESS files ahead of time, light and dark, so
// a first visit (and every visit after an update) does not spend seconds
// compiling styles in the browser. www/common/LessLoader.js asks for
// /jd-css/<theme><file>.css first and compiles only when it is missing.
// Run by deploy/deploy-steps.sh: node deploy/css/build.js <out dir>
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'www/jd-css'));
const KEY = '__JDV__'; // the version (?ver=...), filled in by LessLoader.js
const COLORTHEME = '/customize/src/less2/include/colortheme.less';
const COLORTHEME_DARK = '/customize/src/less2/include/colortheme-dark.less';

// The files the pages load (less!... in require calls)
const entries = () => {
    const found = new Set();
    const walk = (dir) => {
        fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
            const p = path.join(dir, d.name);
            if (d.isDirectory()) {
                if (['components', 'lib', 'node_modules', 'jd-css'].includes(d.name)) { return; }
                return walk(p);
            }
            if (!/\.js$/.test(d.name) || /\.min\.js$/.test(d.name)) { return; }
            const txt = fs.readFileSync(p, 'utf8');
            (txt.match(/less!\/[^'"\s]+\.less/g) || []).forEach((m) => found.add(m.slice(5)));
        });
    };
    ['www', 'customize', 'customize.dist'].forEach((d) => walk(path.join(ROOT, d)));
    return Array.from(found).filter((u) => fs.existsSync(fileFor(u))).sort(); // some are stale names
};

// The server's lookup: /customize/ first in customize/, then customize.dist/
const fileFor = (url) => {
    url = url.replace(/[?#].*$/, '');
    if (url.indexOf('/customize/') === 0) {
        const own = path.join(ROOT, 'customize', url.slice(11));
        return fs.existsSync(own) ? own : path.join(ROOT, 'customize.dist', url.slice(11));
    }
    return path.join(ROOT, 'www', url);
};

// Same as LessLoader.js, with KEY for the version
const fixURL = (url, parent) => {
    if (/^[a-zA-Z0-9]*:/.test(url)) { return url; }
    const ua = url.split('#');
    const mark = (ua[0].indexOf('?') !== -1) ? '&' : '?';
    ua[0] = ua[0] + mark + KEY;
    if (ua[0].indexOf(':') === -1 && ua[0].indexOf('/') && parent) {
        ua[0] = parent.replace(/\/[^\/]*$/, '/') + ua[0];
    }
    ua[0] = ua[0].replace(/^\/\.\.\//, '/');
    return ua.join('#');
};
const fixAllURLs = (source, parent) => {
    const urlRegEx = /@import\s*("([^"]*)"|'([^']*)')|url\s*\(\s*(\s*"([^"]*)"|'([^']*)'|[^\)]*\s*)\s*\)/ig;
    let result, url;
    while ((result = urlRegEx.exec(source))) {
        url = result[3] || result[2] || result[5] || result[6] || result[4];
        const newUrl = fixURL(url, parent);
        const quoteLen = result[5] || result[6] ? 1 : 0;
        source = source.substr(0, urlRegEx.lastIndex - url.length - quoteLen - 1) +
            newUrl + source.substr(urlRegEx.lastIndex - quoteLen - 1);
        urlRegEx.lastIndex = urlRegEx.lastIndex + (newUrl.length - url.length);
    }
    return source;
};

// The browser's own compiler (www/lib/less.min.js), so the output is the
// same as what the browser would make. It reads files through doXHR, which
// LessLoader.js wraps the same way.
const loadLess = () => {
    const doc = {
        currentScript: { dataset: {}, getAttribute: () => null },
        getElementsByTagName: () => [], getElementById: () => null,
        createElement: () => ({ appendChild () {}, setAttribute () {}, style: {} }),
        createTextNode: () => ({}), head: { appendChild () {}, removeChild () {} },
        querySelectorAll: () => []
    };
    const win = {
        document: doc, navigator: { userAgent: 'node' },
        location: { href: 'https://jezodrive.invalid/', protocol: 'https:', hostname: 'jezodrive.invalid', port: '' },
        less: { env: 'production', logLevel: 0 }, setTimeout, clearTimeout, XMLHttpRequest: function () {}
    };
    win.window = win;
    win.self = win;
    const ctx = vm.createContext(Object.assign({ module: { exports: {} }, exports: {}, console }, win));
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'www/lib/less.min.js'), 'utf8'), ctx);
    return ctx.module.exports;
};

const engine = (theme) => {
    const less = loadLess();
    less.functions.functionRegistry.add('LessLoader_currentFile', function () {
        return new less.tree.UnicodeDescriptor('"' + fixURL(this.currentFileInfo.filename) + '"');
    });
    less.FileManager.prototype.doXHR = function (url, type, callback, errback) {
        url = String(url).replace(/^https:\/\/jezodrive\.invalid/, '');
        let read = url;
        if (url === COLORTHEME && theme === 'dark') { read = COLORTHEME_DARK; }
        fs.readFile(fileFor(read), 'utf8', (err, text) => {
            if (err) { return errback(404, url); }
            setTimeout(() => callback(text, null));
        });
    };
    return less;
};

const compile = (less, url) => new Promise((resolve, reject) => {
    less.render('@import (multiple) "' + url + '";', {}, (err, out) => {
        if (err) { return reject(err); }
        resolve(fixAllURLs(out.css, url));
    });
});

(async () => {
    const t0 = Date.now();
    const tmp = OUT + '.tmp';
    fs.rmSync(tmp, { recursive: true, force: true });
    let n = 0, failed = 0;
    for (const theme of ['light', 'dark']) {
        const less = engine(theme);
        const todo = entries();
        const done = new Set();
        while (todo.length) {
            const url = todo.shift();
            if (done.has(url)) { continue; }
            done.add(url);
            try {
                const css = await compile(less, url);
                // files these styles load in turn (--LessLoader_require)
                css.replace(/--LessLoader_require:\s*"([^"]*)"\s*;/g, (all, u) => {
                    todo.push(u.replace(/\?.*$/, ''));
                    return '';
                });
                const file = path.join(tmp, theme, url + '.css');
                fs.mkdirSync(path.dirname(file), { recursive: true });
                fs.writeFileSync(file, css);
                n++;
            } catch (e) {
                failed++;
                console.error('jd-css: ' + theme + ' ' + url + ': ' + (e && e.message));
            }
        }
    }
    fs.rmSync(OUT, { recursive: true, force: true });
    fs.renameSync(tmp, OUT);
    console.log('jd-css: ' + n + ' files in ' + Math.round((Date.now() - t0) / 1000) + ' s' + (failed ? ', ' + failed + ' failed' : ''));
})().catch((e) => { console.error(e); process.exit(1); });
