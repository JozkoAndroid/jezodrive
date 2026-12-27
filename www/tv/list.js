// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Draws the list: three cards in a row, the chosen one yellow. Runs on the main
// origin, so titles only ever go in as text (hyperscript), never as HTML.
define([
    '/common/common-icons.js',
    '/common/hyperscript.js',
    '/customize/messages.js',
    '/tv/text.js'
], function (Icons, h, Messages, T) {
    var COLS = 3;
    var TOP = 220, HEAD = 92, ROW = 196, GAP = 36, END = 80; // px, as in tv.css
    Icons.add({ image: 'image', video: 'film', audio: 'music', star: 'star' });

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
        if (it.folder) {
            var f = h('div.card.folder', { role: 'option' }, [
                h('span.icon', Icons.get(it.shared ? 'drive-shared-folder' : 'folder')),
                h('span.words', [h('span.title', it.title), h('span.meta', T.count(it.count))])
            ]);
            if (it.color) { f.querySelector('.icon').style.color = it.color; }
            return f;
        }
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

    return function (page) {
        var lines = [];  // from top to bottom: logo, headings, rows of cards
        var rows = [];   // only the rows
        var row = 0, col = 0;

        // view: { title, above, sections: [[heading, cards], ...], empty }
        var layout = function (view) {
            var y = TOP;
            lines = [{ y: 0, height: TOP, top: view }];
            rows = [];
            view.sections.forEach(function (s) {
                if (!s[1].length) { return; }
                if (s[0]) {
                    lines.push({ y: y, height: HEAD, head: s[0] });
                    y += HEAD;
                }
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
            var e = l.top ? (l.top.title ?
                h('div.where', [h('span.above', l.top.above), h('h1', l.top.title)]) :
                h('div.logo', { role: 'img', 'aria-label': 'JezoDrive' })) :
                l.head ? h('h2', l.head) : h('div.row', l.cards.map(card));
            e.style.top = l.y + 'px';
            return e;
        };
        // The chosen row stays in the middle. Only rows near the screen are
        // drawn: a drive with thousands of documents is as fast as a small one.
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
        var current = function () { return rows[row] && rows[row].cards[col]; };
        return {
            current: current,
            // id: the card to stand on (else the first one)
            show: function (view, id) {
                page.classList.add('still'); // no movement while it appears
                page.textContent = '';
                layout(view);
                row = col = 0;
                rows.forEach(function (r, y) {
                    r.cards.forEach(function (c, x) { if (c.id === id) { row = y; col = x; } });
                });
                if (rows.length) { draw(); } else {
                    page.style.transform = '';
                    page.appendChild(make(lines[0]));
                    page.appendChild(h('p.empty', view.empty));
                }
                setTimeout(function () { page.classList.remove('still'); }, 60);
            },
            move: function (down, right) {
                var r = row + down, c = col + right;
                if (!rows[r] || c < 0 || c >= COLS || (!down && !rows[r].cards[c])) { return; }
                row = r;
                col = Math.min(c, rows[r].cards.length - 1);
                draw();
            }
        };
    };
});
