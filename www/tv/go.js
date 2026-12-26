// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Goes to another TV page, but only when the server answers. While the site is
// being updated it is down for a minute or two, and the browser's own error
// page has nothing the remote control could press.
define([], function () {
    return function (url, onFail) {
        var done = false;
        var end = function (ok) {
            if (done) { return; }
            done = true;
            if (!ok) { return void onFail(); }
            if (url) { window.location.replace(url); } else { window.location.reload(); }
        };
        setTimeout(end, 10000);
        window.fetch('/tv/leave.js', { cache: 'no-store' }).then(function (r) { end(r.ok); }, function () { end(false); });
    };
});
