// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive: "Save as PDF or print" for the apps that had no print (kanban,
// whiteboard, form, diagram). The browser's print window offers "Save as
// PDF". Only the node given is printed: the rest of the page is hidden while
// printing and the node is removed afterwards.
define([
    'jquery',
    '/common/common-ui-elements.js',
    '/common/common-interface.js',
    '/customize/messages.js',
], function ($, UIElements, UI, Messages) {
    var Print = {};

    var css = [
        '@media screen { #jd-print-root { display: none !important; } }',
        // PDF pages (Office print): full width; jdNativePrint measures this
        '#jd-print-root img.jd-print-page { display: block; width: 100%; height: auto; }',
        '@media print {',
        '  html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }',
        '  body > *:not(#jd-print-root) { display: none !important; }',
        '  #jd-print-root { display: block !important; color: #000; font: 11pt/1.4 system-ui, sans-serif; }',
        '  #jd-print-root h1 { font-size: 18pt; margin: 0 0 12pt; }',
        '  #jd-print-root img.jd-print-image { display: block; max-width: 100%; max-height: 95vh; margin: 0 auto; object-fit: contain; }',
        '  #jd-print-root img.jd-print-image + img.jd-print-image { break-before: page; margin-top: 0; }',
        '  #jd-print-root .jd-print-columns { display: flex; flex-wrap: wrap; gap: 10pt; align-items: flex-start; }',
        '  #jd-print-root .jd-print-column { flex: 1 1 30%; min-width: 30%; border: 1px solid #999; border-radius: 6pt; padding: 8pt; break-inside: avoid; }',
        '  #jd-print-root .jd-print-column h2 { font-size: 12pt; margin: 0 0 6pt; }',
        '  #jd-print-root .jd-print-card { border: 1px solid #ccc; border-radius: 4pt; padding: 5pt 6pt; margin: 0 0 5pt; break-inside: avoid; }',
        '  #jd-print-root .jd-print-card p { margin: 0; }',
        '  #jd-print-root button, #jd-print-root .cp-form-edit-buttons-container, #jd-print-root .cp-form-creator-control { display: none !important; }',
        '  #jd-print-root.jd-print-pages img.jd-print-page { width: auto; max-width: 100%; max-height: 100vh; margin: 0 auto; break-after: page; }',
        '  #jd-print-root.jd-print-pages img.jd-print-page:last-child { break-after: auto; }',
        '  #jd-print-root .jd-print-rich img { max-width: 100%; height: auto; }',
        '  #jd-print-root .jd-print-rich table { border-collapse: collapse; }',
        '  #jd-print-root .jd-print-rich td, #jd-print-root .jd-print-rich th { border: 1px solid #999; padding: 3pt 5pt; }',
        '}'
    ].join('\n');

    var getRoot = function () {
        var $root = $('#jd-print-root');
        if ($root.length) { return $root; }
        $('<style>', { id: 'jd-print-style' }).text(css).appendTo('head');
        return $('<div>', { id: 'jd-print-root' }).appendTo('body');
    };

    // node: a DOM node (or a promise of one) built for paper
    Print.print = function (node) {
        Promise.resolve(node).then(function (n) {
            if (!n) { return void UI.warn(Messages.error); }
            var $root = getRoot().empty().append(n);
            // PDF pages carry their own margins
            var pages = $(n).is('.jd-print-pdf');
            $root.toggleClass('jd-print-pages', pages);
            var $page = pages ? $('<style>').text('@page { margin: 0; }').appendTo('head') : $();
            var clean = function () {
                window.removeEventListener('afterprint', clean);
                $root.empty().removeClass('jd-print-pages');
                $page.remove();
            };
            window.addEventListener('afterprint', clean);
            // Images must be decoded before the print copy is made
            var imgs = $root.find('img').toArray().map(function (img) {
                return img.decode ? img.decode().catch(function () {}) : Promise.resolve();
            });
            Promise.all(imgs).then(function () {
                window.focus();
                window.print();
            });
        }, function (err) {
            console.error(err);
            UI.warn(Messages.error);
        });
    };

    // A PDF (Office documents, which OnlyOffice prints as a PDF): each page
    // drawn as a picture, so printing works where the WebView shows no PDFs
    // (Android app). Resolves to the node for Print.print.
    Print.pdf = function (blob) {
        return new Promise(function (resolve, reject) {
            require.config({ paths: { 'pdfjs-dist': '/lib/pdfjs/legacy' } });
            require(['pdfjs-dist/build/pdf'], function (PDFJS) {
                var url = URL.createObjectURL(blob);
                var div = document.createElement('div');
                div.className = 'jd-print-pdf';
                PDFJS.getDocument(url).promise.then(function (doc) {
                    var i = 0;
                    var next = function () {
                        if (i >= doc.numPages) {
                            URL.revokeObjectURL(url);
                            return void resolve(div);
                        }
                        i++;
                        doc.getPage(i).then(function (page) {
                            // about 190 dpi on A4: sharp text, modest memory
                            var scale = Math.min(3, 1600 / page.getViewport(1).width);
                            var vp = page.getViewport(scale);
                            var canvas = document.createElement('canvas');
                            canvas.width = Math.floor(vp.width);
                            canvas.height = Math.floor(vp.height);
                            return page.render({
                                canvasContext: canvas.getContext('2d'),
                                viewport: vp
                            }).promise.then(function () {
                                var img = document.createElement('img');
                                img.className = 'jd-print-page';
                                img.src = canvas.toDataURL('image/jpeg', 0.92);
                                div.appendChild(img);
                                canvas.width = canvas.height = 0;
                                next();
                            });
                        }).catch(reject);
                    };
                    next();
                }, reject);
            }, reject);
        });
    };

    // src: one picture, or a list (whiteboard pages: one sheet each)
    Print.image = function (src, title) {
        var div = document.createElement('div');
        if (title) {
            var h = document.createElement('h1');
            h.textContent = title;
            div.appendChild(h);
        }
        (Array.isArray(src) ? src : [src]).forEach(function (s) {
            var img = document.createElement('img');
            img.className = 'jd-print-image';
            img.src = s;
            div.appendChild(img);
        });
        return div;
    };

    // Adds "Save as PDF or print" to the File menu; getNode returns the node
    // (or a promise of it) to print.
    Print.addButton = function (framework, getNode, feedback) {
        var $button = framework._.sfCommon.createButton('print', true);
        $button.click(function () {
            Print.print(getNode());
            if (feedback) { framework.feedback(feedback); }
            UI.clearTooltipsDelay();
        });
        framework._.toolbar.$drawer.append(UIElements.getEntryFromButton($button));
    };

    return Print;
});
