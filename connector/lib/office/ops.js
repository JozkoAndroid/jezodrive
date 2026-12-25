// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs inside the OnlyOffice engine (engine.js), not in Node itself: reads a
// document as compact text and makes Claude's edits through OnlyOffice's
// document API ("Api"). Edits become the same change messages a person
// editing in the browser sends (collect()).
/* global Api, AscCommon, Asc, window */
// eslint-disable-next-line no-unused-vars
var JD = (function () {
    'use strict';
    var editorApi = function () { return window.editor || Asc.editor; };
    var fail = function (msg) { throw new Error(msg); };
    var count = function (hay, needle) {
        var n = 0;
        for (var k = hay.indexOf(needle); k !== -1; k = hay.indexOf(needle, k + needle.length)) { n++; }
        return n;
    };
    var cellEsc = function (s) { return String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>'); };

    var APP = window.__app; // doc, sheet or presentation (set by engine.js)
    var isSheet = function () { return APP === 'sheet'; };

    // ------------------------------------------------------------ changes
    var sent = [];
    var begin = function (uid) {
        var a = editorApi();
        a.CoAuthoringApi.saveChanges = function (c) { sent.push(c); };
        // Sheets send nothing before this flag (set by the browser once loaded)
        if (isSheet()) { a.isDocumentLoadComplete = true; }
        AscCommon.g_oIdCounter.Set_Load(false);
        AscCommon.g_oIdCounter.Set_UserId(String(uid));
        if (AscCommon.History && AscCommon.History.Create_NewPoint && !isSheet()) { AscCommon.History.Create_NewPoint(); }
    };
    var collect = function () {
        sent = [];
        if (isSheet()) { editorApi().collaborativeEditing.sendChanges(true); } else { AscCommon.CollaborativeEditing.Send_Changes(true); }
        var out = [];
        sent.forEach(function (c) { out = out.concat(c); });
        // Word and PowerPoint always send an opening message: alone, it is no change
        return !isSheet() && out.length === 1 ? [] : out;
    };

    // ------------------------------------------------------------ runs
    var segMd = function (segs, noBold) {
        var merged = [];
        segs.forEach(function (s) {
            if (!s.text) { return; }
            var last = merged[merged.length - 1];
            if (last && last.b === s.b && last.i === s.i && last.s === s.s && last.code === s.code && last.link === s.link) {
                last.text += s.text;
            } else { merged.push(Object.assign({}, s)); }
        });
        return merged.map(function (s) {
            var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s.text);
            var t = m[2];
            if (!t) { return s.text; }
            if (s.code) { t = '`' + t + '`'; }
            if (s.s) { t = '~~' + t + '~~'; }
            if (s.i) { t = '*' + t + '*'; }
            if (s.b && !noBold) { t = '**' + t + '**'; }
            if (s.link) { t = '[' + t + '](' + s.link + ')'; }
            return m[1] + t + m[3];
        }).join('');
    };
    var runSeg = function (run, link) {
        var pr = run.GetTextPr();
        var fonts = '';
        try { fonts = String(pr.GetFontFamily() || ''); } catch (e) { /* none */ }
        return {
            text: String(run.GetText() || '').replace(/\r?\n/g, ' '),
            b: pr.GetBold() === true, i: pr.GetItalic() === true, s: pr.GetStrikeout() === true,
            code: /courier|consolas|mono/i.test(fonts), link: link || null,
        };
    };
    var paraSegs = function (p) {
        var segs = [];
        var walk = function (holder, link) {
            for (var i = 0; i < holder.GetElementsCount(); i++) {
                var el = holder.GetElement(i);
                var t = el && el.GetClassType ? el.GetClassType() : '';
                if (t === 'run') { segs.push(runSeg(el, link)); } else if (t === 'hyperlink') {
                    walk(el, el.GetLinkedText ? el.GetLinkedText() : null);
                } else if (el && el.GetElementsCount) { walk(el, link); } else if (el && el.GetText) {
                    segs.push({ text: String(el.GetText() || '') });
                }
            }
        };
        walk(p, null);
        var imgs = 0;
        try { imgs = p.GetAllImages().length + p.GetAllCharts().length; } catch (e) { /* none */ }
        for (var k = 0; k < imgs; k++) { segs.push({ text: ' [image]' }); }
        return segs;
    };
    var addRuns = function (p, runs, opts) {
        (runs || []).forEach(function (r) {
            if (!r.text) { return; }
            var parts = String(r.text).split('\n');
            parts.forEach(function (txt, k) {
                var run = Api.CreateRun();
                if (k > 0) { run.AddLineBreak(); }
                if (txt) { run.AddText(txt); }
                if (r.b) { run.SetBold(true); }
                if (r.i) { run.SetItalic(true); }
                if (r.s) { run.SetStrikeout(true); }
                if (r.code) { run.SetFontFamily('Courier New'); }
                p.AddElement(run);
                if (r.link && txt && !(opts && opts.noLinks)) {
                    try { run.AddHyperlink(r.link); } catch (e) { /* keep the text */ }
                }
            });
        });
    };

    // ------------------------------------------------------------ Word
    var logicDoc = function () { return Api.GetDocument().Document; };
    var paraKind = function (p) {
        var info = { kind: 'p', level: 0, ordered: false };
        try {
            var num = p.Paragraph.GetNumPr();
            if (num && num.NumId) {
                var n = logicDoc().GetNumbering().GetNum(num.NumId);
                info.kind = 'li';
                info.level = num.Lvl || 0;
                info.ordered = !(n && n.GetLvl(info.level).IsBulleted());
                return info;
            }
        } catch (e) { /* not a list */ }
        var lvl;
        try { lvl = p.Paragraph.GetOutlineLvl(); } catch (e) { lvl = undefined; }
        var style = '';
        try { style = p.GetParaPr().GetStyle().GetName(); } catch (e) { style = ''; }
        var hm = /^heading\s*(\d)$/i.exec(style);
        if (hm) { lvl = Number(hm[1]) - 1; }
        if (/^title$/i.test(style)) { lvl = 0; }
        if (typeof lvl === 'number' && lvl >= 0 && lvl < 6) { info.kind = 'h'; info.level = lvl + 1; }
        if (/quote/i.test(style)) { info.kind = 'quote'; }
        return info;
    };
    var paraMd = function (p, num) {
        var k = paraKind(p);
        var segs = paraSegs(p);
        var body = segMd(segs, k.kind === 'h');
        var plain = segs.map(function (s) { return s.text; }).join('').trim();
        var prefix = '';
        if (k.kind === 'h') { prefix = '######'.slice(0, k.level) + ' '; }
        if (k.kind === 'li') { prefix = new Array(k.level + 1).join('  ') + (k.ordered ? ((num && num(k.level)) || 1) + '. ' : '- '); }
        if (k.kind === 'quote') { prefix = '> '; }
        return { md: body.trim() ? prefix + body.trim() : '', plain: plain, kind: k };
    };
    // Slide tables have no GetRowsCount
    var rowsOf = function (table) { return table.GetRowsCount ? table.GetRowsCount() : table.Table.GetRowsCount(); };
    var cellParas = function (table, fn) {
        for (var r = 0; r < rowsOf(table); r++) {
            var row = table.GetRow(r);
            for (var c = 0; c < row.GetCellsCount(); c++) { fn(row.GetCell(c).GetContent(), r, c); }
        }
    };
    var tableMd = function (table) {
        var rows = [];
        for (var r = 0; r < rowsOf(table); r++) {
            var row = table.GetRow(r);
            var cells = [];
            for (var c = 0; c < row.GetCellsCount(); c++) {
                var content = row.GetCell(c).GetContent();
                var parts = [];
                for (var i = 0; i < content.GetElementsCount(); i++) {
                    var el = content.GetElement(i);
                    if (el.GetClassType() === 'paragraph') {
                        var pm = paraMd(el).md;
                        if (pm) { parts.push(pm); }
                    } else if (el.GetText) { parts.push(String(el.GetText()).trim()); }
                }
                var cell = parts.join('\n');
                if (r === 0) { cell = cell.replace(/^\*\*([^*]+)\*\*$/, '$1'); }
                cells.push(cellEsc(cell));
            }
            rows.push('| ' + cells.join(' | ') + ' |');
        }
        if (rows.length) { rows.splice(1, 0, '|' + rows[0].split(' | ').map(function () { return '---'; }).join('|') + '|'); }
        return rows.join('\n');
    };
    // Every paragraph of the body, in order (also those in tables), for matching.
    var docParas = function () {
        var out = [];
        var walk = function (content, inTable) {
            for (var i = 0; i < content.GetElementsCount(); i++) {
                var el = content.GetElement(i);
                var t = el.GetClassType();
                if (t === 'paragraph') {
                    var info = paraMd(el);
                    out.push({ para: el, md: info.md, plain: info.plain, kind: info.kind, inTable: inTable, parent: content });
                } else if (t === 'table') {
                    cellParas(el, function (cc) { walk(cc, true); });
                } else if (t === 'blockLvlSdt' && el.GetContent) {
                    walk(el.GetContent(), inTable);
                }
            }
        };
        walk(Api.GetDocument(), false);
        return out;
    };
    var docRead = function () {
        var doc = Api.GetDocument();
        var out = [];
        var prevList = false;
        var counters = [];
        var num = function (level) {
            counters.length = level + 1;
            counters[level] = (counters[level] || 0) + 1;
            return counters[level];
        };
        var add = function (content) {
            for (var i = 0; i < content.GetElementsCount(); i++) {
                var el = content.GetElement(i);
                var t = el.GetClassType();
                if (t === 'paragraph') {
                    var info = paraMd(el, num);
                    if (!info.md) { continue; }
                    var list = info.kind.kind === 'li';
                    if (!list) { counters = []; } else if (!info.kind.ordered) { counters.length = info.kind.level; }
                    if (out.length && (!list || !prevList)) { out.push(''); }
                    out.push(info.md);
                    prevList = list;
                } else if (t === 'table') {
                    if (out.length) { out.push(''); }
                    out.push(tableMd(el));
                    prevList = false;
                    counters = [];
                } else if (t === 'blockLvlSdt' && el.GetContent) { add(el.GetContent()); }
            }
        };
        add(doc);
        return out.join('\n');
    };

    var styleOf = function (names) {
        var doc = Api.GetDocument();
        for (var i = 0; i < names.length; i++) {
            var s = doc.GetStyle(names[i]);
            if (s) { return s; }
        }
        return null;
    };
    // Builds paragraphs and tables from Markdown blocks (markdown.js).
    var buildBlocks = function (list, reuse) {
        var doc = Api.GetDocument();
        var els = [];
        var lists = {};
        var prevLi = false;
        list.forEach(function (b) {
            if (b.t !== 'li') { prevLi = false; }
            if (b.t === 'hr') { return; }
            if (b.t === 'table') {
                var cols = 0;
                b.rows.forEach(function (r) { cols = Math.max(cols, r.length); });
                if (!cols) { return; }
                var table = Api.CreateTable(cols, b.rows.length);
                try { table.SetWidth('percent', 100); } catch (e) { /* default width */ }
                var ts = styleOf(['Table Grid', 'Normal Table']);
                if (ts) { try { table.SetStyle(ts); } catch (e) { /* default style */ } }
                b.rows.forEach(function (r, ri) {
                    r.forEach(function (cellParasRuns, ci) {
                        var content = table.GetCell(ri, ci).GetContent();
                        cellParasRuns.forEach(function (runs, pi) {
                            var p = pi === 0 ? content.GetElement(0) : Api.CreateParagraph();
                            addRuns(p, ri === 0 ? runs.map(function (x) { return Object.assign({}, x, { b: true }); }) : runs);
                            if (pi > 0) { content.Push(p); }
                        });
                    });
                });
                els.push(table);
                return;
            }
            if (b.t === 'code') {
                b.lines.forEach(function (line) {
                    var cp = Api.CreateParagraph();
                    addRuns(cp, [{ text: line || ' ', code: true }]);
                    try { cp.SetSpacingAfter(0); } catch (e) { /* default spacing */ }
                    els.push(cp);
                });
                return;
            }
            var p = Api.CreateParagraph();
            if (b.t === 'h') {
                var hs = styleOf(['Heading ' + b.level, 'heading ' + b.level]);
                if (hs) { p.SetStyle(hs); }
            } else if (b.t === 'li') {
                var key = b.ordered ? 'n' : 'b';
                if (!prevLi || !lists[key]) {
                    lists[key] = (reuse && reuse[key]) || doc.CreateNumbering(b.ordered ? 'numbered' : 'bullet');
                }
                prevLi = true;
                var lp = styleOf(['List Paragraph']);
                if (lp) { p.SetStyle(lp); }
                p.SetNumbering(lists[key].GetLevel(b.level || 0));
            } else if (b.quote) {
                var qs = styleOf(['Quote', 'Intense Quote']);
                if (qs) { p.SetStyle(qs); } else { b.runs = b.runs.map(function (x) { return Object.assign({}, x, { i: true }); }); }
            }
            addRuns(p, b.runs);
            els.push(p);
        });
        return els;
    };
    var numberingOf = function (items) {
        var reuse = {};
        items.forEach(function (it) {
            if (it.kind.kind !== 'li') { return; }
            try {
                var lvl = it.para.GetNumbering();
                if (lvl) { reuse[it.kind.ordered ? 'n' : 'b'] = lvl.GetNumbering(); }
            } catch (e) { /* new list */ }
        });
        return reuse;
    };
    var replaceItems = function (items, newBlocks, newMd) {
        // keep paragraphs that stay the same at the start and the end
        var a = 0;
        while (a < items.length && a < newMd.length && items[a].md === newMd[a]) { a++; }
        var z = 0;
        while (z < items.length - a && z < newMd.length - a && items[items.length - 1 - z].md === newMd[newMd.length - 1 - z]) { z++; }
        var targets = items.slice(a, items.length - z);
        var blocksMid = newBlocks.slice(a, newBlocks.length - z);
        if (!targets.length && !blocksMid.length) { return; }
        var parent = items[0].parent;
        var anchor = targets.length ? targets[0].para : null;
        var pos = anchor ? anchor.GetPosInParent() : items[a - 1].para.GetPosInParent() + 1;
        var els = buildBlocks(blocksMid, numberingOf(items));
        if (items[0].inTable) {
            els = els.filter(function (el) { return el.GetClassType() === 'paragraph'; });
        }
        els.forEach(function (el, k) { parent.AddElement(pos + k, el); });
        targets.forEach(function (t) { t.para.Delete(); });
        if (parent.GetElementsCount() === 0) { parent.Push(Api.CreateParagraph()); }
    };
    // Replaces the one occurrence of oldPlain in the paragraph, keeping its
    // formatting: the new text goes right after it, then the old text goes.
    // (The first match after inserting is still the original one.)
    var inlineReplace = function (para, oldPlain, newPlain) {
        var found = para.Search(oldPlain, true);
        if (!found || !found.length) { fail('Could not find "' + oldPlain.slice(0, 80) + '" in its paragraph. Copy old_text exactly from read_document.'); }
        if (newPlain) {
            found[0].AddText(newPlain, 'after');
            found = para.Search(oldPlain, true);
        }
        found[0].Delete();
    };
    // Slides: OnlyOffice's paragraph search only works in Word, so change the
    // text of the runs it touches (each keeps its formatting).
    var runReplace = function (para, oldPlain, newPlain) {
        var runs = [];
        var walk = function (holder) {
            for (var i = 0; i < holder.GetElementsCount(); i++) {
                var el = holder.GetElement(i);
                var t = el && el.GetClassType ? el.GetClassType() : '';
                if (t === 'run') { runs.push({ run: el, text: String(el.GetText() || '').replace(/\r?\n/g, ' ') }); } else if (el && el.GetElementsCount) { walk(el); }
            }
        };
        walk(para);
        var full = runs.map(function (r) { return r.text; }).join('');
        var at = full.indexOf(oldPlain);
        if (at < 0) { fail('Could not find "' + oldPlain.slice(0, 80) + '" in its paragraph. Copy old_text exactly from read_document.'); }
        var end = at + oldPlain.length;
        var pos = 0;
        var first = true;
        runs.forEach(function (r) {
            var s = pos, e = pos + r.text.length;
            pos = e;
            if (e <= at || s >= end) { return; }
            var nt = r.text.slice(0, Math.max(at, s) - s) + (first ? newPlain : '') + r.text.slice(Math.min(end, e) - s);
            first = false;
            r.run.ClearContent();
            if (nt) { r.run.AddText(nt); }
        });
    };
    var paraSegsOf = function (el) {
        var t = '';
        try { t = el.GetText ? String(el.GetText()) : (el.GetDisplayedText ? String(el.GetDisplayedText()) : ''); } catch (x) { t = ''; }
        return [{ text: t }];
    };
    // Replaces the occurrence with formatted runs (Claude wrote **bold** etc.):
    // the runs it touches are split; new runs copy their formatting, then get
    // Claude's bold, italic, strikethrough and code. Falls back to a plain
    // replace when the text crosses a link or other element.
    var styledReplace = function (para, needle, runs) {
        var top = [];
        var pos = 0;
        for (var i = 0; i < para.GetElementsCount(); i++) {
            var el = para.GetElement(i);
            var isRun = el && el.GetClassType && el.GetClassType() === 'run';
            var text = isRun ? String(el.GetText() || '').replace(/\r?\n/g, ' ') : segMd(paraSegsOf(el));
            top.push({ el: el, run: isRun, start: pos, text: text });
            pos += text.length;
        }
        var full = top.map(function (t) { return t.text; }).join('');
        var at = full.indexOf(needle);
        var end = at + needle.length;
        var hit = top.filter(function (t) { return t.start < end && t.start + t.text.length > at; });
        if (at < 0 || !hit.length || hit.some(function (t) { return !t.run; })) {
            return inlineReplace(para, needle, runs.map(function (r) { return r.text; }).join(''));
        }
        var first = hit[0], last = hit[hit.length - 1];
        var idx = top.indexOf(first);
        var made = [];
        var copy = function (from, text, r) {
            var run = Api.CreateRun();
            try { run.SetTextPr(from.el.GetTextPr()); } catch (x) { /* default look */ }
            run.AddText(text);
            if (r) {
                run.SetBold(Boolean(r.b));
                run.SetItalic(Boolean(r.i));
                run.SetStrikeout(Boolean(r.s));
                if (r.code) { run.SetFontFamily('Courier New'); }
            }
            return run;
        };
        var left = first.text.slice(0, at - first.start);
        var right = last.text.slice(end - last.start);
        if (left) { made.push(copy(first, left)); }
        runs.forEach(function (r) { if (r.text) { made.push(copy(first, r.text, r)); } });
        if (right) { made.push(copy(last, right)); }
        for (var k = hit.length - 1; k >= 0; k--) { para.RemoveElement(idx + k); }
        made.forEach(function (run, k) {
            para.AddElement(run, idx + k);
            var r = runs[k - (left ? 1 : 0)];
            if (r && r.link && k >= (left ? 1 : 0) && k < made.length - (right ? 1 : 0)) {
                try { run.AddHyperlink(r.link); } catch (x) { /* keep the text */ }
            }
        });
    };
    // A text-only change of one paragraph: its kind (heading, list item) stays.
    var textEdit = function (e, para, needle) {
        var runs = e.newRuns || [];
        if (e.explicit) { return styledReplace(para, needle, runs); }
        return inlineReplace(para, needle, runs.map(function (r) { return r.text; }).join(''));
    };
    var docEdit = function (e) {
        var items = docParas().filter(function (it) { return it.plain; });
        if (!e.oldLines.length) { fail('old_text is empty.'); }
        if (e.oldLines.length === 1) {
            var needle = e.oldLines[0];
            var total = 0;
            var hit = null;
            items.forEach(function (it) { var n = count(it.plain, needle); total += n; if (n && !hit) { hit = it; } });
            if (!total) { fail('old_text "' + needle.slice(0, 80) + '" was not found. Copy it exactly from read_document (one paragraph or whole lines).'); }
            if (total > 1) { fail('old_text "' + needle.slice(0, 80) + '" appears ' + total + ' times. Include more words so it is unique.'); }
            var whole = hit.plain === needle;
            var nb = e.newBlocks;
            if (!nb.length) {
                if (whole) { return replaceItems([hit], [], []); }
                return inlineReplace(hit.para, needle, '');
            }
            var one = nb.length === 1 && (nb[0].t === 'p' || nb[0].t === 'h' || nb[0].t === 'li');
            var textOnly = one && !e.newPrefix && nb[0].t === 'p' && !nb[0].quote;
            var sameKind = one && nb[0].t === (hit.kind.kind === 'quote' ? 'p' : hit.kind.kind) &&
                (nb[0].t !== 'h' || nb[0].level === hit.kind.level) && (nb[0].t !== 'li' || (nb[0].ordered === hit.kind.ordered && (nb[0].level || 0) === hit.kind.level));
            if (!whole) {
                if (!textOnly) { fail('To write several paragraphs, headings or list items, old_text must be whole lines from read_document.'); }
                return textEdit(e, hit.para, needle);
            }
            // whole paragraph: without a "- " or "#" in old_text it stays what it is
            if ((textOnly && !e.oldPrefix) || sameKind) { return textEdit(e, hit.para, needle); }
            return replaceItems([hit], nb, e.newMd);
        }
        // several lines: consecutive whole paragraphs
        var starts = [];
        for (var i = 0; i + e.oldLines.length <= items.length; i++) {
            var okRun = true;
            for (var j = 0; j < e.oldLines.length && okRun; j++) {
                var it = items[i + j];
                okRun = it.plain === e.oldLines[j] && (j === 0 || (it.parent === items[i].parent));
            }
            if (okRun) { starts.push(i); }
        }
        if (!starts.length) { fail('old_text (' + e.oldLines.length + ' lines) was not found as whole paragraphs. Copy complete lines from read_document, or edit one paragraph at a time.'); }
        if (starts.length > 1) { fail('old_text appears ' + starts.length + ' times. Include more lines so it is unique.'); }
        var run = items.slice(starts[0], starts[0] + e.oldLines.length);
        var parent = run[0].parent;
        var positions = run.map(function (it) { return it.para.GetPosInParent(); });
        for (var k = 1; k < positions.length; k++) {
            if (positions[k] !== positions[k - 1] + 1) { fail('old_text spans a table or other block. Edit the paragraphs before and after it separately.'); }
        }
        if (!parent) { fail('This part of the document cannot be edited.'); }
        return replaceItems(run, e.newBlocks, e.newMd);
    };
    var docWrite = function (list) {
        var doc = Api.GetDocument();
        var els = buildBlocks(list);
        doc.RemoveAllElements();
        if (!els.length) { els = [Api.CreateParagraph()]; }
        els.forEach(function (el) { doc.Push(el); });
    };

    // ------------------------------------------------------------ Excel
    var colName = function (n) { var s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; } return s; };
    var MAX_CELLS = 60000;
    var colNum = function (s) { var n = 0; for (var i = 0; i < s.length; i++) { n = n * 26 + s.charCodeAt(i) - 64; } return n; };
    // A formula written relative to its own cell (B6 in row 6 and B7 in row 7
    // give the same text), so copied formulas can be shown once
    var REF = /(?<![A-Za-z_\d.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g;
    var relForm = function (f, row, col) {
        return f.split('"').map(function (part, i) {
            if (i % 2) { return part; }
            return part.replace(REF, function (m, dc, letters, dr, num) {
                return (dc ? '$' + letters : 'C' + (colNum(letters) - col)) + (dr ? '$' + num : 'R' + (Number(num) - row));
            });
        }).join('"');
    };
    var sheetRead = function () {
        var out = [];
        var cellsLeft = MAX_CELLS;
        var usedSame = false, usedRange = false;
        Api.GetSheets().forEach(function (ws) {
            var used = ws.GetUsedRange();
            var addr = used ? used.GetAddress(false, false) : '';
            var r0 = used.GetRow(), c0 = used.GetCol();
            var rows = used.GetRowsCount(), cols = used.GetColumnsCount();
            var lines = [];
            var lastCol = 0;
            var grid = [];
            var above = [];
            for (var r = 0; r < rows && cellsLeft > 0; r++) {
                var vals = [];
                var forms = [];
                var any = false;
                for (var c = 0; c < cols; c++) {
                    cellsLeft--;
                    var cell = ws.GetRangeByNumber(r0 - 1 + r, c0 - 1 + c);
                    var text = String(cell.GetText() || '');
                    var formula = '';
                    try { formula = String(cell.GetFormula() || '').replace(/^=\s+/, '='); } catch (e) { formula = ''; }
                    var v = text;
                    forms.push('');
                    if (/^=/.test(formula)) {
                        forms[c] = relForm(formula, r0 + r, c0 + c);
                        // the same formula as the cell above shows as =↑
                        if (forms[c] === above[c]) { v = '=↑' + (text ? ' → ' + text : ''); usedSame = true; }
                        else { v = formula + (text ? ' → ' + text : ''); }
                    }
                    if (v !== '') { any = true; lastCol = Math.max(lastCol, c + 1); }
                    vals.push(cellEsc(v));
                }
                above = forms;
                if (any) { grid.push({ row: r0 + r, vals: vals }); }
            }
            if (!grid.length) { out.push('## ' + ws.GetName() + ' (empty)'); return; }
            var head = [];
            for (var k = 0; k < lastCol; k++) { head.push(colName(c0 + k)); }
            lines.push('## ' + ws.GetName() + ' (' + addr + ')');
            lines.push('|   | ' + head.join(' | ') + ' |');
            lines.push('|---|' + head.map(function () { return '---'; }).join('|') + '|');
            // Rows next to each other that read the same become one line (81-139)
            var runs = [];
            grid.forEach(function (g) {
                var body = g.vals.slice(0, lastCol).join(' | ');
                var last = runs[runs.length - 1];
                if (last && last.body === body && last.to === g.row - 1) { last.to = g.row; usedRange = true; }
                else { runs.push({ from: g.row, to: g.row, body: body }); }
            });
            runs.forEach(function (x) { lines.push('| ' + x.from + (x.to > x.from ? '-' + x.to : '') + ' | ' + x.body + ' |'); });
            out.push(lines.join('\n'));
        });
        if (cellsLeft <= 0) { out.push('[Stopped after ' + MAX_CELLS + ' cells.]'); }
        var notes = [];
        if (usedSame) { notes.push('=↑ is the formula of the cell above, moved down one row'); }
        if (usedRange) { notes.push('a row label like 81-139 means every one of those rows reads the same'); }
        if (notes.length) { out.unshift('(' + notes.join('; ') + ')'); }
        return out.join('\n\n');
    };
    var sheetByName = function (name, create) {
        var sheets = Api.GetSheets();
        if (!name) { return Api.GetActiveSheet() || sheets[0]; }
        for (var i = 0; i < sheets.length; i++) {
            if (sheets[i].GetName().toLowerCase() === String(name).toLowerCase()) { return sheets[i]; }
        }
        if (!create) { fail('There is no sheet called "' + name + '". Sheets: ' + sheets.map(function (s) { return s.GetName(); }).join(', ')); }
        Api.AddSheet(String(name).slice(0, 31));
        return Api.GetActiveSheet();
    };
    // =↑ (as read_document shows a copied formula): the formula of the cell
    // above, moved down one row
    var downOne = function (f) {
        return f.split('"').map(function (part, i) {
            if (i % 2) { return part; }
            return part.replace(REF, function (m, dc, letters, dr, num) { return dc + letters + dr + (dr ? num : Number(num) + 1); });
        }).join('"');
    };
    // Columns too narrow for new content get wider (like a double click on the
    // column edge), measured on the longest cell; a width somebody set only
    // grows for numbers, which would show as ####. Zero-based, inclusive.
    var MAX_WIDTH = 50;
    var widen = function (ws, r1, c1, r2, c2) {
        try {
            var view = Asc.editor.wb.getWorksheet(ws.GetIndex());
            var m = ws.worksheet;
            var used = ws.GetUsedRange().range.bbox;
            r2 = Math.min(r2, used.r2, r1 + 3000);
            c2 = Math.min(c2, used.c2);
            for (var c = c1; c <= c2; c++) {
                var best = -1, len = 0;
                for (var r = r1; r <= r2; r++) {
                    var cell = m.getCell3(r, c);
                    var t = cell.getValueWithFormat();
                    if (t && t.length > len) { len = t.length; best = r; }
                }
                if (best < 0 || len < 7) { continue; }
                var width = m.getColWidth(c);
                var number = String(m.getCell3(best, c).getValueWithoutFormat() || '').trim();
                if (width > 0 && !(number && Number.isFinite(Number(number)))) { continue; }
                view._cleanCache(new Asc.Range(c, best, c, best));
                view._autoFitColumnWidth(c, best, best, true, []);
                if (m.getColWidth(c) > MAX_WIDTH) { m.setColWidth(MAX_WIDTH, c, c); }
            }
        } catch (e) { /* the width stays */ }
    };
    var setCell = function (ws, row, col, value) {
        var range = ws.GetRangeByNumber(row - 1, col - 1);
        if (value === '' || value === null || value === undefined) { range.ClearContents(); return; }
        value = String(value);
        if (/^=↑/.test(value)) {
            var above = row > 1 ? String(ws.GetRangeByNumber(row - 2, col - 1).GetFormula() || '').replace(/^=\s+/, '=') : '';
            if (!/^=/.test(above)) { fail('Cell ' + colName(col) + row + ': =↑ copies the formula of the cell above, but that cell has no formula. Write the formula itself.'); }
            value = downOne(above);
        }
        range.SetValue(value);
    };
    var sheetEdit = function (e) {
        if (e.cell) {
            var ws = sheetByName(e.cell.sheet, false);
            e.grid.forEach(function (row, ri) {
                row.forEach(function (v, ci) { setCell(ws, e.cell.row + ri, e.cell.col + ci, v); });
            });
            var most = Math.max.apply(null, e.grid.map(function (row) { return row.length; }));
            widen(ws, e.cell.row - 1, e.cell.col - 1, e.cell.row + e.grid.length - 2, e.cell.col + most - 2);
            return;
        }
        // old_text: a cell value (or part of one) that appears once
        var needle = e.oldLines.join('\n');
        var hits = [];
        Api.GetSheets().forEach(function (s) {
            var used = s.GetUsedRange();
            var r0 = used.GetRow(), c0 = used.GetCol();
            for (var r = 0; r < used.GetRowsCount(); r++) {
                for (var c = 0; c < used.GetColumnsCount(); c++) {
                    var cell = s.GetRangeByNumber(r0 - 1 + r, c0 - 1 + c);
                    var f = '';
                    try { f = String(cell.GetFormula() || '').replace(/^=\s+/, '='); } catch (x) { f = ''; }
                    var src = /^=/.test(f) ? f : String(cell.GetValue() === undefined || cell.GetValue() === null ? '' : cell.GetValue());
                    var n = count(src, needle);
                    if (n) { hits.push({ ws: s, row: r0 + r, col: c0 + c, src: src, n: n }); }
                }
            }
        });
        var total = hits.reduce(function (t, h) { return t + h.n; }, 0);
        if (!total) { fail('"' + needle.slice(0, 80) + '" is in no cell. For sheets, give cell (e.g. B3) and new_text, or old_text copied from one cell.'); }
        if (total > 1) { fail('"' + needle.slice(0, 80) + '" is in ' + total + ' places. Use cell (e.g. B3) instead.'); }
        var h = hits[0];
        setCell(h.ws, h.row, h.col, h.src.split(needle).join(e.newRaw));
        widen(h.ws, h.row - 1, h.col - 1, h.row - 1, h.col - 1);
    };
    var isEmpty = function (ws) {
        var u = ws.GetUsedRange();
        return u.GetRowsCount() === 1 && u.GetColumnsCount() === 1 && String(u.GetText() || '') === '';
    };
    var sheetWrite = function (list) {
        var named = list.map(function (s) { return String(s.name || '').toLowerCase(); });
        list.forEach(function (s) {
            // a new workbook's empty "Sheet1" takes the first new name
            var all = Api.GetSheets();
            var exists = !s.name || all.some(function (w) { return w.GetName().toLowerCase() === String(s.name).toLowerCase(); });
            if (!exists && all.length === 1 && isEmpty(all[0]) && named.indexOf(all[0].GetName().toLowerCase()) === -1) {
                all[0].SetName(String(s.name).slice(0, 31));
            }
            var ws = sheetByName(s.name, true);
            // colours and formats stay: only the contents are written again
            try { ws.GetUsedRange().ClearContents(); } catch (e) { /* empty sheet */ }
            s.cells.slice().sort(function (a, b) { return a.row - b.row || a.col - b.col; })
                .forEach(function (c) { if (c.value !== '') { setCell(ws, c.row, c.col, c.value); } });
            widen(ws, 0, 0, 3000, 200);
        });
    };

    // ------------------------------------------------------------ PowerPoint
    var phType = function (shape) {
        try { var ph = shape.GetPlaceholder(); return ph ? String(ph.GetType()) : ''; } catch (e) { return ''; }
    };
    var TITLE = /^(title|ctrTitle)$/;
    // Placeholder types: title, ctrTitle, subTitle, body, object, unknown (a
    // content placeholder), date, footer, header, sldNum, picture, table, chart...
    var shapeParas = function (shape) {
        var content = shape.GetDocContent && shape.GetDocContent();
        if (!content) { return []; }
        var out = [];
        for (var i = 0; i < content.GetElementsCount(); i++) {
            var el = content.GetElement(i);
            if (el.GetClassType && el.GetClassType() === 'paragraph') { out.push(el); }
        }
        return out;
    };
    var paraLevel = function (p) {
        try { var l = p.Paragraph.Pr.Lvl; return typeof l === 'number' ? l : 0; } catch (e) { return 0; }
    };
    var ordered = function (slide) {
        var shapes = slide.GetAllShapes();
        return shapes.slice().sort(function (a, b) {
            var ta = TITLE.test(phType(a)) ? 0 : 1, tb = TITLE.test(phType(b)) ? 0 : 1;
            if (ta !== tb) { return ta - tb; }
            return (a.GetPosY() - b.GetPosY()) || (a.GetPosX() - b.GetPosX());
        });
    };
    var slideParas = function (slide) {
        var out = [];
        ordered(slide).forEach(function (sh) { shapeParas(sh).forEach(function (p) { out.push({ para: p, shape: sh }); }); });
        try {
            slide.GetAllTables().forEach(function (t) {
                cellParas(t, function (cc) { for (var i = 0; i < cc.GetElementsCount(); i++) { out.push({ para: cc.GetElement(i), table: true }); } });
            });
        } catch (e) { /* no tables */ }
        return out;
    };
    var presRead = function () {
        var pres = Api.GetPresentation();
        var out = [];
        for (var i = 0; i < pres.GetSlidesCount(); i++) {
            var slide = pres.GetSlideByIndex(i);
            var lines = ['## Slide ' + (i + 1)];
            ordered(slide).forEach(function (sh) {
                var type = phType(sh);
                if (/^(sldNum|date|footer|header)$/.test(type)) { return; }
                var paras = shapeParas(sh);
                if (TITLE.test(type)) {
                    var t = paras.map(function (p) { return segMd(paraSegs(p), true).trim(); }).filter(Boolean).join(' ');
                    if (t) { lines.push('# ' + t); }
                    return;
                }
                var bulleted = /^(body|object|unknown)$/.test(type);
                paras.forEach(function (p) {
                    var t = segMd(paraSegs(p)).trim();
                    if (!t) { return; }
                    var lvl = paraLevel(p);
                    lines.push(new Array(lvl + 1).join('  ') + (bulleted ? '- ' : '') + t);
                });
            });
            try {
                slide.GetAllTables().forEach(function (t) { lines.push(tableMd(t)); });
            } catch (e) { /* no tables */ }
            var imgs = 0;
            try { imgs = slide.GetAllImages().length + slide.GetAllCharts().length; } catch (e) { imgs = 0; }
            if (imgs) { lines.push('[' + imgs + ' image' + (imgs > 1 ? 's' : '') + ']'); }
            try {
                var notes = slide.GetNotesPage();
                var nt = notes ? String(notes.GetBodyShapeText() || '').trim() : '';
                if (nt) { lines.push('Notes: ' + nt.replace(/\r?\n/g, ' ')); }
            } catch (e) { /* no notes */ }
            out.push(lines.join('\n'));
        }
        return out.join('\n\n');
    };
    var layoutFor = function (s, first) {
        var master = Api.GetPresentation().GetMaster(0);
        // A first slide with a line or two of plain text is a title slide (subtitle)
        var plain = s.body.length <= 2 && s.body.every(function (b) { return !b.bullet && !b.table; });
        var want = (first && plain) ? ['title', 'obj'] : (s.body.length ? ['obj', 'tx', 'twoObj'] : ['titleOnly', 'title']);
        for (var i = 0; i < want.length; i++) {
            var l = master.GetLayoutByType(want[i]);
            if (l) { return l; }
        }
        return master.GetLayout(0);
    };
    var fillShape = function (shape, paras) {
        var content = shape.GetDocContent();
        content.RemoveAllElements();
        paras.forEach(function (pp) {
            var p = Api.CreateParagraph();
            addRuns(p, pp.runs, { noLinks: true });
            if (pp.level) { try { p.Paragraph.Set_PresentationLevel(pp.level); } catch (e) { /* level 0 */ } }
            content.Push(p);
        });
        // the box always keeps one empty paragraph: drop it, or the text starts one line lower
        if (paras.length && content.GetElementsCount() > paras.length) { content.RemoveElement(0); }
    };
    var buildSlide = function (s, first) {
        var pres = Api.GetPresentation();
        var slide = Api.CreateSlide();
        pres.AddSlide(slide);
        slide.ApplyLayout(layoutFor(s, first));
        var shapes = slide.GetAllShapes();
        var title = null, body = null;
        shapes.forEach(function (sh) {
            var t = phType(sh);
            if (!title && TITLE.test(t)) { title = sh; } else if (!body && /^(body|object|unknown|subTitle)$/.test(t)) { body = sh; }
        });
        var text = s.body.filter(function (b) { return !b.table; });
        if (title) { fillShape(title, s.title ? [{ runs: [{ text: s.title }] }] : []); }
        // only a table: no empty text box behind it
        if (body && !text.length && s.body.length) { body.Delete(); shapes = shapes.filter(function (sh) { return sh !== body; }); body = null; }
        if (body) { fillShape(body, text); } else if (text.length) {
            var box = Api.CreateShape('rect', pres.GetWidth() * 0.8, pres.GetHeight() * 0.6, Api.CreateNoFill(), Api.CreateStroke(0, Api.CreateNoFill()));
            box.SetPosition(pres.GetWidth() * 0.1, pres.GetHeight() * 0.25);
            fillShape(box, text);
            slide.AddObject(box);
        }
        shapes.forEach(function (sh) {
            if (sh !== title && sh !== body && /^(body|object|unknown|subTitle|picture|table|chart|media|clipArt|diagram)$/.test(phType(sh))) { sh.Delete(); }
            else if (sh === title && !s.title) { sh.Delete(); }
        });
        s.body.filter(function (b) { return b.table; }).forEach(function (b) {
            var rows = b.table.length, cols = 0;
            b.table.forEach(function (r) { cols = Math.max(cols, r.length); });
            if (!rows || !cols) { return; }
            var table = Api.CreateTable(cols, rows);
            b.table.forEach(function (r, ri) {
                r.forEach(function (v, ci) {
                    var content = table.GetRow(ri).GetCell(ci).GetContent();
                    var p = content.GetElement(0);
                    addRuns(p, [{ text: v, b: ri === 0 }], { noLinks: true });
                });
            });
            table.SetPosition(pres.GetWidth() * 0.08, pres.GetHeight() * 0.3);
            table.SetSize(pres.GetWidth() * 0.84, pres.GetHeight() * 0.1 * rows);
            slide.AddObject(table);
        });
        if (s.notes) {
            try { slide.GetNotesPage().AddBodyShapeText(s.notes); } catch (e) { /* no notes page */ }
        }
        return slide;
    };
    var presWrite = function (list) {
        var pres = Api.GetPresentation();
        var old = pres.GetAllSlides();
        list.forEach(function (s, i) { buildSlide(s, i === 0); });
        if (!list.length) { buildSlide({ title: '', body: [], notes: '' }, true); }
        old.forEach(function (sl) { sl.Delete(); });
    };
    var presEdit = function (e) {
        var pres = Api.GetPresentation();
        if (e.slide) {
            var n = pres.GetSlidesCount();
            if (e.slide < 1 || e.slide > n + 1) { fail('slide must be between 1 and ' + (n + 1) + ' (' + n + ' slides now).'); }
            var old = e.slide <= n ? pres.GetSlideByIndex(e.slide - 1) : null;
            if (!e.slides.length) {
                if (!old) { fail('There is no slide ' + e.slide + ' to delete.'); }
                if (n === 1) { fail('A presentation needs at least one slide.'); }
                old.Delete();
                return;
            }
            e.slides.forEach(function (s, k) {
                var made = buildSlide(s, e.slide === 1 && k === 0);
                made.MoveTo(e.slide - 1 + k);
            });
            if (old) { old.Delete(); }
            return;
        }
        var needle = e.oldLines.join(' ');
        if (e.oldLines.length > 1) { fail('For slides, old_text must be text from one line. To change a whole slide use slide and new_text.'); }
        var hits = [];
        for (var i = 0; i < pres.GetSlidesCount(); i++) {
            slideParas(pres.GetSlideByIndex(i)).forEach(function (sp) {
                var plain = paraSegs(sp.para).map(function (s) { return s.text; }).join('');
                var c = count(plain, needle);
                if (c) { hits.push({ para: sp.para, n: c }); }
            });
        }
        var total = hits.reduce(function (t, h) { return t + h.n; }, 0);
        if (!total) { fail('old_text "' + needle.slice(0, 80) + '" was not found on any slide. Copy it from read_document (one line).'); }
        if (total > 1) { fail('old_text "' + needle.slice(0, 80) + '" appears ' + total + ' times. Include more words so it is unique.'); }
        runReplace(hits[0].para, needle, e.newInline);
    };

    // ------------------------------------------------------------ entry points
    var kind = function () { return APP; };
    return {
        // for look.js
        _: { fail: fail, count: count, paraSegs: paraSegs, rowsOf: rowsOf, docParas: docParas, docEdit: docEdit, colName: colName, sheetByName: sheetByName, sheetEdit: sheetEdit, widen: widen, phType: phType, TITLE: TITLE, shapeParas: shapeParas, slideParas: slideParas, fillShape: fillShape, presEdit: presEdit },
        read: function () {
            var k = kind();
            return k === 'doc' ? docRead() : (k === 'sheet' ? sheetRead() : presRead());
        },
        // arg: { uid, edits } or { uid, write }; write and edits together: edits last
        change: function (arg) {
            var k = kind();
            begin(arg.uid);
            var failed = function (err, i) {
                var e = new Error((arg.edits && arg.edits.length > 1 ? 'Edit ' + (i + 1) + ': ' : '') + err.message + (i ? ' Nothing was saved.' : ''));
                // nothing was touched yet: the open document can be used again
                try { window.JD.takeNotes(); e.clean = i === 0 && !arg.write && !collect().length; } catch (x) { e.clean = false; }
                return e;
            };
            if (arg.write) {
                if (k === 'doc') { docWrite(arg.write); } else if (k === 'sheet') { sheetWrite(arg.write); } else { presWrite(arg.write); }
            }
            if (arg.edits) {
                arg.edits.forEach(function (e, i) {
                    try {
                        if (e.look) { window.JD.look(e); } else if (k === 'doc') { docEdit(e); } else if (k === 'sheet') { sheetEdit(e); } else { presEdit(e); }
                    } catch (err) {
                        throw failed(err, i);
                    }
                });
            }
            return { changes: collect(), notes: window.JD.takeNotes() };
        },
    };
})();
