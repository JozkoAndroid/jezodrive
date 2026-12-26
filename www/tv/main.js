// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The list page (main origin). After a document the list is there at once, from
// memory (names only, no links); the site then loads behind it, unseen, and
// brings the list up to date.
define([
    '/common/outer/local-store.js',
    '/tv/leave.js',
    '/tv/go.js',
    '/tv/list.js',
    '/tv/text.js'
], function (LocalStore, leave, go, List, T) {
    var OK = 13, LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, BACK = 10009, ESC = 27;
    // Not signed in: our own sign-in page, which then returns to /tv/
    if (!LocalStore.isLoggedIn()) { return void window.location.replace('/tv/login/'); }

    var S = window.sessionStorage;
    var $ = function (id) { return document.getElementById(id); };
    // A fresh start of the app forgets the last place
    if (/[?&]start=/.test(window.location.search)) {
        ['tv-list', 'tv-last'].forEach(function (k) { S.removeItem(k); });
        window.history.replaceState({}, '', '/tv/');
    }
    var old = [];
    try { old = JSON.parse(S.getItem('tv-list')) || []; } catch (e) { /* a new list then */ }

    var list = List($('page'));
    var links;          // id -> view link, once the site has answered
    var opening = false, late = false;
    var say = function (text) {
        $('note').textContent = text || '';
        $('note').hidden = !text;
    };
    var open = function () {
        var it = list.current();
        if (!it) { return; }
        opening = true;
        document.body.classList.add('opening');
        if (!links) { return; } // goes on as soon as the links are there
        S.setItem('tv-last', it.id);
        S.setItem('tv-title', it.title);
        // replace: the start page of the TV app stays one step back
        go('/tv/view/#' + links[it.id].replace(/^[^#]*#/, ''), function () {
            opening = false;
            document.body.classList.remove('opening');
            say(T.offline);
        });
    };
    if (old.length) {
        list.show(old, S.getItem('tv-last'));
        $('tv').hidden = false;
        window.TVSHOWN = true; // for tests
    } else {
        $('wait').hidden = false;
    }

    window.addEventListener('keydown', function (e) {
        var k = e.keyCode;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k === BACK || k === ESC) { return void leave(); }
        if (late) { // no list after 20 seconds: OK tries again
            if (k === OK) { go('', function () {}); }
            return;
        }
        if (opening || $('tv').hidden) { return; }
        if (k >= LEFT && k <= DOWN) {
            say();
            list.move(k === DOWN ? 1 : k === UP ? -1 : 0, k === RIGHT ? 1 : k === LEFT ? -1 : 0);
        } else if (k === OK && !e.repeat) { say(); open(); }
    }, true);

    // The TV keeps the app in memory. After a longer break: a fresh list.
    var hidden = 0;
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) { hidden = Date.now(); return; }
        if (!hidden || Date.now() - hidden < 300000) { return; }
        ['tv-list', 'tv-last'].forEach(function (k) { S.removeItem(k); });
        go('', function () {});
    });

    var failed = function () {
        if (links) { return; }
        late = true;
        $('wait').hidden = true;
        say(T.offline + ' ' + T.pressOk);
    };
    setTimeout(failed, 20000);

    var arrived = function (Hash, all) {
        var order = old.map(function (x) { return x.id; });
        var found = {};
        var items = Object.keys(all).map(function (id) {
            var d = all[id];
            var type = Hash.parsePadUrl(d.roHref || d.href).type;
            // view links only: nothing can be changed on the TV
            found[id] = d.roHref || (type === 'file' ? d.href : undefined);
            return {
                id: String(id), title: d.filename || d.title || '', type: type,
                fileType: d.fileType, atime: d.atime || 0, star: Boolean(d.jdStar)
            };
        }).filter(function (x) { return found[x.id] && x.type; }).sort(function (a, b) {
            // the same order as before the document was opened, new ones first
            var x = order.indexOf(a.id), y = order.indexOf(b.id);
            return (x === y) ? b.atime - a.atime : x - y;
        });
        var now = list.current();
        var same = function (l) {
            return JSON.stringify(l.map(function (x) { return [x.id, x.title, x.star]; }));
        };
        links = found;
        S.setItem('tv-list', JSON.stringify(items));
        if (late) { late = false; say(); }
        // Nothing new: leave the screen alone
        if (!items.length || same(items) !== same(old)) { list.show(items, now ? now.id : S.getItem('tv-last')); }
        $('wait').hidden = true;
        $('tv').hidden = false;
        window.TVSHOWN = window.TVREADY = true;
        if (opening) {
            if (now && found[now.id]) { return void open(); }
            opening = false;
            document.body.classList.remove('opening');
        }
    };

    // Only now the heavy part
    require([
        '/components/nthen/index.js',
        '/common/dom-ready.js',
        '/common/sframe-common-outer.js',
        '/common/common-constants.js'
    ], function (nThen, DomReady, SFCommonO, Constants) {
        // Unknown page names are refused ("This application has been disabled").
        // Allowed here in memory only, no existing file changes.
        if (Constants.criticalApps.indexOf('tv') === -1) { Constants.criticalApps.push('tv'); }
        nThen(function (waitFor) {
            DomReady.onReady(waitFor());
        }).nThen(function (waitFor) {
            SFCommonO.initIframe(waitFor);
        }).nThen(function () {
            SFCommonO.start({
                noRealtime: true,
                noHash: true,
                addRpc: function (sframeChan, Cryptpad, Utils) {
                    sframeChan.on('EV_TV_LIST', function () {
                        Cryptpad.getSecureFilesList({ types: [], where: ['root'] }, function (err, all) {
                            if (err || !all) { return void failed(); }
                            arrived(Utils.Hash, all);
                        });
                    });
                    sframeChan.on('EV_TV_LOGIN', function () { window.location.replace('/tv/login/'); });
                }
            });
        });
    });
});
