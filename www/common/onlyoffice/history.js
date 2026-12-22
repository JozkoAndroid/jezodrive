// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

define([
    'jquery',
    '/common/common-interface.js',
    '/common/hyperscript.js',
    '/common/common-icons.js',
], function ($, UI, h, Icons) {
    //var ChainPad = window.ChainPad;
    var History = {};

    History.sortCpIndex = function (hashes) {
        return Object.keys(hashes).map(Number).sort((a, b) => {
            return a-b;
        });
    };

    History.loadHistoryData = (cfg) => {
        const {
            sframeChan, mainRtChannel, downloadId,
            currentCp, nextCp, href, password
        } = cfg;

        return new Promise((resolve, reject) => {
            // New CP: use this cp's rtChannel
            if (currentCp?.rtChannel) {
                // Load all messages from currentCp.rtChannel
                sframeChan.query('Q_GET_FULL_HISTORY', {
                    href, password, // get secret from other pad (template)
                    channel: currentCp.rtChannel,
                    isDownload: downloadId,
                    full: true
                }, function (err, data) {
                    if (err) { return void reject(err); }
                    resolve(data);
                });
                return;
            }

            // Old CP or no CP: use mainRtChannel
            if (!mainRtChannel) {
                return void reject('EINVAL');
            }

            // No CP and no nextCp hash
            if (!currentCp?.file && !nextCp?.hash) {
                // Load all messages from mainRtChannel
                sframeChan.query('Q_GET_FULL_HISTORY', {
                    href, password, // get secret from other pad (template)
                    channel: mainRtChannel,
                    isDownload: downloadId,
                    full: true
                }, function (err, data) {
                    if (err) { return void reject(err); }
                    resolve(data);
                });
                return;
            }

            // If we have a startHash or an endHash, use
            // the GET_HISTORY_RANGE command
            let startHash = currentCp?.hash || 'NONE';
            let endHash = nextCp?.hash;

            if (currentCp?.hash || nextCp?.hash) {
                sframeChan.query('Q_GET_HISTORY_RANGE', {
                    href, password, // get secret from other pad (template)
                    channel: mainRtChannel,
                    lastKnownHash: endHash,
                    toHash: startHash,
                    isDownload: downloadId,
                }, function (err, data) {
                    if (err || !Array.isArray(data.messages)) {
                        return void reject(err || 'EINVAL');
                    }
                    let msgs = data.messages;
                    if (data.messages[0].serverHash === startHash) {
                        msgs.shift();
                    }
                    resolve(msgs);
                });
                return;
            }

            // If we have a checkpoint as initial document (no startHash
            // and no nextCp hash)
            if (currentCp?.file && !currentCp?.hash) {
                // Load all messages from mainRtChannel
                sframeChan.query('Q_GET_FULL_HISTORY', {
                    href, password, // get secret from other pad (template)
                    channel: mainRtChannel,
                    isDownload: downloadId,
                    full: true
                }, function (err, data) {
                    if (err) { return void reject(err); }
                    resolve(data);
                });
                return;
            }

            reject('INVALID_CP');
        });


    };

    History.create = function (common, config) {
        if (!config.$toolbar) { return void console.error("config.$toolbar is undefined");}
        if (History.loading) { return void console.error("History is already being loaded..."); }
        History.loading = true;
        var $toolbar = config.$toolbar;
        var sframeChan = common.getSframeChannel();
        History.readOnly = common.getMetadataMgr().getPrivateData().readOnly || !common.isLoggedIn();

        if (!config.onlyoffice || !config.setHistory || !config.onCheckpoint || !config.onPatch) {
            throw new Error("Missing config element");
        }

        const ooMessages = {};

        const hashes = config.onlyoffice.hashes;
        const mainRtChannel = config.onlyoffice.channel;
        const ctime = config.onlyoffice.ctime;

        const sortedCp = History.sortCpIndex(hashes);

        let cpIdx = sortedCp.length - 1;
        let msgIdx = 0;

        const onClose = function () { config.setHistory(false); };
        const onRevert = function () { config.onRevert(); };

        // JezoDrive: the same bar as in the other apps
        // (sframe-common-history.js): Older | slider | Newer, the date of
        // the version shown, Restore and Close. A version is the end of an
        // editing session (changes by the same person less than 2 minutes
        // apart), across all checkpoints; older checkpoints load when the
        // oldest loaded version is reached. This replaced the checkpoint
        // dropdown ("0.x"), the one-change arrows, Snapshot and Share.
        const cpAt = (c) => sortedCp[c] || 0;
        const loadMessages = (c = cpIdx) => {
            return new Promise((resolve, reject) => {
                let cpId = cpAt(c);
                if (Array.isArray(ooMessages[cpId])) {
                    return void resolve(ooMessages[cpId]);
                }
                let currentCp = hashes[cpId];
                let nextCp = hashes[sortedCp[c + 1]];
                History.loadHistoryData({
                    sframeChan,
                    mainRtChannel, hashes, sortedCp, currentCp, nextCp
                }).then(data => {
                    data.unshift(void 0);
                    ooMessages[cpId] = data;
                    resolve(data);
                }).catch(reject);
            });
        };

        const $hist = $toolbar.find('.cp-toolbar-history');
        $hist.addClass('cp-history-oo jd-hist');
        const $bottom = $toolbar.find('.cp-toolbar-bottom');
        const Messages = common.Messages;

        config.setHistory(true);
        $hist.html('').css('display', 'flex');
        $bottom.hide();

        const GAP = 2 * 60 * 1000;
        const minCp = mainRtChannel ? -1 : 0;
        let oldestCp = cpIdx; // oldest checkpoint loaded
        let versions = []; // { c, m, t }: checkpoint index, message index, time
        const timeOf = (x) => {
            const t = x ? +new Date(x) : 0;
            return isNaN(t) ? 0 : t;
        };
        const buildVersions = () => {
            const flat = [];
            for (let c = oldestCp; c <= sortedCp.length - 1; c++) {
                const msgs = ooMessages[cpAt(c)] || [];
                // A checkpoint itself (an imported file, for example) is a
                // version when no change leads to it
                const before = ooMessages[cpAt(c - 1)];
                if (hashes[cpAt(c)] && (c === minCp || (before && before.length <= 1))) {
                    flat.push({ c, m: 0, t: timeOf(hashes[cpAt(c)].time), start: true });
                }
                for (let m = 1; m < msgs.length; m++) {
                    flat.push({ c, m, t: timeOf(msgs[m]?.time), a: msgs[m]?.author });
                }
            }
            versions = flat.filter((v, i) => {
                const n = flat[i + 1];
                return !n || v.start || n.a !== v.a || !v.t || !n.t || n.t - v.t > GAP;
            });
            const lastC = sortedCp.length - 1;
            const lastMsgs = ooMessages[cpAt(lastC)] || [];
            const lastM = Math.max(0, lastMsgs.length - 1);
            const last = versions[versions.length - 1];
            if (!last || last.c !== lastC || last.m !== lastM) {
                versions.push({ c: lastC, m: lastM, t: timeOf(lastMsgs[lastM]?.time || hashes[cpAt(lastC)]?.time || ctime) });
            }
        };

        // Show checkpoint c at message m in the editor
        const goTo = (c, m) => {
            if (c === cpIdx && m === msgIdx) { return; }
            const msgs = ooMessages[cpAt(c)] || [];
            if (c === cpIdx && m > msgIdx) {
                for (let j = msgIdx + 1; j <= m; j++) {
                    if (msgs[j]) { config.onPatch(msgs[j]); }
                }
            } else {
                config.onPatchBack(hashes[cpAt(c)] || {}, msgs.slice(1, m + 1));
            }
            cpIdx = c;
            msgIdx = m;
        };

        const older = h('button.btn.jd-hist-older', { type: 'button', title: Messages.history_prev }, [
            Icons.get('history-prev'), h('span', Messages.jd_hist_older)
        ]);
        const newer = h('button.btn.jd-hist-newer', { type: 'button', title: Messages.history_next }, [
            h('span', Messages.jd_hist_newer), Icons.get('history-next')
        ]);
        const slider = h('input.jd-hist-slider', {
            type: 'range', min: 0, max: 0, step: 1, value: 0,
            'aria-label': Messages.jd_hist_versions
        });
        const when = h('span.jd-hist-when');
        const restore = h('button.btn.btn-primary.jd-hist-restore', {
            type: 'button', title: Messages.history_restoreTitle
        }, [ Icons.get('history-restore'), h('span', Messages.history_restore) ]);
        const close = h('button.btn.jd-hist-close', { type: 'button', title: Messages.history_closeTitle }, [
            Icons.get('close'), h('span', Messages.history_close)
        ]);
        const spin = h('span.jd-hist-loading', { style: 'display: none;' }, [
            Icons.get('loading', { class: 'cp-loadmore-loading' })
        ]);
        $hist.append([
            h('div.jd-hist-nav', [ older, h('div.jd-hist-mid', [
                slider, h('div.jd-hist-label', { 'aria-live': 'polite' }, [ when ])
            ]), newer ]),
            h('div.jd-hist-actions', [ spin, restore, close ])
        ]);

        const fmt = (t) => {
            if (!t) { return ''; }
            const d = new Date(t);
            const opts = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
            if (d.getFullYear() !== new Date().getFullYear()) { opts.year = 'numeric'; }
            try { return d.toLocaleString(Messages._languageUsed || undefined, opts); }
            catch (e) { return d.toLocaleString(); }
        };

        let pos = 0;
        let timer;
        let loadingOlder = false;
        const flush = () => {
            if (!timer) { return; }
            clearTimeout(timer);
            timer = undefined;
            const v = versions[pos];
            if (v) { goTo(v.c, v.m); }
        };
        let show;
        const loadOlder = () => {
            if (loadingOlder || oldestCp <= minCp) { return; }
            loadingOlder = true;
            $(spin).show();
            const keep = versions[pos];
            loadMessages(oldestCp - 1).then(() => {
                oldestCp--;
                buildVersions();
                let nv = versions.findIndex(v => v.c === keep.c && v.m === keep.m);
                show(nv === -1 ? 0 : nv, true);
            }).catch(err => {
                console.error(err);
                oldestCp = minCp; // stop trying
                show(pos, true);
            }).finally(() => {
                loadingOlder = false;
                $(spin).hide();
            });
        };
        // v: index in versions; same: only refresh the bar
        show = (v, same) => {
            if (!versions.length) { return; }
            v = Math.max(0, Math.min(versions.length - 1, v));
            const changed = v !== pos;
            pos = v;
            const ver = versions[v];
            const latest = v === versions.length - 1;
            slider.max = String(versions.length - 1);
            slider.value = String(v);
            $(when).text((latest ? Messages.jd_hist_current + ' · ' : '') + fmt(ver.t));
            older.disabled = v === 0 && oldestCp <= minCp;
            newer.disabled = latest;
            restore.disabled = latest || History.readOnly;
            if (changed && !same) {
                // Dragging the slider: load the version once it stops
                clearTimeout(timer);
                timer = setTimeout(flush, 350);
            }
            if (v === 0) { loadOlder(); }
        };

        var onKeyDown, onKeyUp;
        var closeUI = function () {
            clearTimeout(timer);
            $hist.hide().removeClass('jd-hist');
            $bottom.show();
            $(window).trigger('resize');
            $(window).off('keydown', onKeyDown);
            $(window).off('keyup', onKeyUp);
        };

        $(older).click(() => { show(pos - 1); });
        $(newer).click(() => { show(pos + 1); });
        $(slider).on('input change', () => { show(Number(slider.value)); });
        onKeyDown = function (e) {
            if (e.target === slider) { return; }
            var p = function () { e.preventDefault(); };
            if (e.which === 37) { p(); return void show(pos - 1); } // Left
            if (e.which === 39) { p(); return void show(pos + 1); } // Right
            if (e.which === 27) { p(); return void $(close).click(); }
        };
        onKeyUp = function (e) { e.stopPropagation(); };
        $(window).on('keydown', onKeyDown).on('keyup', onKeyUp).focus();

        $(close).click(function () {
            History.loading = false;
            onClose();
            closeUI();
        });
        $(restore).click(function () {
            flush();
            UI.confirm(Messages.history_restorePrompt, function (yes) {
                if (!yes) { return; }
                closeUI();
                History.loading = false;
                onRevert();
                UI.log(Messages.history_restoreDone);
            });
        });

        // Load the latest checkpoint; the editor already shows its end
        older.disabled = newer.disabled = restore.disabled = true;
        loadMessages().then((msgs) => {
            msgIdx = msgs.length - 1;
            buildVersions();
            pos = versions.length - 1;
            show(pos, true);
        }).catch(err => {
            console.error(err);
            UI.warn(Messages.error);
        });
    };

    return History;
});

