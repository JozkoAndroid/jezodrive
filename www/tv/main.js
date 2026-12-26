// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Outer page of the list (main origin): knows the links, the inner page only gets names.
define([
    '/components/nthen/index.js',
    '/api/config',
    '/common/dom-ready.js',
    '/common/sframe-common-outer.js',
    '/common/common-constants.js',
    '/tv/leave.js',
    '/tv/go.js'
], function (nThen, ApiConfig, DomReady, SFCommonO, Constants, leave, go) {
    // Unknown page names are refused ("This application has been disabled").
    // Allowed here in memory only, no existing file changes.
    if (Constants.criticalApps.indexOf('tv') === -1) { Constants.criticalApps.push('tv'); }
    // What the list looked like before a document was opened: the same order and
    // the same place when coming back. A fresh start of the app forgets it.
    var S = window.sessionStorage;
    if (/[?&]start=/.test(window.location.search)) {
        ['tv-order', 'tv-last'].forEach(function (k) { S.removeItem(k); });
        window.history.replaceState({}, '', '/tv/');
    }
    var order = (S.getItem('tv-order') || '').split(' ');

    // The TV keeps the app in memory. After a longer break: a fresh list.
    var hidden = 0;
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) { hidden = Date.now(); return; }
        if (!hidden || Date.now() - hidden < 300000) { return; }
        ['tv-order', 'tv-last'].forEach(function (k) { S.removeItem(k); });
        go('', function () {});
    });

    // Keys that arrive here belong to the list
    window.addEventListener('keydown', function (e) {
        if (e.keyCode === 10009 || e.keyCode === 27) { e.preventDefault(); return void leave(); }
        var list = document.querySelector('#sbox-iframe');
        if (list) { list.focus(); }
    }, true);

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
                                id: String(id),
                                // view links only: nothing can be changed on the TV
                                url: d.roHref || (type === 'file' ? d.href : undefined),
                                title: d.filename || d.title || '',
                                type: type,
                                fileType: d.fileType,
                                atime: d.atime || 0,
                                star: Boolean(d.jdStar)
                            };
                        }).filter(function (x) { return x.url && x.type; })
                            .sort(function (a, b) {
                                var x = order.indexOf(a.id), y = order.indexOf(b.id);
                                return (x === y) ? b.atime - a.atime : x - y; // new ones (-1) first
                            });
                        var last = S.getItem('tv-last');
                        cb({ last: items.findIndex(function (x) { return x.id === last; }), data: items.map(function (x, i) {
                            return { i: i, title: x.title, type: x.type, fileType: x.fileType, atime: x.atime, star: x.star };
                        }) });
                    });
                });
                sframeChan.on('Q_TV_OPEN', function (data, cb) {
                    var it = items[data.i];
                    if (!it) { return void cb({ error: 'ENOENT' }); }
                    S.setItem('tv-order', items.map(function (x) { return x.id; }).join(' '));
                    S.setItem('tv-last', it.id);
                    S.setItem('tv-title', it.title);
                    // replace: the start page of the TV app stays one step back
                    go('/tv/view/#' + it.url.replace(/^[^#]*#/, ''), function () { cb({ error: 'OFFLINE' }); });
                });
                sframeChan.on('EV_TV_EXIT', leave);
                sframeChan.on('EV_TV_LOGIN', function () { window.location.replace('/tv/login/'); });
            }
        });
    });
});
