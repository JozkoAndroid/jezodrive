// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Remote control helper (sandbox origin). It has the same origin as the
// reader's inner page and the Office/diagram/PDF frames inside it, so it can
// scroll them, make them bigger and hide everything that is not the document.
(function () {
    var OK = 13, LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, BACK = 10009, ESC = 27;
    var BIG = window.screen.width, HIGH = window.screen.height;
    var STEP = 0.6; // of the visible part, for one press
    var type = window.location.hash.slice(1);
    var log = window.TVLOG = []; // for tests
    // an object, never plain text: the site's own reader parses texts as JSON
    var tell = function (what, more) { window.parent.postMessage({ tv: what, more: more }, '*'); };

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
    // The first frame inside the reader that has what is asked for
    var find = function (get) {
        var found, w = reader();
        if (w) { each(w, function (x) { found = found || get(x); }); }
        return found;
    };
    // Not a <style> element: the PDF viewer's security rules do not allow one
    var css = function (w, id, text) {
        var has = w.tvCss = w.tvCss || {};
        if (has[id]) { return; }
        has[id] = true;
        var sheet = new w.CSSStyleSheet();
        sheet.replaceSync(text);
        w.document.adoptedStyleSheets = w.document.adoptedStyleSheets.concat([sheet]);
    };
    var $ = function (sel) { return reader().document.querySelector(sel); };

    // Only the document stays: bars, buttons, side panels and messages go
    var CSS = {
        all: '.cp-toolbar-container, .alertify, .alertify-logs, .cp-help-container { display: none !important; } html, body { cursor: none !important; }',
        slide: '#cp-app-slide-modal-left, #cp-app-slide-modal-right, #cp-app-slide-modal-exit, .cp-app-slide-modal-button { opacity: 0 !important; }',
        pad: '.cp-pad-show, .cp-pad-hide, #cp-app-pad-toc, .cp-pad-toc, #cp-app-pad-comments, #cp-app-pad-resize { display: none !important; }' +
            '#cke_1_contents iframe.cke_wysiwyg_frame { width: 100% !important; max-width: none !important; margin: 0 !important; }',
        kanban: '#cp-kanban-controls { display: none !important; }' +
            '#cp-app-kanban-content { zoom: 1.9; padding: 20px !important; }' +
            '#cp-app-kanban-content .kanban-container-outer, #cp-app-kanban-content .kanban-container, #cp-app-kanban-content .kanban-board { height: auto !important; max-height: none !important; }' +
            '#cp-app-kanban-content .kanban-board-inner, #cp-app-kanban-content .kanban-drag { max-height: none !important; overflow: visible !important; }',
        form: '.cp-form-send-container, .cp-form-view-footer { display: none !important; } .cp-form-creator-content { zoom: 1.9; }',
        whiteboard: '#cp-app-whiteboard-controls { display: none !important; } #cp-app-whiteboard-container { overflow: hidden !important; } .cp-app-whiteboard-canvas-container, #cp-app-whiteboard-container canvas { border: 0 !important; }',
        file: 'body, #cp-app-file-content, #cp-app-file-download-view { background: #12100c !important; }' +
            '#cp-app-file-download-view, media-tag { display: block !important; position: fixed !important; inset: 0 !important; width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; margin: 0 !important; padding: 0 !important; }' +
            'media-tag img { position: absolute !important; left: 0; top: 0; max-width: none !important; max-height: none !important; transform-origin: 0 0; }' +
            'media-tag video { position: absolute; inset: 0; width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; object-fit: contain; }' +
            'media-tag audio { position: absolute; left: 50%; top: 50%; width: 800px; color-scheme: dark; transform: translate(-50%, -50%) scale(1.8); }' +
            'media-tag iframe { width: 100vw !important; height: 100vh !important; }'
    };
    // Office: the canvas over the whole screen, so its bars are behind it
    var OFFICE = '#editor_sdk { position: fixed !important; left: 0 !important; top: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 900 !important; }';
    var SHOW = '.preview-controls, #preview-controls-panel { display: none !important; } .asc-loadmask, .asc-window, .tip-window, .synch-tip-root { visibility: hidden !important; }';
    var PDF = '#toolbarContainer, .toolbar, #secondaryToolbar, #sidebarContainer, #loadingBar { display: none !important; } #viewerContainer { inset: 0 !important; background: #12100c; } body { background: #12100c !important; }';

    var editor = function () { return find(function (x) { return x.editor || (x.Asc && x.Asc.editor); }); };
    var pdf = function () { return find(function (x) { return x.PDFViewerApplication && x.PDFViewerApplication.pdfViewer && x.PDFViewerApplication; }); };

    // Glides to a new place in a fifth of a second. A slow TV draws fewer steps,
    // it does not take longer. Pressed again on the way: on from the goal.
    var gliding = {};
    var glide = function (key, from, by, max, set) {
        var start = window.performance.now(), w = reader();
        var goal = Math.max(0, Math.min(max, (gliding.key === key ? gliding.goal : from) + by));
        var me = gliding = { key: key, goal: goal };
        var step = function () {
            if (gliding !== me) { return; }
            var p = Math.min(1, (window.performance.now() - start) / 200);
            set(from + (goal - from) * (1 - Math.pow(1 - p, 3)));
            if (p < 1) { w.requestAnimationFrame(step); } else { gliding = {}; }
        };
        step();
        return goal;
    };

    // --- Moving a picture, a diagram or a board: all of it on the screen,
    // OK makes it bigger, the arrows then move it.
    var camera = function (size, apply, still) {
        var zoomed = false, x, y, s, shown;
        var put = function () {
            var b = size();
            var fit = Math.min(BIG / b.w, HIGH / b.h, 3);
            // a long narrow picture (a whole web page): zoomed in to its full width
            s = zoomed ? Math.max(fit * 2.2, Math.min(BIG / b.w, 3)) : fit;
            var keep = function (at, from, len, screen) { // no moving past the edge
                var half = screen / 2 / s;
                return len <= 2 * half ? from + len / 2 : Math.max(from + half, Math.min(from + len - half, at));
            };
            x = keep(x === undefined ? b.x + b.w / 2 : x, b.x, b.w, BIG);
            y = keep(y === undefined ? b.y + (zoomed && b.h * s > 3 * HIGH ? 0 : b.h / 2) : y, b.y, b.h, HIGH);
            var to = [s, BIG / 2 - x * s, HIGH / 2 - y * s], from = shown;
            shown = to;
            if (still || !from) { apply(to[0], to[1], to[2]); } else {
                gliding = {};
                glide('camera', 0, 1, 1, function (p) {
                    var at = to.map(function (v, i) { return from[i] + (v - from[i]) * p; });
                    shown = at;
                    apply(at[0], at[1], at[2]);
                });
            }
            log.push('camera ' + (zoomed ? 'in ' : 'all ') + s.toFixed(2) + ' ' + Math.round(x) + ',' + Math.round(y));
        };
        // A very long picture (a whole web page) would be a thin strip: start
        // at its top, in full width
        var first = size();
        if (first.h / first.w > 3) { zoomed = true; }
        return {
            put: put,
            zoom: function () { zoomed = !zoomed; x = y = undefined; put(); },
            move: function (vert, dir) {
                if (!zoomed) { return false; }
                if (vert) { y += dir * STEP * HIGH / s; } else { x += dir * STEP * BIG / s; }
                put();
                return true;
            }
        };
    };
    var cam;

    // --- Everything the browser scrolls itself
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
        var by = dir * STEP * (vert ? best.clientHeight : best.clientWidth);
        var goal = vert ? glide('down', best.scrollTop, by, best.scrollHeight - best.clientHeight, function (v) { best.scrollTop = v; }) :
            glide('right', best.scrollLeft, by, best.scrollWidth - best.clientWidth, function (v) { best.scrollLeft = v; });
        log.push('scroll ' + Math.round(goal));
    };
    // OK switches between big and bigger text. By class: the Markdown page is
    // drawn again now and then, a style set on it would be lost.
    var textZoom = function (w, page) {
        css(w, 'tv-zoom', page + ' { zoom: 1.9; } .tv-big ' + page + ' { zoom: 2.4; }');
        return function () { log.push('zoom ' + (w.document.documentElement.classList.toggle('tv-big') ? 'in' : 'out')); };
    };

    // --- What each type needs: ready (is it on the screen?), start (once,
    // returns what OK does, for the hint), ok, move (true = done)
    var WAIT = {}; // things to be done once
    var once = function (key, fn) { if (!WAIT[key]) { WAIT[key] = true; fn(); } };
    var since = function (key) { WAIT[key] = WAIT[key] || Date.now(); return Date.now() - WAIT[key]; };
    var officeReady = function () { var ed = editor(); return Boolean(ed && ed.isDocumentLoadComplete); };
    var fullOffice = function (ed) {
        each(reader(), function (x) { if (x.document.getElementById('editor_sdk')) { css(x, 'tv-office', OFFICE); } });
        try { ed.asc_setSpellCheck(false); } catch (e) { /* only in Word */ }
        try { ed.asc_SetViewRulers(false); } catch (e) { /* only in Word */ }
        try { if (ed.asc_Resize) { ed.asc_Resize(); } else { ed.Resize(); } } catch (e) { log.push('resize ' + e.message); }
    };

    // The uploaded file. Only there: the profile picture is a media-tag too
    var FILE = '#cp-app-file-download-view media-tag';
    var TYPES = {
        doc: {
            ready: officeReady,
            start: function () {
                var ed = editor();
                fullOffice(ed);
                ed.zoomFitToWidth();
                var full = ed.WordControl.m_nZoomValue, big = false;
                var set = function () { ed.zoom(big ? full : Math.round(full * 0.76)); log.push('zoom ' + ed.WordControl.m_nZoomValue); };
                this.ok = function () { big = !big; set(); };
                set();
                return 'zoom';
            },
            move: function (vert, dir) {
                var W = editor().WordControl, el = W.m_oEditor.HtmlElement;
                if (!vert) { W.m_oScrollHorApi.scrollByX(dir * el.clientWidth * STEP); log.push('doc x'); return true; }
                var goal = glide('doc', W.m_dScrollY, dir * el.clientHeight * STEP, W.m_dScrollY_max, function (v) { W.m_oScrollVerApi.scrollByY(v - W.m_dScrollY); });
                log.push('doc y ' + Math.round(goal));
                return true;
            }
        },
        sheet: {
            ready: function () { var ed = editor(); return officeReady() && Boolean(ed.wb); },
            start: function () {
                var ed = editor();
                fullOffice(ed);
                ed.asc_setZoom(1.9);
                var open = [];
                for (var i = 0; i < ed.asc_getWorksheetsCount(); i++) { if (!ed.asc_isWorksheetHidden(i)) { open.push(i); } }
                if (open.length < 2) { return ''; }
                this.ok = function () {
                    var next = open[(open.indexOf(ed.asc_getActiveWorksheetIndex()) + 1) % open.length];
                    ed.asc_showWorksheet(next);
                    ed.asc_setZoom(1.9);
                    tell('say', ed.asc_getWorksheetName(next));
                    log.push('sheet ' + next);
                };
                return 'nextSheet';
            },
            move: function (vert, dir) {
                var ws = editor().wb.getWorksheet(), v = ws.visibleRange;
                // Excel sheets never end: stop where the content does
                if (dir > 0 && (vert ? v.r2 >= ws.model.getRowsCount() : v.c2 >= ws.model.getColsCount())) { log.push('sheet end'); return true; }
                if (vert) { ws.scrollVertical(dir * Math.max(3, Math.round((v.r2 - v.r1) * STEP))); } else { ws.scrollHorizontal(dir * Math.max(1, Math.round((v.c2 - v.c1) * STEP))); }
                log.push('sheet row ' + ws.visibleRange.r1 + ' col ' + ws.visibleRange.c1);
                return true;
            }
        },
        presentation: {
            // PowerPoint: its own full screen show, once the slides are there
            // (started earlier it stays white or breaks the opening of the file)
            ready: function () {
                var x = find(function (x) { return x.PE && x.editor && x.editor.isDocumentLoadComplete && x; });
                if (!x) { return false; }
                once('show', function () {
                    css(x, 'tv-show', SHOW);
                    setTimeout(function () { x.PE.getController('Statusbar').onPreview(0); window.TVSHOW = true; }, 1000);
                });
                return Boolean(window.TVSHOW);
            },
            start: function () { return 'turn'; },
            ok: function () { this.move(true, 1); },
            move: function (vert, dir) {
                var ed = editor(), D = ed.WordControl.DemonstrationManager, n = D.SlideNum + dir;
                if (n >= 0 && n < ed.getCountPages()) { ed[dir > 0 ? 'DemonstrationNextSlide' : 'DemonstrationPrevSlide'](); }
                log.push('show ' + (D.SlideNum + 1) + '/' + ed.getCountPages());
                return true;
            }
        },
        slide: {
            start: function () { return 'turn'; },
            ok: function () { this.move(true, 1); },
            move: function (vert, dir) {
                var b = $(dir > 0 ? '#cp-app-slide-modal-right' : '#cp-app-slide-modal-left');
                if (b) { b.click(); }
                log.push('slide');
                return true;
            }
        },
        pad: {
            ready: function () { return Boolean(this.page()); },
            page: function () { return find(function (x) { return x.document.body.classList.contains('cke_editable') && x.document.documentElement; }); },
            start: function () {
                var w = this.page().ownerDocument.defaultView;
                css(w, 'tv-css', 'body { max-width: 800px !important; box-sizing: border-box !important; margin: 0 auto !important; }');
                this.ok = textZoom(w, 'body');
                return 'zoom';
            }
        },
        code: {
            // Markdown is drawn a moment after the text is there
            ready: function () {
                var page = $('#cp-app-code-preview-content');
                return since('text') > 2000 || Boolean(page && page.textContent.trim());
            },
            start: function () {
                var preview = $('#cp-app-code-preview'), page = $('#cp-app-code-preview-content');
                // Markdown: only the finished page. Plain code has none: the code itself
                if (preview && preview.clientWidth && page.textContent.trim()) {
                    css(reader(), 'tv-code', '#cp-app-code-container { display: none !important; } #cp-app-code-preview { flex: 1 !important; width: 100% !important; max-width: none !important; }' +
                        '#cp-app-code-preview-content { max-width: 800px !important; margin: 0 auto !important; padding: 16px 24px !important; box-sizing: border-box !important; }');
                    this.ok = textZoom(reader(), '#cp-app-code-preview-content');
                } else {
                    css(reader(), 'tv-code', '#cp-app-code-preview { display: none !important; } #cp-app-code-container { flex: 1 !important; width: 100% !important; max-width: none !important; } .CodeMirror { font-size: 28px !important; } .CodeMirror-cursors { display: none !important; }');
                    var cm = $('.CodeMirror');
                    cm.CodeMirror.refresh();
                    var big = false;
                    this.ok = function () { big = !big; cm.style.setProperty('font-size', big ? '38px' : '28px', 'important'); cm.CodeMirror.refresh(); };
                }
                return 'zoom';
            }
        },
        kanban: { start: function () { return ''; } },
        form: { start: function () { return ''; } },
        poll: { start: function () { return ''; } },
        whiteboard: {
            ready: function () { return Boolean(reader().APP && reader().APP.canvas); },
            start: function () {
                var canvas = reader().APP.canvas;
                canvas.setDimensions({ width: BIG, height: HIGH });
                cam = camera(function () {
                    var o = canvas.getObjects().map(function (e) { return e.getBoundingRect(true, true); });
                    if (!o.length) { return { x: 0, y: 0, w: BIG, h: HIGH }; }
                    var min = function (k) { return Math.min.apply(null, o.map(function (r) { return r[k]; })); };
                    var x = min('left') - 40, y = min('top') - 40;
                    return {
                        x: x, y: y,
                        w: Math.max.apply(null, o.map(function (r) { return r.left + r.width; })) + 40 - x,
                        h: Math.max.apply(null, o.map(function (r) { return r.top + r.height; })) + 40 - y
                    };
                }, function (s, x, y) { canvas.setViewportTransform([s, 0, 0, s, x, y]); });
                cam.put();
                this.ok = cam.zoom;
                return this.pages().length > 1 ? 'turnZoom' : 'zoom';
            },
            pages: function () { return [].slice.call(reader().document.querySelectorAll('.jd-wb-page-list .jd-wb-page')); },
            move: function (vert, dir) {
                if (cam.move(vert, dir)) { return true; }
                var p = this.pages(), at = p.findIndex(function (e) { return e.hasAttribute('aria-current'); });
                if (p[at + dir]) {
                    p[at + dir].click();
                    setTimeout(cam.put, 200);
                    tell('say', (at + dir + 1) + ' / ' + p.length);
                    log.push('page ' + (at + dir + 1));
                }
                return true;
            }
        },
        diagram: {
            graph: function () {
                var x = find(function (x) { return x.mxGraph && x.document.querySelector('.geDiagramContainer') && x; });
                if (!x) { return; }
                // draw.io keeps its graph to itself: note it when it draws or
                // when the mouse moves over it (it may have finished drawing before
                // we look). Per window: it can load twice.
                if (!x.tvNoted) {
                    x.tvNoted = true;
                    var note = function (P, name) {
                        var was = P[name];
                        P[name] = function () {
                            var g = this.graph || this;
                            if (g.container && g.container.classList && g.container.classList.contains('geDiagramContainer')) { x.tvGraph = g; }
                            return was.apply(this, arguments);
                        };
                    };
                    note(x.mxGraphView.prototype, 'validate');
                    note(x.mxGraphView.prototype, 'scaleAndTranslate');
                    note((x.Graph || x.mxGraph).prototype, 'isEventIgnored');
                }
                if (!x.tvGraph) {
                    x.dispatchEvent(new x.Event('resize'));
                    var box = x.document.querySelector('.geDiagramContainer');
                    ['pointermove', 'mousemove'].forEach(function (n) {
                        (box.querySelector('svg') || box).dispatchEvent(new x[n === 'mousemove' ? 'MouseEvent' : 'PointerEvent'](n, { bubbles: true, clientX: 9, clientY: 9 }));
                    });
                }
                return x.tvGraph;
            },
            // the drawing itself comes a moment after draw.io (an empty one never)
            ready: function () {
                var g = this.graph();
                if (!g) { return false; }
                return since('drawing') > 4000 || g.getGraphBounds().width > 1;
            },
            // draw.io loaded itself again after the start: take the new one
            changed: function () { return this.graph() !== this.used && this.ready(); },
            start: function () {
                var g = this.used = this.graph(), box = g.container;
                g.isEnabled = function () { return false; };
                cam = camera(function () {
                    var b = g.getGraphBounds(), v = g.view;
                    return {
                        x: b.x / v.scale - v.translate.x - 20, y: b.y / v.scale - v.translate.y - 20,
                        w: Math.max(b.width / v.scale, 1) + 40, h: Math.max(b.height / v.scale, 1) + 40
                    };
                }, function (s, x, y) {
                    box.style.overflow = 'hidden';
                    box.scrollTop = box.scrollLeft = 0;
                    g.view.scaleAndTranslate(s, x / s, y / s);
                    box.scrollTop = box.scrollLeft = 0;
                }, true); // draws everything again: one step is smoother than many
                cam.put();
                this.ok = cam.zoom;
                return 'zoom';
            }
        },
        file: {
            ready: function () {
                var tag = $(FILE);
                var load = tag && tag.querySelector('.mediatag-download-btn');
                if (load) { once('load', function () { load.click(); }); return false; } // big files wait for a click
                if (tag && tag.querySelector('button.btn:not(.mediatag-download-btn)')) { tell('problem', 'unknown'); return false; }
                var p = pdf();
                if (p) { return p.pdfViewer.pagesCount > 0; }
                if (tag && tag.querySelector('img[src$="/images/broken.png"]')) { once('broken', function () { tell('problem', 'gone'); }); return false; }
                var img = this.picture();
                if (img) { return img.complete && img.naturalWidth > 0; }
                return Boolean(tag && tag.querySelector('video, audio, pre'));
            },
            picture: function () { return $(FILE + ' img'); },
            start: function () {
                var p = pdf(), img = this.picture(), media = this.media();
                if (p) {
                    each(reader(), function (x) { if (x.PDFViewerApplication) { css(x, 'tv-pdf', PDF); } });
                    var v = p.pdfViewer, big = false, wide = v.getPageView(0).width > v.getPageView(0).height;
                    var set = function () {
                        v.currentScaleValue = 'page-width';
                        if (wide) { v.currentScaleValue = big ? 'page-width' : 'page-fit'; if (big) { v.currentScale *= 1.6; } }
                        else if (!big) { v.currentScale *= 0.76; }
                        log.push('zoom ' + v.currentScale.toFixed(2));
                    };
                    this.ok = function () { big = !big; set(); };
                    set();
                    if (!wide) { return 'zoom'; }
                    // Slides saved as PDF: one press, one page
                    this.turn = function (dir) {
                        if (big) { return false; }
                        var n = Math.max(1, Math.min(v.pagesCount, v.currentPageNumber + dir));
                        v.currentPageNumber = n;
                        tell('say', n + ' / ' + v.pagesCount);
                        log.push('page ' + n);
                        return true;
                    };
                    return v.pagesCount > 1 ? 'turnZoom' : 'zoom';
                }
                if (img) {
                    cam = camera(function () { return { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }; }, function (s, x, y) {
                        img.style.cssText = 'width:' + img.naturalWidth + 'px;height:' + img.naturalHeight + 'px;transform:translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
                    });
                    cam.put();
                    this.ok = cam.zoom;
                    return 'zoom';
                }
                if (media) {
                    media.controls = true;
                    var play = media.play();
                    if (play) { play.catch(function () { log.push('play waits for OK'); }); }
                    return media.tagName === 'AUDIO' ? 'sound' : 'play';
                }
                return '';
            },
            media: function () { return $(FILE + ' video, ' + FILE + ' audio'); },
            ok: function () {
                var m = this.media();
                if (!m) { return; }
                if (m.paused) { m.play(); } else { m.pause(); }
                log.push(m.paused ? 'pause' : 'play');
            },
            move: function (vert, dir) {
                var m = this.media();
                if (!m) { return Boolean(this.turn && this.turn(dir)); }
                if (!vert) { m.currentTime = Math.max(0, Math.min(m.duration || 0, m.currentTime + dir * 10)); }
                log.push('time ' + Math.round(m.currentTime));
                return true;
            }
        }
    };
    var T = TYPES[type] || {};

    var covered = false; // a message is over the open document: the keys are for it
    var onKey = function (k, repeat) { // view only: no key gets through to the reader
        if (k === BACK || k === ESC) { return void tell('back'); }
        if (!window.TVREADY || window.TVPROBLEM || covered) { return void tell('key', k); }
        if (k === OK) {
            if (T.ok && !repeat) { T.ok(); }
        } else if (k >= LEFT && k <= DOWN) {
            var vert = k === UP || k === DOWN, dir = (k === RIGHT || k === DOWN) ? 1 : -1;
            if (T.move && T.move(vert, dir)) { return; }
            if (cam) { cam.move(vert, dir); } else { scroll(reader(), vert, dir); }
        }
    };
    window.addEventListener('message', function (e) {
        if (e.source !== window.parent || !e.data) { return; }
        if (e.data.tvKey) { onKey(e.data.tvKey, e.data.repeat); }
        if (e.data.tvCover) { covered = true; }
    });

    // The site says that it cannot open the document: password, deleted ...
    var problem = function (w) {
        var L = w.document.querySelector('#cp-loading');
        if (!L || L.classList.contains('cp-loading-hidden')) { return; }
        if (L.querySelector('#cp-loading-password-prompt')) { return 'password'; }
        var m = L.querySelector('#cp-loading-message');
        if (m && m.style.display !== 'none' && m.textContent.trim() && !m.querySelector('.jd-loading-stuck') && !L.querySelector('.cp-loading-progress')) { return 'gone'; }
    };
    var opened = function (w) { // the site's own loading screen is gone
        var L = w.document.querySelector('#cp-loading');
        return Boolean(w.document.querySelector('.cp-toolbar')) && (!L || L.classList.contains('cp-loading-hidden'));
    };
    var started = false;
    setInterval(function () {
        var w = reader();
        if (!w) { return; }
        css(w, 'tv-css', CSS.all + (CSS[type] || ''));
        each(w, function (x) {
            if (x.tvHook) { return; }
            x.tvHook = true;
            x.addEventListener('keydown', function (e) {
                if (!e.isTrusted) { return; }
                e.preventDefault();
                e.stopImmediatePropagation();
                onKey(e.keyCode, e.repeat);
            }, true);
            // A text field with the focus opens the keyboard of the TV. The
            // editors ask for it again and again: they never get it.
            var writes = function (e) { return e.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.tagName); };
            css(x, 'tv-read', '[contenteditable] { -webkit-user-modify: read-only !important; }');
            var focus = x.HTMLElement.prototype.focus;
            x.HTMLElement.prototype.focus = function () { if (!writes(this)) { focus.apply(this, arguments); } };
            x.addEventListener('focusin', function (e) { if (writes(e.target)) { e.target.blur(); } }, true);
            if (writes(x.document.activeElement || x.document.body)) { x.document.activeElement.blur(); }
            // slides also listen to the release of a key
            ['keyup', 'keypress'].forEach(function (n) {
                x.addEventListener(n, function (e) { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
            });
        });
        var bad = problem(w);
        if (bad) {
            if (window.TVPROBLEM !== bad) { window.TVPROBLEM = bad; tell('problem', bad); }
            return;
        }
        window.TVPROBLEM = undefined;
        if (started) {
            try { if (T.changed && T.changed()) { T.start(); } } catch (e) { log.push('again ' + e.message); }
            return;
        }
        // The site repairs a stuck loading by loading the page again, which
        // would open its normal page. Here the viewer decides (Try again).
        w.jdLoadingStuck = function (cb) { cb(false); };
        try {
            if (!opened(w)) { return; }
            // Never wait for ever: better plain than not at all. Office and
            // uploaded files may really need longer.
            var late = !/^(doc|sheet|presentation|file)$/.test(type) && since('open') > 15000;
            if (T.ready && !late && !T.ready()) { return; }
            started = true;
            var can = T.start ? T.start() : '';
            setTimeout(function () { window.TVREADY = true; tell('loaded', can); }, 150);
        } catch (e) {
            log.push('start ' + e.message);
            if (started) { window.TVREADY = true; tell('loaded', ''); } // better plain than not at all
        }
    }, 100);
}());
