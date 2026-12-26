// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The site's inner page (sandbox origin), never seen: it only connects the
// account and tells the list page that it can ask for the documents.
define([
    '/components/nthen/index.js',
    '/common/sframe-common.js'
], function (nThen, SFCommon) {
    var common, chan;
    nThen(function (waitFor) {
        SFCommon.create(waitFor(function (c) { common = c; }));
    }).nThen(function (waitFor) {
        chan = common.getSframeChannel();
        chan.onReady(waitFor());
    }).nThen(function () {
        // The account is gone (deleted, signed out elsewhere)
        if (!common.isLoggedIn()) {
            return void common.logout(function () { chan.event('EV_TV_LOGIN'); });
        }
        chan.event('EV_TV_LIST');
    });
});
