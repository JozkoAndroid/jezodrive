// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

define([
    'jquery',
    '/common/common-interface.js',
    '/common/common-util.js',
    '/common/hyperscript.js',
    '/customize/messages.js',
    '/components/nthen/index.js',
    '/common/common-icons.js',
    //'/components/chainpad-json-validator/json-ot.js',

    '/components/chainpad/chainpad.dist.js',
], function ($, UI, Util, h, Messages, nThen, Icons, ChainPad /* JsonOT */) {
    //var ChainPad = window.ChainPad;
    var History = {};

    History.create = function (common, config) {
        if (!config.$toolbar) { return void console.error("config.$toolbar is undefined");}
        if (History.loading) { return void console.error("History is already being loaded..."); }
        if (History.state) { return void console.error("Already loaded"); }
        History.loading = true;
        History.state = true;
        var $toolbar = config.$toolbar;
        var $hist = $toolbar.find('.cp-toolbar-history');
        $hist.addClass('cp-history-init');

        if (!config.applyVal || !config.setHistory || !config.onLocal || !config.onRemote) {
            throw new Error("Missing config element: applyVal, onLocal, onRemote, setHistory");
        }

        var getStates = function (rt) {
            var states = [];
            var b = rt.getAuthBlock();
            if (b) { states.unshift(b); }
            while (b.getParent()) {
                b = b.getParent();
                states.unshift(b);
            }
            return states;
        };

        var createRealtime = function (config) {
            return ChainPad.create({
                userName: 'history',
                validateContent: function (content) {
                    try {
                        JSON.parse(content);
                        return true;
                    } catch (e) {
                        console.log('Failed to parse, rejecting patch');
                        return false;
                    }
                },
                initialState: '',
                logLevel: config.debug ? 2 : 0,
                noPrune: true
            });
        };

        var fillChainPad = function (realtime, messages) {
            messages.forEach(function (m) {
                realtime.message(m);
            });
        };

        var realtime;
        var states = [];
        var patchWidth = 0;
        var c = 0;//states.length - 1;

        var getIndex = function (i) {
            return states.length - 1 + i;
        };
        var getRank = function (idx) {
            return idx - states.length + 1;
        };
        // Get the author or group of author linked to a state
        var getAuthor = function (idx, semantic) {
            if (semantic === 1 || !config.extractMetadata) {
                return states[idx].author;
            }
            try {
                var val = JSON.parse(states[idx].getContent().doc);
                var md = config.extractMetadata(val);
                var users = Object.keys(md.users || {}).sort();
                return users.join();
            } catch (e) {
                console.error(e);
                return states[idx].author;
            }
        };

        // JezoDrive: the version bar is our own (display() below): Older,
        // a slider, Newer, the date and author of the version shown,
        // Restore and Close. A step is one editing session: changes to the
        // content by the same person less than 2 minutes apart. Changes to
        // the metadata only (someone opened the document) are no version.
        // The upstream bar had six arrow buttons and two coloured rows.
        var GAP = 2 * 60 * 1000;
        var versions = []; // indexes in states, oldest first
        var keyCache = {};
        var editAt = {}; // version index -> its last content change
        var timeOf = function (st) {
            var t = st && st.time ? +new Date(st.time) : 0;
            return isNaN(t) ? 0 : t;
        };
        var keyOf = function (i) {
            var st = states[i];
            var id = st.serverHash || st.hashOf;
            if (id && keyCache[id] !== undefined) { return keyCache[id]; }
            var key;
            try {
                key = st.getContent().doc;
                if (config.extractMetadata) {
                    var c = JSON.parse(key);
                    if (Array.isArray(c)) {
                        var m = c[c.length - 1];
                        if (m && typeof(m.metadata) === 'object') { c = c.slice(0, -1); }
                    } else if (c && typeof(c) === 'object') {
                        c = Object.assign({}, c);
                        delete c.metadata;
                    }
                    key = JSON.stringify(c);
                }
            } catch (e) { key = 'i' + i; }
            if (id) { keyCache[id] = key; }
            return key;
        };
        var buildVersions = function () {
            versions = [];
            editAt = {};
            var last = states.length - 1;
            if (last < 1) { return; }
            var changes = [];
            var prev;
            for (var i = 1; i <= last; i++) {
                var k = keyOf(i);
                if (k !== prev) { changes.push(i); }
                prev = k;
            }
            // A change ends where the next one starts. Consecutive changes by
            // the same person less than GAP apart are one session.
            changes.forEach(function (start, n) {
                var next = changes[n + 1];
                if (next && states[next].author === states[start].author &&
                    timeOf(states[next]) && timeOf(states[next]) - timeOf(states[start]) <= GAP) {
                    return;
                }
                var end = next ? next - 1 : last;
                editAt[end] = start;
                versions.push(end);
            });
        };
        var refreshBar = function () { buildVersions(); };

        var allMessages = [];
        var lastKnownHash;
        var isComplete = false;
        var loadMoreHistory = function (config, common, cb) {
            if (isComplete) { return void cb ('EFULL'); }
            var realtime = createRealtime(config);
            var sframeChan = common.getSframeChannel();

            sframeChan.query('Q_GET_HISTORY_RANGE', {
                lastKnownHash: lastKnownHash,
                sharedFolder: config.sharedFolder
            }, function (err, data) {
                if (err) { return void console.error(err); }
                if (data && data.error) {
                    return void cb(data.error);
                }
                if (!Array.isArray(data.messages)) { return void console.error('Not an array!'); }
                lastKnownHash = data.lastKnownHash;
                isComplete = data.isFull;
                var messages = (data.messages || []).map(function (obj) {
                    return obj;
                });

                // We're supposed to receive 2 checkpoints. If the result is only ONE message
                // and this message is a checkpoint, it means it's the last message of the history
                // (and this is a trimmed history)
                if (messages.length === 1) {
                    var parsed = JSON.parse(messages[0].msg);
                    if (parsed[0] === 4) {
                        isComplete = true;
                    }
                }
                if (config.debug) { console.log(data.messages); }
                Array.prototype.unshift.apply(allMessages, messages); // Destructive concat
                fillChainPad(realtime, allMessages);
                cb (null, realtime, data.isFull);
            });
        };

        // config.setHistory(bool, bool)
        // - bool1: history value
        // - bool2: reset old content?
        var render = function (val) {
            if (typeof val === "undefined") { return; }
            try {
                config.applyVal(val);
            } catch (e) {
                // Probably a parse error
                console.error(e);
            }
        };
        var onClose = function () {
            config.setHistory(false, true);
        };

        var onRevert = function () {
            // Before we can restore the current version, we need to update metadataMgr
            // so that it will uses the snapshots from the realtime version!
            // Restoring the snapshots to their old version would go against the
            // goal of having snapshots
            if (config.getLastMetadata) {
                var metadataMgr = common.getMetadataMgr();
                var lastMd = config.getLastMetadata() || {};
                var _snapshots = lastMd.snapshots;
                var _users = lastMd.users;
                var md = Util.clone(metadataMgr.getMetadata());
                md.snapshots = _snapshots;
                md.users = _users;
                metadataMgr.updateMetadata(md);
            }

            // And now we can properly restore the content
            var closed = config.setHistory(false, false);
            if (!closed) {
                return void UI.alert(Messages.history_cantRestore);
            }
            config.onLocal();
            config.onRemote();
            return true;
        };

        config.setHistory(true);

        var $bottom = $toolbar.find('.cp-toolbar-bottom');
        var $cke = $toolbar.find('.cke_toolbox_main');

        $hist.html('').css('display', 'flex');
        $bottom.hide();
        $cke.hide();

        var spinner = UI.makeSpinner($hist);
        spinner.spin();

        let closeAll = () => {
            History.state = false;
            $hist.hide();
            $bottom.show();
            $cke.show();
            $(window).trigger('resize');
        };

        var update = function (newRt) {
            realtime = newRt;
            if (!realtime) { return []; }
            states = getStates(realtime);
            refreshBar();
            return states;
        };

        var $loadMore, $time, get;

        // Get the content of the selected version, and change the version number
        var loading = false;
        var loadMore = function (cb) {
            if (loading) { return; }
            loading = true;
            $loadMore.find('.cp-loadmore-ellipsis').hide();
            $loadMore.find('.cp-loadmore-loading').show();

            loadMoreHistory(config, common, function (err, newRt, isFull) {
                if (err === 'EFULL') {
                    $loadMore.off('click').hide();
                    get(c);
                    return;
                }
                loading = false;
                if (err) { return void console.error(err); }
                update(newRt);
                $loadMore.find('.cp-loadmore-ellipsis').show();
                $loadMore.find('.cp-loadmore-loading').hide();
                get(c);
                if (isFull) {
                    $loadMore.off('click').hide();
                }
                if (cb) { cb(); }
            });
        };

        // semantic === 1 : group by user
        // semantic === 2 : group by "group of users"
        get = function (i, blockOnly, semantic) {
            i = parseInt(i);
            if (isNaN(i)) { return; }
            if (i > 0) { i = 0; }
            if (i < -(states.length - 2)) { i = -(states.length - 2); }

            var idx = getIndex(i);
            if (semantic && i !== c) {
                // If semantic is true, jump to the next patch from a different netflux ID
                var author = getAuthor(idx, semantic);
                var forward = i > c;
                for (var j = idx; (j > 0 && j < states.length ); (forward ? j++ : j--)) {
                    if (author !== getAuthor(j, semantic)) {
                        break;
                    }
                    idx = j;
                    i = getRank(idx);
                }
            }

            // JezoDrive: older history loads from display() (show), which
            // keeps its place in the version list

            if (blockOnly) { return states[idx]; }

            var val = states[idx].getContent().doc;
            c = i;
            $hist.find('.cp-toolbar-history-next, .cp-toolbar-history-previous')
                .prop('disabled', '');
            if (c === -(states.length-1)) {
                $hist.find('.cp-toolbar-history-previous').prop('disabled', 'disabled');
            }
            if (c === 0) {
                $hist.find('.cp-toolbar-history-next').prop('disabled', 'disabled');
            }
            var $pos = $hist.find('.cp-history-timeline-pos');
            var p = 100 * (1 - (-(c - 1) / (states.length-1)));
            $pos.css('left', p+'%');
            $pos.css('width', patchWidth+'%');

            // Display the version when the full history is loaded
            // Note: the first version is always empty and probably can't be displayed, so
            // we can consider we have only states.length - 1 versions
            var time = states[idx].time;
            if (time) {
                $time.text(new Date(time).toLocaleString());
            } else { $time.text(''); }

            if (config.debug) {
                console.log(states[idx]);
                var ops = states[idx] && states[idx].getPatch() && states[idx].getPatch().operations;
                if (Array.isArray(ops)) {
                    ops.forEach(function (op) { console.log(op); });
                }
            }

            return val || '';
        };

        /*
        var getNext = function (step) {
            return typeof step === "number" ? get(c + step) : get(c + 1);
        };
        var getPrevious = function (step) {
            return typeof step === "number" ? get(c - step) : get(c - 1);
        };
        */

        // Create the history toolbar (JezoDrive: see buildVersions)
        var display = function () {
            $hist.html('').addClass('jd-hist');
            $hist.removeClass('cp-history-init');

            var older = h('button.btn.jd-hist-older', { type: 'button', title: Messages.history_prev }, [
                Icons.get('history-prev'), h('span', Messages.jd_hist_older)
            ]);
            var newer = h('button.btn.jd-hist-newer', { type: 'button', title: Messages.history_next }, [
                h('span', Messages.jd_hist_newer), Icons.get('history-next')
            ]);
            var slider = h('input.jd-hist-slider', {
                type: 'range', min: 0, max: 0, step: 1, value: 0,
                'aria-label': Messages.jd_hist_versions
            });
            var when = h('span.jd-hist-when');
            var who = h('span.jd-hist-who');
            var label = h('div.jd-hist-label', { 'aria-live': 'polite' }, [when, who]);
            var restore = h('button.btn.btn-primary.jd-hist-restore', {
                type: 'button',
                title: config.drive ? Messages.history_restoreDriveTitle : Messages.history_restoreTitle
            }, [ Icons.get('history-restore'), h('span', Messages.history_restore) ]);
            var close = h('button.btn.jd-hist-close', { type: 'button', title: Messages.history_closeTitle }, [
                Icons.get('close'), h('span', Messages.history_close)
            ]);
            // loadMore() shows the spinner while older history loads
            var spin = h('span.jd-hist-loading', [
                h('span.cp-loadmore-ellipsis'),
                Icons.get('loading', { style: 'display: none;', class: 'cp-loadmore-loading' })
            ]);
            $loadMore = $(spin);

            $hist.append([
                h('div.jd-hist-nav', [ older, h('div.jd-hist-mid', [ slider, label ]), newer ]),
                h('div.jd-hist-actions', [ spin, restore, close ])
            ]);
            $time = $(when);

            var nameOf = function (idx) {
                if (config.drive || !config.extractMetadata) { return ''; }
                try {
                    var md = config.extractMetadata(JSON.parse(states[idx].getContent().doc));
                    var u = md && md.users && md.users[states[idx].author];
                    return (u && u.name) || '';
                } catch (e) { return ''; }
            };
            var fmt = function (t) {
                if (!t) { return ''; }
                var d = new Date(t);
                var opts = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
                if (d.getFullYear() !== new Date().getFullYear()) { opts.year = 'numeric'; }
                try { return d.toLocaleString(Messages._languageUsed || undefined, opts); }
                catch (e) { return d.toLocaleString(); }
            };
            var pos = 0;
            var show = function (v) {
                if (!versions.length) { return; }
                v = Math.max(0, Math.min(versions.length - 1, v));
                pos = v;
                var idx = versions[v];
                var at = editAt[idx] || idx;
                render(get(getRank(idx)));
                slider.max = String(versions.length - 1);
                slider.value = String(v);
                var latest = v === versions.length - 1;
                $(when).text((latest ? Messages.jd_hist_current + ' · ' : '') + fmt(timeOf(states[at])));
                var name = nameOf(at);
                $(who).text(name ? Messages._getKey('jd_hist_by', [name]) : '');
                older.disabled = v === 0 && isComplete;
                newer.disabled = latest;
                restore.disabled = latest || History.readOnly;
                // At the oldest loaded version: fetch older history
                if (v === 0 && !isComplete && !loading) {
                    var keep = states[idx];
                    loadMore(function () {
                        var j = states.indexOf(keep);
                        if (j === -1) {
                            j = states.findIndex(function (st) { return st.serverHash === keep.serverHash; });
                        }
                        var nv = versions.indexOf(j);
                        show(nv === -1 ? 0 : nv);
                    });
                }
            };

            var onKeyDown, onKeyUp;
            var closeUI = function () {
                closeAll();
                $hist.removeClass('jd-hist');
                $(window).off('keydown', onKeyDown);
                $(window).off('keyup', onKeyUp);
            };

            $(older).click(function () { show(pos - 1); });
            $(newer).click(function () { show(pos + 1); });
            $(slider).on('input change', function () { show(Number(slider.value)); });
            onKeyDown = function (e) {
                if (e.target === slider) { return; } // the slider moves by itself
                var p = function () { e.preventDefault(); };
                if (e.which === 37) { p(); return void show(pos - 1); } // Left
                if (e.which === 39) { p(); return void show(pos + 1); } // Right
                if (e.which === 27) { p(); $(close).click(); }
            };
            onKeyUp = function (e) { e.stopPropagation(); };
            $(window).on('keydown', onKeyDown).on('keyup', onKeyUp).focus();

            // Close & restore buttons
            $(close).click(function () {
                states = [];
                onClose();
                closeUI();
                UI.clearTooltipsDelay();
            });
            $(restore).click(function () {
                var restorePrompt = config.drive ? Messages.history_restoreDrivePrompt
                                                 : Messages.history_restorePrompt;
                UI.confirm(restorePrompt, function (yes) {
                    if (!yes) { return; }
                    var done = onRevert();
                    if (done) {
                        closeUI();
                        var restoreDone = config.drive ? Messages.history_restoreDriveDone
                                                       : Messages.history_restoreDone;
                        UI.log(restoreDone);
                    }
                });
            });

            // Show the latest version
            buildVersions();
            show(versions.length - 1);
            $(window).trigger('resize');
        };

        if (config.onOpen) {
            config.onOpen();
        }

        // Load all the history messages into a new chainpad object
        loadMoreHistory(config, common, function (err, newRt, isFull) {
            History.readOnly = common.getMetadataMgr().getPrivateData().readOnly;
            History.loading = false;
            if (err) {
                console.error(err);
                UI.warn(`${Messages.error}: ${err}`);
                closeAll();
                return;
            }
            update(newRt);
            display();
            if (isFull) {
                $loadMore.off('click').hide();
            }
        });
    };

    return History;
});


