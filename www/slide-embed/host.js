// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Host page for interactive slide embeds (```embed blocks). It always runs
// sandboxed in an opaque origin: the iframe has sandbox="allow-scripts" and
// nginx sends "Content-Security-Policy: sandbox allow-scripts". It asks the
// slide for its code once, then replaces itself with that code.
(function () {
    'use strict';
    var parent = window.parent;
    if (!parent || parent === window) { return; }
    // Readable defaults that scale with the embed, and the slide's colours as
    // CSS variables. :where() keeps them weaker than any rule in the code.
    var COLOR = /^[#(),.%\w\s-]{1,40}$/;
    var defaults = function (colors, textSize) {
        var size = /^\d{1,2}(\.\d+)?vh$/.test(textSize || '') ? textSize : '11vh';
        var vars = ['fg', 'bg', 'accent', 'muted'].map(function (k) {
            var v = colors && typeof(colors[k]) === 'string' && COLOR.test(colors[k]) ? colors[k] : '';
            return v ? '--jd-' + k + ':' + v + ';' : '';
        }).join('');
        return '<style id="jd-embed-defaults">' +
            ':root{' + vars + '}' +
            ':where(body){color:var(--jd-fg,#000);font-family:system-ui,sans-serif;' +
                'font-size:max(12px,' + size + ');line-height:1.3}' +
            ':where(button,input,select,textarea){font:inherit}' +
            ':where(a){color:var(--jd-accent,#2a62c9)}' +
            '</style>';
    };
    var onMessage = function (ev) {
        if (ev.source !== parent || typeof(ev.data) !== 'string') { return; }
        var data;
        try { data = JSON.parse(ev.data); } catch (e) { return; }
        if (!data || data.type !== 'cp-jd-embed-code' || typeof(data.code) !== 'string') { return; }
        window.removeEventListener('message', onMessage);
        // Standards mode, with the defaults first so scripts can read them
        var code = data.code;
        var doctype = /^\s*<!doctype[^>]*>/i.exec(code);
        code = doctype ? code.slice(doctype[0].length) : code;
        document.open();
        document.write('<!DOCTYPE html>' + defaults(data.colors, data.textSize) + code);
        document.close();
        // document.open() removed every listener: tell the slide once the
        // code and its libraries have loaded (printing waits for this)
        var done = function () {
            parent.postMessage(JSON.stringify({ type: 'cp-jd-embed-done' }), '*');
        };
        if (document.readyState === 'complete') { return void setTimeout(done); }
        window.addEventListener('load', done);
    };
    window.addEventListener('message', onMessage);
    parent.postMessage(JSON.stringify({ type: 'cp-jd-embed-ready' }), '*');
}());
