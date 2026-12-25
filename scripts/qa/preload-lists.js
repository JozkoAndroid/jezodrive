/*
 * JezoDrive: writes customize/preload/<app>.json, the files each page loads.
 * customize/pre-loading.js asks for all of them at once on a first visit,
 * instead of finding them one after another (each round costs a trip to the
 * server). Run it against a local server after files were added or removed:
 *
 *   node scripts/qa/preload-lists.js --base http://localhost:8080 --state owner.json [--pages drive,slide] [--check]
 *
 * --check writes nothing and exits with 1 when a page loads more than 10 % of
 * its files outside its list. An old list is harmless: a missing file loads
 * as before, one too many is asked for once.
 *
 * Format: { "o": files of the page, "i": files of the app frame }, addresses
 * without the content version; those with their own "?..." are kept whole.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); if (i === -1) { return def; } const v = process.argv[i + 1]; return (!v || v.startsWith('--')) ? true : v; };
const BASE = String(arg('base', 'http://localhost:8080')).replace(/\/$/, '');
const STATE = arg('state', '');
const CHECK = arg('check', false);
const DIR = path.join(__dirname, '..', '..', 'customize', 'preload');
const SIGNED_IN = ['drive', 'settings', 'profile', 'admin'];
const PAGES = String(arg('pages', 'home,login,register,slide,pad,code,kanban,diagram,whiteboard,form,file,doc,sheet,presentation,' + SIGNED_IN.join(','))).split(',');

(async () => {
    const browser = await chromium.launch();
    let bad = 0;
    const one = async (page) => {
        const o = new Set(), i = new Set();
        for (const signedIn of SIGNED_IN.includes(page) ? [true] : (/^(home|login|register)$/.test(page) || !STATE ? [false] : [false, true])) {
            const ctx = await browser.newContext(signedIn ? { storageState: STATE } : {});
            const p = await ctx.newPage();
            let sandbox = '';
            p.on('response', (r) => {
                const u = new URL(r.url());
                if (r.status() !== 200 || r.request().method() !== 'GET' || !/^https?:$/.test(u.protocol)) { return; }
                const type = r.request().resourceType();
                const inner = u.origin !== BASE;
                if (type === 'document') { if (/\/inner\.html$/.test(u.pathname) && u.pathname.startsWith(`/${page}/`)) { sandbox = u.origin; } else { return; } }
                if (inner && u.origin !== sandbox) { return; }
                // the editor frames of draw.io and OnlyOffice load their own files;
                // pre-loading.js is what reads these lists
                if (/^\/(api|blob|block|datastore)\/|^\/components\/drawio|^\/common\/onlyoffice\/dist|^\/customize\/(preload|pre-loading)/.test(u.pathname)) { return; }
                const own = /^\?ver=\d+\.\d+\.\d+-\w+$/.test(u.search);
                if (!own && !/^\?ver=[\w.]+$/.test(u.search)) { return; }
                (inner ? i : o).add(u.pathname + (own ? '' : u.search));
            });
            await p.goto(`${BASE}/${page === 'home' ? '' : `${page}/`}`);
            await p.waitForTimeout(6000);
            // a new document: what the open editor loads counts, not only the question before it
            const frame = p.frames().find((f) => /\/inner\.html/.test(f.url()));
            const create = frame && frame.locator('.cp-creation-create button, button.cp-creation-button-selected, .cp-app-toolbar-creation button').first();
            if (signedIn && create && await create.isVisible().catch(() => false)) { await create.click(); await p.waitForTimeout(7000); console.log(`${page}: new document opened`); }
            await ctx.close();
        }
        if (/^(home|login|register)$/.test(page) === false) { o.add('/common/worker.bundle.min.js'); }
        const next = { o: [...o].sort(), i: [...i].sort() };
        const file = path.join(DIR, `${page}.json`);
        const was = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { o: [], i: [] };
        const known = new Set(was.o.concat(was.i.map((x) => `i${x}`)));
        const all = next.o.concat(next.i.map((x) => `i${x}`));
        const missing = all.filter((x) => !known.has(x));
        console.log(`${page}: ${next.o.length} + ${next.i.length} files, ${missing.length} not in the list`);
        if (CHECK) { if (missing.length > all.length / 10) { bad++; } return; }
        fs.mkdirSync(DIR, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(next) + '\n');
    };
    const queue = PAGES.slice();
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { await one(queue.shift()); } }));
    await browser.close();
    process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error(e.message); process.exit(2); });
