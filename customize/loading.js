// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive copy of customize.dist/loading.js (see UPSTREAM.md): our logo
// in the footer. The SVG between the jd-wordmark markers is written by
// scripts/jezodrive-logo.py.

// bg #e7e7e7
// blue #0087FF
// text #3F4141
define([
    '/customize/messages.js',
    '/customize/lucide.js',
    'less!/customize/src/less2/include/loading.less'
], function (Messages, Lucide) {
    var elem = document.createElement('div');
    elem.setAttribute('id', 'cp-loading');

    elem.innerHTML = `
<div></div>
<div class="cp-loading-container">
    <div class="cp-loading-progress" aria-hidden="true" role="presentation">
        <div class="cp-loading-progress-list"></div>
        <div class="cp-loading-progress-container"></div>
    </div>
    <div id="cp-loading-spinner-message"></div>
    <div class="cp-loading-spinner-container">
        <div class="cp-spinner-main"></div>
    </div>
    <p id="cp-loading-message"></p>
</div>
<div id="cp-loading-footer">
    <div class="cp-loading-logo">
        <style>#cp-loading .cp-loading-logo .cp-loading-cryptofist{display:block;height:56px;width:auto}
        @media (max-width:500px){#cp-loading .cp-loading-logo .cp-loading-cryptofist{height:36px}}</style>
        <!--jd-wordmark--><svg class="cp-loading-cryptofist" role="img" aria-label="JezoDrive" xmlns="http://www.w3.org/2000/svg" viewBox="-73.93 -73.1 783.41 154.1" fill="currentColor"><g fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"><path d="M24.88 4L75.12 4A4 4 0 0 1 78.49 5.84L95.61 32.55A2.5 2.5 0 0 1 96 33.9L96 68.5A7.5 7.5 0 0 1 88.5 76L11.5 76A7.5 7.5 0 0 1 4 68.5L4 33.9A2.5 2.5 0 0 1 4.39 32.55L21.51 5.84A4 4 0 0 1 24.88 4Z"/><path d="M4 39H96"/></g><circle cx="21.5" cy="59" r="4.6"/><circle cx="40" cy="59" r="4.6"/><path fill-rule="evenodd" d="M58.5 -58.15L58.35 -59.38L57.96 -60.55L57.35 -61.63L56.54 -62.56L55.57 -63.32L54.47 -63.88L53.28 -64.21L52.05 -64.3L50.82 -64.15L49.65 -63.76L48.57 -63.15L47.64 -62.34L46.88 -61.37L46.32 -60.27L45.99 -59.08L45.9 -57.85L46.05 -56.62L46.44 -55.45L47.05 -54.37L47.86 -53.44L48.83 -52.68L49.93 -52.12L51.12 -51.79L52.35 -51.7L53.58 -51.85L54.75 -52.24L55.83 -52.85L56.76 -53.66L57.52 -54.63L58.08 -55.73L58.41 -56.92ZM45.99 -3L49.3 -10.14L55.58 -24.29L59.55 -32.95L61.59 -37.18L63.64 -41.23L65.68 -45.03L67.7 -48.5L69.62 -50.67L71.62 -52.74L73.68 -54.7L75.79 -56.55L77.94 -58.26L80.11 -59.83L82.28 -61.24L84.45 -62.48L84.89 -62.85L85.22 -63.32L85.42 -63.86L85.47 -64.43L85.38 -64.99L85.13 -65.51L84.77 -65.96L84.3 -66.29L83.76 -66.49L83.19 -66.54L82.62 -66.44L82.1 -66.2L76.91 -62.82L64.47 -54.32L57.98 -50.07L56.89 -49.57L55.19 -49.08L54.03 -48.92L52.33 -48.92L51.24 -49.07L50.21 -49.34L48.83 -49.94L48.05 -50.47L47.4 -51.1L47.05 -51.54L46.43 -52.55L45.91 -53.73L45.47 -55.06L45.12 -56.53L44.73 -58.95L44.54 -60.68L44.37 -63.41L44.29 -66.25L44.3 -70.1L44.23 -70.62L44.03 -71.1L43.71 -71.51L43.3 -71.83L42.82 -72.03L42.3 -72.1L41.78 -72.03L41.3 -71.83L40.89 -71.51L40.57 -71.1L40.37 -70.62L39.69 -64.99L37.79 -52.92L37.26 -48.81L36.97 -45.94L36.66 -41.45L36.58 -37.97L36.69 -34.17L37 -30.45L37.22 -28.63L37.78 -25.07L38.89 -19.97L40.24 -15.2L41.78 -10.82L43.44 -6.88L45.37 -3Z"/><path d="M-3 31C-4.38 21.93 -9.06 7.81 -18.92 -4.15C-26.93 -13.76 -35.21 -19.97 -40.43 -25.67A2 2 0 0 0 -43.58 -23.21C-38.76 -17.2 -34.07 -10.72 -34.32 -6.33C-34.47 -2.79 -38.89 1.3 -43.86 1.12C-51.08 1.94 -61.08 2.14 -70.96 3.13A2.2 2.2 0 0 0 -70.52 7.51C-64.1 6.4 -56.29 6.65 -48.72 8.22C-34.35 13.61 -13.1 26.2 -3 31Z"/><circle cx="-42.35" cy="-8.81" r="6.3"/><path d="M101.2 26.6C103.98 17.85 110.81 4.65 122.42 -5.63C131.83 -13.86 140.99 -18.71 147.03 -23.52A2 2 0 0 1 149.76 -20.6C144.06 -15.42 138.41 -9.74 137.98 -5.37C137.57 -1.85 141.3 2.88 146.23 3.48C153.24 5.42 163.08 7.18 172.69 9.71A2.2 2.2 0 0 1 171.57 13.97C165.39 11.86 157.64 10.88 149.92 11.25C134.88 14.33 111.92 23.44 101.2 26.6Z"/><circle cx="146.3" cy="-6.57" r="6.3"/><path transform="translate(201.33 80)" d="M3.15 0.73 0.97 -17.09Q2.42 -16.73 3.82 -16.61Q5.21 -16.48 5.45 -16.48Q9.09 -16.48 11.21 -17.82Q13.33 -19.15 14.18 -22.06Q15.03 -24.97 15.03 -29.58V-80H34.67V-29.45Q34.67 -19.27 31.76 -12.48Q28.85 -5.7 23.03 -2.3Q17.21 1.09 8.48 1.09Q6.67 1.09 5.58 0.97Q4.48 0.85 3.15 0.73ZM73.7 1.7Q64.61 1.7 58.48 -0.91Q52.36 -3.52 48.61 -8.06Q44.85 -12.61 43.21 -18.42Q41.58 -24.24 41.58 -30.67Q41.58 -37.58 43.33 -43.88Q45.09 -50.18 48.79 -55.09Q52.48 -60 58.36 -62.85Q64.24 -65.7 72.48 -65.7Q80.73 -65.7 86.61 -62.85Q92.48 -60 96 -54.91Q99.52 -49.82 100.55 -43.15Q101.58 -36.48 100.24 -28.73L53.82 -28V-38.67L85.21 -39.27L82.67 -33.09Q83.39 -38.67 82.48 -42.48Q81.58 -46.3 79.15 -48.3Q76.73 -50.3 72.48 -50.3Q68 -50.3 65.33 -48Q62.67 -45.7 61.58 -41.52Q60.48 -37.33 60.48 -31.64Q60.48 -21.82 63.76 -17.33Q67.03 -12.85 73.82 -12.85Q76.73 -12.85 78.67 -13.58Q80.61 -14.3 81.82 -15.7Q83.03 -17.09 83.52 -19.09Q84 -21.09 83.88 -23.64L101.82 -22.67Q102.18 -18.67 101.03 -14.42Q99.88 -10.18 96.73 -6.55Q93.58 -2.91 87.94 -0.61Q82.3 1.7 73.7 1.7ZM106.18 0V-16.48L136.61 -47.52V-48.24H106.79V-64H159.52V-47.39L129.09 -16.24V-15.76H159.88V0ZM194.55 1.7Q185.33 1.7 178.18 -2Q171.03 -5.7 167.03 -13.15Q163.03 -20.61 163.03 -31.88Q163.03 -43.64 167.21 -51.09Q171.39 -58.55 178.61 -62.12Q185.82 -65.7 194.91 -65.7Q204.36 -65.7 211.45 -62Q218.55 -58.3 222.48 -50.85Q226.42 -43.39 226.42 -32Q226.42 -20.24 222.24 -12.79Q218.06 -5.33 210.85 -1.82Q203.64 1.7 194.55 1.7ZM195.03 -12.73Q198.79 -12.73 201.33 -14.85Q203.88 -16.97 205.21 -21.09Q206.55 -25.21 206.55 -30.91Q206.55 -37.21 205.09 -41.52Q203.64 -45.82 200.91 -48.12Q198.18 -50.42 194.3 -50.42Q190.67 -50.42 188.12 -48.3Q185.58 -46.18 184.24 -42.06Q182.91 -37.94 182.91 -32.12Q182.91 -22.91 186.12 -17.82Q189.33 -12.73 195.03 -12.73ZM242.91 0V-16.36H263.64Q268.24 -16.36 272.18 -18.3Q276.12 -20.24 278.55 -25.27Q280.97 -30.3 280.97 -39.76Q280.97 -46.55 279.64 -51.15Q278.3 -55.76 275.82 -58.48Q273.33 -61.21 269.76 -62.42Q266.18 -63.64 261.58 -63.64H242.91V-80H260.73Q274.91 -80 283.88 -75.27Q292.85 -70.55 297.09 -61.76Q301.33 -52.97 301.33 -40.73Q301.33 -31.27 299.21 -24.36Q297.09 -17.45 293.33 -12.73Q289.58 -8 284.85 -5.21Q280.12 -2.42 274.79 -1.21Q269.45 0 264.24 0ZM233.94 0V-80H253.58V0ZM308.97 0V-34.79V-64H325.94V-38.55H326.91Q327.64 -48.73 329.76 -54.61Q331.88 -60.48 335.09 -62.97Q338.3 -65.45 342.3 -65.45Q344.48 -65.45 346.85 -64.85Q349.21 -64.24 351.52 -62.91L350.55 -41.09Q347.88 -42.67 345.33 -43.45Q342.79 -44.24 340.48 -44.24Q336.61 -44.24 333.94 -42.06Q331.27 -39.88 329.88 -35.64Q328.48 -31.39 328.48 -25.33V0ZM357.45 0V-64H377.09V0ZM367.15 -68.61Q361.58 -68.61 358.61 -70.97Q355.64 -73.33 355.64 -77.82Q355.64 -82.42 358.61 -84.79Q361.58 -87.15 367.15 -87.15Q372.85 -87.15 375.82 -84.73Q378.79 -82.3 378.79 -77.82Q378.79 -73.45 375.82 -71.03Q372.85 -68.61 367.15 -68.61ZM401.09 0 381.82 -64H402.67L413.7 -16.24H414.18L425.7 -64H445.33L426.06 0ZM476.85 1.7Q467.76 1.7 461.64 -0.91Q455.52 -3.52 451.76 -8.06Q448 -12.61 446.36 -18.42Q444.73 -24.24 444.73 -30.67Q444.73 -37.58 446.48 -43.88Q448.24 -50.18 451.94 -55.09Q455.64 -60 461.52 -62.85Q467.39 -65.7 475.64 -65.7Q483.88 -65.7 489.76 -62.85Q495.64 -60 499.15 -54.91Q502.67 -49.82 503.7 -43.15Q504.73 -36.48 503.39 -28.73L456.97 -28V-38.67L488.36 -39.27L485.82 -33.09Q486.55 -38.67 485.64 -42.48Q484.73 -46.3 482.3 -48.3Q479.88 -50.3 475.64 -50.3Q471.15 -50.3 468.48 -48Q465.82 -45.7 464.73 -41.52Q463.64 -37.33 463.64 -31.64Q463.64 -21.82 466.91 -17.33Q470.18 -12.85 476.97 -12.85Q479.88 -12.85 481.82 -13.58Q483.76 -14.3 484.97 -15.7Q486.18 -17.09 486.67 -19.09Q487.15 -21.09 487.03 -23.64L504.97 -22.67Q505.33 -18.67 504.18 -14.42Q503.03 -10.18 499.88 -6.55Q496.73 -2.91 491.09 -0.61Q485.45 1.7 476.85 1.7Z"/></svg><!--/jd-wordmark-->
    </div>
    <div id="cp-loading-status">
        <i data-lucide="lock" aria-hidden="true"></i>
        <span>${Messages.loading_encrypted}</span>
    </div>
</div>
`;
    var built = false;

    var types = ['less', 'drive', 'migrate', 'sf', 'team', 'pad', 'end']; // Msg.loading_state_0, loading_state_1, loading_state_2, loading_state_3, loading_state_4, loading_state_5
    var current, progress;
    var makeList = function (data) {
        if (data.type === "end") { return ''; }
        var c = types.indexOf(data.type);
        current = c;
        const msg = Messages['loading_state_'+c];
        return `<span>${msg}</span>`;

        /*
        var getLi = function (i) {
            var check = (i < c || (i === c && data.progress >= 100)) ? 'square-check'
                                                                      : 'square';
            var percentStr = '';
            if (i === c) {
                var p = Math.min(Math.floor(data.progress), 100);
                percentStr = '<span class="percent">('+p+'%)</span>';
            }
            return '<li><i data-lucide="'+check+'"></i><span>'+Messages['loading_state_'+i]+'</span>' + percentStr;
        };
        var list = '<ul>';
        types.forEach(function (el, i) {
            if (el === "end") { return; }
            list += getLi(i);
        });
        list += '</ul>';
        return list;
        */
    };
    var makeBar = function (data) {
        var c = types.indexOf(data.type);
        var l = types.length - 1; // don't count "end" as a type
        var progress = Math.min(data.progress, 100);
        var p = (progress / l) + (100 * c / l);
        var bar = '<div class="cp-loading-progress-bar">'+
                    '<div class="cp-loading-progress-bar-value" style="width:'+p+'%"></div>'+
                  '</div>';
        return bar;
    };

    // JezoDrive: watchdog. When loading makes no progress (a lost
    // connection, a stuck shared worker), the page retries once by itself
    // with a worker of its own; if it is still stuck, the screen says so and
    // offers Try again and Repair. The outer page does the reload
    // (EV_JD_RELOAD in sframe-common-outer.js). docs/LESSONS.md
    var jdLast = Date.now();
    var jdStep = 'start';
    var jdProgress = 0;
    var jdState = 'wait'; // wait, retrying, stuck
    var jdWatch;
    var jdLimit = function () { return jdStep === 'pad' ? 60000 : 15000; };
    var jdMsg = function () { return document.querySelector('#cp-loading-message'); };
    var jdClear = function () {
        var m = jdMsg();
        if (m && m.querySelector('.jd-loading-stuck')) {
            m.innerHTML = '';
            m.setAttribute('style', 'display:none;');
        }
    };
    var jdRetry = function (repair) {
        if (typeof(window.jdLoadingRetry) === 'function') {
            return void window.jdLoadingRetry(Boolean(repair));
        }
        try { window.top.location.reload(); } catch (e) { window.location.reload(); }
    };
    var jdShow = function (text, actions) {
        var m = jdMsg();
        if (!m) { return; }
        var box = document.createElement('div');
        box.className = 'jd-loading-stuck';
        var p = document.createElement('p');
        p.textContent = text;
        box.appendChild(p);
        if (actions) {
            var row = document.createElement('div');
            row.className = 'jd-loading-actions';
            var mk = function (label, primary, repair) {
                var b = document.createElement('button');
                b.type = 'button';
                if (primary) { b.className = 'jd-primary'; }
                b.textContent = label;
                b.addEventListener('click', function () {
                    row.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
                    jdRetry(repair);
                });
                row.appendChild(b);
            };
            mk(Messages.jd_loading_retry, true, false);
            mk(Messages.jd_loading_repair, false, true);
            box.appendChild(row);
            var hint = document.createElement('p');
            hint.className = 'jd-loading-hint';
            hint.textContent = Messages.jd_loading_repairHint + ' (' + jdStep + ' ' +
                Math.floor(Number(jdProgress) || 0) + ')';
            box.appendChild(hint);
        }
        m.innerHTML = '';
        m.appendChild(box);
        m.setAttribute('style', 'display:block;');
    };
    var jdSeen = function (data) {
        jdLast = Date.now();
        jdStep = data.type;
        jdProgress = data.progress;
        if (jdState === 'stuck') { jdClear(); jdState = 'wait'; } // moving again
    };
    var jdTick = function () {
        var root = document.getElementById('cp-loading');
        if (!root || !root.parentNode) { return; }
        if (root.classList.contains('cp-loading-hidden') ||
                root.classList.contains('cp-loading-empty') ||
                !root.querySelector('.cp-loading-progress')) {
            return void clearInterval(jdWatch); // loaded, or another screen
        }
        // Waiting for a person is no hang: a password to type, or the "New
        // document" screen on top of this one
        if (root.querySelector('input, #cp-loading-password-prompt') ||
                document.getElementById('cp-creation-container')) {
            jdLast = Date.now();
            return;
        }
        if (document.hidden || jdState !== 'wait') { return; }
        if (Date.now() - jdLast < jdLimit()) { return; }
        jdState = 'stuck';
        var stuck = function () { jdShow(Messages.jd_loading_stuck, true); };
        // The outer page retries once by itself (the storage in this frame
        // does not last), then the screen offers the buttons.
        if (typeof(window.jdLoadingStuck) !== 'function' || jdStep === 'pad') { return void stuck(); }
        window.jdLoadingStuck(function (retrying) {
            if (!retrying) { return void stuck(); }
            jdState = 'retrying';
            jdShow(Messages.jd_loading_retrying);
        });
    };

    var isOffline = false;
    var updateLoadingProgress = function (data) {
        if (!built || !data) { return; }

        // If we receive a "offline" event, show the warning text
        if (data.type === "offline") {
            try {
                isOffline = true;
                document.querySelector('#cp-loading-message').setAttribute('style', 'display:block;');
                document.querySelector('#cp-loading-message').innerText = Messages.offlineError;
            } catch (e) { console.error(e); }
            return;
        }

        // If we receive a new event and we were offline, remove
        // the offline warning text
        if (isOffline) {
            try {
                isOffline = false;
                document.querySelector('#cp-loading-message').setAttribute('style', 'display:none;');
            } catch (e) { console.error(e); }
        }

        // Make sure progress doesn't go backward
        var c = types.indexOf(data.type);
        if (c < current) { return console.debug(data); }
        if (c === current && progress > data.progress) { return console.debug(data); }
        progress = data.progress;
        jdSeen(data); // JezoDrive: watchdog

        try {
            var el1 = document.querySelector('.cp-loading-spinner-container');
            if (el1) { el1.style.display = 'none'; }
            var el2 = document.querySelector('.cp-loading-progress-list');
            if (el2) { el2.innerHTML = makeList(data); }
            var el3 = document.querySelector('.cp-loading-progress-container');
            if (el3) { el3.innerHTML = makeBar(data); }
            var el4 = document.querySelector('#cp-loading-status');
            if (el4) { el4.setAttribute('style', ''); }
        } catch (e) {
            console.error(e);
        }
    };
    window.CryptPad_updateLoadingProgress = updateLoadingProgress;

    window.CryptPad_loadingError = function (err) {
        if (!built) { return; }

        if (err === 'Error: XDR encoding failure') {
            console.warn(err);
            return;
        }

        var err2;
        if (err === 'Script error.') {
            err2 = Messages.error_unhelpfulScriptError;
        }

        try {
            var node = document.querySelector('.cp-loading-progress');
            if (!node) { return; }
            if (node.parentNode) { node.parentNode.removeChild(node); }
            document.querySelector('.cp-loading-spinner-container').setAttribute('style', 'display:none;');
            document.querySelector('#cp-loading-message').setAttribute('style', 'display:block;');
            document.querySelector('#cp-loading-message').innerText = err2 || err;
        } catch (e) { console.error(e); }
    };
    return function () {
        built = true;
        if (!jdWatch) { jdLast = Date.now(); jdWatch = setInterval(jdTick, 2000); } // JezoDrive
        var intr;
        var append = function () {
            if (!document.body) { return; }
            clearInterval(intr);
            document.body.appendChild(elem);
            Lucide.createIcons();
        };
        intr = setInterval(append, 100);
        append();
    };
});
