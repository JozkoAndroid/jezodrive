// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Remote control helper (sandbox origin). It has the same origin as the
// reader's inner page and the Office/diagram/PDF frames inside it, so it can
// scroll them, press their buttons and hide their bars.
(function () {
    var type = window.location.hash.slice(1);
    var log = window.TVLOG = []; // for tests
    // an object, never plain text: the site's own reader parses texts as JSON
    var tell = function (what) { window.parent.postMessage({ tv: what }, '*'); };
    var reader = function () {
        var P = window.parent;
        for (var i = 0; i < P.frames.length; i++) {
            try {
                if (P.frames[i].location.pathname === '/' + type + '/inner.html' && P.frames[i].document.body) { return P.frames[i]; }
            } catch (e) { /* other origin */ }
        }
    };
    var each = function (w, fn) {
        try { void w.document.body; fn(w); } catch (e) { return; }
        for (var i = 0; i < w.frames.length; i++) { each(w.frames[i], fn); }
    };
    var STEP = 0.6; // of the visible part

    var slides = function (w, dir) {
        var b = w.document.querySelector(dir > 0 ? '#cp-app-slide-modal-right' : '#cp-app-slide-modal-left');
        if (b) { b.click(); }
        log.push('slide');
    };
    // OnlyOffice draws on a canvas: use its own functions. true = done.
    var office = function (w, vert, dir) {
        var done = false;
        each(w, function (x) {
            var ed = x.editor || (x.Asc && x.Asc.editor);
            if (done || !ed) { return; }
            if (type === 'sheet' && ed.wb) {
                done = true;
                var ws = ed.wb.getWorksheet();
                if (vert) { ws.scrollVertical(dir * 15); } else { ws.scrollHorizontal(dir * 5); }
                log.push('sheet row ' + ws.visibleRange.r1);
            } else if (type === 'doc' && ed.WordControl) {
                done = true;
                var W = ed.WordControl, el = W.m_oEditor.HtmlElement;
                if (vert) { W.m_oScrollVerApi.scrollByY(dir * el.clientHeight * STEP); } else { W.m_oScrollHorApi.scrollByX(dir * el.clientWidth * STEP); }
                log.push('doc y ' + Math.round(W.m_dScrollY));
            } else if (type === 'presentation' && ed.WordControl) {
                done = true;
                if (!window.TVSHOW) { return; } // the show has not started yet
                var D = ed.WordControl.DemonstrationManager, n = D.SlideNum + dir;
                if (n >= 0 && n < ed.getCountPages()) { ed[dir > 0 ? 'DemonstrationNextSlide' : 'DemonstrationPrevSlide'](); }
                log.push('show ' + (D.SlideNum + 1) + '/' + ed.getCountPages());
            }
        });
        return done;
    };
    var scroll = function (w, vert, dir) {
        var best, area = 0;
        each(w, function (x) {
            var root = x.document.scrollingElement;
            [root].concat([].slice.call(x.document.querySelectorAll('div,section,main,ul'))).forEach(function (e) {
                if (!e || !e.clientHeight) { return; }
                var st = x.getComputedStyle(e), o = vert ? st.overflowY : st.overflowX;
                var more = vert ? e.scrollHeight - e.clientHeight : e.scrollWidth - e.clientWidth;
                var a = e.clientHeight * e.clientWidth;
                if (more > 4 && a > area && (/auto|scroll/.test(o) || (e === root && o !== 'hidden'))) { best = e; area = a; }
            });
        });
        if (!best) { log.push('fits'); return; }
        if (vert) { best.scrollTop += dir * best.clientHeight * STEP; } else { best.scrollLeft += dir * best.clientWidth * STEP; }
        log.push('scroll ' + Math.round(vert ? best.scrollTop : best.scrollLeft));
    };
    var onKey = function (k) { // true = handled, the reader must not see it
        if (k === 10009 || k === 27) { tell('back'); return true; }
        var w = reader();
        if (!w || k < 37 || k > 40) { return true; } // view only: no other key gets through
        var vert = k === 38 || k === 40, dir = k > 38 ? 1 : -1;
        if (type === 'slide') { slides(w, dir); } else if (!office(w, vert, dir)) { scroll(w, vert, dir); }
        return true;
    };
    window.addEventListener('message', function (e) {
        if (e.source === window.parent && e.data && e.data.tvKey) { onKey(e.data.tvKey); }
    });

    var loaded = function (w) {
        var L = w.document.querySelector('#cp-loading');
        if (!w.document.querySelector('.cp-toolbar') || (L && !L.classList.contains('cp-loading-hidden'))) { return false; }
        if (['doc', 'sheet', 'presentation'].indexOf(type) === -1) { return true; }
        // Office shows its own loading message after the site's
        var done = false;
        each(w, function (x) {
            var ed = x.editor || (x.Asc && x.Asc.editor);
            if (ed && ed.isDocumentLoadComplete) { done = true; }
        });
        return done;
    };
    var show = false;
    setInterval(function () {
        var w = reader();
        if (!w) { return; }
        if (!w.document.getElementById('tv-css')) {
            var s = w.document.createElement('style');
            s.id = 'tv-css';
            s.textContent = '.cp-toolbar-container { display: none !important; }';
            w.document.head.appendChild(s);
        }
        each(w, function (x) {
            if (!x.tvHook) {
                x.tvHook = true;
                x.addEventListener('keydown', function (e) {
                    if (e.isTrusted && onKey(e.keyCode)) { e.preventDefault(); e.stopImmediatePropagation(); }
                }, true);
                // slides also listen to the release of a key
                ['keyup', 'keypress'].forEach(function (n) {
                    x.addEventListener(n, function (e) { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
                });
            }
            // PowerPoint: its own full screen show, once the slides are there
            // (started earlier it stays white or breaks the opening of the file)
            if (type === 'presentation' && !show && x.PE && x.editor && x.editor.isDocumentLoadComplete) {
                show = true;
                setTimeout(function () { x.PE.getController('Statusbar').onPreview(0); window.TVSHOW = true; }, 1000);
            }
        });
        if (!window.TVREADY && loaded(w)) { window.TVREADY = true; tell('loaded'); }
    }, 250);
}());
