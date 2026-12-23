// SPDX-License-Identifier: AGPL-3.0-or-later
// Renders a slide deck in headless Chromium with the real slide app, so
// Claude can see each slide and how much auto-fit had to shrink it, and
// diagrams with draw.io's own viewer (the same drawing engine as the app).
// Optional: needs playwright-core and a Chromium (JD_RENDER=off disables it).
'use strict';
/* global document, mxUtils, GraphViewer */ // page.evaluate callbacks run in the browser
const fs = require('fs');
const path = require('path');

const IDLE_CLOSE = 5 * 60 * 1000;
const LOAD_TIMEOUT = 60000;
const EMBED_WAIT = 8000;
const EMBED_BUDGET = 20000; // for all embeds of one deck
const MAX_IMAGES = 12;

let browserPromise = null;
let idleTimer = null;
let queue = Promise.resolve();

const loadPlaywright = () => {
    for (const name of ['playwright-core', 'playwright']) {
        try { return require(name); } catch (e) { /* try the next one */ }
    }
    return null;
};

// Map the site's names to this machine, so rendering never leaves the server.
const launchArgs = (hostsToLocal) => {
    const args = ['--no-sandbox', '--disable-dev-shm-usage'];
    if (hostsToLocal && hostsToLocal.length) {
        args.push(`--host-resolver-rules=${hostsToLocal.map((h) => `MAP ${h} 127.0.0.1`).join(', ')}`);
    }
    return args;
};

const getBrowser = (opts) => {
    if (!browserPromise) {
        const pw = loadPlaywright();
        if (!pw) { return Promise.reject(new Error('Slide previews are not installed on this server (playwright-core is missing).')); }
        browserPromise = pw.chromium.launch({
            executablePath: opts.chromiumPath || undefined,
            args: launchArgs(opts.hostsToLocal),
            // server.js handles the signals (Playwright's own handlers keep
            // the process alive after SIGTERM).
            handleSIGTERM: false, handleSIGINT: false, handleSIGHUP: false,
        }).then((browser) => {
            // A crashed or killed Chromium is started again next time.
            browser.on('disconnected', () => {
                if (browserPromise && browserPromise.browser === browser) { browserPromise = null; }
            });
            if (browserPromise) { browserPromise.browser = browser; }
            return browser;
        }).catch((e) => {
            browserPromise = null;
            throw new Error(`Slide previews are not available on this server (Chromium did not start: ${String(e.message).split('\n')[0]}).`);
        });
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
        const p = browserPromise;
        browserPromise = null;
        if (p) { p.then((b) => b.close()).catch(() => {}); }
    }, IDLE_CLOSE);
    idleTimer.unref();
    return browserPromise;
};

const run = async (viewUrl, which, images, opts) => {
    const browser = await getBrowser(opts);
    const ctx = await browser.newContext({
        viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5,
        ignoreHTTPSErrors: Boolean(opts.ignoreHTTPSErrors),
    });
    const errors = [];
    const note = (text) => {
        const line = String(text).split('\n')[0].slice(0, 200);
        if (errors.length < 10 && !errors.includes(line)) { errors.push(line); }
    };
    try {
        const page = await ctx.newPage();
        // Uncaught errors, from the embeds' code too (Playwright reports
        // those of every frame here).
        page.on('pageerror', (e) => note(e.message));
        await page.goto(viewUrl, { timeout: LOAD_TIMEOUT });
        const outer = page.frameLocator('#sbox-iframe');
        const frames = outer.locator('#cp-app-slide-modal-content .cp-app-slide-frame');
        await frames.first().waitFor({ state: 'attached', timeout: LOAD_TIMEOUT });
        const inner = page.frames().find((f) => /\/slide\/inner\.html/.test(f.url()));
        if (!inner) { throw new Error('The slide app did not load.'); }
        await page.waitForTimeout(1200);

        const count = await frames.count();
        const want = new Set((which && which.length ? which : Array.from({ length: count }, (_, i) => i + 1))
            .filter((n) => n >= 1 && n <= count).slice(0, MAX_IMAGES));
        const embedsIn = (n) => inner.evaluate((i) => document
            .querySelectorAll('#cp-app-slide-modal-content .cp-app-slide-frame')[i]
            .querySelectorAll('iframe.cp-jd-embed').length, n);
        const deadline = Date.now() + EMBED_BUDGET;
        const slides = [];
        for (let i = 0; i < count; i++) {
            const frame = frames.nth(i);
            const shoot = images && want.has(i + 1);
            const hasEmbeds = (await embedsIn(i)) > 0;
            if (shoot || hasEmbeds) {
                // Embeds load lazily: bring the slide on screen, then wait
                // for its embeds to report that their code has loaded.
                await frame.scrollIntoViewIfNeeded();
                if (hasEmbeds) {
                    const wait = Math.min(EMBED_WAIT, Math.max(0, deadline - Date.now()));
                    await inner.waitForFunction((n) => {
                        const el = document.querySelectorAll('#cp-app-slide-modal-content .cp-app-slide-frame')[n];
                        return Array.from(el.querySelectorAll('iframe.cp-jd-embed')).every((f) => f._jdDone);
                    }, i, { timeout: wait || 1 }).catch(() => {});
                    await page.waitForTimeout(600); // let charts finish animating
                }
            }
            const info = await inner.evaluate((n) => {
                const el = document.querySelectorAll('#cp-app-slide-modal-content .cp-app-slide-frame')[n];
                const embeds = Array.from(el.querySelectorAll('iframe.cp-jd-embed'));
                return {
                    fit: el.style.fontSize ? Math.round(parseFloat(el.style.fontSize)) : 100,
                    overflow: el.classList.contains('cp-app-slide-overflow'),
                    embeds: embeds.length,
                    embedsDone: embeds.filter((f) => f._jdDone).length,
                    layout: (Array.from(el.classList).find((c) => /^cp-jd-layout-/.test(c)) || '').replace('cp-jd-layout-', ''),
                };
            }, i);
            if (shoot) {
                info.image = (await frame.screenshot({ type: 'jpeg', quality: 70 })).toString('base64');
            }
            slides.push(Object.assign({ n: i + 1 }, info));
        }
        const theme = await inner.evaluate(() => require('/slide/slide.js').theme || 'default').catch(() => '');
        return { slides, errors, theme };
    } finally {
        await ctx.close().catch(() => {});
    }
};

