// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Renders the PNG and ICO tab icons from customize/logo/favicon-tab*.svg
// (made by scripts/jezodrive-logo.py) into the file names CryptPad uses.
//
//   node scripts/jezodrive-favicons.js
//
// Needs Playwright with Chromium (npm i -g playwright && npx playwright install chromium).
// PNG/ICO cannot follow dark mode: they use the light-mode ink colour.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const logo = (f) => path.join(root, 'customize/logo', f);
const APPS = ['', 'code', 'diagram', 'doc', 'form', 'kanban', 'pad', 'poll',
    'presentation', 'sheet', 'slide', 'teams', 'whiteboard'];
const ICO_SIZES = [16, 24, 32, 48, 64, 72, 96, 128, 256];

// ICO with PNG-compressed entries (supported by every current browser and OS)
const ico = (pngs) => {
    const head = Buffer.alloc(6 + 16 * pngs.length);
    head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
    let offset = head.length;
    pngs.forEach(({ size, data }, i) => {
        const e = 6 + 16 * i;
        head.writeUInt8(size >= 256 ? 0 : size, e);
        head.writeUInt8(size >= 256 ? 0 : size, e + 1);
        head.writeUInt16LE(1, e + 4);            // colour planes
        head.writeUInt16LE(32, e + 6);           // bits per pixel
        head.writeUInt32LE(data.length, e + 8);
        head.writeUInt32LE(offset, e + 12);
        offset += data.length;
    });
    return Buffer.concat([head, ...pngs.map(p => p.data)]);
};

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ colorScheme: 'light', deviceScaleFactor: 1,
        viewport: { width: 600, height: 600 } });
    // An <img> renders the SVG as an image, at its real pixel size, so the
    // icon's own media queries (16 px drawing below 24 px) apply.
    const render = async (file, size, bg) => {
        const src = 'data:image/svg+xml;base64,' + fs.readFileSync(logo(file)).toString('base64');
        const pad = bg ? Math.round(size * 0.12) : 0;
        await page.setContent(`<body style="margin:0;background:${bg || 'transparent'}">` +
            `<img src="${src}" style="display:block;width:${size - 2 * pad}px;height:${size - 2 * pad}px;margin:${pad}px"></body>`);
        await page.evaluate(() => document.images[0].decode());
        return page.screenshot({ omitBackground: !bg, clip: { x: 0, y: 0, width: size, height: size } });
    };
    const out = {};
    for (const [kind, file] of [['main', 'favicon-tab.svg'], ['alt', 'favicon-tab-alert.svg']]) {
        const png = await render(file, 512);
        const frames = [];
        for (const size of ICO_SIZES) { frames.push({ size, data: await render(file, size) }); }
        const icoData = ico(frames);
        out[kind] = { png, ico: icoData };
        for (const app of APPS) {
            const name = `${kind}-favicon${app ? '-' + app : ''}`;
            fs.writeFileSync(path.join(root, 'customize/favicon', name + '.png'), png);
            fs.writeFileSync(path.join(root, 'customize/favicon', name + '.ico'), icoData);
        }
    }
    fs.writeFileSync(path.join(root, 'customize/favicon.ico'), out.main.ico);
    fs.writeFileSync(path.join(root, 'customize/main-favicon.png'), out.main.png);
    // iPhone/iPad home screen: opaque square (iOS rounds the corners itself)
    fs.writeFileSync(logo('apple-touch-icon.png'), await render('favicon-tab.svg', 180, '#fbfaf5'));
    await browser.close();
    console.log('wrote customize/favicon/*, customize/favicon.ico, customize/main-favicon.png, customize/logo/apple-touch-icon.png');
})();
