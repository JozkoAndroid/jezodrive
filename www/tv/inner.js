// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The list of documents (runs on the sandbox origin): three cards in a row,
// arrows move the yellow card, OK opens it, Back closes the app.
define([
    '/components/nthen/index.js',
    '/common/sframe-common.js',
    '/common/common-interface.js',
    '/common/common-icons.js',
    '/common/hyperscript.js',
    '/customize/messages.js',
    '/tv/text.js'
], function (nThen, SFCommon, UI, Icons, h, Messages, T) {
    var OK = 13, LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, BACK = 10009, ESC = 27;
    var COLS = 3, RECENT = 6;
    var TOP = 220, HEAD = 92, ROW = 196, GAP = 36, END = 80; // px, as in tv.css
    Icons.add({ image: 'image', video: 'film', audio: 'music', star: 'star' });

    var common, chan;
    var lines = [];  // what is on the page from top to bottom: headings and rows of cards
    var rows = [];   // only the rows
    var row = 0, col = 0;
    var ready = false, opening = false;
    var page = document.getElementById('page');
    var note = document.getElementById('note');

    var kind = function (it) { // picture, video ... of an uploaded file
        if (it.type !== 'file') { return; }
        var m = /^(image|video|audio)\//.exec(it.fileType || '');
        if (m) { return m[1]; }
        var end = (/\.([a-z0-9]+)$/i.exec(it.title) || ['', ''])[1].toLowerCase();
        if (/pdf/.test(it.fileType || '') || end === 'pdf') { return 'pdf'; }
        if (/^(png|jpe?g|gif|webp|svg)$/.test(end)) { return 'image'; }
        if (/^(mp4|webm|mov|m4v)$/.test(end)) { return 'video'; }
        return (/^(mp3|wav|ogg|m4a|flac)$/).test(end) ? 'audio' : 'file';
    };
    var day = function (time) {
        if (!time) { return ''; }
        var d = new Date(time), now = new Date();
        var ago = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
        if (ago < 1) { return T.today; }
        if (ago === 1) { return T.yesterday; }
        var o = { day: 'numeric', month: 'short' };
        if (d.getFullYear() !== now.getFullYear()) { o.year = 'numeric'; }
        return d.toLocaleDateString(T.lang === 'en' ? 'en-GB' : T.lang, o);
    };
    var card = function (it) {
        var k = kind(it);
        var icon = { image: 'image', video: 'video', audio: 'audio', pdf: 'file-pad', file: 'file' }[k] ||
            (it.type === 'code' ? 'code-pad' : it.type);
        var when = day(it.atime);
        return h('div.card', { role: 'option' }, [
            h('span.icon', Icons.get(icon)),
            h('span.words', [
                h('span.title', it.title || T.file),
                h('span.meta', (k ? T[k] : (Messages.type[it.type] || T.file)) + (when ? ' · ' + when : ''))
            ]),
            it.star ? h('span.star', Icons.get('star')) : undefined
        ]);
    };

    var layout = function (items) {
        var starred = items.filter(function (x) { return x.star; });
        var rest = items.filter(function (x) { return !x.star; });
        var y = TOP;
        lines = [{ y: 0, height: TOP, logo: true }];
        rows = [];
        [[T.starred, starred], [T.recent, rest.slice(0, RECENT)], [T.older, rest.slice(RECENT)]].forEach(function (s) {
            if (!s[1].length) { return; }
            lines.push({ y: y, height: HEAD, head: s[0] });
            y += HEAD;
            for (var i = 0; i < s[1].length; i += COLS) {
                var r = { y: y, height: ROW, cards: s[1].slice(i, i + COLS) };
                lines.push(r);
                rows.push(r);
                y += ROW + GAP;
            }
            y += 12;
        });
        lines.end = y - GAP + END;
    };
    var make = function (l) {
        var e = l.logo ? h('div.logo', { role: 'img', 'aria-label': 'JezoDrive' }) :
            l.head ? h('h2', l.head) : h('div.row', l.cards.map(card));
        e.style.top = l.y + 'px';
        return e;
    };
    // The chosen row stays in the middle. Only rows near the screen are drawn,
    // so a drive with thousands of documents is as fast as a small one.
    var draw = function () {
        var H = window.innerHeight, r = rows[row];
        var y = Math.max(0, Math.min(r.y + ROW / 2 - H / 2, lines.end - H));
        lines.forEach(function (l) {
            var near = l.y + l.height > y - H && l.y < y + 2 * H;
            if (near && !l.e) { l.e = make(l); page.appendChild(l.e); }
            if (!near && l.e) { l.e.remove(); l.e = null; }
        });
        page.querySelectorAll('.card.on').forEach(function (e) {
            e.classList.remove('on');
            e.removeAttribute('aria-selected');
        });
        var on = r.e.children[col];
        on.classList.add('on');
        on.setAttribute('aria-selected', 'true');
        page.style.transform = 'translateY(' + (-Math.round(y)) + 'px)';
    };
    var say = function (text) {
        note.textContent = text || '';
        note.hidden = !text;
    };

    var open = function () {
        var it = rows[row] && rows[row].cards[col];
        if (!it || opening) { return; }
        opening = true;
        say();
        chan.query('Q_TV_OPEN', { i: it.i }, function (err, res) { // answers only when it failed
            opening = false;
            say(T.offline);
            return err || res;
        }, { timeout: -1 });
    };
    var move = function (r, c) {
        if (opening || !rows[r] || c < 0 || c >= COLS) { return; }
        if (r === row && !rows[r].cards[c]) { return; }
        row = r;
        col = Math.min(c, rows[r].cards.length - 1);
        say();
        draw();
    };
    window.addEventListener('keydown', function (e) {
        var k = e.keyCode;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k === BACK || k === ESC) {
            if (chan) { chan.event('EV_TV_EXIT'); }
        } else if (!ready) {
            // The site's own "still loading" screen with its Try again button
            var again = k === OK && document.querySelector('#cp-loading .jd-primary');
            if (again) { again.click(); }
        } else if (k === OK) {
            if (!e.repeat) { open(); }
        } else if (k === LEFT) { move(row, col - 1);
        } else if (k === RIGHT) { move(row, col + 1);
        } else if (k === UP) { move(row - 1, col);
        } else if (k === DOWN) { move(row + 1, col); }
    }, true);

    nThen(function (waitFor) {
        var added = waitFor();
        if (document.body) { UI.addLoadingScreen(); }
        added();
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
            var items = (res && res.data) || [];
            layout(items);
            if (rows.length) {
                rows.forEach(function (r, y) {
                    r.cards.forEach(function (c, x) { if (c.i === res.last) { row = y; col = x; } });
                });
                page.classList.add('still'); // no movement while it appears
                draw();
                setTimeout(function () { page.classList.remove('still'); }, 100);
            } else {
                page.appendChild(make(lines[0]));
                page.appendChild(h('p.empty', err || !res || res.error ? T.offline : T.empty));
            }
            ready = true;
            UI.removeLoadingScreen();
            window.TVREADY = true;
        });
    });
});
