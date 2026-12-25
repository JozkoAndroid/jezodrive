// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive copy of customize.dist/pre-loading.js (see UPSTREAM.md):
// our logo in the placeholder footer, Studio colours (studio-colors*.less),
// our tab icon. The SVG between the
// jd-wordmark markers is written by scripts/jezodrive-logo.py.
(function () {

// Signed-in people never see the home page: their drive is their home. Done
// here, before anything is drawn (Block_hash is what LocalStore.isLoggedIn reads).
try {
    if (window.top === window && /^\/(index\.html)?$/.test(window.location.pathname) &&
        typeof localStorage.Block_hash === 'string') {
        window.location.replace('/drive/');
        return;
    }
} catch (e) {}

// First visit (or first after an update): ask for everything this page needs
// at once. RequireJS finds the files one after another, about 15 rounds to
// the server. The lists are written by scripts/qa/preload-lists.js; with a
// wrong or missing list the page loads as before.
(function () {
    try {
        if (window.top !== window || !window.fetch || !window.Promise) { return; }
        var app = window.location.pathname.replace(/index\.html$/, '').replace(/^\/|\/$/g, '') || 'home';
        if (!/^[a-z]+$/.test(app)) { return; }
        var key = 'jd_files|' + app;
        var had = localStorage[key];
        var list = function (ver) {
            return window.fetch('/customize/preload/' + app + '.json' + (ver ? '?' + ver : '')).then(function (r) { return r.ok ? r.json() : null; });
        };
        var early = had ? null : list();
        if (early) { early.catch(function () {}); }
        window.fetch('/api/config').then(function (r) { return r.text(); }).then(function (text) {
            var ver = (/"urlArgs":\s*"(ver=[\w.-]+)"/.exec(text) || [])[1];
            var sandbox = (/"httpSafeOrigin":\s*"(https?:[^"]+)"/.exec(text) || [])[1];
            if (!ver || had === ver) { return; }
            return (early || list(ver)).then(function (files) {
                if (!files) { return; }
                // The styles are stored for light and dark: the one in use
                var dark = localStorage['CRYPTPAD_STORE|colortheme'] || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
                if (dark === 'dark') { files = JSON.parse(JSON.stringify(files).split('/jd-css/light/').join('/jd-css/dark/')); }
                var get = function (origin, opt) {
                    return function (f) { return window.fetch(origin + f + (f.indexOf('?') === -1 ? '?' + ver : ''), opt).then(function (r) { return r.blob(); }).catch(function () {}); };
                };
                return Promise.all(files.o.map(get('', {})).concat(sandbox ? files.i.map(get(sandbox, { mode: 'no-cors', credentials: 'include' })) : [])).then(function () {
                    localStorage[key] = ver;
                });
            });
        }).catch(function () {});
        // The browser threw its copies away: ask for all of them again next time
        window.addEventListener('load', function () {
            setTimeout(function () {
                var n = window.performance.getEntriesByType('resource').filter(function (e) { return e.initiatorType === 'script' && /\?ver=\d+\.\d+\.\d+-/.test(e.name) && e.transferSize > 400; }).length;
                if (had && n > 20) { delete localStorage[key]; }
            }, 8000);
        });
    } catch (e) {}
})();

// Language or colour theme changed in another tab or app window: show it
// here too (the page that made the change reloads itself).
try {
    if (window.top === window) {
        window.addEventListener('storage', function (e) {
            if (e.key !== 'CRYPTPAD_LANG' && e.key !== 'CRYPTPAD_STORE|colortheme') { return; }
            if (e.oldValue === e.newValue) { return; }
            window.location.reload();
        });
    }
} catch (e) {}

// Pages whose HTML scripts/build.js does not rewrite still say CryptPad.
if (/CryptPad/.test(document.title)) { document.title = 'JezoDrive'; }

// The placeholder speaks the page's language: the saved choice or the
// browser's on the main page; inside the app frame the main page passes it in
// the frame's hash. Same words as Messages.loading / loading_encrypted.
var jdLang = (function () {
    var l;
    try { l = JSON.parse(decodeURIComponent(window.location.hash.substring(1))).lang; } catch (e) {}
    try { l = l || localStorage.CRYPTPAD_LANG; } catch (e) {}
    return String(l || navigator.language || 'en').slice(0, 2).toLowerCase();
})();
var jdWords = {
    de: ['Laden...', 'Ende-zu-Ende-verschlüsselt'],
    sk: ['Načítavanie...', 'End-to-end šifrované']
}[jdLang] || ['Loading...', 'End-to-end encrypted'];

var elem = document.createElement('div');
elem.setAttribute('id', 'placeholder');
elem.innerHTML = `
<div></div>
<div class="placeholder-message-container">
    <p>${jdWords[0]}</p>
</div>
<div id="placeholder-loading-footer">
    <div class="placeholder-logo-container">
        <style>#placeholder{background-color:#fbfaf5;color:#5e5b50}
        html #placeholder.dark-theme{background-color:#12100c}#placeholder.dark-theme{color:#a7a59a}
        #placeholder .placeholder-logo{display:block;height:56px;width:auto}
        @media (max-width:500px){#placeholder .placeholder-logo{height:36px}}</style>
        <!--jd-wordmark--><svg class="placeholder-logo" role="img" aria-label="JezoDrive" xmlns="http://www.w3.org/2000/svg" viewBox="-73.93 -73.1 783.41 154.1" fill="currentColor"><g fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"><path d="M24.88 4L75.12 4A4 4 0 0 1 78.49 5.84L95.61 32.55A2.5 2.5 0 0 1 96 33.9L96 68.5A7.5 7.5 0 0 1 88.5 76L11.5 76A7.5 7.5 0 0 1 4 68.5L4 33.9A2.5 2.5 0 0 1 4.39 32.55L21.51 5.84A4 4 0 0 1 24.88 4Z"/><path d="M4 39H96"/></g><circle cx="21.5" cy="59" r="4.6"/><circle cx="40" cy="59" r="4.6"/><path fill-rule="evenodd" d="M58.5 -58.15L58.35 -59.38L57.96 -60.55L57.35 -61.63L56.54 -62.56L55.57 -63.32L54.47 -63.88L53.28 -64.21L52.05 -64.3L50.82 -64.15L49.65 -63.76L48.57 -63.15L47.64 -62.34L46.88 -61.37L46.32 -60.27L45.99 -59.08L45.9 -57.85L46.05 -56.62L46.44 -55.45L47.05 -54.37L47.86 -53.44L48.83 -52.68L49.93 -52.12L51.12 -51.79L52.35 -51.7L53.58 -51.85L54.75 -52.24L55.83 -52.85L56.76 -53.66L57.52 -54.63L58.08 -55.73L58.41 -56.92ZM45.99 -3L49.3 -10.14L55.58 -24.29L59.55 -32.95L61.59 -37.18L63.64 -41.23L65.68 -45.03L67.7 -48.5L69.62 -50.67L71.62 -52.74L73.68 -54.7L75.79 -56.55L77.94 -58.26L80.11 -59.83L82.28 -61.24L84.45 -62.48L84.89 -62.85L85.22 -63.32L85.42 -63.86L85.47 -64.43L85.38 -64.99L85.13 -65.51L84.77 -65.96L84.3 -66.29L83.76 -66.49L83.19 -66.54L82.62 -66.44L82.1 -66.2L76.91 -62.82L64.47 -54.32L57.98 -50.07L56.89 -49.57L55.19 -49.08L54.03 -48.92L52.33 -48.92L51.24 -49.07L50.21 -49.34L48.83 -49.94L48.05 -50.47L47.4 -51.1L47.05 -51.54L46.43 -52.55L45.91 -53.73L45.47 -55.06L45.12 -56.53L44.73 -58.95L44.54 -60.68L44.37 -63.41L44.29 -66.25L44.3 -70.1L44.23 -70.62L44.03 -71.1L43.71 -71.51L43.3 -71.83L42.82 -72.03L42.3 -72.1L41.78 -72.03L41.3 -71.83L40.89 -71.51L40.57 -71.1L40.37 -70.62L39.69 -64.99L37.79 -52.92L37.26 -48.81L36.97 -45.94L36.66 -41.45L36.58 -37.97L36.69 -34.17L37 -30.45L37.22 -28.63L37.78 -25.07L38.89 -19.97L40.24 -15.2L41.78 -10.82L43.44 -6.88L45.37 -3Z"/><path d="M-3 31C-4.38 21.93 -9.06 7.81 -18.92 -4.15C-26.93 -13.76 -35.21 -19.97 -40.43 -25.67A2 2 0 0 0 -43.58 -23.21C-38.76 -17.2 -34.07 -10.72 -34.32 -6.33C-34.47 -2.79 -38.89 1.3 -43.86 1.12C-51.08 1.94 -61.08 2.14 -70.96 3.13A2.2 2.2 0 0 0 -70.52 7.51C-64.1 6.4 -56.29 6.65 -48.72 8.22C-34.35 13.61 -13.1 26.2 -3 31Z"/><circle cx="-42.35" cy="-8.81" r="6.3"/><path d="M101.2 26.6C103.98 17.85 110.81 4.65 122.42 -5.63C131.83 -13.86 140.99 -18.71 147.03 -23.52A2 2 0 0 1 149.76 -20.6C144.06 -15.42 138.41 -9.74 137.98 -5.37C137.57 -1.85 141.3 2.88 146.23 3.48C153.24 5.42 163.08 7.18 172.69 9.71A2.2 2.2 0 0 1 171.57 13.97C165.39 11.86 157.64 10.88 149.92 11.25C134.88 14.33 111.92 23.44 101.2 26.6Z"/><circle cx="146.3" cy="-6.57" r="6.3"/><path transform="translate(201.33 80)" d="M3.15 0.73 0.97 -17.09Q2.42 -16.73 3.82 -16.61Q5.21 -16.48 5.45 -16.48Q9.09 -16.48 11.21 -17.82Q13.33 -19.15 14.18 -22.06Q15.03 -24.97 15.03 -29.58V-80H34.67V-29.45Q34.67 -19.27 31.76 -12.48Q28.85 -5.7 23.03 -2.3Q17.21 1.09 8.48 1.09Q6.67 1.09 5.58 0.97Q4.48 0.85 3.15 0.73ZM73.7 1.7Q64.61 1.7 58.48 -0.91Q52.36 -3.52 48.61 -8.06Q44.85 -12.61 43.21 -18.42Q41.58 -24.24 41.58 -30.67Q41.58 -37.58 43.33 -43.88Q45.09 -50.18 48.79 -55.09Q52.48 -60 58.36 -62.85Q64.24 -65.7 72.48 -65.7Q80.73 -65.7 86.61 -62.85Q92.48 -60 96 -54.91Q99.52 -49.82 100.55 -43.15Q101.58 -36.48 100.24 -28.73L53.82 -28V-38.67L85.21 -39.27L82.67 -33.09Q83.39 -38.67 82.48 -42.48Q81.58 -46.3 79.15 -48.3Q76.73 -50.3 72.48 -50.3Q68 -50.3 65.33 -48Q62.67 -45.7 61.58 -41.52Q60.48 -37.33 60.48 -31.64Q60.48 -21.82 63.76 -17.33Q67.03 -12.85 73.82 -12.85Q76.73 -12.85 78.67 -13.58Q80.61 -14.3 81.82 -15.7Q83.03 -17.09 83.52 -19.09Q84 -21.09 83.88 -23.64L101.82 -22.67Q102.18 -18.67 101.03 -14.42Q99.88 -10.18 96.73 -6.55Q93.58 -2.91 87.94 -0.61Q82.3 1.7 73.7 1.7ZM106.18 0V-16.48L136.61 -47.52V-48.24H106.79V-64H159.52V-47.39L129.09 -16.24V-15.76H159.88V0ZM194.55 1.7Q185.33 1.7 178.18 -2Q171.03 -5.7 167.03 -13.15Q163.03 -20.61 163.03 -31.88Q163.03 -43.64 167.21 -51.09Q171.39 -58.55 178.61 -62.12Q185.82 -65.7 194.91 -65.7Q204.36 -65.7 211.45 -62Q218.55 -58.3 222.48 -50.85Q226.42 -43.39 226.42 -32Q226.42 -20.24 222.24 -12.79Q218.06 -5.33 210.85 -1.82Q203.64 1.7 194.55 1.7ZM195.03 -12.73Q198.79 -12.73 201.33 -14.85Q203.88 -16.97 205.21 -21.09Q206.55 -25.21 206.55 -30.91Q206.55 -37.21 205.09 -41.52Q203.64 -45.82 200.91 -48.12Q198.18 -50.42 194.3 -50.42Q190.67 -50.42 188.12 -48.3Q185.58 -46.18 184.24 -42.06Q182.91 -37.94 182.91 -32.12Q182.91 -22.91 186.12 -17.82Q189.33 -12.73 195.03 -12.73ZM242.91 0V-16.36H263.64Q268.24 -16.36 272.18 -18.3Q276.12 -20.24 278.55 -25.27Q280.97 -30.3 280.97 -39.76Q280.97 -46.55 279.64 -51.15Q278.3 -55.76 275.82 -58.48Q273.33 -61.21 269.76 -62.42Q266.18 -63.64 261.58 -63.64H242.91V-80H260.73Q274.91 -80 283.88 -75.27Q292.85 -70.55 297.09 -61.76Q301.33 -52.97 301.33 -40.73Q301.33 -31.27 299.21 -24.36Q297.09 -17.45 293.33 -12.73Q289.58 -8 284.85 -5.21Q280.12 -2.42 274.79 -1.21Q269.45 0 264.24 0ZM233.94 0V-80H253.58V0ZM308.97 0V-34.79V-64H325.94V-38.55H326.91Q327.64 -48.73 329.76 -54.61Q331.88 -60.48 335.09 -62.97Q338.3 -65.45 342.3 -65.45Q344.48 -65.45 346.85 -64.85Q349.21 -64.24 351.52 -62.91L350.55 -41.09Q347.88 -42.67 345.33 -43.45Q342.79 -44.24 340.48 -44.24Q336.61 -44.24 333.94 -42.06Q331.27 -39.88 329.88 -35.64Q328.48 -31.39 328.48 -25.33V0ZM357.45 0V-64H377.09V0ZM367.15 -68.61Q361.58 -68.61 358.61 -70.97Q355.64 -73.33 355.64 -77.82Q355.64 -82.42 358.61 -84.79Q361.58 -87.15 367.15 -87.15Q372.85 -87.15 375.82 -84.73Q378.79 -82.3 378.79 -77.82Q378.79 -73.45 375.82 -71.03Q372.85 -68.61 367.15 -68.61ZM401.09 0 381.82 -64H402.67L413.7 -16.24H414.18L425.7 -64H445.33L426.06 0ZM476.85 1.7Q467.76 1.7 461.64 -0.91Q455.52 -3.52 451.76 -8.06Q448 -12.61 446.36 -18.42Q444.73 -24.24 444.73 -30.67Q444.73 -37.58 446.48 -43.88Q448.24 -50.18 451.94 -55.09Q455.64 -60 461.52 -62.85Q467.39 -65.7 475.64 -65.7Q483.88 -65.7 489.76 -62.85Q495.64 -60 499.15 -54.91Q502.67 -49.82 503.7 -43.15Q504.73 -36.48 503.39 -28.73L456.97 -28V-38.67L488.36 -39.27L485.82 -33.09Q486.55 -38.67 485.64 -42.48Q484.73 -46.3 482.3 -48.3Q479.88 -50.3 475.64 -50.3Q471.15 -50.3 468.48 -48Q465.82 -45.7 464.73 -41.52Q463.64 -37.33 463.64 -31.64Q463.64 -21.82 466.91 -17.33Q470.18 -12.85 476.97 -12.85Q479.88 -12.85 481.82 -13.58Q483.76 -14.3 484.97 -15.7Q486.18 -17.09 486.67 -19.09Q487.15 -21.09 487.03 -23.64L504.97 -22.67Q505.33 -18.67 504.18 -14.42Q503.03 -10.18 499.88 -6.55Q496.73 -2.91 491.09 -0.61Q485.45 1.7 476.85 1.7Z"/></svg><!--/jd-wordmark-->
    </div>
    <div id="placeholder-loading-status">
        <i data-lucide="lock" aria-hidden="true"></i>
        <span>${jdWords[1]}</span>
    </div>
</div>
`;

var key = 'CRYPTPAD_STORE|colortheme'; // handle outer
if (localStorage[key] && localStorage[key] === 'dark') {
    elem.classList.add('dark-theme');
}
if (!localStorage[key] && localStorage[key+'_default'] && localStorage[key+'_default'] === 'dark') {
    elem.classList.add('dark-theme');
}

// The Android app colours its status and navigation bars from this tag.
(function () {
    if (window.top !== window || document.querySelector('meta[name="theme-color"]')) { return; }
    var meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = elem.classList.contains('dark-theme') ? '#12100c' : '#fbfaf5';
    document.head.appendChild(meta);
})();

var req;
try {
    req = JSON.parse(decodeURIComponent(window.location.hash.substring(1)));
    if ((req.theme || req.themeOS) === 'dark') { // handle inner
        elem.classList.add('dark-theme');
    }
} catch (e) {}

// Tab icon: an SVG that follows the browser's light/dark setting, plus the
// iPhone home-screen icon. CryptPad's PNG link stays for desktop
// notifications (src/common/notify.js) but no longer counts as a tab icon;
// the ICO stays as the fallback for browsers without SVG icons. Pages whose
// HTML has no icon links (drive, settings, admin, ...) get them from
// notify.js later: they are tidied the same way, and the SVG stays the last
// icon link, or Chrome shows the black PNG, invisible on a dark tab bar.
var setIcons = function () {
    if (window.top !== window) { return; }
    var head = document.head;
    var svg = document.createElement('link');
    svg.setAttribute('rel', 'icon');
    svg.setAttribute('type', 'image/svg+xml');
    svg.setAttribute('id', 'jd-favicon-svg');
    var tidy = function () {
        var png = document.getElementById('favicon');
        var ico = document.getElementById('favicon-ico');
        if (ico && ico.getAttribute('sizes') !== '32x32') { ico.setAttribute('sizes', '32x32'); }
        if (png && png.getAttribute('rel') !== 'jd-notification-icon') { png.setAttribute('rel', 'jd-notification-icon'); }
        // notify.js blinks the PNG link between main-favicon and alt-favicon
        var alert = png && /alt-favicon/.test(png.getAttribute('href') || '');
        var href = '/customize/logo/favicon-tab' + (alert ? '-alert' : '') + '.svg';
        if (svg.getAttribute('href') !== href) { svg.setAttribute('href', href); }
        var icons = head.querySelectorAll('link[rel~="icon"]');
        if (icons[icons.length - 1] !== svg) { head.appendChild(svg); }
    };
    tidy();
    if (window.MutationObserver) {
        new MutationObserver(tidy).observe(head, { childList: true, subtree: true,
            attributes: true, attributeFilter: ['href', 'rel'] });
    }
    var touch = document.createElement('link');
    touch.setAttribute('rel', 'apple-touch-icon');
    touch.setAttribute('href', '/customize/logo/apple-touch-icon.png');
    head.appendChild(touch);
};

document.addEventListener('DOMContentLoaded', function() {
    try { setIcons(); } catch (e) { console.error(e); }
    document.body.appendChild(elem);
    window.CP_preloadingTime = +new Date();

    // soft transition between inner and outer placeholders
    if (req && req.time && (+new Date() - req.time > 2000)) {
        try {
            var logo = document.querySelector('.placeholder-logo-container');
            var message = document.querySelector('.placeholder-message-container');
            logo.style.opacity = 100;
            message.style.opacity = 100;
            logo.style.animation = 'none';
            message.style.animation = 'none';
        } catch (err) {}
    }

    // fallback if CSS animations not available
    setTimeout(() => {
        try {
            document.querySelector('.placeholder-logo-container').style.opacity = 100;
            document.querySelector('.placeholder-message-container').style.opacity = 100;
        } catch (e) {}
    }, 3000);
});
}());
