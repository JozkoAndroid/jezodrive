// SPDX-License-Identifier: AGPL-3.0-or-later
// Renders a slide deck in headless Chromium with the real slide app, so
// Claude can see each slide and how much auto-fit had to shrink it.
// Optional: needs playwright-core and a Chromium (JD_RENDER=off disables it).
'use strict';
/* global document */ // page.evaluate callbacks run in the browser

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

// Documents made in JezoDrive's Office editors (sheet, doc, presentation)
// keep their content in OnlyOffice's own format plus a list of changes that
// only the editor itself can apply. So this opens the document's view link in
// the real editor and uses its own Export (File > Export), which produces a
// .xlsx, .docx or .pptx with every change. The editor needs a lot of memory,
// so it only runs when enough is free.
const OFFICE_TIMEOUT = 120000;
const freeMb = () => {
    try {
        const m = /MemAvailable:\s+(\d+) kB/.exec(require('fs').readFileSync('/proc/meminfo', 'utf8'));
        if (m) { return Math.round(Number(m[1]) / 1024); }
    } catch (e) { /* not Linux */ }
    return Math.round(require('os').freemem() / 1048576);
};
const OFFICE_EXT = { sheet: 'xlsx', doc: 'docx', presentation: 'pptx' };

const exportOffice = (viewUrl, app, opts = {}) => {
    const job = queue.then(async () => {
        const need = Number(opts.officeMinMb || 700);
        const free = freeMb();
        if (!browserPromise && free < need) {
            const err = new Error(`Reading a ${app} made in JezoDrive needs the Office editor, which needs about ${need} MB of free memory; this server has ${free} MB free. ` +
                `Ask the owner to export it (File > Export > .${OFFICE_EXT[app]}) and upload the file to the Claude folder; uploaded Office files can be read.`);
            err.code = 'NO_MEMORY';
            throw err;
        }
        const browser = await getBrowser(opts);
        const ctx = await browser.newContext({
            viewport: { width: 1280, height: 900 }, acceptDownloads: true,
            ignoreHTTPSErrors: Boolean(opts.ignoreHTTPSErrors),
        });
        try {
            const page = await ctx.newPage();
            await page.goto(viewUrl, { timeout: LOAD_TIMEOUT });
            const outer = page.frameLocator('#sbox-iframe');
            await outer.locator('iframe[name="frameEditor"]').first().waitFor({ state: 'attached', timeout: OFFICE_TIMEOUT });
            const exportLink = outer.locator('a.cp-toolbar-icon-export').first();
            await exportLink.waitFor({ state: 'attached', timeout: OFFICE_TIMEOUT });
            // The editor applies the changes after it appears; Export before
            // that would miss them. It is ready when the loading screen is gone.
            await outer.locator('#cp-loading').waitFor({ state: 'hidden', timeout: OFFICE_TIMEOUT }).catch(() => {});
            await page.waitForTimeout(3000);
            const download = page.waitForEvent('download', { timeout: OFFICE_TIMEOUT });
            download.catch(() => {}); // when a step below fails first
            await exportLink.dispatchEvent('click'); // works in every language, menu closed
            await outer.locator('.alertify button.ok').first().click({ timeout: 15000 });
            const d = await download;
            const file = await d.path();
            if (!file) { throw new Error('The Office editor did not produce a file.'); }
            return { buffer: require('fs').readFileSync(file), ext: OFFICE_EXT[app] };
        } finally {
            await ctx.close().catch(() => {});
        }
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

module.exports = { renderDeck, exportOffice, OFFICE_EXT, selfTest, close, available: () => Boolean(loadPlaywright()) };
