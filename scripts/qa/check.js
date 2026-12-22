/*
 * JezoDrive quality check: every page on phone, tablet and desktop, in
 * English, German and Slovak, light and dark.
 *
 * Needs Playwright and a logged-in browser state (storageState JSON) of a
 * test account. Run it against a local server, never with a real account's
 * state file in a public log.
 *
 *   node scripts/qa/check.js --base http://localhost:8080 --state owner.json --out /tmp/qa --setup
 *   node scripts/qa/check.js ... --pages drive,pad --devices phone --langs sk --themes dark
 *   node scripts/qa/check.js ... --pages none --samples dir   (only the menu and Office checks)
 *
 * --setup creates one document per app with a long title and lots of text,
 * and uploads a PDF with a long file name; the links go to <out>/pads.json and
 * are reused by later runs.
 *
 * Checks on every page (all frames we own; OnlyOffice's own frame is left out):
 *   covered    a button or link with any part (centre, edges, corners) under
 *              another element, or another element's text over it by > 1 px
 *   dup        two buttons or links in the same list with the same words
 *   brand      the words CryptPad or CryptDrive anywhere a user can see them
 *              (text, tooltips, placeholders, page title)
 *   logo       our logo drawn as an <img> on a page outside the apps (it then
 *              follows the system's dark mode, not the theme, and goes faint)
 *   cut        a button or link cut off at the side (not inside a scroller)
 *   spill      text running out of its box
 *   overlap    two pieces of text drawn on top of each other
 *   hscroll    the whole page scrolls sideways
 *   truncated  text cut with "..." and no tooltip (warning)
 *   small      touch target under 24 px on phone and tablet (warning)
 *   oo         something of ours drawn over the OnlyOffice editor
 *   access     an Access button left in a toolbar (it lives in Share)
 * Then, per language: every app has its own name (no two apps called the
 * same), the File menu of every app offers PDF, and the same toolbar button has
 * the same words in every app. A logged-in visit to the home page must land in
 * the drive. With --samples <dir>
 * (notes.docx, grades.xlsx, cells.pptx): an uploaded Office file opens in the
 * same editor as New > Document, Sheet or Presentation.
 *
 * Output: <out>/report.json, <out>/shots/*.png; exit code 1 when an error-level
 * finding exists.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const arg = (name, def) => {
    const i = process.argv.indexOf('--' + name);
    if (i === -1) { return def; }
    const v = process.argv[i + 1];
    return (!v || v.startsWith('--')) ? true : v;
};
const list = (v) => String(v).split(',').filter(Boolean);

const BASE = String(arg('base', 'http://localhost:8080')).replace(/\/$/, '');
const STATE = arg('state', '');
const OUT = path.resolve(String(arg('out', 'qa-out')));
const JOBS = Number(arg('jobs', 4));
const DEVICES = {
    phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
};
const APPS = ['pad', 'code', 'slide', 'kanban', 'whiteboard', 'diagram', 'form', 'sheet', 'doc', 'presentation'];
const OFFICE = ['sheet', 'doc', 'presentation'];
const PAGES = ['home', 'login', 'register', 'notfound', 'contact', 'drive', 'settings-general', 'settings-account',
    'settings-documents', 'settings-notifications', 'settings-advanced', 'teams', 'file', 'admin'].concat(APPS);
const ANON = ['home', 'login', 'register', 'notfound', 'contact'];

const want = {
    pages: list(arg('pages', PAGES.join(','))),
    devices: list(arg('devices', 'phone,tablet,desktop')),
    langs: list(arg('langs', 'en,de,sk')),
    themes: list(arg('themes', 'light,dark')),
};

const LONG_TITLE = 'Quarterly planning notes for the regional school board meeting with every attachment, ' +
    'follow-up question and Überprüfung der Ergebnisse, účtovníctvo a ďalšie poznámky 2026';
const LONG_FILE = 'Annual report of the regional school board with all appendices and signatures ' +
    'Jahresbericht Výročná správa 2026 final version.pdf';
const LOTS = Array.from({ length: 40 }, (_, i) => 'Paragraph ' + (i + 1) + ': ' +
    'Supercalifragilisticexpialidocious Donaudampfschifffahrtsgesellschaftskapitän ' +
    'najneobhospodarovávateľnejšími words keep going so the line wraps many times. ').join('\n');

fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const padsFile = path.join(OUT, 'pads.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const newContext = async (browser, dev, lang, theme, anon) => {
    const ctx = await browser.newContext(Object.assign({}, DEVICES[dev], {
        colorScheme: theme,
        storageState: (!anon && STATE) ? STATE : undefined,
        acceptDownloads: true,
    }));
    await ctx.addInitScript(([l, t]) => {
        try {
            localStorage.setItem('CRYPTPAD_LANG', l);
            localStorage.setItem('CRYPTPAD_STORE|colortheme', t);
        } catch (e) {}
    }, [lang, theme]);
    return ctx;
};

// Run fn in a frame, but give up after ms: a frame without scripts (an HTML
// embed in slides is sandboxed that way) never answers Playwright.
const ask = (fr, fn, arg, ms = 5000) => Promise.race([
    fr.evaluate(fn, arg),
    new Promise((resolve, reject) => setTimeout(() => reject(new Error('frame did not answer in ' + (ms / 1000) + ' s: ' + fr.url().slice(0, 60))), ms)),
]);

// The app's own frame on the sandbox origin (not the share/upload frames).
const innerFrame = (pg) => pg.frames().find((f) => f !== pg.mainFrame() &&
    /\/inner\.html/.test(f.url()) && !/secureiframe|unsafeiframe/.test(f.url()));

// Wait until the loading screen is gone and the page has settled.
const settle = async (pg, kind) => {
    const deadline = Date.now() + 90000;
    let created = false;
    while (Date.now() < deadline) {
        await wait(500);
        if (kind === 'anon') {
            const ready = await pg.evaluate(() => document.readyState === 'complete' &&
                !(document.querySelector('#cp-loading') && document.querySelector('#cp-loading').offsetParent)).catch(() => false);
            if (ready) { break; }
            continue;
        }
        const fr = innerFrame(pg);
        if (!fr) { continue; }
        if (!created) {
            const c = await fr.$('.cp-creation-create').catch(() => null);
            if (c && await c.isVisible().catch(() => false)) {
                await c.click().catch(() => {});
                created = true;
                continue;
            }
        }
        const loading = await pg.evaluate(() => {
            const l = document.querySelector('#cp-loading');
            return !!(l && l.offsetParent !== null && getComputedStyle(l).display !== 'none');
        }).catch(() => true);
        if (loading) { continue; }
        const ready = await fr.evaluate((k) => {
            const on = (s) => Array.from(document.querySelectorAll(s)).some((e) => e.offsetParent !== null);
            if (on('#cp-creation, .cp-creation-create')) { return false; }
            const l = document.querySelector('#cp-loading');
            if (l && l.checkVisibility({ opacityProperty: true, visibilityProperty: true })) { return false; }
            if (k === 'office') { return !!document.querySelector('iframe[name="frameEditor"]'); }
            return on('.cp-toolbar-title-value, #cp-sidebarlayout-container, #cp-app-drive-content, #cp-app-file-content');
        }, kind).catch(() => false);
        if (ready) { break; }
    }
    await wait(kind === 'office' ? 12000 : 2500);
    // The drive and teams bring the loading screen back while shared folders
    // load: wait until it has stayed away.
    for (let i = 0; i < 30; i++) {
        const busy = await Promise.all(pg.frames().map((f) => ask(f, () => {
            const l = document.querySelector('#cp-loading');
            return !!(l && !l.classList.contains('cp-loading-hidden') &&
                l.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
        }).catch(() => false)));
        if (!busy.some(Boolean)) { break; }
        await wait(1000);
    }
    await wait(800);
};

// Runs inside each frame. Returns the findings for that frame.
const AUDIT = (opt) => {
    const W = innerWidth;
    const H = innerHeight;
    const out = [];
    const add = (rule, level, el, extra) => {
        if (out.filter((o) => o.rule === rule).length >= 12) { return; }
        out.push(Object.assign({ rule, level, what: describe(el) }, extra || {}));
    };
    function describe(el) {
        if (!el || !el.tagName) { return String(el); }
        const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/)
            .filter((c) => c && !/^fa-|^ui-/.test(c)).slice(0, 3).join('.');
        const text = (el.getAttribute('aria-label') || el.innerText || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '') + (text ? ' "' + text + '"' : '');
    }
    const shown = (el) => {
        if (!el.checkVisibility || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) { return false; }
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1;
    };
    // Visible part of an element after every clipping ancestor and the viewport.
    const clipOf = (el) => {
        const r = el.getBoundingClientRect();
        let x1 = r.left; let y1 = r.top; let x2 = r.right; let y2 = r.bottom;
        let hScroller = false;
        for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
            const s = getComputedStyle(a);
            const q = a.getBoundingClientRect();
            if (s.overflowX !== 'visible') {
                x1 = Math.max(x1, q.left); x2 = Math.min(x2, q.right);
                if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1) { hScroller = true; }
            }
            if (s.overflowY !== 'visible') { y1 = Math.max(y1, q.top); y2 = Math.min(y2, q.bottom); }
            if (s.position === 'fixed') { break; }
        }
        x1 = Math.max(x1, 0); y1 = Math.max(y1, 0); x2 = Math.min(x2, W); y2 = Math.min(y2, H);
        return { x1, y1, x2, y2, w: x2 - x1, h: y2 - y1, full: r, hScroller };
    };
    // Editors' own content, tooltips, and the loading screen while it fades out
    const skip = (el) => el.closest('.CodeMirror, .cke_contents, [contenteditable="true"], .tippy-box, [role="tooltip"], ' +
        'iframe, canvas, .cp-app-whiteboard-canvas-area, .jd-sr-only, .cp-sr-only, #cp-loading.cp-loading-hidden, ' +
        '.alertify-logs'); // short "X joined" notices fade away by themselves
    const modalOpen = !!Array.from(document.querySelectorAll('.alertify, .cp-modal-container, .cp-modal'))
        .find((m) => shown(m) && m.getBoundingClientRect().width > W * 0.5);

    // Whole page scrolls sideways
    const se = document.scrollingElement || document.documentElement;
    if (se.scrollWidth > W + 1 && getComputedStyle(document.body).overflowX !== 'hidden') {
        out.push({ rule: 'hscroll', level: 'error', what: 'page is ' + se.scrollWidth + 'px wide, screen ' + W + 'px' });
    }

    // Buttons and links: covered, cut off, too small
    const buttons = [];
    const ia = document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=tab]');
    ia.forEach((el) => {
        if (!shown(el) || skip(el)) { return; }
        const c = clipOf(el);
        if (c.h <= 2 || c.w <= 0) { return; } // scrolled away vertically, or not on screen
        if (!c.hScroller && c.w < c.full.width * 0.6 && c.full.width > 8) {
            add('cut', 'error', el, { visible: Math.round(c.w) + '/' + Math.round(c.full.width) + 'px' });
        }
        if (!modalOpen || el.closest('.alertify, .cp-modal-container, .cp-modal')) {
            // The centre, and for buttons and links also the corners and edge
            // middles (inset past rounded corners): nothing may sit on any of them.
            const isText = /^(INPUT|TEXTAREA)$/.test(el.tagName);
            const rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
            const ix = Math.min(c.w / 2, Math.max(2, rad * 0.4 + 1));
            const iy = Math.min(c.h / 2, Math.max(2, rad * 0.4 + 1));
            const xs = isText ? [c.x1 + c.w / 2] : [c.x1 + ix, c.x1 + c.w / 2, c.x2 - ix];
            const ys = isText ? [c.y1 + c.h / 2] : [c.y1 + iy, c.y1 + c.h / 2, c.y2 - iy];
            let by = null;
            xs.forEach((x) => ys.forEach((y) => {
                if (by) { return; }
                const hit = document.elementFromPoint(x, y);
                if (hit && hit !== el && !el.contains(hit) && !hit.contains(el) && !skip(hit) &&
                    !(el.labels && Array.from(el.labels).some((l) => l.contains(hit)))) {
                    by = hit;
                }
            }));
            if (by) { add('covered', 'error', el, { by: describe(by) }); }
            if (!isText) { buttons.push({ el, c }); }
        }
        if (opt.touch && (c.full.width < 24 || c.full.height < 24) && !el.closest('p, li > span, .cp-dropdown-content')) {
            add('small', 'warn', el, { size: Math.round(c.full.width) + 'x' + Math.round(c.full.height) });
        }
    });

    // Text: spilling, cut without a tooltip, drawn over other text
    const rects = [];
    if (!document.body) { return out; }
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => /\S/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    const seen = new Set();
    for (let n = tw.nextNode(); n && rects.length < 1500; n = tw.nextNode()) {
        const el = n.parentElement;
        if (!el || skip(el) || el.closest('script, style, noscript, svg') || !shown(el)) { continue; }
        const c = clipOf(el);
        if (c.w <= 0 || c.h <= 0) { continue; }
        if (!seen.has(el)) {
            seen.add(el);
            const s = getComputedStyle(el);
            if (s.display !== 'inline' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
                if (s.textOverflow === 'ellipsis' || s.overflowX !== 'visible') {
                    if (!el.closest('[title], [aria-label], [data-original-title]')) { add('truncated', 'warn', el); }
                } else if (!c.hScroller) {
                    add('spill', 'error', el, { by: (el.scrollWidth - el.clientWidth) + 'px' });
                }
            }
        }
        const range = document.createRange();
        range.selectNodeContents(n);
        Array.from(range.getClientRects()).forEach((r) => {
            const x1 = Math.max(r.left, c.x1); const x2 = Math.min(r.right, c.x2);
            const y1 = Math.max(r.top, c.y1); const y2 = Math.min(r.bottom, c.y2);
            if (x2 - x1 > 2 && y2 - y1 > 2) { rects.push({ el, x1, x2, y1, y2 }); }
        });
    }
    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i]; const b = rects[j];
            if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) { continue; }
            const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
            const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
            if (w <= 2 || h <= 2) { continue; }
            const small = Math.min((a.x2 - a.x1) * (a.y2 - a.y1), (b.x2 - b.x1) * (b.y2 - b.y1));
            if (w * h < small * 0.2) { continue; }
            // Only text that is actually painted at that spot counts.
            const px = Math.max(a.x1, b.x1) + w / 2; const py = Math.max(a.y1, b.y1) + h / 2;
            const top = document.elementFromPoint(px, py);
            if (top && (a.el.contains(top) || top.contains(a.el)) && (b.el.contains(top) || top.contains(b.el))) { continue; }
            if (top && !(a.el.contains(top) || b.el.contains(top) || top.contains(a.el) || top.contains(b.el))) { continue; }
            add('overlap', 'error', a.el, { with: describe(b.el) });
        }
    }

    // Text of another element drawn over a button or link, even by 2 px
    buttons.forEach(({ el, c }) => {
        const hitText = rects.find((t) => {
            if (t.el === el || el.contains(t.el) || t.el.contains(el)) { return false; }
            if (el.labels && Array.from(el.labels).some((l) => l.contains(t.el))) { return false; }
            const w = Math.min(c.x2, t.x2) - Math.max(c.x1, t.x1);
            const h = Math.min(c.y2, t.y2) - Math.max(c.y1, t.y1);
            if (w <= 1 || h <= 1) { return false; }
            // A floating bar over a scrolling list: the button is painted on top
            const top = document.elementFromPoint(Math.max(c.x1, t.x1) + w / 2, Math.max(c.y1, t.y1) + h / 2);
            return !(top && (el.contains(top) || (top.contains(el) && !top.contains(t.el))));
        });
        if (hitText) { add('covered', 'error', el, { by: 'text ' + describe(hitText.el) }); }
    });

    // Two buttons or links in the same list with the same words
    const groups = new Map();
    ia.forEach((el) => {
        if (!shown(el) || skip(el) || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { return; }
        const label = (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (label.length < 2) { return; }
        const box = el.closest('ul, ol, [role=menu], [role=tablist], .cp-app-grid-apps, .cp-dropdown-content, ' +
            '.cp-toolbar-top, .cp-toolbar-bottom, .cp-sidebarlayout-categories, nav') || el.parentElement;
        if (!groups.has(box)) { groups.set(box, new Map()); }
        const g = groups.get(box);
        const target = el.getAttribute('href') || el.getAttribute('data-type') || '';
        if (g.has(label) && g.get(label).target !== target) {
            add('dup', 'error', el, { with: describe(g.get(label).el) });
        } else if (!g.has(label)) { g.set(label, { el, target }); }
    });

    // The old names, anywhere a user can see them
    const BRAND = /crypt ?(pad|drive)/i;
    // Links that lead to CryptPad's own channels (chat, forum, issues, email)
    document.querySelectorAll('a[href]').forEach((a) => {
        if (!shown(a) || skip(a) || a.closest('.jd-credit')) { return; }
        if (/cryptpad\.(org|fr)|github\.com\/cryptpad|xwiki\.com/i.test(a.getAttribute('href'))) {
            add('brand', 'error', a, { href: a.getAttribute('href') });
        }
    });
    rects.forEach((t) => {
        if (BRAND.test(t.el.innerText || '') && !t.el.closest('.jd-credit')) { add('brand', 'error', t.el); }
    });
    document.querySelectorAll('[title], [aria-label], [placeholder], [data-original-title]').forEach((el) => {
        if (!shown(el) || skip(el) || el.closest('.jd-credit')) { return; }
        const v = ['title', 'aria-label', 'placeholder', 'data-original-title'].map((a) => el.getAttribute(a) || '').join(' ');
        if (BRAND.test(v)) { add('brand', 'error', el, { attr: v.trim().slice(0, 60) }); }
    });
    // Our logo as an <img> outside the apps follows the system's dark mode and
    // goes faint when the chosen theme differs: it must be a mask
    if (document.body.classList.contains('html')) {
        document.querySelectorAll('img').forEach((im) => {
            if (shown(im) && /CryptPad_logo(_hero)?\.svg|\/api\/logo|\/customize\/logo\//.test(im.getAttribute('src') || '')) {
                add('logo', 'error', im, { src: im.getAttribute('src') });
            }
        });
    }
    if (window.top === window && BRAND.test(document.title)) {
        out.push({ rule: 'brand', level: 'error', what: 'page title "' + document.title + '"' });
    }

    // Our own elements drawn over the OnlyOffice editor
    const oo = document.querySelector('iframe[name="frameEditor"]');
    if (oo && shown(oo)) {
        const r = oo.getBoundingClientRect();
        const hits = new Set();
        for (let y = r.top + 4; y < Math.min(r.bottom, H) - 2; y += (y < r.top + 160 ? 12 : 48)) {
            for (let x = r.left + 4; x < Math.min(r.right, W) - 2; x += 24) {
                const h = document.elementFromPoint(x, y);
                // Toasts (alertify logs) come and go: not drawn over the editor for good
                if (h && h !== oo && !h.closest('.tippy-box, [role=tooltip], .alertify-logs')) { hits.add(h); }
            }
        }
        hits.forEach((h) => add('oo', 'error', h));
    }

    // The Access button lives inside Share now
    document.querySelectorAll('.cp-toolar-access-button, .cp-toolbar-access-button').forEach((el) => {
        if (shown(el)) { add('access', 'error', el); }
    });

    // Toolbar words, for the cross-app comparison
    const words = {};
    document.querySelectorAll('#cp-toolbar button, .cp-toolbar-container button, .cp-toolbar-bottom button').forEach((el) => {
        if (!shown(el)) { return; }
        const key = (typeof el.className === 'string' ? el.className : '').split(/\s+/)
            .find((c) => /^cp-toolbar-icon-|^cp-toolar-|^cp-toolbar-[a-z]+-button$/.test(c) &&
                !/rightside-button|button-active|button-primary/.test(c));
        if (!key) { return; }
        words[key] = (el.getAttribute('aria-label') || el.title || el.innerText || '').replace(/\s+/g, ' ').trim();
    });
    return { findings: out, words };
};

const urlFor = (page, pads) => {
    if (page === 'home') { return BASE + '/'; }
    if (page === 'login') { return BASE + '/login/'; }
    if (page === 'register') { return BASE + '/register/'; }
    if (page === 'notfound') { return BASE + '/no-such-page/'; }
    if (page === 'contact') { return BASE + '/contact.html'; }
    if (page === 'drive') { return BASE + '/drive/'; }
    if (page === 'teams') { return BASE + '/teams/'; }
    if (page === 'admin') { return BASE + '/admin/'; } // the owner's account must be an admin
    if (page.startsWith('settings-')) { return BASE + '/settings/#' + page.slice(9); }
    return pads[page] || BASE + '/' + page + '/';
};

const runPage = async (browser, job, pads) => {
    const { page, dev, lang, theme } = job;
    const anon = ANON.includes(page);
    const ctx = await newContext(browser, dev, lang, theme, anon);
    const pg = await ctx.newPage();
    const errors = [];
    pg.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 160)));
    const res = { page, dev, lang, theme, findings: [], words: {}, errors };
    try {
        await pg.goto(urlFor(page, pads), { timeout: 60000 });
        await settle(pg, anon ? 'anon' : (OFFICE.includes(page) ? 'office' : 'app'));
        const touch = dev !== 'desktop';
        for (const fr of pg.frames()) {
            const u = fr.url();
            if (!u || u === 'about:blank' || /web-apps|frameEditor|onlyoffice/.test(u) || fr.name() === 'frameEditor') { continue; }
            const r = await ask(fr, AUDIT, { touch }, 20000).catch((e) => ({ findings: [{ rule: 'script', level: 'warn', what: String(e).slice(0, 120) }], words: {} }));
            const where = fr === pg.mainFrame() ? 'main' : (/secureiframe/.test(u) ? 'dialog' : 'app');
            r.findings.forEach((f) => { f.frame = where; res.findings.push(f); });
            Object.assign(res.words, r.words);
        }
        res.shot = path.join('shots', [page, dev, lang, theme].join('-') + '.png');
        await pg.screenshot({ path: path.join(OUT, res.shot) });
    } catch (e) {
        res.findings.push({ rule: 'load', level: 'error', what: String(e.message || e).slice(0, 200) });
    }
    await ctx.close();
    return res;
};

// File menu of each app: a PDF entry must be there (Office apps: Export).
const checkMenus = async (browser, lang, pads) => {
    const out = {};
    for (const app of APPS) {
        const ctx = await newContext(browser, 'desktop', lang, 'light', false);
        const pg = await ctx.newPage();
        try {
            await pg.goto(urlFor(app, pads));
            await settle(pg, OFFICE.includes(app) ? 'office' : 'app');
            const fr = innerFrame(pg);
            await fr.click('.cp-toolbar-file > button', { timeout: 5000 });
            await wait(500);
            const items = await fr.$$eval('.cp-dropdown-content a, .cp-dropdown-content li', (as) =>
                as.filter((a) => a.offsetParent).map((a) => a.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean));
            out[app] = { items: Array.from(new Set(items)), pdf: items.some((t) => /PDF/i.test(t)) };
        } catch (e) {
            out[app] = { error: String(e.message || e).slice(0, 160) };
        }
        await ctx.close();
    }
    return out;
};

// Every app has its own name in this language (no two called the same).
const checkNames = async (browser, lang) => {
    const ctx = await newContext(browser, 'desktop', lang, 'light', true);
    const pg = await ctx.newPage();
    let res;
    try {
        await pg.goto(BASE + '/login/');
        await settle(pg, 'anon');
        res = await pg.evaluate((apps) => new Promise((resolve) => {
            window.require(['/customize/messages.js'], (Msg) => {
                const names = {};
                apps.forEach((a) => { names[a] = Msg.type[a]; });
                const seen = {};
                const dups = [];
                apps.forEach((a) => {
                    const n = String(names[a] || '').toLowerCase();
                    if (seen[n]) { dups.push(seen[n] + ' = ' + a + ' ("' + names[a] + '")'); } else { seen[n] = a; }
                });
                resolve({ names, dups });
            });
        }), APPS.concat(['drive', 'file', 'teams', 'contacts']));
    } catch (e) {
        res = { error: String(e.message || e).slice(0, 160), dups: ['could not read the names'] };
    }
    await ctx.close();
    return res;
};

// A logged-in visit to the home page must end up in the drive.
const checkHomeRedirect = async (browser) => {
    const ctx = await newContext(browser, 'desktop', 'en', 'light', false);
    const pg = await ctx.newPage();
    let url = '';
    try {
        await pg.goto(BASE + '/');
        await pg.waitForURL(/\/drive\//, { timeout: 15000 }).catch(() => {});
        url = pg.url();
    } catch (e) { url = String(e.message || e).slice(0, 160); }
    await ctx.close();
    return { url, ok: /\/drive\//.test(url) };
};

// An uploaded Word, Excel or PowerPoint file must open in the same editor as
// New > Document, Sheet or Presentation. Needs --samples <dir> with
// notes.docx, grades.xlsx and cells.pptx.
const checkOffice = async (browser, dir) => {
    const out = {};
    const files = { 'notes.docx': 'doc', 'grades.xlsx': 'sheet', 'cells.pptx': 'presentation' };
    const ctx = await newContext(browser, 'desktop', 'en', 'light', false);
    const pg = await ctx.newPage();
    await pg.goto(BASE + '/drive/');
    await settle(pg, 'app');
    const fr = innerFrame(pg);
    for (const name of Object.keys(files)) {
        const app = files[name];
        const file = path.join(dir, name);
        if (!fs.existsSync(file)) { out[name] = { skipped: 'no sample file' }; continue; }
        const upName = 'QA ' + Date.now().toString(36) + ' ' + name;
        try {
            await fr.evaluate(([n, b64]) => {
                const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
                window.APP.FM.handleFile(new File([bin], n),
                    { target: document.querySelector('#cp-app-drive-content'), path: ['root'] }, { owned: true });
            }, [upName, fs.readFileSync(file).toString('base64')]);
            const row = fr.locator('.cp-app-drive-element-row, .cp-app-drive-element-grid', { hasText: upName }).first();
            await row.waitFor({ timeout: 60000 });
            await wait(1500);
            const [doc] = await Promise.all([ctx.waitForEvent('page', { timeout: 20000 }), row.dblclick()]);
            await settle(doc, 'office');
            const opened = new URL(doc.url()).pathname.split('/')[1];
            const editor = !!(await innerFrame(doc).$('iframe[name="frameEditor"]').catch(() => null));
            out[name] = { expected: app, opened, editor, same: opened === app && editor };
            await doc.close();
        } catch (e) {
            out[name] = { expected: app, error: String(e.message || e).slice(0, 160), same: false };
        }
    }
    await ctx.close();
    return out;
};

const setup = async (browser) => {
    const pads = fs.existsSync(padsFile) ? JSON.parse(fs.readFileSync(padsFile, 'utf8')) : {};
    for (const app of APPS) {
        if (pads[app]) { continue; }
        const ctx = await newContext(browser, 'desktop', 'en', 'light', false);
        const pg = await ctx.newPage();
        await pg.goto(BASE + '/' + app + '/');
        await settle(pg, OFFICE.includes(app) ? 'office' : 'app');
        const fr = innerFrame(pg);
        try {
            await fr.click('.cp-toolbar-title-value', { timeout: 10000 });
            await fr.fill('.cp-toolbar-title-hoverable input', LONG_TITLE);
            await fr.press('.cp-toolbar-title-hoverable input', 'Enter');
            await wait(1000);
            if (['pad', 'code', 'slide'].includes(app)) {
                const target = app === 'pad' ? fr.frameLocator('iframe.cke_wysiwyg_frame').locator('body') : fr.locator('.CodeMirror').first();
                await target.click();
                await pg.keyboard.insertText(app === 'slide' ? '# ' + LONG_TITLE + '\n\n' + LOTS.slice(0, 600) : LOTS);
            }
            await wait(4000);
            pads[app] = pg.url();
            console.log('created', app);
        } catch (e) {
            console.log('setup failed for', app, String(e.message || e).slice(0, 160));
        }
        await ctx.close();
    }
    if (!pads.file) {
        const ctx = await newContext(browser, 'desktop', 'en', 'light', false);
        const pg = await ctx.newPage();
        await pg.goto(BASE + '/drive/');
        await settle(pg, 'app');
        const fr = innerFrame(pg);
        const pdf = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj ' +
            '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n').toString('base64');
        await fr.evaluate(([name, b64]) => {
            const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
            window.APP.FM.handleFile(new File([bin], name, { type: 'application/pdf' }),
                { target: document.querySelector('#cp-app-drive-content'), path: ['root'] }, { owned: true });
        }, [LONG_FILE, pdf]);
        const row = fr.locator('.cp-app-drive-element-row, .cp-app-drive-element-grid', { hasText: LONG_FILE.slice(0, 30) }).first();
        await row.waitFor({ timeout: 60000 });
        await wait(1500);
        const [doc] = await Promise.all([ctx.waitForEvent('page', { timeout: 20000 }), row.dblclick()]);
        await wait(1500);
        pads.file = doc.url();
        console.log('uploaded', LONG_FILE);
        await ctx.close();
    }
    fs.writeFileSync(padsFile, JSON.stringify(pads, null, 1));
    return pads;
};

const pool = async (items, n, fn) => {
    const results = [];
    let i = 0;
    const worker = async () => {
        while (i < items.length) {
            const k = i++;
            results[k] = await fn(items[k], k);
        }
    };
    await Promise.all(Array.from({ length: n }, worker));
    return results;
};

(async () => {
    const browser = await chromium.launch();
    let pads = fs.existsSync(padsFile) ? JSON.parse(fs.readFileSync(padsFile, 'utf8')) : {};
    if (arg('setup', false)) { pads = await setup(browser); }
    const jobs = [];
    want.pages.filter((p) => p !== 'none').forEach((page) => want.devices.forEach((dev) => want.langs.forEach((lang) =>
        want.themes.forEach((theme) => jobs.push({ page, dev, lang, theme })))));
    console.log(jobs.length + ' page views, ' + JOBS + ' at a time');
    const results = await pool(jobs, JOBS, async (job, k) => {
        const r = await runPage(browser, job, pads);
        const bad = r.findings.filter((f) => f.level === 'error').length;
        console.log((k + 1) + '/' + jobs.length, job.page, job.dev, job.lang, job.theme, bad ? bad + ' errors' : 'ok');
        return r;
    });

    // Same toolbar button, same words, in every app (per language)
    const wording = {};
    want.langs.forEach((lang) => {
        const byKey = {};
        results.filter((r) => r.lang === lang && r.dev === 'desktop').forEach((r) => {
            Object.keys(r.words).forEach((k) => {
                (byKey[k] = byKey[k] || {})[r.words[k]] = (byKey[k][r.words[k]] || []).concat(r.page);
            });
        });
        Object.keys(byKey).forEach((k) => {
            const variants = Object.keys(byKey[k]);
            if (variants.length > 1) { (wording[lang] = wording[lang] || {})[k] = byKey[k]; }
        });
    });

    const menus = {};
    if (!arg('no-menus', false) && (want.pages.some((p) => APPS.includes(p)) || want.pages.includes('none'))) {
        for (const lang of want.langs) { menus[lang] = await checkMenus(browser, lang, pads); }
    }
    const office = arg('samples', false) ? await checkOffice(browser, path.resolve(String(arg('samples')))) : {};
    const names = {};
    for (const lang of want.langs) { names[lang] = await checkNames(browser, lang); }
    const sameName = [];
    Object.keys(names).forEach((l) => (names[l].dups || []).forEach((d) => sameName.push(l + ': ' + d)));
    const homeRedirect = STATE ? await checkHomeRedirect(browser) : { ok: true, url: 'not checked (no --state)' };
    await browser.close();

    const summary = {};
    results.forEach((r) => r.findings.forEach((f) => {
        const k = f.level + ' ' + f.rule;
        summary[k] = (summary[k] || 0) + 1;
    }));
    const noPdf = [];
    Object.keys(menus).forEach((l) => Object.keys(menus[l]).forEach((a) => {
        if (!menus[l][a].pdf) { noPdf.push(l + ':' + a); }
    }));
    const notSame = Object.keys(office).filter((k) => office[k].same === false);
    const report = { time: new Date().toISOString(), base: BASE, summary, noPdf, notSame, sameName, homeRedirect,
        names, office, wording, menus, results };
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
    console.log(JSON.stringify({ summary, noPdf, sameName, homeRedirect, office, wordingDiffers: wording }, null, 1));
    console.log('report: ' + path.join(OUT, 'report.json'));
    const failed = results.some((r) => r.findings.some((f) => f.level === 'error')) || noPdf.length || notSame.length ||
        sameName.length || !homeRedirect.ok;
    process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
