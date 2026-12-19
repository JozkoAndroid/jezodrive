// SPDX-License-Identifier: AGPL-3.0-or-later
// JezoDrive: readable copy of the owner's drive for the MEGA backup
// (docs/STORAGE.md). Builds the same zip as Settings > Download my drive in
// this browser, where the keys are, and hands it to the outer page, which
// signs it and posts it to /claude/readable (connector/lib/readable.js).
define([
    '/common/make-backup.js',
], function (Backup) {
    var R = {};
    var MAX = 1024 * 1024 * 1024; // the server takes up to 1 GiB
    var HOUR = 60 * 60 * 1000;
    var DAY = 20 * HOUR; // "once a day", a little early is fine
    var BIG = 100 * 1024 * 1024; // above this, a copy once a day is enough
    var SIZE = 'jd-readable-bytes';
    var LOCK = 'jd-readable-running';
    var running = false;

    var err = function (e, res) { return e || (res && res.error) || 'EUNKNOWN'; };

    R.isOwner = function (common) {
        return Boolean(common.isAdmin && common.isAdmin());
    };

    R.status = function (common, cb) {
        common.getSframeChannel().query('Q_JD_READABLE_STATUS', null, function (e, res) {
            if (e || !res || res.error) { return void cb(err(e, res)); }
            cb(null, res);
        });
    };

    // cb(error, { files, bytes, last })
    R.make = function (common, progress, cb) {
        if (running) { return void cb('EBUSY'); }
        running = true;
        var done = function (e, res) {
            running = false;
            try { localStorage.removeItem(LOCK); } catch (x) { /* no storage */ }
            cb(e, res);
        };
        try { localStorage.setItem(LOCK, String(Date.now())); } catch (x) { /* no storage */ }
        var sframeChan = common.getSframeChannel();
        var priv = common.getMetadataMgr().getPrivateData();
        sframeChan.query('Q_JD_READABLE_DATA', null, function (e, data) {
            if (e || !data || data.error) { return void done(err(e, data)); }
            data.common = common;
            Backup.create(data, common.getPad, priv.fileHost, function (blob, errors) {
                sframeChan.event('EV_CRYPTGET_DISCONNECT');
                if (!blob || !blob.size) { return void done('EEMPTY'); }
                if (blob.size > MAX) { return void done('ETOOBIG'); }
                sframeChan.query('Q_JD_READABLE_UPLOAD', {
                    blob: blob,
                    failed: (errors || []).length
                }, function (e2, res) {
                    if (e2 || !res || res.error) { return void done(err(e2, res)); }
                    done(null, res);
                }, { raw: true });
            }, progress || function () {}, common.getCache(), sframeChan);
        });
    };

    // Called by the drive: on a computer, in the background, while the drive
    // is open. A small drive is copied again when the last copy is an hour
    // old, so MEGA follows the drive closely; a big one (over 100 MB) once a
    // day. The server uploads each new copy to MEGA within minutes.
    R.auto = function (common) {
        if (!R.isOwner(common)) { return; }
        var mq = window.matchMedia && window.matchMedia('(pointer: fine)');
        if (!mq || !mq.matches) { return; } // not on phones: data and battery
        var check = function () {
            if (document.hidden || running) { return; }
            var bytes = 0;
            try {
                var t = Number(localStorage.getItem(LOCK));
                if (t && Date.now() - t < 30 * 60 * 1000) { return; } // another tab
                bytes = Number(localStorage.getItem(SIZE)) || 0;
            } catch (x) { /* no storage */ }
            var every = bytes > BIG ? DAY : HOUR;
            R.status(common, function (e, s) {
                if (e) { return void console.warn('Readable copy: status', e); }
                if (s.last && Date.now() - new Date(s.last).getTime() < every) { return; }
                R.make(common, null, function (e2, res) {
                    if (e2) { return void console.warn('Readable copy failed', e2); }
                    try { localStorage.setItem(SIZE, String(res.bytes || 0)); } catch (x) { /* no storage */ }
                    console.log('Readable copy saved', res);
                });
            });
        };
        setTimeout(check, 2 * 60 * 1000);
        setInterval(check, 20 * 60 * 1000);
    };

    return R;
});
