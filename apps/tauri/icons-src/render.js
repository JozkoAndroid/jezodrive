// Renders the JezoDrive app icons from customize/logo/icon-filled.svg.
// Usage: NODE_PATH=$(npm root -g) node render.js <repo root> <output dir>, then npx tauri icon icons-src/manifest.json
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const repo = process.argv[2];
const out = process.argv[3];
const svg = fs.readFileSync(path.join(repo, 'customize/logo/icon-filled.svg'), 'utf8');
const INK = '#1b1810', YELLOW = '#f9df5c';
// viewBox -73.93 -73.1 249.26 154.1  (aspect 1.6175)
function page(opts) {
  const { size, bg, radius, logoWidth, color } = opts;
  const s = svg.replace('<svg ', `<svg style="color:${color};width:${logoWidth}px;height:auto;display:block" `);
  return `<!doctype html><html><body style="margin:0;background:transparent">
  <div id="c" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${bg};border-radius:${radius}px">${s}</div></body></html>`;
}
(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  const jobs = [
    // Desktop and default icon: ink logo on a yellow rounded square.
    ['app-icon.png', { size: 1024, bg: YELLOW, radius: 224, logoWidth: 760, color: INK }],
    // Android adaptive foreground: 108dp canvas, keep the logo inside the 66dp safe circle.
    // Wide logo (aspect 1.6175): width = 2 * r * cos(atan(1/1.6175)) = 1.70 r. r = 33/108 * 1024 = 313 -> width 532.
    ['android-fg.png', { size: 1024, bg: 'transparent', radius: 0, logoWidth: 532, color: INK }],
    ['android-mono.png', { size: 1024, bg: 'transparent', radius: 0, logoWidth: 532, color: '#000000' }],
    ['android-bg.png', { size: 1024, bg: YELLOW, radius: 0, logoWidth: 0, color: YELLOW }],
  ];
  for (const [name, o] of jobs) {
    await p.setContent(page(o));
    const el = await p.$('#c');
    await el.screenshot({ path: path.join(out, name), omitBackground: true });
    console.log('wrote', name);
  }
  await browser.close();
})();
