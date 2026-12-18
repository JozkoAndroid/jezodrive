// JezoDrive: settings and a save hook for the pdf.js viewer (see scripts/build-pdfjs.sh).
(function () {
    'use strict';
    var onLoaded = function (e) {
        if (!e.detail || e.detail.source !== window) { return; }
        var opts = window.PDFViewerApplicationOptions;
        opts.set('disablePreferences', true);
        opts.set('enableSignatureEditor', true);
        opts.set('enableSplitMerge', true);
        opts.set('enableHighlightFloatingButton', true);
        opts.set('enableNewAltTextWhenAddingImage', false);
    };
    document.addEventListener('webviewerloaded', onLoaded);

    // Our style fixes (jd-viewer.css), after viewer.css. A <link>, because the
    // viewer's CSP blocks inline styles.
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'jd-viewer.css';
    (document.head || document.documentElement).appendChild(css);
    try { window.parent.document.addEventListener('webviewerloaded', onLoaded); } catch (e) {}

    // Unsaved edits: annotations, form fields or page changes.
    window.jdHasChanges = function () {
        var app = window.PDFViewerApplication;
        return !!(app && app.pdfDocument && app._hasChanges());
    };

    // After a save the page reloads with the new version: no "leave page?" prompt.
    // Registered before the viewer's own handler, so it runs first.
    var saved = false;
    window.addEventListener('beforeunload', function (e) {
        if (saved) { e.stopImmediatePropagation(); }
    });
    window.jdSaveFailed = function () { saved = false; };

    // The edited PDF as bytes, built the same way as the viewer's own Save.
    window.jdGetBytes = function () {
        var app = window.PDFViewerApplication;
        var dm = app.downloadManager;
        var download = dm.download;
        return new Promise(function (resolve, reject) {
            dm.download = function (data) { saved = true; resolve(data); };
            app.downloadOrSave().catch(reject);
        }).finally(function () { dm.download = download; });
    };
})();
