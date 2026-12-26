// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Viewer (main origin): starts the site's own reader for one view link and
// adds the remote control helper next to it.
define(['/api/config'], function (ApiConfig) {
    var READER = {
        doc: '/common/onlyoffice/main.js',
        sheet: '/common/onlyoffice/main.js',
        presentation: '/common/onlyoffice/main.js',
        form: '/form/main.js',
        poll: '/poll/main.js',
        file: '/file/main.js'
    };
    var hash = window.location.hash;
    var type = (/^#\/\d+\/([a-z]+)\//.exec(hash) || [])[1];
    var back = function () { window.location.replace('/tv/'); };
    if (!type) { return void back(); }
    if (type === 'slide' && !/\/present\//.test(hash)) { hash = hash.replace(/\/?$/, '/present/'); }
    var viewer = '/tv/view/' + hash;
    // The readers take their type and link from the address bar. Once loaded
    // it goes back to the viewer's own address, so a reload opens the viewer.
    window.history.replaceState({}, '', '/' + type + '/' + hash);

    var isBack = function (k) { return k === 10009 || k === 27; };
    var addRemote = function () {
        var r = document.createElement('iframe');
        r.style.cssText = 'position:fixed;width:0;height:0;border:0';
        r.src = ApiConfig.httpSafeOrigin + '/tv/view/remote.html?ver=1.1#' + type;
        document.body.appendChild(r);
        window.addEventListener('message', function (e) {
            if (e.source !== r.contentWindow || !e.data) { return; }
            if (e.data.tv === 'back') { back(); }
            if (e.data.tv === 'loaded') { window.history.replaceState({}, '', viewer); }
        });
        // keys that arrive here (before the reader has the focus)
        window.addEventListener('keydown', function (e) {
            if (isBack(e.keyCode)) { return void back(); }
            r.contentWindow.postMessage({ tvKey: e.keyCode }, ApiConfig.httpSafeOrigin);
            e.preventDefault();
        }, true);
    };
    if (document.body) { addRemote(); } else { document.addEventListener('DOMContentLoaded', addRemote); }
    require([READER[type] || '/common/sframe-app-outer.js']);
});
