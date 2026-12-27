// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The list page (main origin). The list is there at once, from memory: after a
// document from this session, after a start from the last time (names only, no
// links). The site then loads behind it, unseen, and brings it up to date.
define([
    '/common/outer/local-store.js',
    '/tv/leave.js',
    '/tv/go.js',
    '/tv/list.js',
    '/tv/text.js'
], function (LocalStore, leave, go, List, T) {
    var OK = 13, LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, BACK = 10009, ESC = 27;
    // Not signed in: our own sign-in page, which then returns to /tv/
    var S = window.sessionStorage, L = window.localStorage;
    var toLogin = function () {
        L.removeItem('tv-list');
        S.clear();
        window.location.replace('/tv/login/');
    };
    if (!LocalStore.isLoggedIn()) { return void toLogin(); }

    var $ = function (id) { return document.getElementById(id); };
    var read = function (store, key) {
        try { return JSON.parse(store.getItem(key)); } catch (e) { /* as if it was not there */ }
    };
    // A fresh start of the app forgets the last place
    var fresh = /[?&]start=/.test(window.location.search) || !S.getItem('tv-links');
    if (fresh) {
        ['tv-links', 'tv-last', 'tv-path'].forEach(function (k) { S.removeItem(k); });
        window.history.replaceState({}, '', '/tv/');
    }
    // What is shown: { items: every document, tree: the folders of the drive }
    var data = read(L, 'tv-list');
    if (!data || !data.items || !data.tree) { data = undefined; }
    var path = read(S, 'tv-path') || []; // the open folder, as keys from the top
    var links = read(S, 'tv-links') || undefined; // id -> view link

    var list = List($('page'));
    var touched = false;
    // The folder that is open. One that is gone meanwhile: the one above it
    var folder = function () {
        var f = data.tree;
        for (var i = 0; i < path.length; i++) {
            var next = f.folders.filter(function (x) { return x.key === path[i]; })[0];
            if (!next) { path = path.slice(0, i); break; }
            f = next;
        }
        return f;
    };
    var RECENT = 6;
    var view = function () {
        var f = folder();
        var cards = f.folders.map(function (x) {
            return { folder: true, id: 'folder ' + x.key, key: x.key, title: x.title, color: x.color, shared: x.shared, count: x.count };
        });
        if (path.length) { // inside a folder: its folders, then its documents
            var above = ['JezoDrive'], at = data.tree;
            path.slice(0, -1).forEach(function (k) {
                at = at.folders.filter(function (x) { return x.key === k; })[0];
                above.push(at.title);
            });
            return {
                title: f.title, above: above.join(' / '), empty: T.emptyFolder,
                sections: [['', cards], ['', data.items.filter(function (x) { return f.docs.indexOf(x.id) !== -1; })]]
            };
        }
        var starred = data.items.filter(function (x) { return x.star; });
        var rest = data.items.filter(function (x) { return !x.star; });
        // With folders: one row of recent ones, so the folders are on the first
        // screen. What is in a folder is found there.
        var n = cards.length ? RECENT / 2 : RECENT;
        return {
            empty: T.empty,
            sections: [
                [T.starred, starred], [T.recent, rest.slice(0, n)], [T.folders, cards],
                [T.older, rest.slice(n).filter(function (x) { return !x.inFolder; })]
            ]
        };
    };
    var enter = function (to, id) { // another folder
        path = to;
        S.setItem('tv-path', JSON.stringify(path));
        list.show(view(), id);
        $('page').classList.remove('enter');
        void $('page').offsetWidth; // starts the short fade again
        $('page').classList.add('enter');
    };

    var opening = false, late = false;
    var say = function (text) {
        $('note').textContent = text || '';
        $('note').hidden = !text;
    };
    var open = function () {
        var it = list.current();
        if (!it) { return; }
        if (it.folder) { return void enter(path.concat([it.key])); }
        opening = true;
        document.body.classList.add('opening');
        if (!links || !links[it.id]) { return; } // goes on as soon as the links are there
        S.setItem('tv-last', it.id);
        S.setItem('tv-title', it.title);
        // replace: the start page of the TV app stays one step back
        go('/tv/view/#' + links[it.id].replace(/^[^#]*#/, ''), function () {
            opening = false;
            document.body.classList.remove('opening');
            say(T.offline);
        });
    };
    if (data && data.items.length) {
        list.show(view(), S.getItem('tv-last'));
        $('tv').hidden = false;
        window.TVSHOWN = true; // for tests
    } else {
        $('wait').hidden = false;
    }

    window.addEventListener('keydown', function (e) {
        var k = e.keyCode;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k === BACK || k === ESC) {
            if (!path.length || opening || $('tv').hidden) { return void leave(); }
            // one folder up, back on the card of this folder
            if (!e.repeat) { enter(path.slice(0, -1), 'folder ' + path[path.length - 1]); }
            return;
        }
        if (late) { // no list after 20 seconds: OK tries again
            if (k === OK) { go('', function () {}); }
            return;
        }
        if (opening || $('tv').hidden) { return; }
        touched = true;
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
        S.removeItem('tv-links');
        go('', function () {});
    });

    var failed = function () {
        if (window.TVREADY) { return; }
        late = true;
        $('wait').hidden = true;
        say(T.offline + ' ' + T.pressOk);
    };
    setTimeout(failed, 20000);

    // The folders of the drive, as the list needs them. byChannel: which
    // document of the list it is (the same one can be in two places)
    var makeTree = function (drive, shared, byChannel) {
        var sort = function (a, b) { return a.title.localeCompare(b.title, T.lang, { numeric: true }); };
        var make = function (node, files, f) {
            f.folders = [];
            f.docs = [];
            Object.keys(node || {}).forEach(function (k) {
                var v = node[k];
                if (v && typeof(v) === 'object') {
                    if (v.metadata === true) { if (v.color) { f.color = v.color; } return; }
                    return void f.folders.push(make(v, files, { key: k, title: k }));
                }
                var sf = files === drive.filesData && (drive.sharedFolders || {})[v];
                if (sf) {
                    var s = shared[v] || {};
                    return void f.folders.push(make(s.root, s.filesData, {
                        key: 'shared ' + v, shared: true, color: sf.color,
                        title: sf.title || sf.lastTitle || (s.metadata || {}).title || T.folders
                    }));
                }
                var d = (files || {})[v];
                var id = d && byChannel[d.channel || d.href || d.roHref];
                if (id && f.docs.indexOf(id) === -1) { f.docs.push(id); }
            });
            f.folders.sort(sort);
            f.count = f.folders.reduce(function (n, x) { return n + x.count; }, f.docs.length);
            return f;
        };
        return make(drive.root, drive.filesData, {});
    };

    var arrived = function (Hash, all, drive, shared) {
        var order = fresh ? [] : ((data && data.items) || []).map(function (x) { return x.id; });
        var found = {}, byChannel = {};
        var items = Object.keys(all).map(function (id) {
            var d = all[id];
            var type = Hash.parsePadUrl(d.roHref || d.href).type;
            // view links only: nothing can be changed on the TV
            found[id] = d.roHref || (type === 'file' ? d.href : undefined);
            if (found[id]) { byChannel[d.channel || d.href || d.roHref] = String(id); }
            return {
                id: String(id), title: d.filename || d.title || '', type: type,
                fileType: d.fileType, atime: d.atime || 0, star: Boolean(d.jdStar)
            };
        }).filter(function (x) { return found[x.id] && x.type; }).sort(function (a, b) {
            // the same order as before the document was opened, new ones first
            var x = order.indexOf(a.id), y = order.indexOf(b.id);
            return (x === y) ? b.atime - a.atime : x - y;
        });
        var tree = makeTree(drive, shared, byChannel);
        (function mark(f) {
            f.folders.forEach(function (x) {
                items.forEach(function (it) { if (x.docs.indexOf(it.id) !== -1) { it.inFolder = true; } });
                mark(x);
            });
        }(tree));
        var now = list.current();
        var look = function (d) {
            return d && JSON.stringify([d.tree, d.items.map(function (x) { return [x.id, x.title, x.star, new Date(x.atime).toDateString()]; })]);
        };
        var before = look(data);
        links = found;
        data = { items: items, tree: tree };
        L.setItem('tv-list', JSON.stringify(data));
        S.setItem('tv-links', JSON.stringify(links));
        if (late) { late = false; say(); }
        // Nothing new: leave the screen alone
        if (!items.length || look(data) !== before) {
            list.show(view(), fresh && !touched ? undefined : now ? now.id : S.getItem('tv-last'));
        }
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
                            Cryptpad.getUserObject(null, function (o) {
                                var drive = (o && o.drive) || {}, shared = {};
                                nThen(function (waitFor) {
                                    Object.keys(drive.sharedFolders || {}).forEach(function (id) {
                                        Cryptpad.getSharedFolder({ id: id }, waitFor(function (f) { shared[id] = f; }));
                                    });
                                }).nThen(function () { arrived(Utils.Hash, all, drive, shared); });
                            });
                        });
                    });
                    sframeChan.on('EV_TV_LOGIN', toLogin);
                }
            });
        });
    });
});
