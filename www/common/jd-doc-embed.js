// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive: a JezoDrive document shown inside a slide (an embed block that
// holds only the document's link, see docs/slides-format.md). This builds the
// page that runs in the sandboxed embed host (www/slide-embed/host.js):
// a bar with the title, Refresh and Open, and the document read only and
// scrollable. diffMarked.js asks for fresh content every 30 seconds.
//   rich text: its HTML; code: highlighted (Markdown rendered, HTML code runs
//   as a live page); Markdown slides: rendered one after another; kanban:
//   the columns and cards. Other types show a card with Open.
define([
    '/common/common-hash.js',
    '/common/common-util.js',
    '/common/diffMarked.js',
    '/customize/messages.js',
], function (Hash, Util, DiffMd, Messages) {
    var Embed = {};

    var esc = Util.fixHTML;
    var SVG = function (paths) {
        return '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" ' +
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
    };
    var ICON_REFRESH = SVG('<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>');
    var ICON_OPEN = SVG('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>');

    var isDark = function (color) {
        var c = String(color || '').trim();
        var rgb;
        var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
        if (m) { rgb = [m[1], m[2], m[3]].map(Number); }
        var hx = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
        if (hx) {
            var x = hx[1].length === 3 ? hx[1].replace(/./g, '$&$&') : hx[1];
            rgb = [0, 2, 4].map(function (i) { return parseInt(x.slice(i, i + 2), 16); });
        }
        if (!rgb) { return false; }
        return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) < 128;
    };

    var STYLE = function (dark) {
        var line = 'color-mix(in srgb, var(--jd-fg, #000) 16%, transparent)';
        var soft = 'color-mix(in srgb, var(--jd-fg, #000) 6%, transparent)';
        var hl = dark ?
            '.hljs-keyword,.hljs-selector-tag,.hljs-built_in{color:#ff9e8a}.hljs-string,.hljs-attr{color:#a5d6a7}' +
            '.hljs-number,.hljs-literal{color:#90caf9}.hljs-comment{color:#9e9e9e;font-style:italic}' +
            '.hljs-title,.hljs-section,.hljs-name{color:#ffd54f}' :
            '.hljs-keyword,.hljs-selector-tag,.hljs-built_in{color:#b3261e}.hljs-string,.hljs-attr{color:#1b6b2f}' +
            '.hljs-number,.hljs-literal{color:#1a4fa0}.hljs-comment{color:#6e6e6e;font-style:italic}' +
            '.hljs-title,.hljs-section,.hljs-name{color:#7a4b00}';
        return '<style>' +
            'html,body{height:100%;margin:0}' +
            'body{display:flex;flex-direction:column;background:var(--jd-bg,#fff);' +
                'font-size:max(12px,4.2vh);line-height:1.45;overflow:hidden}' +
            'header{flex:none;display:flex;align-items:center;gap:.5em;padding:.3em .4em .3em .8em;' +
                'border-bottom:1px solid ' + line + ';font-size:max(11px,3.6vh)}' +
            'header .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}' +
            'header .k{color:var(--jd-muted,#666);white-space:nowrap}' +
            'header button{flex:none;display:inline-flex;align-items:center;justify-content:center;' +
                'width:2em;height:2em;padding:0;border:1px solid ' + line + ';border-radius:999px;' +
                'background:none;color:inherit;cursor:pointer}' +
            'header button:hover{background:' + soft + '}' +
            'main{flex:1;overflow:auto;padding:.5em 1em 1em;overscroll-behavior:contain}' +
            'main>:first-child{margin-top:.3em}' +
            'img,video{max-width:100%;height:auto}' +
            'pre{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.85em;' +
                'white-space:pre;tab-size:4}' +
            'code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em}' +
            'p code,li code{background:' + soft + ';padding:0 .25em;border-radius:.25em}' +
            'table{border-collapse:collapse}td,th{border:1px solid ' + line + ';padding:.2em .5em}' +
            'blockquote{margin:.5em 0;padding-left:.8em;border-left:3px solid ' + line + '}' +
            'hr.jd-slide{border:0;border-top:2px dashed ' + line + ';margin:1.4em 0}' +
            '.kb{display:flex;gap:.8em;align-items:flex-start;min-width:max-content}' +
            '.kb section{width:13em;background:' + soft + ';border-radius:.6em;padding:.5em}' +
            '.kb h3{margin:.1em .2em .5em;font-size:1em}' +
            '.kb .c{background:var(--jd-bg,#fff);border-radius:.45em;padding:.4em .55em;margin-bottom:.45em;' +
                'box-shadow:0 1px 2px rgba(0,0,0,.18)}' +
            '.kb .c p{margin:.25em 0 0;color:var(--jd-muted,#666);font-size:.85em;white-space:pre-wrap}' +
            '.kb .tags{margin-top:.3em;font-size:.75em;color:var(--jd-muted,#666)}' +
            '.empty{color:var(--jd-muted,#666)}' +
            hl +
            '</style>';
    };
    var SCRIPT = '<script>(function(){' +
        'var send=function(t){parent.postMessage(JSON.stringify({type:t}),"*");};' +
        'document.getElementById("jd-open").onclick=function(){send("cp-jd-embed-open");};' +
        'document.getElementById("jd-refresh").onclick=function(){send("cp-jd-embed-refresh");};' +
        'window.addEventListener("message",function(ev){' +
            'if(ev.source!==parent||typeof ev.data!=="string")return;' +
            'var d;try{d=JSON.parse(ev.data);}catch(e){return;}' +
            'if(!d||d.type!=="cp-jd-doc-update"||typeof d.body!=="string")return;' +
            'var m=document.getElementById("jd-doc");var x=m.scrollLeft,y=m.scrollTop;' +
            'm.innerHTML=d.body;m.scrollTop=y;m.scrollLeft=x;' +
        '});' +
    '})();</script>';

    var page = function (colors, title, kind, body) {
        return STYLE(isDark(colors && colors.bg)) +
            '<header><span class="t">' + esc(title) + '</span><span class="k">' + esc(kind) + '</span>' +
            '<button id="jd-refresh" type="button" title="' + esc(Messages.jd_embed_refresh) + '" aria-label="' +
                esc(Messages.jd_embed_refresh) + '">' + ICON_REFRESH + '</button>' +
            '<button id="jd-open" type="button" title="' + esc(Messages.jd_embed_open) + '" aria-label="' +
                esc(Messages.jd_embed_open) + '">' + ICON_OPEN + '</button></header>' +
            '<main id="jd-doc">' + body + '</main>' + SCRIPT;
    };

    var stripActive = function (html) {
        // The page is sandboxed anyway; scripts and frames from a document
        // would only break the view
        return String(html || '')
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
            .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    };

    var markdown = function (md) {
        try { return stripActive(DiffMd.render(md || '', false, false, true)); }
        catch (e) { return '<pre>' + esc(md || '') + '</pre>'; }
    };

    var MODE_LANG = { htmlmixed: 'html', clike: 'cpp', shell: 'bash', 'text/x-csrc': 'c' };
    var code = function (text, mode) {
        var hljs = window.hljs;
        var lang = MODE_LANG[mode] || mode;
        var out;
        try {
            if (hljs && lang && hljs.getLanguage && hljs.getLanguage(lang)) {
                out = hljs.highlight(lang, text || '').value;
            }
        } catch (e) { out = undefined; }
        return '<pre><code class="hljs">' + (out || esc(text || '')) + '</code></pre>';
    };

    var kanban = function (content) {
        var c = content || {};
        var cols = (c.list || []).map(function (bid) {
            var b = (c.data || {})[bid];
            if (!b) { return ''; }
            var cards = (b.item || []).map(function (iid) {
                var it = (c.items || {})[iid];
                if (!it) { return ''; }
                var tags = Array.isArray(it.tags) && it.tags.length ?
                    '<div class="tags">' + esc(it.tags.map(function (t) { return '#' + t; }).join(' ')) + '</div>' : '';
                return '<div class="c">' + esc(it.title || '') +
                    (it.body ? '<p>' + esc(it.body) + '</p>' : '') + tags + '</div>';
            }).join('');
            return '<section><h3>' + esc(b.title || '') + '</h3>' + cards + '</section>';
        }).join('');
        return '<div class="kb">' + cols + '</div>';
    };

    var padHTML = function (json, cb) {
        require(['/pad/export.js'], function (Exporter) {
            Exporter.main(json, function (blob) {
                if (!blob || !blob.text) { return void cb(''); }
                blob.text().then(function (html) {
                    var m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html);
                    cb(stripActive(m ? m[1] : html));
                }, function () { cb(''); });
            }, '.html');
        }, function () { cb(''); });
    };

    // Content of the document as { title, kind, body, live, html }
    var read = function (common, url, cb) {
        var parsed = Hash.parsePadUrl(url);
        if (!parsed || !parsed.hash || !parsed.type) { return void cb('EINVAL'); }
        var type = parsed.type;
        var kind = (Messages.type && Messages.type[type]) || type;
        var simple = ['pad', 'code', 'slide', 'kanban'];
        if (simple.indexOf(type) === -1) {
            return void cb(null, { kind: kind, type: type, unsupported: true });
        }
        common.getPad({ hash: parsed.hash, opts: {} }, function (err, val) {
            if (err || !val) { return void cb(err || 'EEMPTY'); }
            var json;
            try { json = JSON.parse(val); } catch (e) { return void cb('EPARSE'); }
            var meta = Array.isArray(json) ? (json.length > 3 ? json[json.length - 1] : {}) : json;
            var title = (meta && meta.metadata && meta.metadata.title) || kind;
            var done = function (body, live) {
                var text = String(body || '').replace(/<[^>]*>/g, '').trim();
                if (!text && !/<(img|table|svg|hr)\b/i.test(body || '')) {
                    body = '<p class="empty">' + esc(Messages.jd_embed_empty) + '</p>';
                }
                cb(null, { title: title, kind: kind, type: type, body: body, live: live !== false });
            };
            if (type === 'pad') {
                return void padHTML(json, function (html) { done(html); });
            }
            if (type === 'kanban') { return void done(kanban(json.content)); }
            if (type === 'slide') {
                var parts = String(json.content || '').split(/\n---+\s*\n/);
                return void done(parts.map(markdown).join('<hr class="jd-slide">'));
            }
            // code
            var mode = json.highlightMode || 'gfm';
            if (mode === 'htmlmixed' || mode === 'html') {
                // An HTML document runs as it is: the same as an embed block
                return void cb(null, { title: title, kind: kind, type: type, html: json.content || '', live: false });
            }
            if (mode === 'gfm' || mode === 'markdown') { return void done(markdown(json.content)); }
            done(code(json.content, mode));
        });
    };

    var errorBody = function (msg) {
        return '<p class="empty">' + esc(msg) + '</p>';
    };

    Embed.attach = function (common) {
        DiffMd.jdDocEmbed = {
            load: function (url, colors, cb) {
                read(common, url, function (err, doc) {
                    if (err || !doc) {
                        return void cb(null, {
                            html: page(colors, Messages.jd_embed_failed, '', errorBody(Messages.jd_embed_failedHint)),
                            live: false
                        });
                    }
                    if (doc.unsupported) {
                        return void cb(null, {
                            html: page(colors, doc.kind, '', errorBody(Messages.jd_embed_cant)),
                            live: false
                        });
                    }
                    if (typeof(doc.html) === 'string') {
                        return void cb(null, { html: doc.html, live: false });
                    }
                    cb(null, { html: page(colors, doc.title, doc.kind, doc.body), body: doc.body, live: doc.live });
                });
            },
            update: function (url, cb) {
                read(common, url, function (err, doc) {
                    if (err || !doc || typeof(doc.body) !== 'string') { return void cb(err || 'EEMPTY'); }
                    cb(null, doc.body);
                });
            },
            // sframe-common-outer.js: the edit link for someone who can edit
            open: function (url) {
                common.getSframeChannel().event('EV_JD_EMBED_OPEN', url);
            }
        };
    };

    return Embed;
});
