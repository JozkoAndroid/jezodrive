// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Admin > Overview: the owner's everyday page. Space (15 GB for all accounts
// together, disk, MEGA, last backup and test restore), every account with
// its usage and limit (set a limit, delete, restore), the limit for new
// accounts, invitation links and where to restore a deleted document.
// Added to www/admin/inner.js by two lines marked "JezoDrive". It uses only
// CryptPad's own admin commands; the server status comes from
// /jd-status.json (deploy/bin/jezodrive-status).

define([
    'jquery',
    '/common/hyperscript.js',
    '/common/common-util.js',
    '/common/common-hash.js',
    '/common/common-interface.js',
    '/common/clipboard.js',
    '/customize/messages.js',
    '/customize/application_config.js',
    '/components/nthen/index.js',
], function ($, h, Util, Hash, UI, Clipboard, Messages, AppConfig, nThen) {
    const GB = 1024 * 1024 * 1024;
    const TOTAL = AppConfig.jdTotalStorage || 15 * GB;
    const MEGA_FREE = 20; // GB, MEGA's free plan

    const size = (bytes) => {
        if (typeof bytes !== 'number' || isNaN(bytes)) { return '?'; }
        if (bytes >= GB) { return (Math.round(bytes / GB * 10) / 10) + ' GB'; }
        if (bytes >= 1024 * 1024) { return Math.round(bytes / 1024 / 1024) + ' MB'; }
        return Math.max(0, Math.round(bytes / 1024)) + ' KB';
    };
    const gbValue = (bytes) => Math.round(bytes / GB * 10) / 10;
    const when = (iso) => {
        if (!iso) { return Messages.jd_admin_never; }
        const d = new Date(iso);
        if (isNaN(+d)) { return Messages.jd_admin_never; }
        try {
            return d.toLocaleString(Messages._languageUsed || undefined,
                { dateStyle: 'medium', timeStyle: 'short' });
        } catch (e) { return d.toLocaleString(); }
    };
    const bar = (part, whole) => {
        const pct = whole > 0 ? Math.min(100, Math.round(part / whole * 100)) : 0;
        return h('span.jd-ov-bar', { 'aria-hidden': 'true' },
            h('span.jd-ov-bar-fill', { style: `width:${pct}%` }));
    };

    const add = (ctx) => {
        const { sidebar, blocks, sframeCommand, common, APP } = ctx;
        const priv = common.getMetadataMgr().getPrivateData();
        const myKey = priv.edPublic;

        // Shared state, refreshed by load().
        const state = { accounts: [], limits: {}, def: 0, status: null };
        const onLoad = Util.mkEvent();

        const ask = (cmd, data) => new Promise((resolve) => {
            sframeCommand(cmd, data, (err, res) => resolve({ err, res }));
        });

        const load = () => {
            const accounts = {};
            nThen(w => {
                ask('INSTANCE_STATUS').then(w(({ res }) => {
                    const st = Array.isArray(res) && res[0];
                    if (st) { APP.instanceStatus = st; }
                }));
                ask('GET_LIMITS').then(w(({ res }) => {
                    const l = Array.isArray(res) && res[0];
                    state.limits = (l && typeof l === 'object') ? l : {};
                    delete state.limits.message;
                    delete state.limits.location;
                }));
                ask('GET_ALL_USERS').then(w(({ res }) => {
                    const all = (Array.isArray(res) && res[0]) || {};
                    Object.keys(all).forEach(k => {
                        const u = all[k] || {};
                        const key = u.edPublic || k;
                        accounts[key] = {
                            key, name: u.name || u.alias || '?', block: u.block, isAdmin: false
                        };
                    });
                }));
                // This frame's own origin (the sandbox): nginx serves the file
                // on both domains. A bare path would resolve against the
                // document's <base>, the main domain, and CORS would block it.
                fetch(window.location.origin + '/jd-status.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null)
                    .catch(() => null).then(w(js => { state.status = js; }));
            }).nThen(w => {
                const st = APP.instanceStatus || {};
                state.def = typeof st.defaultStorageLimit === 'number' ? st.defaultStorageLimit : 0;
                (st.admins || []).forEach(a => {
                    if (!a || !a.edPublic) { return; }
                    const cur = accounts[a.edPublic] || { key: a.edPublic, name: a.name || '?' };
                    cur.isAdmin = true;
                    if (a.edPublic === myKey && priv.accountName) { cur.name = priv.accountName; }
                    accounts[a.edPublic] = cur;
                });
                Object.values(accounts).forEach(acc => {
                    ask('GET_USER_TOTAL_SIZE', acc.key).then(w(({ res }) => {
                        acc.usage = Array.isArray(res) ? res[0] : undefined;
                    }));
                    ask('GET_PIN_LOG_STATUS', acc.key).then(w(({ res }) => {
                        const s = Array.isArray(res) && res[0];
                        acc.pinArchived = Boolean(s && s.archived && !s.live);
                    }));
                    // An account that never opened its drive has a login
                    // (block) but no pin list: deleting it archives the login.
                    if (acc.block) {
                        ask('GET_DOCUMENT_STATUS', acc.block).then(w(({ res }) => {
                            const s = Array.isArray(res) && res[0];
                            acc.blockArchived = Boolean(s && s.archived && !s.live);
                        }));
                    }
                });
            }).nThen(() => {
                state.accounts = Object.values(accounts).map(acc => {
                    acc.deleted = Boolean(acc.pinArchived || acc.blockArchived);
                    const custom = state.limits[acc.key];
                    acc.custom = custom && typeof custom.limit === 'number' ? custom.limit : undefined;
                    acc.limit = typeof acc.custom === 'number' ? acc.custom : state.def;
                    return acc;
                }).sort((a, b) => (b.isAdmin - a.isAdmin) || String(a.name).localeCompare(String(b.name)));
                onLoad.fire();
            });
        };

        // Space given out: the limits of all accounts that are not deleted.
        const allocated = (changeKey, newLimit) => state.accounts.reduce((sum, acc) => {
            if (acc.deleted) { return sum; }
            return sum + (acc.key === changeKey ? newLimit : acc.limit);
        }, 0);
        const used = () => state.accounts.reduce((s, a) => s + (a.deleted ? 0 : (a.usage || 0)), 0);
        const overMsg = (wanted) => Messages._getKey('jd_admin_overTotal',
            [size(wanted), size(TOTAL)]);

        // 1. Space
        sidebar.addItem('jd-ov-space', cb => {
            const table = h('table.jd-ov-facts');
            const render = () => {
                const st = state.status || {};
                const b = st.backup || {};
                const rt = b.restore_test || null;
                const pd = st.purge_deleted || null;
                const given = allocated();
                const u = used();
                const row = (label, value, extra) => h('tr', [
                    h('th', { scope: 'row' }, label),
                    h('td', [h('span.jd-ov-value', value), extra || ''])
                ]);
                const ok = (good) => h('span' + (good ? '.jd-ov-ok' : '.jd-ov-bad'),
                    good ? Messages.jd_admin_worked : Messages.jd_admin_failed);
                const rows = [
                    row(Messages.jd_admin_given, Messages._getKey('jd_admin_ofTotal', [size(given), size(TOTAL)]),
                        bar(given, TOTAL)),
                    row(Messages.jd_admin_usedAll, Messages._getKey('jd_admin_ofTotal', [size(u), size(TOTAL)]),
                        bar(u, TOTAL)),
                    row(Messages.jd_admin_disk, typeof st.disk_free_gb === 'number' ?
                        Messages._getKey('jd_admin_free', [st.disk_free_gb + ' GB', (st.disk_total_gb || 45) + ' GB']) : '?',
                        typeof st.disk_used_pct === 'number' ? bar(st.disk_used_pct, 100) : ''),
                    row(Messages.jd_admin_mega, typeof b.mega_used_gb === 'number' ?
                        Messages._getKey('jd_admin_ofTotal', [b.mega_used_gb + ' GB', (b.mega_total_gb ? Math.round(b.mega_total_gb) : MEGA_FREE) + ' GB']) :
                        (typeof b.mega_used_pct === 'number' ? b.mega_used_pct + ' %' : Messages.jd_admin_unknown),
                        typeof b.mega_used_pct === 'number' ? bar(b.mega_used_pct, 100) : ''),
                    st.backup_enabled === false ? row(Messages.jd_admin_backup, Messages.jd_admin_backupOff) :
                        row(Messages.jd_admin_backup, when(b.last_run || b.last_ok) + ' ',
                            b.result && b.result !== 'pending' ? ok(b.result === 'ok') : ''),
                    row(Messages.jd_admin_restoreTest, rt ? when(rt.time) + ' ' : Messages.jd_admin_never,
                        // The server's detail is English: only shown when it failed.
                        rt ? h('span', [ok(rt.result === 'ok'),
                            rt.result === 'ok' ? '' : h('small.jd-ov-detail', rt.detail || '')]) : ''),
                    row(Messages.jd_admin_purge, pd ? when(pd.last_run) + ' ' : Messages.jd_admin_never,
                        pd && pd.last_run ? ok(pd.result === 'success') : ''),
                ];
                $(table).empty().append(h('tbody', rows));
                if (!state.status) {
                    $(table).append(h('caption', Messages.jd_admin_noStatus));
                }
            };
            onLoad.reg(render);
            const refresh = blocks.activeButton('secondary', 'refresh', Messages.jd_admin_refresh, done => {
                load();
                onLoad.reg(function once() { done(true); onLoad.unreg(once); });
            }, true);
            cb(h('div.jd-ov', [table, blocks.nav([refresh])]));
        }, {
            title: Messages.jd_admin_space,
            hint: Messages._getKey('jd_admin_spaceHint', [size(TOTAL)])
        });

        // 2. Accounts
        sidebar.addItem('jd-ov-accounts', cb => {
            const table = blocks.table([
                Messages.jd_admin_name, Messages.jd_admin_used, Messages.jd_admin_limit, ''
            ], []);
            table.classList.add('jd-ov-accounts');
            const render = () => {
                const lines = state.accounts.map(acc => {
                    const name = h('span', [
                        h('span.jd-ov-name', acc.name),
                        acc.isAdmin ? h('small.jd-ov-tag', acc.key === myKey ? Messages.jd_admin_youTag : Messages.jd_admin_adminTag) : '',
                        acc.deleted ? h('small.jd-ov-tag.jd-ov-bad', Messages.jd_admin_deleted) : ''
                    ]);
                    const usage = h('span', [size(acc.usage), acc.deleted ? '' : bar(acc.usage || 0, acc.limit)]);
                    if (acc.deleted) {
                        const restore = blocks.activeButton('secondary', 'restore', Messages.jd_admin_restore, done => {
                            const reason = 'Admin > Overview';
                            (acc.pinArchived ? ask('RESTORE_ACCOUNT', { key: acc.key, reason }) :
                                Promise.resolve({})).then(({ err }) => {
                                if (err || !acc.block) { return { err }; }
                                // The login may still be in the archive.
                                return ask('GET_DOCUMENT_STATUS', acc.block).then(({ res }) => {
                                    const s = Array.isArray(res) && res[0];
                                    if (!s || !s.archived || s.live) { return {}; }
                                    return ask('RESTORE_ARCHIVED_BLOCK', { key: acc.block, reason });
                                });
                            }).then(({ err }) => {
                                done(!err);
                                if (err) { return void UI.warn(Messages.error); }
                                UI.log(Messages.ui_success);
                                load();
                            });
                        }, true);
                        return [name, usage, '-', restore];
                    }
                    const input = blocks.input({
                        type: 'number', min: 0.1, step: 0.1, value: gbValue(acc.limit),
                        'aria-label': Messages._getKey('jd_admin_limitFor', [acc.name]),
                        class: 'jd-ov-limit'
                    });
                    const save = blocks.activeButton('primary', '', Messages.jd_admin_save, done => {
                        const gb = parseFloat($(input).val());
                        if (!(gb > 0)) { done(false); return void UI.warn(Messages.jd_admin_badNumber); }
                        const limit = Math.round(gb * GB);
                        const wanted = allocated(acc.key, limit);
                        if (wanted > TOTAL) { done(false); return void UI.warn(overMsg(wanted)); }
                        ask('ADMIN_DECREE', ['SET_QUOTA', [acc.key, {
                            limit, plan: 'jezodrive', note: 'Admin > Overview'
                        }]]).then(({ err }) => {
                            done(!err);
                            if (err) { return void UI.warn(Messages.error); }
                            UI.log(Messages.saved);
                            load();
                        });
                    }, true);
                    const limitCell = h('span.jd-ov-limitcell', [input, h('span', 'GB'), save]);
                    let del = '';
                    if (acc.key !== myKey) {
                        del = blocks.button('danger', 'trash-full', Messages.jd_admin_delete);
                        Util.onClickEnter($(del), () => {
                            UI.confirm(Messages._getKey('jd_admin_deleteConfirm', [acc.name]), yes => {
                                if (!yes) { return; }
                                $(del).attr('disabled', 'disabled');
                                const reason = 'Admin > Overview';
                                ask('ARCHIVE_ACCOUNT', { key: acc.key, block: acc.block, reason }).then(r => {
                                    // ENOENT: the account never opened its drive (no pin
                                    // list). Archiving its login is all there is to delete.
                                    if (r.err === 'ENOENT' && acc.block) {
                                        return ask('ARCHIVE_BLOCK', { key: acc.block, reason });
                                    }
                                    return r;
                                }).then(({ err }) => {
                                    $(del).removeAttr('disabled');
                                    if (err) { return void UI.warn(Messages.error); }
                                    // Its space goes back to the shared 15 GB.
                                    ask('ADMIN_DECREE', ['RM_QUOTA', [acc.key]]).then(() => {
                                        UI.log(Messages.jd_admin_deletedDone);
                                        load();
                                    });
                                });
                            }, { ok: Messages.jd_admin_delete, okClass: 'btn.btn-danger' });
                        });
                    }
                    return [name, usage, limitCell, del];
                });
                table.updateContent(lines);
                // Phone: rows become cards; the labels name the cells (jd-admin.less).
                const labels = [Messages.jd_admin_name, Messages.jd_admin_used, Messages.jd_admin_limit, ''];
                $(table).find('tbody tr, tr').each((i, tr) => {
                    $(tr).children('td').each((j, td) => { td.setAttribute('data-label', labels[j] || ''); });
                });
            };
            onLoad.reg(render);
            cb(blocks.block([table], 'jd-ov-table'));
        }, {
            title: Messages.jd_admin_accounts,
            hint: Messages._getKey('jd_admin_accountsHint', [size(TOTAL)])
        });

        // 3. Limit for new accounts (and accounts without their own limit)
        sidebar.addItem('jd-ov-default', cb => {
            const input = blocks.input({ type: 'number', min: 0.1, step: 0.1, class: 'jd-ov-limit',
                'aria-label': Messages.jd_admin_default });
            const save = blocks.activeButton('primary', '', Messages.jd_admin_save, done => {
                const gb = parseFloat($(input).val());
                if (!(gb > 0)) { done(false); return void UI.warn(Messages.jd_admin_badNumber); }
                const limit = Math.round(gb * GB);
                const wanted = state.accounts.reduce((s, a) => s + (a.deleted ? 0 :
                    (typeof a.custom === 'number' ? a.custom : limit)), 0);
                if (wanted > TOTAL) { done(false); return void UI.warn(overMsg(wanted)); }
                ask('ADMIN_DECREE', ['UPDATE_DEFAULT_STORAGE', [limit]]).then(({ err }) => {
                    done(!err);
                    if (err) { return void UI.warn(Messages.error); }
                    UI.log(Messages.saved);
                    load();
                });
            }, true);
            onLoad.reg(() => { $(input).val(gbValue(state.def)); });
            cb(h('span.jd-ov-limitcell', [input, h('span', 'GB'), save]));
        }, {
            title: Messages.jd_admin_default,
            hint: Messages.jd_admin_defaultHint
        });

        // 4. Invitation link
        sidebar.addItem('jd-ov-invite', cb => {
            const name = blocks.input({ type: 'text', class: 'jd-ov-invite-name',
                placeholder: Messages.jd_admin_inviteName, 'aria-label': Messages.jd_admin_inviteName });
            const out = h('div.jd-ov-invite-out');
            const make = blocks.activeButton('primary', 'add', Messages.jd_admin_inviteMake, done => {
                const alias = String($(name).val() || '').trim();
                if (!alias) { done(false); return void UI.warn(Messages.jd_admin_inviteNoName); }
                const wanted = allocated() + state.def;
                if (wanted > TOTAL) { done(false); return void UI.warn(overMsg(wanted)); }
                ask('CREATE_INVITATION', { alias, email: '' }).then(({ err, res }) => {
                    const id = Array.isArray(res) ? res[0] : res;
                    done(!err && typeof id === 'string');
                    if (err || typeof id !== 'string') { return void UI.warn(Messages.error); }
                    const url = priv.origin + Hash.hashToHref(id, 'register');
                    const copy = blocks.button('secondary', 'copy', Messages.jd_admin_copy);
                    Util.onClickEnter($(copy), () => {
                        Clipboard.copy(url, () => UI.log(Messages.genericCopySuccess));
                    });
                    $(out).empty().append([
                        h('p', Messages._getKey('jd_admin_inviteFor', [alias])),
                        h('div.cp-sidebar-input-block', [UI.dialog.selectable(url), copy]),
                        h('small', Messages.jd_admin_inviteOnce)
                    ]);
                    $(name).val('');
                });
            }, true);
            cb(h('div', [blocks.inputButton(name, make, { onEnterDelegate: true }), out]));
        }, {
            title: Messages.jd_admin_invite,
            hint: Messages.jd_admin_inviteHint
        });

        // 5. Restore a deleted document
        sidebar.addItem('jd-ov-restore-doc', cb => {
            const open = blocks.button('secondary', 'restore', Messages.jd_admin_restoreDocOpen);
            Util.onClickEnter($(open), () => {
                sidebar.openCategory('database');
                setTimeout(() => {
                    $('[data-item="document-metadata"] input').first().focus();
                });
            });
            cb(blocks.nav([open]));
        }, {
            title: Messages.jd_admin_restoreDoc,
            hint: Messages.jd_admin_restoreDocHint
        });

        load();
    };

    return {
        category: {
            icon: 'drive',
            name: Messages.jd_admin_overview,
            content: ['jd-ov-space', 'jd-ov-accounts', 'jd-ov-default', 'jd-ov-invite', 'jd-ov-restore-doc']
        },
        add
    };
});