// viewUrl: the deck's view link. which: 1-based slide numbers to picture
// (others are only measured). Returns { slides: [...], errors: [...] }.
const renderDeck = (viewUrl, { which, images = true, ...opts } = {}) => {
    const job = queue.then(() => run(viewUrl, which, images, opts));
    queue = job.catch(() => {});
    return job;
};

// draw.io's viewer from the installed Diagram app. The page it runs in may
// load nothing from the network (it would try MathJax from diagrams.net).
const VIEWER = path.join(require('./cryptpad').ROOT, 'www', 'components', 'drawio', 'src', 'main', 'webapp', 'js', 'viewer-static.min.js');
const MAX_PAGES = 6;
const MAX_WIDTH = 1600;

// MemAvailable in MB (Linux), or Infinity elsewhere.
const freeMb = () => {
    try { return Number(/^MemAvailable:\s+(\d+)/m.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024; } catch (e) { return Infinity; }
};
const SMALL_SERVER_FREE_MB = 350;

const runDiagram = async (xml, pages, opts) => {
    if (!fs.existsSync(VIEWER)) { throw new Error('Diagram pictures need draw.io, which is not installed on this server.'); }
    // On a 1 GB server Chromium only starts when it will not push the site into swap.
    if (opts.small && !browserPromise && freeMb() < SMALL_SERVER_FREE_MB) {
        throw new Error('The server is short on memory right now, so no picture. The quick check above still applies.');
    }
    const browser = await getBrowser(opts);
    const ctx = await browser.newContext({ viewport: { width: MAX_WIDTH + 40, height: 1200 } });
    const errors = [];
    try {
        const page = await ctx.newPage();
        await page.route('**/*', (r) => (r.request().url().startsWith('data:') ? r.continue() : r.abort()));
        page.on('pageerror', (e) => errors.push(String(e.message).split('\n')[0].slice(0, 200)));
        await page.setContent('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff"></body></html>');
        await page.addScriptTag({ path: VIEWER });
        const images = [];
        for (let i = 0; i < Math.min(pages, MAX_PAGES); i++) {
            const size = await page.evaluate(({ x, n, max }) => {
                const draw = (zoom) => {
                    document.body.innerHTML = '<div id="g"></div>';
                    const el = document.getElementById('g');
                    const cfg = { highlight: 'none', nav: false, toolbar: null, border: 16, page: n, resize: true };
                    if (zoom) { cfg.zoom = zoom; }
                    new GraphViewer(el, mxUtils.parseXml(x).documentElement, cfg);
                    const b = el.getBoundingClientRect();
                    return { w: Math.ceil(b.width), h: Math.ceil(b.height) };
                };
                const first = draw();
                return first.w > max ? draw(Math.max(0.35, max / first.w)) : first;
            }, { x: xml, n: i, max: MAX_WIDTH });
            if (!size.w || !size.h) { continue; }
            await page.setViewportSize({ width: Math.min(size.w + 20, 4000), height: Math.min(size.h + 20, 4000) });
            images.push((await page.locator('#g').screenshot({ type: 'jpeg', quality: 80 })).toString('base64'));
        }
        return { images, errors };
    } finally {
        await ctx.close().catch(() => {});
    }
};

// xml: the diagram as draw.io XML; pages: how many pages it has.
const renderDiagram = (xml, pages, opts = {}) => {
    const job = queue.then(() => runDiagram(xml, pages, opts))
        .finally(() => { // small server: give the memory back at once
            const b = opts.small ? browserPromise : null;
            browserPromise = opts.small ? null : browserPromise;
            return b ? b.then((x) => x.close()).catch(() => {}) : undefined;
        });
    queue = job.catch(() => {});
    return job;
};

// Starts Chromium (as the service runs it) and loads url. For the deploy check.
const selfTest = (url, opts = {}) => {
    const job = queue.then(async () => {
        const browser = await getBrowser(opts);
        const ctx = await browser.newContext({ ignoreHTTPSErrors: Boolean(opts.ignoreHTTPSErrors) });
        try {
            const page = await ctx.newPage();
            const res = await page.goto(url, { timeout: LOAD_TIMEOUT });
            if (!res || res.status() >= 400) { throw new Error(`The site answered ${res ? res.status() : 'nothing'} to Chromium.`); }
            return { chromium: browser.version(), status: res.status() };
        } finally {
            await ctx.close().catch(() => {});
        }
    });
    queue = job.catch(() => {});
    return job;
};

const close = () => {
    const p = browserPromise;
    browserPromise = null;
    if (p) { return p.then((b) => b.close()).catch(() => {}); }
    return Promise.resolve();
};

module.exports = { renderDeck, renderDiagram, selfTest, close, available: () => Boolean(loadPlaywright()) };
