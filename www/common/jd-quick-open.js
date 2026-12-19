// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive: Quick open (Ctrl+K, or File > Open another document). Lists the
// documents in your drive, starred and most recent first; type to filter,
// Enter opens the chosen one in a new tab (a new window in the Windows app).
// The list comes from the outer page (sframe-common-outer.js,
// Q_JD_QUICK_LIST) with names and types only: the links stay there and
// EV_JD_QUICK_OPEN opens one by its number.
define([
    'jquery',
    '/common/hyperscript.js',
    '/common/common-interface.js',
    '/common/common-icons.js',
    '/customize/messages.js',
], function ($, h, UI, Icons, Messages) {
    var QO = {};
    var MAX = 40;
    var current;

    var norm = function (str) {
        return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    };

    var typeName = function (it) {
        if (it.type === 'file') {
            var ext = /\.([a-z0-9]{1,5})$/i.exec(it.title || '');
            return ext ? ext[1].toUpperCase() : (Messages.type.file || 'File');
        }
        return (Messages.type && Messages.type[it.type]) || it.type;
    };

    var when = function (atime) {
        if (!atime) { return ''; }
        var d = new Date(atime);
        var now = new Date();
        try {
            if (d.toDateString() === now.toDateString()) {
                return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
            }
            return d.toLocaleDateString(undefined, {
                day: 'numeric', month: 'short',
                year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric'
            });
        } catch (e) { return d.toLocaleDateString(); }
    };

    // Every word must be found in the name; names that start with the
    // search come first, then words that start with it, then the rest.
    var filter = function (items, query) {
        var q = norm(query).trim();
        if (!q) {
            var starred = items.filter(function (it) { return it.star; });
            var rest = items.filter(function (it) { return !it.star; });
            return starred.concat(rest).slice(0, MAX);
        }
        var words = q.split(/\s+/);
        return items.map(function (it) {
            var name = norm(it.title);
            var all = words.every(function (w) { return name.indexOf(w) !== -1; });
            if (!all) { return; }
            var score = name.indexOf(q) === 0 ? 0 :
                (new RegExp('(^|[^a-z0-9])' + words[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(name) ? 1 : 2);
            if (it.star) { score -= 0.5; }
            return { it: it, score: score };
        }).filter(Boolean).sort(function (a, b) {
            return (a.score - b.score) || (b.it.atime - a.it.atime);
        }).slice(0, MAX).map(function (x) { return x.it; });
    };

    QO.close = function () {
        if (!current) { return; }
        var c = current;
        current = undefined;
        $(c.root).remove();
        $(document).off('keydown.jdqo');
        if (c.focus && document.body.contains(c.focus)) {
            try { c.focus.focus(); } catch (e) {}
        }
    };

    // opts (optional): pick(url) receives the chosen document's view link
    // instead of opening it; types limits the list; title names the dialog.
    QO.open = function (common, opts) {
        opts = opts || {};
        if (current) { return void current.input.focus(); }
        var sframeChan = common.getSframeChannel();
        var items = [];
        var shown = [];
        var sel = 0;

        var input = h('input.jd-qo-input', {
            type: 'search',
            autocomplete: 'off',
            spellcheck: 'false',
            placeholder: Messages.jd_quick_placeholder,
            'aria-label': Messages.jd_quick_placeholder,
            'aria-controls': 'jd-qo-list',
            role: 'combobox',
            'aria-expanded': 'true'
        });
        var list = h('ul.jd-qo-list#jd-qo-list', { role: 'listbox' });
        var status = h('div.jd-qo-status', { 'aria-live': 'polite' }, Messages.loading);
        var panel = h('div.jd-qo-panel', { role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || Messages.jd_quick_title }, [
            opts.title ? h('div.jd-qo-head', opts.title) : undefined,
            h('div.jd-qo-field', [ Icons.get('search'), input ]),
            list,
            status,
            h('div.jd-qo-hint', Messages.jd_quick_hint)
        ]);
        var root = h('div.jd-qo', [ h('div.jd-qo-backdrop'), panel ]);
        current = { root: root, input: input, focus: document.activeElement };

        var openItem = function (it) {
            if (!it) { return; }
            if (typeof(opts.pick) === 'function') {
                return void sframeChan.query('Q_JD_QUICK_PICK', { i: it.i }, function (err, res) {
                    QO.close();
                    if (err || !res || res.error || !res.href) {
                        return void UI.warn(Messages.jd_embed_noView);
                    }
                    opts.pick(res.href);
                });
            }
            sframeChan.event('EV_JD_QUICK_OPEN', { i: it.i });
            QO.close();
        };
        var mark = function () {
            $(list).children().each(function (j, li) {
                var on = j === sel;
                $(li).toggleClass('jd-qo-sel', on).attr('aria-selected', on ? 'true' : 'false');
                if (on) {
                    $(input).attr('aria-activedescendant', li.id);
                    if (li.scrollIntoView) { li.scrollIntoView({ block: 'nearest' }); }
                }
            });
        };
        var render = function () {
            shown = filter(items, input.value);
            sel = 0;
            $(list).empty();
            shown.forEach(function (it, j) {
                var icon = UI.getFileIcon({ type: it.type });
                var li = h('li.jd-qo-item#jd-qo-' + j, { role: 'option' }, [
                    icon,
                    h('span.jd-qo-name', it.title || Messages.untitled || '?'),
                    it.star ? Icons.get('jd-star', { 'class': 'jd-qo-star' }) : undefined,
                    h('span.jd-qo-meta', typeName(it) + (it.atime ? ' \u00b7 ' + when(it.atime) : ''))
                ]);
                $(li).on('mousemove', function () {
                    if (sel === j) { return; }
                    sel = j;
                    mark();
                }).on('click', function () { openItem(it); });
                list.appendChild(li);
            });
            $(status).text(shown.length ? '' : (items.length ? Messages.jd_quick_none : Messages.jd_quick_empty))
                .toggle(!shown.length);
            mark();
        };

        $(root).find('.jd-qo-backdrop').on('click', QO.close);
        $(input).on('input', render);
        $(document).on('keydown.jdqo', function (e) {
            if (!current) { return; }
            e.stopPropagation();
            if (e.key === 'Escape') { e.preventDefault(); return void QO.close(); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!shown.length) { return; }
                sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
                return void mark();
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                return void openItem(shown[sel]);
            }
            if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
        });

        document.body.appendChild(root);
        input.focus();
        sframeChan.query('Q_JD_QUICK_LIST', null, function (err, res) {
            if (!current || current.root !== root) { return; }
            if (err || !res || res.error) {
                return void $(status).text(Messages.error).show();
            }
            items = res.data || [];
            if (Array.isArray(opts.types)) {
                items = items.filter(function (it) { return opts.types.indexOf(it.type) !== -1; });
            }
            render();
        });
    };

    return QO;
});
