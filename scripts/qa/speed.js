/*
 * JezoDrive: how long a first and a repeat visit take on the live site, with
 * a real browser and a direct connection (HTTP/2). Read-only, no account.
 * Run by .github/workflows/speed.yml:  node scripts/qa/speed.js [base]
 */
'use strict';
const { chromium } = require('playwright-core');
const base = process.argv[2] || 'https://jezodrive.duckdns.org';
const ready = () => {
    const L = document.querySelector('#cp-loading');
    if (/inner\.html/.test(location.pathname)) {
        return Boolean((L && (getComputedStyle(L).display === 'none' || L.classList.contains('cp-loading-hidden'))) || [...document.querySelectorAll('.btn')].some((x) => x.offsetParent));
    }
    return /^\/(login\/)?$/.test(location.pathname) && Boolean(document.querySelector('main a, form button')) && !document.querySelector('#placeholder');
};
(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    for (const [name, off] of [['all files at once', false], ['one after another', true]]) {
        for (const path of ['/', '/login/', '/slide/', '/sheet/']) {
            const ctx = await browser.newContext();
            const keep = await ctx.newPage();
            const out = [];
            for (const kind of ['first', 'repeat']) {
                const page = await ctx.newPage();
                const cdp = await ctx.newCDPSession(page);
                await cdp.send('Network.enable');
                if (off) { await cdp.send('Network.setBlockedURLs', { urls: ['*/customize/preload/*'] }); }
                let n = 0, bytes = 0, proto = '';
                cdp.on('Network.responseReceived', (e) => { proto = e.response.protocol || proto; });
                cdp.on('Network.loadingFinished', (e) => { if (e.encodedDataLength > 300) { n++; bytes += e.encodedDataLength; } });
                const t = Date.now();
                await page.goto(base + path, { waitUntil: 'commit', timeout: 60000 });
                let ms = 0;
                while (!ms && Date.now() - t < 40000) {
                    await page.waitForTimeout(40);
                    for (const f of page.frames()) { if (await f.evaluate(ready).catch(() => false)) { ms = Date.now() - t; break; } }
                }
                out.push(`${kind} ${ms ? (ms / 1000).toFixed(1) + ' s' : 'not ready'} (${n} files, ${(bytes / 1e6).toFixed(2)} MB, ${proto})`);
                await page.close();
            }
            console.log(`${name.padEnd(18)} ${path.padEnd(8)} ${out.join('; ')}`);
            await keep.close();
            await ctx.close();
        }
    }
    await browser.close();
})().catch((e) => { console.error(e.message.split('\n')[0]); process.exit(1); });
