// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Start page inside the TV app: opens the TV pages of JezoDrive as the whole
// page. Coming back here from there means "close the app".
(function () {
    var URL = 'https://jezodrive.duckdns.org/tv/';
    var TEXT = {
        en: ['No connection to JezoDrive.', 'Try again'],
        de: ['Keine Verbindung zu JezoDrive.', 'Nochmal versuchen'],
        sk: ['JezoDrive je nedostupný.', 'Skúsiť znova']
    };
    var words = TEXT[(navigator.language || 'en').slice(0, 2)] || TEXT.en;
    var $ = function (id) { return document.getElementById(id); };
    var exit = function () { window.tizen.application.getCurrentApplication().exit(); };

    var offline = function () {
        $('text').textContent = words[0];
        $('retry').textContent = words[1];
        $('offline').hidden = false;
        $('retry').focus();
    };
    var open = function () {
        $('offline').hidden = true;
        var done = false;
        var end = function (ok) {
            if (done) { return; }
            done = true;
            if (!ok) { return void offline(); }
            sessionStorage.setItem('opened', '1');
            window.location.href = URL + '?start=' + window.history.length;
        };
        setTimeout(end, 15000);
        fetch(URL, { mode: 'no-cors', cache: 'no-store' }).then(function () { end(true); }, function () { end(false); });
    };

    $('retry').addEventListener('click', open);
    window.addEventListener('keydown', function (e) { if (e.keyCode === 10009) { exit(); } });
    // The page can come back from memory (pageshow) or be loaded again
    window.addEventListener('pageshow', function (e) {
        if (e.persisted || sessionStorage.getItem('opened')) { return void exit(); }
        open();
    });
}());
