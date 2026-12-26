// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Closing the TV app. The remote page has no tizen object, so it goes back to
// the app's own start page, which closes the app when it is shown again.
define([], function () {
    // The TV app says where its start page is in the history (?start=1: first
    // entry). Kept in window.name: signing in clears sessionStorage.
    var start = /[?&]start=(\d+)/.exec(window.location.search);
    if (start) { window.name = 'tv-start-' + start[1]; }
    return function () {
        var at = Number((/^tv-start-(\d+)$/.exec(window.name) || [])[1]);
        if (at) { window.history.go(at - window.history.length); }
    };
});
