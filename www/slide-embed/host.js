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
    var onMessage = function (ev) {
        if (ev.source !== parent || typeof(ev.data) !== 'string') { return; }
        var data;
        try { data = JSON.parse(ev.data); } catch (e) { return; }
        if (!data || data.type !== 'cp-jd-embed-code' || typeof(data.code) !== 'string') { return; }
        window.removeEventListener('message', onMessage);
        document.open();
        document.write(data.code);
        document.close();
    };
    window.addEventListener('message', onMessage);
    parent.postMessage(JSON.stringify({ type: 'cp-jd-embed-ready' }), '*');
}());
