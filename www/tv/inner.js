// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The list of documents (runs on the sandbox origin). Plain on purpose: design comes later.
define([
    'jquery',
    '/components/nthen/index.js',
    '/common/sframe-common.js',
    '/common/common-interface.js',
    'css!/components/bootstrap/dist/css/bootstrap.min.css'
], function ($, nThen, SFCommon, UI) {
    var common, chan, items = [], sel = 0;
    var mark = function () {
        $('#tv').children().each(function (i, e) {
            e.style.background = i === sel ? '#f9df5c' : '';
            if (i === sel) { e.scrollIntoView({ block: 'center' }); }
        });
    };
    var onKey = function (e) {
        var k = e.keyCode;
        if (k === 10009 || k === 27) { e.preventDefault(); return void chan.event('EV_TV_EXIT'); }
        if (k === 40) { sel = Math.min(items.length - 1, sel + 1); }
        if (k === 38) { sel = Math.max(0, sel - 1); }
        if (k === 13 && items[sel]) { chan.event('EV_TV_OPEN', { i: items[sel].i }); }
        mark();
        e.preventDefault();
    };
    nThen(function (waitFor) {
        $(waitFor(UI.addLoadingScreen));
        SFCommon.create(waitFor(function (c) { common = c; }));
    }).nThen(function (waitFor) {
        chan = common.getSframeChannel();
        chan.onReady(waitFor());
    }).nThen(function () {
        // Not signed in: our own sign-in page, which then returns to /tv/
        if (!common.isLoggedIn()) {
            return void common.logout(function () { chan.event('EV_TV_LOGIN'); });
        }
        chan.query('Q_TV_LIST', null, function (err, res) {
            items = (res && res.data) || [];
            items.forEach(function (it) { $('<div>').text(it.type + ' | ' + it.title).appendTo('#tv'); });
            mark();
            window.addEventListener('keydown', onKey, true);
            UI.removeLoadingScreen();
            window.TVREADY = true;
        });
    });
});
