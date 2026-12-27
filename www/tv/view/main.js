// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Viewer (main origin): starts the site's own reader for one view link and
// adds the remote control helper next to it. Until the document is ready, a
// cover hides the reader; it also says what went wrong. Never a dead end.
define(['/api/config', '/tv/text.js', '/tv/go.js'], function (ApiConfig, T, go) {
    var OK = 13, LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, BACK = 10009, ESC = 27;
    var READER = {
        doc: '/common/onlyoffice/main.js',
        sheet: '/common/onlyoffice/main.js',
        presentation: '/common/onlyoffice/main.js',
        form: '/form/main.js',
        poll: '/poll/main.js',
        file: '/file/main.js'
    };
    var $ = function (id) { return document.getElementById(id); };
    var hash = window.location.hash;
    var type = (/^#\/\d+\/([a-z]+)\//.exec(hash) || [])[1];
    if (!type) { return void window.location.replace('/tv/'); }
    if (type === 'slide' && !/\/present\//.test(hash)) { hash = hash.replace(/\/?$/, '/present/'); }
    var viewer = '/tv/view/' + hash;

    // --- The cover
    var choices = [], chosen = 0, ready = false, remote;
    var mark = function () {
        choices.forEach(function (c, i) { c.e.className = i === chosen ? 'on' : ''; });
    };
    var cover = function (text, actions) {
        $('tv-text').textContent = text || '';
        $('tv-bar').hidden = Boolean(actions && !actions.wait);
        $('tv-buttons').textContent = '';
        choices = (actions || []).map(function (a) {
            var e = document.createElement('span');
            e.setAttribute('role', 'button');
            e.textContent = a.text;
            $('tv-buttons').appendChild(e);
            return { e: e, run: a.run };
        });
        chosen = 0;
        mark();
        $('tv-cover').hidden = false;
        if (ready) { remote.contentWindow.postMessage({ tvCover: true }, ApiConfig.httpSafeOrigin); }
    };
    var back, again;
    var toList = { text: T.list, run: function () { back(); } };
    var retry = { text: T.again, run: function () { again(); } };
    var leaving = false;
    var leave = function (url, failed) {
        if (leaving) { return; }
        leaving = true;
        go(url, function () {
            leaving = false;
            cover(T.offline, [{ text: T.again, run: failed }]);
        });
    };
    back = function () { leave('/tv/', back); };
    again = function () {
        window.history.replaceState({}, '', viewer);
        leave('', again);
    };

    // --- The small line at the bottom: what the keys do, gone after 3 seconds
    var hintEnd;
    var hint = function (parts) {
        var e = $('tv-hint');
        e.textContent = '';
        parts.forEach(function (p) {
            var s = document.createElement('span');
            if (p[0]) {
                var key = document.createElement('b');
                key.textContent = p[0];
                s.appendChild(key);
            }
            s.appendChild(document.createTextNode(p[1]));
            e.appendChild(s);
        });
        e.className = 'on';
        clearTimeout(hintEnd);
        hintEnd = setTimeout(function () { e.className = ''; }, 3000);
    };

    var onKey = function (k) {
        if (k === BACK || k === ESC) { return void back(); }
        if (!ready || !$('tv-cover').hidden) {
            if (k === OK && choices[chosen]) { choices[chosen].run(); }
            if ((k === RIGHT || k === DOWN) && choices[chosen + 1]) { chosen++; }
            if ((k === LEFT || k === UP) && chosen) { chosen--; }
            mark();
        }
    };

    $('tv-title').textContent = window.sessionStorage.getItem('tv-title') || '';
    cover();
    // Not there after 20 seconds: say so, but keep loading behind the cover.
    // A big Office file can need longer and still open by itself.
    setTimeout(function () {
        if (ready || choices.length) { return; }
        var a = [retry, toList];
        a.wait = true;
        cover(T.slow, a);
    }, 20000);

    // The readers take their type and link from the address bar. Once loaded
    // it goes back to the viewer's own address, so a reload opens the viewer.
    window.history.replaceState({}, '', '/' + type + '/' + hash);

    window.addEventListener('message', function (e) {
        if (!remote || e.source !== remote.contentWindow || !e.data) { return; }
        var m = e.data;
        if (m.tv === 'back') { back(); }
        if (m.tv === 'key') { onKey(m.more); }
        if (m.tv === 'say') { hint([['', m.more]]); }
        if (m.tv === 'problem') {
            cover(T[m.more], m.more === 'gone' ? [toList, retry] : [toList]);
        }
        if (m.tv === 'loaded') {
            ready = true;
            window.history.replaceState({}, '', viewer);
            $('tv-cover').hidden = true;
            var keys = [];
            if (/^turn/.test(m.more)) { keys.push(['◀ ▶', T.turn]); }
            if (m.more === 'zoom' || m.more === 'turnZoom') { keys.push(['OK', T.zoom]); }
            if (m.more === 'nextSheet' || m.more === 'play') { keys.push(['OK', T[m.more]]); }
            if (m.more === 'sound') {
                keys.push(['OK', T.play]);
                $('tv-name').textContent = $('tv-title').textContent;
            }
            keys.push([T.back, T.toList]);
            hint(keys);
        }
    });
    // keys that arrive here (before the reader has the focus)
    window.addEventListener('keydown', function (e) {
        e.preventDefault();
        if (!ready || !$('tv-cover').hidden || e.keyCode === BACK || e.keyCode === ESC) { return void onKey(e.keyCode); }
        remote.contentWindow.postMessage({ tvKey: e.keyCode, repeat: e.repeat }, ApiConfig.httpSafeOrigin);
    }, true);

    // The reader must never get the focus: a text field in it would open the
    // keyboard of the TV. Nothing inside an inert frame can take it, all keys
    // stay on this page.
    var quiet = function (e) {
        if (e.tagName !== 'IFRAME') { return; }
        e.setAttribute('inert', '');
        e.allow = (e.allow ? e.allow + '; ' : '') + 'autoplay';
    };
    new MutationObserver(function (list) {
        list.forEach(function (m) { [].forEach.call(m.addedNodes, quiet); });
    }).observe(document.documentElement, { childList: true, subtree: true });
    // The site loads its window for sharing and choosing files in advance, in
    // the middle of opening the document. Nobody can use it on a TV.
    define('/secureiframe/main.js', [], function () {
        return { create: function () { return { refresh: function () {}, setTitle: function () {} }; } };
    });

    remote = document.createElement('iframe');
    remote.id = 'tv-remote';
    remote.src = ApiConfig.httpSafeOrigin + '/tv/view/remote.html?ver=3.3#' + type;
    document.body.appendChild(remote);
    require([READER[type] || '/common/sframe-app-outer.js']);
});
