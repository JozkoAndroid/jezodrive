// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Outer page of the list (main origin): knows the links, the inner page only gets names.
define([
    '/components/nthen/index.js',
    '/api/config',
    '/common/dom-ready.js',
    '/common/sframe-common-outer.js',
    '/common/common-constants.js'
], function (nThen, ApiConfig, DomReady, SFCommonO, Constants) {
    // Unknown page names are refused ("This application has been disabled").
    // Allowed here in memory only, no existing file changes.
    if (Constants.criticalApps.indexOf('tv') === -1) { Constants.criticalApps.push('tv'); }
    // The TV app says where its start page is in the history (?start=1: first entry).
    // Kept in window.name: signing in clears sessionStorage.
    var start = /[?&]start=(\d+)/.exec(window.location.search);
    if (start) { window.name = 'tv-start-' + start[1]; }
    nThen(function (waitFor) {
        DomReady.onReady(waitFor());
    }).nThen(function (waitFor) {
        SFCommonO.initIframe(waitFor);
    }).nThen(function () {
        SFCommonO.start({
            noRealtime: true,
            noHash: true,
            addRpc: function (sframeChan, Cryptpad, Utils) {
                var items = [];
                sframeChan.on('Q_TV_LIST', function (data, cb) {
                    Cryptpad.getSecureFilesList({ types: [], where: ['root'] }, function (err, list) {
                        if (err || !list) { return void cb({ error: err || 'EEMPTY' }); }
                        items = Object.keys(list).map(function (id) {
                            var d = list[id];
                            var type = Utils.Hash.parsePadUrl(d.roHref || d.href).type;
                            return {
                                // view links only: nothing can be changed on the TV
                                url: d.roHref || (type === 'file' ? d.href : undefined),
                                title: d.filename || d.title || '',
                                type: type,
                                fileType: d.fileType,
                                atime: d.atime || 0,
                                star: Boolean(d.jdStar)
                            };
                        }).filter(function (x) { return x.url && x.type; })
                            .sort(function (a, b) { return b.atime - a.atime; });
                        cb({ data: items.map(function (x, i) {
                            return { i: i, title: x.title, type: x.type, fileType: x.fileType, atime: x.atime, star: x.star };
                        }) });
                    });
                });
                sframeChan.on('EV_TV_OPEN', function (data) {
                    var it = items[data.i];
                    // replace: the start page of the TV app stays one step back
                    if (it) { window.location.replace('/tv/view/#' + it.url.replace(/^[^#]*#/, '')); }
                });
                sframeChan.on('EV_TV_EXIT', function () {
                    // On the TV: tizen when the page has it, else back to the app's
                    // own start page, which closes the app.
                    try { return void window.tizen.application.getCurrentApplication().exit(); } catch (e) { /* no tizen here */ }
                    var start = Number((/^tv-start-(\d+)$/.exec(window.name) || [])[1]);
                    if (start) { window.history.go(start - window.history.length); }
                });
            }
        });
    });
});
