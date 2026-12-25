// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs inside the OnlyOffice engine, after ops.js: colours, fonts, borders,
// sizes, layout, charts and structure for Word, Excel and PowerPoint.
// Styles come from ../css.js, places and actions from ../place.js.
/* global Api, AscCommon, AscFormat, JD, window */
(function () {
    'use strict';
    const H = JD._;
    const B = window.AscBuilder;
    const fail = H.fail;
    const EMU = 12700; // per point
    const tw = (pt) => Math.round(pt * 20);
    const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    const hex = (r, g, b) => '#' + [r, g, b].map((n) => (Number(n) || 0).toString(16).padStart(2, '0')).join('').toUpperCase();
    const has = (st, keys) => keys.some((k) => st[k] !== undefined);
    const pick = (st, keys) => { const o = {}; keys.forEach((k) => { if (st[k] !== undefined) { o[k] = st[k]; } }); return o; };
    const TEXT = ['color', 'fill', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'caps', 'script', 'spacing'];
    const PARA = ['align', 'line', 'before', 'after', 'indent', 'indentRight', 'firstLine', 'pageBreak', 'border'];
    const NAME = {
        color: 'color', fill: 'background', font: 'font-family', size: 'font-size', bold: 'font-weight', italic: 'font-style', underline: 'text-decoration', strike: 'text-decoration', caps: 'text-transform', script: 'vertical-align', spacing: 'letter-spacing',
        align: 'text-align', valign: 'vertical-align', line: 'line-height', before: 'margin-top', after: 'margin-bottom', indent: 'margin-left', indentRight: 'margin-right', firstLine: 'text-indent', pageBreak: 'page-break-before', border: 'border', width: 'width', height: 'height', x: 'left', y: 'top',
        rotate: 'transform: rotate()', wrap: 'white-space', format: 'number-format', padding: 'padding', margin: 'margin', page: 'size', columns: 'columns', layout: 'layout', accent: 'accent', theme: 'theme', shape: 'shape', stroke: 'line', radius: 'border-radius',
    };
    const only = (st, keys, where) => {
        const bad = Object.keys(st || {}).filter((k) => !keys.includes(k));
        if (bad.length) { fail(where + ' cannot have ' + bad.map((k) => NAME[k] || k).join(', ') + '. Possible: ' + keys.map((k) => NAME[k] || k).filter((k, i, a) => a.indexOf(k) === i).join(', ') + '.'); }
    };
    let notes = [];

    // ------------------------------------------------------------ text
    const isPres = () => window.__app === 'presentation';
    const solid = (h) => Api.CreateSolidFill(Api.CreateRGBColor.apply(Api, rgb(h)));
    // o: a run, a style's text properties or a paragraph range
    const textTo = (o, st) => {
        if (st.color !== undefined) {
            if (isPres()) {
                if (st.color === 'none') { if (o.Run) { o.Run.Set_Unifill(undefined); } } else { o.SetFill(solid(st.color)); }
            } else if (st.color === 'none') { o.SetColor(0, 0, 0, true); } else { o.SetColor.apply(o, rgb(st.color).concat(false)); }
        }
        if (st.fill !== undefined) {
            if (!isPres()) {
                o.SetHighlight('none');
                if (st.fill === 'none') { o.SetShd('nil', 0, 0, 0); } else { o.SetShd.apply(o, ['clear'].concat(rgb(st.fill))); }
            }
        }
        if (st.font) { o.SetFontFamily(st.font); }
        if (st.size) { o.SetFontSize(Math.round(st.size * 2)); }
        if (st.bold !== undefined) { o.SetBold(st.bold); }
        if (st.italic !== undefined) { o.SetItalic(st.italic); }
        if (st.underline !== undefined) { o.SetUnderline(st.underline); }
        if (st.strike !== undefined) { o.SetStrikeout(st.strike); }
        if (st.caps !== undefined) { o.SetCaps(st.caps); }
        if (st.script) { o.SetVertAlign({ sub: 'subscript', super: 'superscript', baseline: 'baseline' }[st.script]); }
        if (st.spacing !== undefined) { o.SetSpacing(tw(st.spacing)); }
        // last: the calls above write the run again without its highlight
        if (st.fill !== undefined && isPres() && o.Run) { o.Run.SetHighlightColor(st.fill === 'none' ? undefined : AscFormat.CreateUniColorRGB.apply(null, rgb(st.fill))); }
    };
    const LINE = { solid: 'single', dashed: 'dashed', dotted: 'dotted', double: 'double', none: 'none' };
    const edge = (b) => (b.line === 'none' ? ['none', 0, 0, 0, 0, 0] : [LINE[b.line] || 'single', Math.max(2, Math.round(b.pt * 8)), 0].concat(rgb(b.color)));
    const paraTo = (p, st) => {
        if (st.align) { p.SetJc(st.align === 'justify' ? 'both' : st.align); }
        if (st.line) { if (st.line.times) { p.SetSpacingLine(Math.round(st.line.times * 240), 'auto'); } else { p.SetSpacingLine(tw(st.line.pt), 'exact'); } }
        if (st.before !== undefined) { p.SetSpacingBefore(tw(st.before)); }
        if (st.after !== undefined) { p.SetSpacingAfter(tw(st.after)); }
        if (st.indent !== undefined) { p.SetIndLeft(tw(st.indent)); }
        if (st.indentRight !== undefined) { p.SetIndRight(tw(st.indentRight)); }
        if (st.firstLine !== undefined) { p.SetIndFirstLine(tw(st.firstLine)); }
        if (st.pageBreak !== undefined) { p.SetPageBreakBefore(st.pageBreak); }
        if (st.border) {
            ['top', 'right', 'bottom', 'left'].forEach((s) => {
                const b = st.border[s] || st.border.all;
                const a = b && edge(b);
                if (a) { a[2] = b.line === 'none' ? 0 : 1; p['Set' + s[0].toUpperCase() + s.slice(1) + 'Border'].apply(p, a); }
            });
        }
        if (st.block !== undefined) { if (st.block === 'none') { p.SetShd('nil', 0, 0, 0); } else { p.SetShd.apply(p, ['clear'].concat(rgb(st.block))); } }
    };
    const runsOf = (p) => {
        const out = [];
        const walk = (holder) => {
            for (let i = 0; i < holder.GetElementsCount(); i++) {
                const el = holder.GetElement(i);
                const t = el && el.GetClassType ? el.GetClassType() : '';
                if (t === 'run') { out.push(el); } else if (el && el.GetElementsCount) { walk(el); }
            }
        };
        walk(p);
        return out;
    };
    // The letters of a paragraph with their run and place, as Claude sees them
    const lettersOf = (para) => {
        const out = [];
        const walk = (parent) => {
            (parent.Content || []).forEach((el) => {
                if (el instanceof window.AscWord.CRun) {
                    el.Content.forEach((it, i) => {
                        let ch = '';
                        if (it.IsText && it.IsText()) { ch = String.fromCodePoint(it.Value !== undefined ? it.Value : it.GetCharCode()); } else if (it.IsSpace && it.IsSpace()) { ch = ' '; } else if (it.IsTab && it.IsTab()) { ch = '\t'; } else if (it.IsBreak && it.IsBreak()) { ch = ' '; }
                        for (let k = 0; k < ch.length; k++) { out.push({ ch: ch[k], run: el, at: i, parent }); }
                    });
                } else if (el && el.Content && el.Content.length !== undefined && typeof el !== 'string') { walk(el); }
            });
        };
        walk(para.Paragraph);
        return out;
    };
    // Cuts the runs so each occurrence of the text has its own; returns them.
    const cut = (para, needle) => {
        const letters = lettersOf(para);
        const full = letters.map((l) => l.ch).join('');
        const places = [];
        for (let k = full.indexOf(needle); k !== -1; k = full.indexOf(needle, k + needle.length)) { places.push([k, k + needle.length]); }
        const hits = [];
        // last first: a cut never moves what comes before it
        places.reverse().forEach(([s, e]) => {
            const parts = [];
            for (let i = s; i < e; i++) {
                const last = parts[parts.length - 1];
                if (last && last.run === letters[i].run) { last.to = letters[i].at + 1; } else { parts.push({ run: letters[i].run, parent: letters[i].parent, from: letters[i].at, to: letters[i].at + 1 }); }
            }
            parts.reverse().forEach((p) => {
                const at = () => p.parent.Content.indexOf(p.run);
                if (p.to < p.run.Content.length) { p.run.Split2(p.to, p.parent, at()); }
                let mine = p.run;
                if (p.from > 0) { mine = p.run.Split2(p.from, p.parent, at()); }
                hits.push(mine);
            });
        });
        return hits.map((r) => new B.ApiRun(r));
    };
    const plainOf = (p) => H.paraSegs(p).map((s) => s.text).join('');
    // Text first (it takes over the look), then the look.
    const styleText = (paras, needle, st, where) => {
        const t = pick(st, TEXT);
        const ps = pick(st, PARA);
        let n = 0;
        paras.forEach((p) => {
            if (!plainOf(p).includes(needle)) { return; }
            if (Object.keys(t).length) { const r = cut(p, needle); r.forEach((run) => textTo(run, t)); if (!r.length) { return; } }
            if (Object.keys(ps).length) { paraTo(p, ps); }
            n += H.count(plainOf(p), needle);
        });
        if (!n) { fail('old_text "' + needle.slice(0, 80) + '" was not found' + where + '. Copy it from read_document (inside one paragraph).'); }
        if (n > 1) { notes.push('"' + needle.slice(0, 40) + '" styled in ' + n + ' places'); }
    };

    // ------------------------------------------------------------ tables (Word and PowerPoint)
    const cellsOf = (table, pl) => {
        const rows = H.rowsOf(table);
        const out = [];
        const last = pl.part === 'last';
        for (let r = 0; r < rows; r++) {
            const row = table.GetRow(r);
            for (let c = 0; c < row.GetCellsCount(); c++) {
                const ok = !pl.part || (last && r === rows - 1) || (pl.part === 'row' && r + 1 >= pl.from && r + 1 <= pl.to) || (pl.part === 'column' && c + 1 >= pl.from && c + 1 <= pl.to) ||
                    (pl.part === 'cell' && r + 1 >= pl.r1 && r + 1 <= pl.r2 && c + 1 >= pl.c1 && c + 1 <= pl.c2);
                if (ok) { out.push({ cell: row.GetCell(c), row, r, c }); }
            }
        }
        if (!out.length) { fail('The table has ' + rows + ' rows and ' + table.GetRow(0).GetCellsCount() + ' columns; there is no such row, column or cell.'); }
        return out;
    };
    const parasIn = (content) => {
        const out = [];
        for (let i = 0; i < content.GetElementsCount(); i++) {
            const el = content.GetElement(i);
            const t = el.GetClassType && el.GetClassType();
            if (t === 'paragraph') { out.push(el); } else if (t === 'table') { cellsOf(el, {}).forEach((x) => out.push(...parasIn(x.cell.GetContent()))); }
        }
        return out;
    };
    const wholeText = (p, st) => {
        const t = pick(st, TEXT);
        if (Object.keys(t).length) { runsOf(p).forEach((r) => textTo(r, t)); }
        paraTo(p, pick(st, PARA.concat('block')));
    };
    const TABLE = ['color', 'fill', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'caps', 'align', 'valign', 'line', 'before', 'after', 'border', 'width', 'height', 'padding'];
    const tableTo = (table, pl, st) => {
        only(st, TABLE, 'A table');
        const cells = cellsOf(table, pl);
        const text = pick(st, ['color', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'caps', 'align', 'line', 'before', 'after']);
        const r0 = Math.min(...cells.map((x) => x.r)), r1 = Math.max(...cells.map((x) => x.r));
        const c0 = Math.min(...cells.map((x) => x.c)), c1 = Math.max(...cells.map((x) => x.c));
        cells.forEach(({ cell, r, c }) => {
            if (Object.keys(text).length) { parasIn(cell.GetContent()).forEach((p) => wholeText(p, text)); }
            if (st.fill !== undefined) { if (st.fill === 'none') { cell.SetShd('nil', 0, 0, 0); } else { cell.SetShd.apply(cell, ['clear'].concat(rgb(st.fill))); } }
            if (st.valign) { cell.SetVerticalAlign(st.valign); }
            if (st.padding) { ['Top', 'Right', 'Bottom', 'Left'].forEach((s) => { if (cell['SetCellMargin' + s]) { cell['SetCellMargin' + s](tw(st.padding[s.toLowerCase()].pt)); } }); }
            if (st.border) {
                const b = st.border;
                const side = (s, outer) => {
                    const v = (outer ? b[s.toLowerCase()] : b.inside) || b.all;
                    if (!v) { return; }
                    if (isPres()) {
                        cell['SetCellBorder' + s](v.line === 'none' ? 0 : v.pt * 0.3528, v.line === 'none' ? Api.CreateNoFill() : solid(v.color));
                    } else { cell['SetCellBorder' + s].apply(cell, edge(v)); }
                };
                side('Top', r === r0); side('Bottom', r === r1); side('Left', c === c0); side('Right', c === c1);
            }
            if (pl.part === 'column' && st.width && !st.width.auto && cell.SetWidth) { if (st.width.pct) { cell.SetWidth('percent', st.width.pct); } else { cell.SetWidth('twips', tw(st.width.pt)); } }
        });
        if (st.width && pl.part !== 'column') {
            if (pl.part) { fail('width works for the whole table or for a column, for example "table 1 column 2".'); }
            if (table.SetWidth) { if (st.width.auto) { table.SetWidth('auto'); } else if (st.width.pct) { table.SetWidth('percent', st.width.pct); } else { table.SetWidth('twips', tw(st.width.pt)); } } else { fail('Tables on slides get their width with target "shape N" (see read_document with formatting).'); }
        }
        if (st.height) {
            const seen = new Set();
            cells.forEach((x) => { if (!seen.has(x.r)) { seen.add(x.r); x.row.SetHeight('atLeast', tw(st.height.pt)); } });
        }
    };
    const tableAct = (table, pl, a, what) => {
        const cells = cellsOf(table, pl);
        const first = cells[0], last = cells[cells.length - 1];
        if (a.act === 'insert') {
            for (let i = 0; i < a.count; i++) { table[a.of === 'row' ? 'AddRow' : 'AddColumn'](a.where === 'before' ? first.cell : last.cell, a.where === 'before'); }
        } else if (a.act === 'delete' && (a.of === 'table' || (!a.of && !pl.part))) {
            table.Delete();
        } else if (a.act === 'delete') {
            const of = a.of || (pl.part === 'column' ? 'column' : 'row');
            if (!pl.part) { fail('Say which ' + of + ' to delete, for example target "table 1 ' + of + ' 2".'); }
            const idx = [...new Set(cells.map((x) => (of === 'row' ? x.r : x.c)))].sort((x, y) => y - x);
            idx.forEach((i) => { const cell = of === 'row' ? table.GetRow(i).GetCell(0) : table.GetRow(0).GetCell(i); table[of === 'row' ? 'RemoveRow' : 'RemoveColumn'](cell); });
        } else if (a.act === 'merge') {
            if (cells.length < 2) { fail('Give several cells to merge, for example target "table 1 cell A1:C1".'); }
            table.MergeCells(cells.map((x) => x.cell));
        } else { fail('That action does not work on ' + what + '.'); }
    };

    // Markdown table (rows of plain text) -> chart data
    const chartData = (rows) => {
        const num = (v) => { const n = Number(String(v).replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
        if (!rows || rows.length < 2 || rows[0].length < 2) { fail('A chart needs new_text with a Markdown table: names in the first column, one column of numbers per series, headings in the first row.'); }
        const names = rows[0].slice(1);
        return { names, cats: rows.slice(1).map((r) => String(r[0])), series: names.map((n, i) => rows.slice(1).map((r) => num(r[i + 1]))) };
    };

    // ------------------------------------------------------------ Word
    const STYLE_OF = { fill: 'Shd', color: 'Color', font: 'RFonts', size: 'FontSize', bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikeout', caps: 'Caps', script: 'VertAlign', spacing: 'Spacing' };
    const direct = (run, key) => {
        const pr = run.Run.Pr;
        const v = pr[STYLE_OF[key]];
        if (key === 'font') { return Boolean(v && v.Ascii); }
        if (key === 'color') { return v !== undefined || pr.Unifill !== undefined; }
        return v !== undefined;
    };
    const PAPER = { a3: [297, 420], a4: [210, 297], a5: [148, 210], letter: [215.9, 279.4], legal: [215.9, 355.6] };
    const mmTw = (mm) => Math.round(mm * 56.6929);
    const page = (st) => {
        only(st, ['page', 'margin', 'columns', 'before', 'after', 'indent', 'indentRight'], 'The page');
        Api.GetDocument().GetSections().forEach((s) => {
            const sp = s.Section.PageSize;
            if (st.page) {
                const w = st.page.toLowerCase();
                const name = Object.keys(PAPER).find((k) => new RegExp('\\b' + k + '\\b').test(w));
                const dims = /([\d.]+)\s*(cm|mm|in)?\s*(?:x|\s)\s*([\d.]+)\s*(cm|mm|in)/.exec(w);
                let land = sp.W > sp.H;
                if (/landscape/.test(w)) { land = true; } else if (/portrait/.test(w)) { land = false; }
                let size = [Math.min(sp.W, sp.H), Math.max(sp.W, sp.H)];
                if (name) { size = PAPER[name]; } else if (dims) { const f = { cm: 10, mm: 1, in: 25.4 }[dims[4]]; size = [dims[1] * f, dims[3] * f]; land = size[0] > size[1]; size.sort((a, b) => a - b); } else if (!/landscape|portrait/.test(w)) { fail('size: write A3, A4, A5, letter or legal, with landscape or portrait, or two lengths like 20cm 10cm.'); }
                s.SetPageSize(mmTw(land ? size[1] : size[0]), mmTw(land ? size[0] : size[1]), !land);
            }
            const m = s.Section.PageMargins;
            const now = { left: m.Left, top: m.Top, right: m.Right, bottom: m.Bottom };
            const get = (k, one) => (one !== undefined ? tw(one) : (st.margin ? tw(st.margin[k].pt) : mmTw(now[k])));
            if (st.margin || has(st, ['before', 'after', 'indent', 'indentRight'])) { s.SetPageMargins(get('left', st.indent), get('top', st.before), get('right', st.indentRight), get('bottom', st.after)); }
            if (st.columns) { s.SetEqualColumns(st.columns, 720); }
        });
    };
    const docTables = () => {
        const out = [];
        const walk = (content) => {
            for (let i = 0; i < content.GetElementsCount(); i++) {
                const el = content.GetElement(i);
                const t = el.GetClassType();
                if (t === 'table') { out.push(el); } else if (t === 'blockLvlSdt' && el.GetContent) { walk(el.GetContent()); }
            }
        };
        walk(Api.GetDocument());
        return out;
    };
    const styleId = (p) => { try { return p.Paragraph.Style_Get(); } catch (e) { return null; } };
    const styleName = (p) => { try { return p.GetParaPr().GetStyle().GetName(); } catch (e) { return ''; } };
    const DOC_TEXT = TEXT.concat(PARA);
    const docGroup = (pl, st) => {
        only(st, DOC_TEXT, 'Text');
        const doc = Api.GetDocument();
        const all = H.docParas();
        const kind = (it) => it.kind.kind;
        const want = {
            all: () => true, headings: (it) => kind(it) === 'h', heading: (it) => kind(it) === 'h' && it.kind.level === pl.n, title: (it) => /^title$/i.test(styleName(it.para)),
            subtitle: (it) => /^subtitle$/i.test(styleName(it.para)), paragraphs: (it) => kind(it) === 'p' && !it.inTable, body: (it) => kind(it) !== 'h' && !it.inTable, lists: (it) => kind(it) === 'li', quotes: (it) => kind(it) === 'quote',
        }[pl.what];
        let items = all.filter(want);
        if (pl.what === 'title' && !items.length) { items = all.filter((it) => it.plain).slice(0, 1); }
        if (!items.length) { fail('The document has no such text (' + pl.what + (pl.n ? ' ' + pl.n : '') + ').'); }
        const block = /^(headings|heading|title|quotes)$/.test(pl.what);
        const text = pick(st, TEXT);
        const ps = pick(st, PARA);
        if (block && st.fill !== undefined) { delete text.fill; ps.block = st.fill; }
        // Headings change through their styles, so later headings match too
        const styles = new Set();
        if (/^(headings|heading|all)$/.test(pl.what)) {
            const levels = pl.what === 'heading' ? [pl.n] : [1, 2, 3, 4, 5, 6];
            const names = [];
            levels.forEach((n) => names.push('Heading ' + n, 'heading ' + n));
            if (pl.what === 'all') { names.push('Normal'); }
            names.forEach((n) => {
                let s = null;
                try { s = doc.GetStyle(n); } catch (e) { s = null; }
                // an unknown name gives the Normal style
                if (!s || !s.Style || s.GetName().toLowerCase() !== n.toLowerCase()) { return; }
                const id = s.Style.Id;
                if (styles.has(id)) { return; }
                styles.add(id);
                if (Object.keys(text).length) { textTo(s.GetTextPr(), text); }
                if (Object.keys(ps).length) { paraTo(s.GetParaPr(), ps); }
            });
        }
        items.forEach((it) => {
            const own = styles.has(styleId(it.para));
            if (Object.keys(text).length) {
                runsOf(it.para).forEach((r) => {
                    const need = own ? pick(text, Object.keys(text).filter((k) => direct(r, k))) : text;
                    if (Object.keys(need).length) { textTo(r, need); }
                });
            }
            if (Object.keys(ps).length && !own) { paraTo(it.para, ps); }
        });
    };
    const linkRuns = (paras) => {
        const out = [];
        paras.forEach((p) => {
            for (let i = 0; i < p.GetElementsCount(); i++) { const el = p.GetElement(i); if (el && el.GetClassType && el.GetClassType() === 'hyperlink') { out.push(...runsOf(el)); } }
        });
        return out;
    };
    const hdrFtr = (which, e) => {
        const st = e.look.st;
        Api.GetDocument().GetSections().forEach((s, i) => {
            const c = s[which === 'header' ? 'GetHeader' : 'GetFooter']('default', i === 0);
            if (!c) { return; }
            if (e.look.lines) {
                c.RemoveAllElements();
                const lines = e.look.lines.length ? e.look.lines : [''];
                lines.forEach((line, k) => {
                    let p = k === 0 ? c.GetElement(0) : null;
                    if (!p || p.GetClassType() !== 'paragraph') { p = Api.CreateParagraph(); c.Push(p); }
                    // {page} and {pages} are live numbers
                    line.split(/(\{pages?\})/).forEach((t) => { if (t === '{page}') { p.AddPageNumber(); } else if (t === '{pages}') { p.AddPagesCount(); } else if (t) { p.AddText(t); } });
                });
            }
            if (st) { only(st, DOC_TEXT, 'The ' + which); parasIn(c).forEach((p) => wholeText(p, st)); }
        });
    };
    const docTarget = (e) => {
        const { place: pl, st, act: a } = e.look;
        if (pl.what === 'page') { if (!st) { fail('For the page give style, for example "size:A4 landscape; margin:2cm".'); } return page(st); }
        if (pl.what === 'header' || pl.what === 'footer') { return hdrFtr(pl.what, e); }
        if (pl.what === 'table') {
            const tables = docTables();
            if (!tables.length) { fail('The document has no table.'); }
            if (pl.n > tables.length) { fail('The document has ' + tables.length + ' table' + (tables.length > 1 ? 's' : '') + '.'); }
            if (a && !pl.n && tables.length > 1) { fail('Say which table, for example "table 1" (there are ' + tables.length + ').'); }
            return (pl.n ? [tables[pl.n - 1]] : tables).forEach((t) => { if (a) { tableAct(t, pl, a, 'a table'); } if (st) { tableTo(t, pl, st); } });
        }
        if (a) { fail('That action needs old_text (the paragraph) or a table as target.'); }
        if (!st) { fail('Give style (CSS) for this target.'); }
        if (pl.what === 'links') {
            only(st, TEXT, 'Links');
            const runs = linkRuns(H.docParas().map((x) => x.para));
            if (!runs.length) { fail('The document has no links.'); }
            return runs.forEach((r) => textTo(r, st));
        }
        if (!/^(all|headings|heading|title|subtitle|paragraphs|body|lists|quotes)$/.test(pl.what)) { fail('Word documents have no target "' + pl.what + '".'); }
        return docGroup(pl, st);
    };
    const docAct = (e) => {
        const a = e.look.act, needle = e.look.needles && e.look.needles[0];
        const doc = Api.GetDocument();
        const hit = needle && H.docParas().find((it) => it.plain.includes(needle));
        if (needle && !hit) { fail('old_text "' + needle.slice(0, 80) + '" was not found.'); }
        const after = () => (hit ? hit.para.GetPosInParent() + 1 : doc.GetElementsCount());
        if (a.act === 'pageBreak') { if (!hit) { fail('Give old_text: the paragraph that should start on a new page.'); } return hit.para.SetPageBreakBefore(true); }
        if (a.act === 'delete' && !a.of) { if (!hit) { fail('Give old_text: the paragraph to delete.'); } return hit.para.Delete(); }
        if (a.act === 'contents') { doc.MoveCursorToStart(); doc.AddTableOfContents({ ShowPageNums: true, RightAlgn: true, LeaderType: 'dot', FormatAsLinks: true, BuildFrom: { OutlineLvls: 3 } }); return undefined; }
        if (a.act === 'chart') {
            const d = chartData(e.look.table);
            const sec = doc.GetFinalSection().Section;
            const full = (sec.PageSize.W - sec.PageMargins.Left - sec.PageMargins.Right) * 36000;
            const st = e.look.st || {};
            const size = (v, all, def) => (!v || v.auto ? def : (v.pct ? all * v.pct / 100 : v.pt * EMU));
            const w = Math.min(full, size(st.width, full, 16 * 360000));
            const h = size(st.height, full, w * 0.55);
            const chart = Api.CreateChart(a.type, d.series, d.names, d.cats, Math.round(w), Math.round(h), 2);
            if (e.look.title) { chart.SetTitle(e.look.title, 14); }
            chart.SetLegendPos(d.names.length > 1 || /pie|dough/.test(a.type) ? 'bottom' : 'none');
            const p = Api.CreateParagraph();
            p.AddDrawing(chart);
            return (hit && hit.parent ? hit.parent : doc).AddElement(after(), p);
        }
        return fail('That action needs a table as target, for example "table 1 row 2".');
    };
    const docLook = (e) => {
        const L = e.look;
        if (L.place) { return docTarget(e); }
        if (L.act) { return docAct(e); }
        const paras = () => H.docParas().map((x) => x.para);
        only(L.st, DOC_TEXT, 'Text');
        if (L.edit) {
            const inline = L.edit.newBlocks.length <= 1 && !L.edit.newPrefix && L.needles.length === 1;
            if (inline) {
                const hits = H.docParas().filter((x) => x.plain.includes(L.needles[0]));
                if (hits.length === 1 && H.count(hits[0].plain, L.needles[0]) === 1) { styleText([hits[0].para], L.needles[0], L.st, ''); }
                return H.docEdit(L.edit);
            }
            H.docEdit(L.edit);
            return L.newLines.forEach((n) => styleText(paras(), n, L.st, ''));
        }
        return L.needles.forEach((n) => styleText(paras(), n, L.st, ''));
    };

    // ------------------------------------------------------------ Excel
    const SHEET = ['color', 'fill', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'align', 'valign', 'wrap', 'border', 'width', 'height', 'format', 'rotate'];
    const xlColor = (h) => Api.CreateColorFromRGB.apply(Api, rgb(h));
    const FORMAT = { percent: '0.00%', percentage: '0.00%', currency: '#,##0.00 €', euro: '#,##0.00 €', number: '#,##0.00', integer: '#,##0', date: 'dd.mm.yyyy', time: 'hh:mm', text: '@', general: 'General' };
    const xlLine = (b) => {
        if (b.line === 'none') { return 'None'; }
        if (b.line === 'double') { return 'Double'; }
        const heavy = b.pt >= 1.4;
        if (b.line === 'dashed') { return heavy ? 'MediumDashed' : 'Dashed'; }
        if (b.line === 'dotted') { return 'Dotted'; }
        return b.pt >= 2 ? 'Thick' : (heavy ? 'Medium' : 'Thin');
    };
    const rangeTo = (ws, r, st) => {
        only(st, SHEET, 'Cells');
        if (st.color !== undefined) { if (st.color === 'none') { r.range.setFontcolor(null); } else { r.SetFontColor(xlColor(st.color)); } }
        if (st.fill !== undefined) { r.SetFillColor(st.fill === 'none' ? 'No Fill' : xlColor(st.fill)); }
        if (st.font) { r.SetFontName(st.font); }
        if (st.size) { r.SetFontSize(st.size); }
        if (st.bold !== undefined) { r.SetBold(st.bold); }
        if (st.italic !== undefined) { r.SetItalic(st.italic); }
        if (st.underline !== undefined) { r.SetUnderline(st.underline ? 'single' : 'none'); }
        if (st.strike !== undefined) { r.SetStrikeout(st.strike); }
        if (st.align) { r.SetAlignHorizontal(st.align); }
        if (st.valign) { r.SetAlignVertical(st.valign); }
        if (st.wrap !== undefined) { r.SetWrap(st.wrap); }
        if (st.rotate !== undefined) { r.SetOrientation(st.rotate); }
        if (st.format) { r.SetNumberFormat(FORMAT[st.format.toLowerCase()] || st.format); }
        if (st.border) {
            const b = st.border;
            const set = (side, v) => { if (v) { r.SetBorders(side, xlLine(v), xlColor(v.line === 'none' ? '000000' : v.color)); } };
            set('Top', b.top || b.all); set('Right', b.right || b.all); set('Bottom', b.bottom || b.all); set('Left', b.left || b.all);
            const inside = b.inside || b.all;
            const box = r.range.bbox;
            if (inside && box.r2 > box.r1) { set('InsideHorizontal', inside); }
            if (inside && box.c2 > box.c1) { set('InsideVertical', inside); }
        }
        if (st.width && st.width.auto) { r.AutoFit(false, true); } else if (st.width) { r.SetColumnWidth(st.width.unit ? Math.max(1, st.width.pt / 5.25) : st.width.n); } else if (has(st, ['format', 'size', 'bold', 'font'])) { const b = r.range.bbox; H.widen(ws, b.r1, b.c1, b.r2, b.c2); }
        if (st.height) { if (st.height.auto) { r.AutoFit(true, false); } else { r.SetRowHeight(st.height.pt); } }
    };
    const used = (ws) => { const u = ws.GetUsedRange(); return u; };
    const sheetAct = (ws, r, a, e) => {
        const box = r && r.range.bbox;
        const need = () => { if (!e.look.ranges) { fail('Give cell: where this happens, for example A3 or A1:D1.'); } };
        const model = ws.worksheet;
        switch (a.act) {
        case 'merge': need(); return r.Merge(false);
        case 'unmerge': need(); return r.UnMerge();
        case 'insert': {
            need();
            const n = a.count > 1 ? a.count : (a.of === 'row' ? box.r2 - box.r1 + 1 : box.c2 - box.c1 + 1);
            const count = Math.min(n, 1000);
            if (a.of === 'row') { return model.insertRowsBefore(a.where === 'after' ? box.r2 + 1 : box.r1, count); }
            return model.insertColsBefore(a.where === 'after' ? box.c2 + 1 : box.c1, count);
        }
        case 'delete':
            if (a.of === 'sheet') { if (Api.GetSheets().length === 1) { fail('A workbook needs at least one sheet.'); } return ws.Delete(); }
            if (a.of === 'chart') { return ws.GetAllCharts().slice().reverse().forEach((c) => c.Delete()); }
            need();
            if (a.of === 'column') { return model.removeCols(box.c1, box.c2); }
            if (a.of === 'row') { return model.removeRows(box.r1, box.r2); }
            return r.Delete('up');
        case 'freeze': { // everything above and left of the cell stays
            need();
            const cell = box.r1 || box.c1 ? [box.c1, box.r1] : [0, 1];
            if (/^\d+:\d+$/.test(e.look.ranges[0].a1)) { cell[0] = 0; cell[1] = box.r2 + 1; } else if (/^[A-Z]+:[A-Z]+$/.test(e.look.ranges[0].a1)) { cell[0] = box.c2 + 1; cell[1] = 0; }
            ws.SetActive();
            return model.workbook.oApi.asc_freezePane(null, cell[0], cell[1]);
        }
        case 'unfreeze': ws.SetActive(); return ws.GetFreezePanes().Unfreeze();
        case 'autofit': return r.AutoFit(false, true);
        case 'sort': {
            const area = e.look.ranges && (box.r2 > box.r1) ? r : used(ws);
            const b = area.range.bbox;
            const col = a.col ? a.col - 1 : b.c1;
            if (col < b.c1 || col > b.c2) { fail('Column ' + H.colName(col + 1) + ' is not inside the cells to sort.'); }
            // a header row: text on top of a column that has numbers below, or bold
            const guess = () => { const top = ws.GetRangeByNumber(b.r1, col), next = ws.GetRangeByNumber(b.r1 + 1, col); const isNum = (x) => x.GetValue() !== '' && Number.isFinite(Number(x.GetValue())); return b.r1 < b.r2 && ((!isNum(top) && isNum(next)) || (top.range.getFont().getBold() && !next.range.getFont().getBold())); };
            const header = a.header === undefined ? guess() : a.header;
            return area.SetSort(ws.GetRangeByNumber(b.r1, col), a.desc ? 'xlDescending' : 'xlAscending', undefined, undefined, undefined, undefined, header ? 'xlYes' : 'xlNo');
        }
        case 'filter': { const area = e.look.ranges && (box.c2 > box.c1 || box.r2 > box.r1) ? r : used(ws); return model.autoFilters.addAutoFilter(null, area.range.bbox); }
        case 'unfilter': if (model.AutoFilter) { model.autoFilters.deleteAutoFilter(model.AutoFilter.Ref); } return undefined;
        case 'table': return ws.FormatAsTable((e.look.ranges && box.r2 > box.r1 ? r : used(ws)).GetAddress(false, false).replace(/^.*!/, ''));
        case 'clear': return r.ClearContents ? r.ClearContents() : r.Clear();
        case 'clearFormat': return r.ClearFormats();
        case 'rename': return ws.SetName(a.name);
        case 'addSheet': return Api.AddSheet((e.look.title || 'Sheet' + (Api.GetSheets().length + 1)).slice(0, 31));
        case 'move': {
            const list = Api.GetSheets();
            const to = Math.max(1, Math.min(list.length, a.to)) - 1;
            const at = ws.GetIndex();
            if (to === at) { return undefined; }
            return to < at ? ws.Move(list[to], null) : ws.Move(null, list[to]);
        }
        case 'hide': case 'show':
            if (e.look.ranges) { if (/^\d/.test(e.look.ranges[0].a1)) { return model.setRowHidden(a.act === 'hide', box.r1, box.r2); } return model.setColHidden(a.act === 'hide', box.c1, box.c2); }
            return ws.SetVisible(a.act === 'show');
        case 'chart': {
            const src = a.range || (e.look.ranges && box.r2 > box.r1 && e.look.ranges[0].a1) || used(ws).GetAddress(false, false).replace(/^.*!/, '');
            const m = /^(?:'?([^'!]+)'?!)?(.+)$/.exec(src.replace(/\$/g, ''));
            const from = m[1] ? H.sheetByName(m[1], false) : ws;
            const data = from.GetRange(m[2]);
            const db = data.range.bbox;
            // where: the cell given, else right of the data
            const at = e.look.ranges && box.r1 === box.r2 && box.c1 === box.c2 ? { c: box.c1, r: box.r1 } : { c: db.c2 + 1, r: db.r1 };
            const st = e.look.st || {};
            const w = st.width && !st.width.auto ? st.width.pt : 380;
            const h = st.height && !st.height.auto ? st.height.pt : 225;
            const name = "'" + from.GetName().replace(/'/g, "''") + "'!" + data.GetAddress(true, true).replace(/^.*!/, '');
            const chart = ws.AddChart(name, false, a.type, 2, Math.round(w * EMU), Math.round(h * EMU), at.c, 0, at.r, 0);
            if (!chart) { fail('The chart could not be made from ' + src + '. Use a range with names in the first column and numbers next to them.'); }
            if (e.look.title) { chart.SetTitle(e.look.title, 13); }
            chart.SetLegendPos(db.c2 - db.c1 > 1 || /pie|dough/.test(a.type) ? 'bottom' : 'none');
            return chart;
        }
        default: return fail('That action does not work on cells.');
        }
    };
    const sheetLook = (e) => {
        const L = e.look;
        if (L.needles) { // the cells that hold these words
            only(L.st, SHEET, 'Cells');
            return L.needles.forEach((needle) => {
                let n = 0;
                Api.GetSheets().forEach((ws) => {
                    const b = used(ws).range.bbox;
                    for (let r = b.r1; r <= b.r2; r++) { for (let c = b.c1; c <= b.c2; c++) { const x = ws.GetRangeByNumber(r, c); if (String(x.GetText() || '').includes(needle)) { n++; rangeTo(ws, x, L.st); } } }
                });
                if (!n) { fail('"' + needle.slice(0, 80) + '" is in no cell.'); }
                if (n > 1) { notes.push('"' + needle.slice(0, 40) + '" styled in ' + n + ' cells'); }
            });
        }
        if (L.edit) { H.sheetEdit(L.edit); }
        const all = L.ranges || [{ sheet: L.place && L.place.name }];
        if (L.act && L.act.act === 'sort' && all.length > 1) { fail('Sort one range at a time.'); }
        all.forEach((x) => {
            const ws = H.sheetByName(x.sheet, false);
            const r = x.a1 ? ws.GetRange(x.a1) : used(ws);
            if (!r) { fail('"' + x.a1 + '" is not a cell range.'); }
            // without a new undo point the engine drops changes made outside cells
            AscCommon.History.Create_NewPoint();
            if (L.act) { sheetAct(ws, r, L.act, e); }
            if (L.st && !(L.act && L.act.act === 'chart')) { rangeTo(ws, L.act && L.act.act === 'merge' ? ws.GetRange(x.a1) : r, L.st); }
        });
        return undefined;
    };

    // ------------------------------------------------------------ PowerPoint
    const SHAPE = ['fill', 'border', 'stroke', 'width', 'height', 'x', 'y', 'rotate', 'valign', 'padding', 'shape', 'radius'];
    const SLIDE_TEXT = ['color', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'caps', 'script', 'spacing', 'align', 'line', 'before', 'after', 'indent', 'firstLine'];
    const pres = () => Api.GetPresentation();
    const drawingsOf = (slide) => slide.GetAllDrawings();
    const slideAt = (n) => {
        const c = pres().GetSlidesCount();
        if (!n || n > c) { fail(n ? 'There is no slide ' + n + ' (the deck has ' + c + ').' : 'Give slide: its number.'); }
        return pres().GetSlideByIndex(n - 1);
    };
    const len = (v, full) => (v.pct !== undefined ? full * v.pct / 100 : v.pt * EMU);
    const stroke = (b) => (b.line === 'none' ? Api.CreateStroke(0, Api.CreateNoFill()) : Api.CreateStroke(Math.round(b.pt * EMU), solid(b.color), { dashed: 'dash', dotted: 'sysDot' }[b.line]));
    const shapeTo = (d, st) => {
        const W = pres().GetWidth(), Hh = pres().GetHeight();
        const isShape = d.GetClassType() === 'shape';
        const text = pick(st, SLIDE_TEXT);
        if (d.GetClassType() === 'table') {
            const cellSt = pick(st, TABLE.filter((k) => k !== 'width' && k !== 'height'));
            if (Object.keys(cellSt).length) { tableTo(d, {}, cellSt); }
        } else if (Object.keys(text).length) {
            const ps = isShape ? H.shapeParas(d) : [];
            if (!ps.length) { fail('This object has no text.'); }
            ps.forEach((p) => wholeText(p, text));
        }
        if (d.GetClassType() !== 'table') {
            if (st.fill !== undefined) { if (!d.SetFill) { fail('This object cannot have a background.'); } d.SetFill(st.fill === 'none' ? Api.CreateNoFill() : solid(st.fill)); }
            const b = (st.border && (st.border.all || st.border.top || st.border.bottom)) || st.stroke;
            if (b) { d.SetOutLine(stroke(b)); }
        }
        if (has(st, ['x', 'y', 'width', 'height'])) {
            const x = st.x ? len(st.x, W) : d.GetPosX(), y = st.y ? len(st.y, Hh) : d.GetPosY();
            const w = st.width && !st.width.auto ? len(st.width, W) : d.GetWidth(), h = st.height && !st.height.auto ? len(st.height, Hh) : d.GetHeight();
            if (d.Drawing.checkTransformBeforeApply) { d.Drawing.checkTransformBeforeApply(); }
            if (st.width || st.height) { d.SetSize(Math.round(w), Math.round(h)); }
            d.SetPosition(Math.round(x), Math.round(y));
        }
        if (st.rotate !== undefined) { d.SetRotation(st.rotate); }
        if (st.valign && isShape) { d.SetVerticalTextAlign(st.valign); }
        if (st.padding && isShape) { d.SetPaddings(...['left', 'top', 'right', 'bottom'].map((s) => Math.round(st.padding[s].pt * EMU))); }
        if (isShape && (st.shape || (st.radius && !st.shape))) {
            const g = Api.CreatePresetGeometry(st.shape || (st.radius.pt || st.radius.pct ? 'roundRect' : 'rect'));
            if (!g || !g.geometry) { fail('"' + st.shape + '" is not a shape. Examples: rect, roundRect, ellipse, triangle, diamond, rightArrow, star5, cloud.'); }
            d.SetGeometry(g);
        }
    };
    // places in a colour map: background 1 and 2, text 1 and 2
    const BG = 6, TX = 15;
    const light = (h) => { const [r, g, b] = rgb(h).map((n) => { const c = n / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex.apply(null, x.map((n, i) => Math.round(n + (y[i] - n) * t))).slice(1); };
    const themeTo = (st) => {
        only(st, ['color', 'fill', 'accent', 'font'], 'The theme');
        const masters = [];
        for (let i = 0; i < pres().GetMastersCount(); i++) { masters.push(pres().GetMaster(i)); }
        masters.forEach((m) => {
            const theme = m.GetTheme();
            const T = theme.ThemeInfo.Theme;
            if (has(st, ['color', 'fill', 'accent'])) {
                const map = m.Master.clrMap;
                const cs = T.themeElements.clrScheme.colors; // accent1..6, dk1, dk2, folHlink, hlink, lt1, lt2
                const now = (i) => { const c = cs[i]; if (!c) { return '000000'; } c.Calculate(T, null, null, m.Master); return hex(c.RGBA.R, c.RGBA.G, c.RGBA.B).slice(1); };
                const acc = [0, 1, 2, 3, 4, 5].map((i) => (st.accent ? st.accent[i % st.accent.length] : now(i)));
                const paper = st.fill && st.fill !== 'none' ? st.fill : now(map.color_map[BG]);
                let ink = st.color && st.color !== 'none' ? st.color : now(map.color_map[TX]);
                if (!st.color && contrast(ink, paper) < 4) { ink = light(paper) > 0.3 ? '1A1A1A' : 'FFFFFF'; }
                // A dark deck keeps dark as "dark 1" and swaps the map, as
                // PowerPoint does: tables and charts stay readable.
                const dark = light(paper) < light(ink);
                [[BG, dark ? 8 : 12], [BG + 1, dark ? 9 : 13], [TX, dark ? 12 : 8], [TX + 1, dark ? 13 : 9]].forEach((x) => { if (map.color_map[x[0]] !== x[1]) { map.setClr(x[0], x[1]); } });
                const soft = mix(paper, ink, 0.12);
                // the engine wants its own order: accents, dk1, dk2, followed link, link, lt1, lt2
                const list = acc.concat(dark ? paper : ink, dark ? soft : ink, now(10), dark && !st.accent ? 'A9C7FF' : now(11), dark ? ink : paper, dark ? ink : soft);
                theme.SetColorScheme(Api.CreateThemeColorScheme(list.map((h) => Api.RGB.apply(Api, rgb(h))), 'JezoDrive'));
                if (st.fill && st.fill !== 'none') { m.SetBackground(Api.CreateSolidFill(Api.CreateSchemeColor('bg1'))); }
            }
            if (st.font) {
                const f = st.font;
                theme.SetFontScheme(Api.CreateThemeFontScheme(f, '', '', f, '', '', 'JezoDrive'));
            }
        });
    };
    const LAYOUT = { title: 'title', content: 'obj', 'title and content': 'obj', text: 'obj', two: 'twoObj', columns: 'twoObj', 'two columns': 'twoObj', section: 'secHead', 'title only': 'titleOnly', blank: 'blank', comparison: 'twoTxTwoObj', picture: 'picTx' };
    const slideTo = (slide, st) => {
        const text = pick(st, SLIDE_TEXT);
        only(st, ['fill', 'layout'].concat(SLIDE_TEXT), 'A slide');
        if (st.layout) {
            const type = LAYOUT[st.layout.toLowerCase()] || st.layout;
            const l = pres().GetMaster(0).GetLayoutByType(type);
            if (!l) { fail('"' + st.layout + '" is not a layout here. Use: ' + Object.keys(LAYOUT).join(', ') + '.'); }
            slide.ApplyLayout(l);
        }
        if (st.fill !== undefined) { if (st.fill === 'none') { slide.ClearBackground(); } else { slide.SetBackground(solid(st.fill)); } }
        if (Object.keys(text).length) { H.slideParas(slide).forEach((x) => wholeText(x.para, text)); }
    };
    const place = (d, st, x, y) => {
        const W = pres().GetWidth(), Hh = pres().GetHeight();
        d.SetPosition(Math.round(st.x ? len(st.x, W) : W * x), Math.round(st.y ? len(st.y, Hh) : Hh * y));
    };
    const addShape = (slide, a, st, L) => {
        only(st, SHAPE.concat(SLIDE_TEXT), 'A shape');
        const W = pres().GetWidth(), Hh = pres().GetHeight();
        const w = st.width && !st.width.auto ? len(st.width, W) : W * (a.shape === 'line' ? 0.4 : 0.3);
        const h = st.height && !st.height.auto ? len(st.height, Hh) : Hh * (a.shape === 'line' ? 0 : a.text ? 0.12 : 0.2);
        const fill = st.fill ? (st.fill === 'none' ? Api.CreateNoFill() : solid(st.fill)) : (a.text ? Api.CreateNoFill() : Api.CreateSolidFill(Api.CreateSchemeColor('accent1')));
        const b = (st.border && st.border.all) || st.stroke;
        const line = b ? stroke(b) : (a.shape === 'line' ? Api.CreateStroke(2 * EMU, Api.CreateSolidFill(Api.CreateSchemeColor('accent1'))) : Api.CreateStroke(0, Api.CreateNoFill()));
        const d = Api.CreateShape(a.shape, Math.round(w), Math.round(h), a.shape === 'line' ? Api.CreateNoFill() : fill, line);
        place(d, st, a.text ? 0.1 : 0.35, 0.4);
        if (a.shape !== 'line') {
            H.fillShape(d, L.paras || []);
            const text = Object.assign(a.text ? { size: 18 } : { size: 18, color: 'FFFFFF', align: 'center' }, pick(st, SLIDE_TEXT));
            H.shapeParas(d).forEach((p) => { if (a.text) { try { p.SetBullet(null); } catch (x) { /* none */ } } wholeText(p, text); });
            if (!a.text || st.valign) { d.SetVerticalTextAlign(st.valign || 'center'); }
        }
        slide.AddObject(d);
        shapeTo(d, pick(st, ['rotate', 'padding']));
    };
    const addChart = (slide, a, st, L) => {
        const data = chartData(L.table);
        const W = pres().GetWidth(), Hh = pres().GetHeight();
        const w = st.width && !st.width.auto ? len(st.width, W) : W * 0.7, h = st.height && !st.height.auto ? len(st.height, Hh) : Hh * 0.6;
        const chart = Api.CreateChart(a.type, data.series, data.names, data.cats, Math.round(w), Math.round(h), 2);
        if (L.title) { chart.SetTitle(L.title, 16); }
        chart.SetLegendPos(data.names.length > 1 || /pie|dough/.test(a.type) ? 'bottom' : 'none');
        place(chart, st, 0.15, 0.28);
        slide.AddObject(chart);
    };
    const isTitle = (sh) => H.TITLE.test(H.phType(sh));
    const presLook = (e) => {
        const L = e.look;
        const pl = L.place || (L.slide ? { what: 'slide' } : null);
        const a = L.act;
        const n = L.slide || (pl && pl.slide);
        const st = L.st;
        const count = pres().GetSlidesCount();
        const every = () => Array.from({ length: count }, (x, i) => pres().GetSlideByIndex(i));
        // words on a slide
        if (L.needles) {
            if (a) { fail('With old_text only style works here. For actions use slide and target.'); }
            only(st, TEXT.concat(SLIDE_TEXT), 'Text');
            const paras = (n ? [slideAt(n)] : every()).reduce((all, s) => all.concat(H.slideParas(s).map((x) => x.para)), []);
            if (L.edit) {
                const hits = paras.filter((p) => plainOf(p).includes(L.needles[0]));
                if (hits.length === 1) { styleText(hits, L.needles[0], st, ''); }
                return H.presEdit(L.edit);
            }
            return L.needles.forEach((t) => styleText(paras, t, st, n ? ' on slide ' + n : ''));
        }
        if (L.edit) { H.presEdit(L.edit); if (!st) { return undefined; } }
        if (pl.what === 'theme') { if (!st) { fail('Give style for the theme, for example "background:#0F1626; color:#FFFFFF; accent:#F5B942; font-family:Georgia".'); } return themeTo(st); }
        if (pl.what === 'slide') {
            const slide = slideAt(n);
            if (a) {
                if (a.act === 'move') { slide.MoveTo(Math.max(0, Math.min(count, a.to > n ? a.to : a.to - 1))); } else if (a.act === 'duplicate') { slide.Duplicate(n); } else if (a.act === 'hide' || a.act === 'show') { slide.SetVisible(a.act === 'show'); } else if (a.act === 'delete' && a.of !== 'table') {
                    if (count === 1) { fail('A presentation needs at least one slide.'); }
                    slide.Delete();
                } else if (a.act === 'add') { return addShape(slide, a, st || {}, L); } else if (a.act === 'chart') { return addChart(slide, a, st || {}, L); } else { fail('That action does not work on a slide.'); }
            }
            if (st) { slideTo(slide, st); }
            return undefined;
        }
        if (pl.what === 'shape') {
            const slide = slideAt(n);
            const list = drawingsOf(slide);
            const d = list[pl.n - 1];
            if (!d) { fail('Slide ' + n + ' has ' + list.length + ' objects. See read_document with formatting: true.'); }
            if (a) {
                if (a.act === 'delete') { d.Delete(); return undefined; }
                if (a.act === 'front' || a.act === 'back') {
                    const tree = slide.Slide;
                    tree.removeFromSpTreeById(d.Drawing.Get_Id());
                    tree.addToSpTreeToPos(a.act === 'back' ? 0 : tree.cSld.spTree.length, d.Drawing);
                } else { fail('That action does not work on an object. Possible: delete, front, back.'); }
            }
            if (st) { only(st, SHAPE.concat(SLIDE_TEXT, d.GetClassType() === 'table' ? TABLE : []), 'A shape'); shapeTo(d, st); }
            return undefined;
        }
        const slides = n ? [slideAt(n)] : every();
        if (pl.what === 'table') {
            let done = 0;
            slides.forEach((s) => {
                const tables = s.GetAllTables();
                (pl.n ? tables.slice(pl.n - 1, pl.n) : tables).forEach((t) => { done++; if (a) { tableAct(t, pl, a, 'a table'); } if (st) { tableTo(t, pl, st); } });
            });
            if (!done) { fail('There is no such table' + (n ? ' on slide ' + n : '') + '.'); }
            return undefined;
        }
        if (a) { fail('For actions give slide, and target "shape N" for one object.'); }
        if (!st) { fail('Give style (CSS) for this target.'); }
        const filter = { titles: isTitle, title: isTitle, headings: isTitle, subtitle: (s) => H.phType(s) === 'subTitle', body: (s) => !isTitle(s), all: () => true, lists: (s) => !isTitle(s) }[pl.what];
        if (!filter) { fail('Presentations have no target "' + pl.what + '".'); }
        only(st, SHAPE.concat(SLIDE_TEXT), 'Text boxes');
        let done = 0;
        slides.forEach((s) => s.GetAllShapes().filter((x) => H.shapeParas(x).length && filter(x)).forEach((x) => { done++; shapeTo(x, st); }));
        if (!done) { fail('There is no such text' + (n ? ' on slide ' + n : '') + '.'); }
        return undefined;
    };
    // ------------------------------------------------------------ what it looks like now
    const cssText = (r, base) => {
        const out = [];
        const add = (k, v) => { if (v !== undefined && v !== null && v !== '' && !(base && base[k] === v)) { out.push(k + ':' + v); } };
        add('font-family', r.font); add('font-size', r.size && r.size + 'pt'); add('color', r.color); add('background', r.fill);
        if (r.bold && !(base && base.bold)) { out.push('bold'); }
        if (!r.bold && base && base.bold) { out.push('font-weight:normal'); }
        if (r.italic) { out.push('italic'); }
        if (r.underline) { out.push('underline'); }
        if (r.strike) { out.push('strike'); }
        add('text-align', r.align); add('vertical-align', r.valign); add('number-format', r.format); add('border', r.border);
        if (r.wrap) { out.push('wrap'); }
        return out.join('; ');
    };
    const prOf = (pr) => {
        const c = pr.Color && !pr.Color.Auto ? hex(pr.Color.r, pr.Color.g, pr.Color.b) : undefined;
        let u;
        try { if (pr.Unifill && pr.Unifill.fill && pr.Unifill.fill.color) { const x = pr.Unifill.getRGBAColor(); u = hex(x.R, x.G, x.B); } } catch (e) { u = undefined; }
        let hl;
        if (pr.HighlightColor) { try { const x = pr.HighlightColor.color.RGBA; hl = hex(x.R, x.G, x.B); } catch (e) { hl = undefined; } }
        if (pr.HighLight && pr.HighLight.r !== undefined) { hl = hex(pr.HighLight.r, pr.HighLight.g, pr.HighLight.b); }
        if (pr.Shd && pr.Shd.Value === 0 && pr.Shd.Color && !pr.Shd.Color.Auto) { hl = hex(pr.Shd.Color.r, pr.Shd.Color.g, pr.Shd.Color.b); }
        return { font: pr.RFonts && pr.RFonts.Ascii && pr.RFonts.Ascii.Name, size: pr.FontSize, bold: pr.Bold === true, italic: pr.Italic === true, underline: pr.Underline === true, strike: pr.Strikeout === true, color: u || c, fill: hl };
    };
    const JC = ['right', 'left', 'center', 'justify'];
    const r1 = (n) => Math.round(n * 10) / 10;
    const MAX = 150;
    // An open document keeps old computed looks after a style or theme change
    const fresh = (p) => { try { p.Paragraph.Recalc_CompiledPr(); p.Paragraph.Recalc_RunsCompiledPr(); } catch (e) { /* as it is */ } };
    const docLooks = () => {
        const out = [];
        const sec = Api.GetDocument().GetFinalSection().Section;
        const m = sec.PageMargins;
        out.push('page: ' + r1(sec.PageSize.W / 10) + ' x ' + r1(sec.PageSize.H / 10) + ' cm, margins ' + [m.Top, m.Right, m.Bottom, m.Left].map((x) => r1(x / 10)).join(' ') + ' cm (top right bottom left)');
        const groups = new Map();
        const own = [];
        H.docParas().filter((it) => it.plain).forEach((it) => {
            fresh(it.para);
            const k = it.kind;
            const name = k.kind === 'h' ? 'heading ' + k.level : (k.kind === 'li' ? 'lists' : (k.kind === 'quote' ? 'quotes' : (it.inTable ? 'table text' : 'paragraphs')));
            const runs = runsOf(it.para).filter((r) => String(r.GetText() || '').trim());
            const pp = it.para.Paragraph.Get_CompiledPr2(false).ParaPr;
            const looks = runs.map((r) => Object.assign(prOf(r.Run.Get_CompiledPr(false)), { align: pp.Jc === 1 ? undefined : JC[pp.Jc], text: String(r.GetText() || '').trim() }));
            if (!looks.length) { return; }
            if (!groups.has(name)) { groups.set(name, { n: 0, look: looks[0] }); }
            const g = groups.get(name);
            g.n++;
            looks.forEach((l) => { const diff = cssText(Object.assign({}, l, { bold: l.bold && !g.look.bold }), { 'font-family': g.look.font, 'font-size': g.look.size && g.look.size + 'pt', color: g.look.color, background: g.look.fill, 'text-align': g.look.align }); if (diff && own.length < MAX) { own.push('"' + l.text.slice(0, 50) + '": ' + diff); } });
        });
        groups.forEach((g, name) => out.push(name + ' (' + g.n + '): ' + cssText(g.look)));
        docTables().forEach((t, i) => {
            const fills = [];
            cellsOf(t, {}).forEach((x) => { const s = x.cell.Cell.Get_CompiledPr(false).Shd; if (s && s.Value === 0 && s.Color && !s.Color.Auto && x.c === 0) { fills.push('row ' + (x.r + 1) + ' background:' + hex(s.Color.r, s.Color.g, s.Color.b)); } });
            out.push('table ' + (i + 1) + ': ' + H.rowsOf(t) + ' rows, ' + t.GetRow(0).GetCellsCount() + ' columns' + (fills.length ? '; ' + fills.slice(0, 8).join('; ') : ''));
        });
        if (own.length) { out.push('Text that looks different:'); out.push(...own); }
        return out.join('\n');
    };
    const sheetLooks = () => {
        const out = [];
        const HOR = ['right', 'left', 'center', 'justify'];
        Api.GetSheets().forEach((ws) => {
            const model = ws.worksheet;
            const b = used(ws).range.bbox;
            const cols = Math.min(b.c2, b.c1 + 60), rows = Math.min(b.r2, b.r1 + 600);
            out.push('## ' + ws.GetName());
            const widths = [];
            for (let c = b.c1; c <= cols; c++) { const w = model.getColWidth(c); if (w > 0) { widths.push(H.colName(c + 1) + ' ' + r1(w)); } }
            if (widths.length) { out.push('column widths: ' + widths.join(', ')); }
            const merged = model.mergeManager.getAll().map((x) => x.bbox.getName ? x.bbox.getName() : '').filter(Boolean);
            if (merged.length) { out.push('merged: ' + merged.slice(0, 40).join(', ')); }
            const view = model.sheetViews && model.sheetViews[0];
            const cold = view && view.pane && view.pane.topLeftFrozenCell;
            if (cold && (cold.getRow0() || cold.getCol0())) { out.push('frozen: ' + [cold.getRow0() ? (cold.getRow0() > 1 ? 'rows 1-' : 'row ') + cold.getRow0() : '', cold.getCol0() ? (cold.getCol0() > 1 ? 'columns A-' : 'column ') + H.colName(cold.getCol0()) : ''].filter(Boolean).join(', ')); }
            const charts = ws.GetAllCharts().length;
            if (charts) { out.push('charts: ' + charts); }
            const base = model.workbook.oStyleManager && AscCommon.g_oDefaultFormat ? AscCommon.g_oDefaultFormat.Font : { fn: 'Calibri', fs: 11 };
            const key = (r, c) => {
                const x = model.getRange3(r, c, r, c);
                const f = x.getFont(), a = x.getAlign(), fill = x.getFillColor(), bd = x.getBorder(r, c);
                const col = f.c && f.c.getRgb ? f.c.getRgb() : 0;
                const rgbOf = (n) => '#' + (n & 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase();
                const lined = ['t', 'r', 'b', 'l'].filter((s) => bd && bd[s] && !bd[s].isEmpty());
                const fmt = x.getNumFormatStr();
                return cssText({
                    font: f.fn, size: f.fs, bold: f.b, italic: f.i, underline: f.u && f.u !== 2 && f.u !== 4 ? true : undefined, strike: f.s, color: col ? rgbOf(col) : undefined, fill: fill ? rgbOf(fill.getRgb()) : undefined,
                    align: HOR[a.hor], wrap: a.wrap, format: fmt === 'General' ? undefined : fmt, border: lined.length === 4 ? 'all sides' : (lined.length ? lined.join('') : undefined),
                }, { 'font-family': base.fn, 'font-size': base.fs + 'pt' });
            };
            // rows of equal cells, then equal rows below each other
            const areas = [];
            for (let r = b.r1; r <= rows; r++) {
                let c = b.c1;
                while (c <= cols) {
                    const k = key(r, c);
                    let e = c;
                    while (e < cols && key(r, e + 1) === k) { e++; }
                    if (k) {
                        const up = areas.find((x) => x.k === k && x.c1 === c && x.c2 === e && x.r2 === r - 1);
                        if (up) { up.r2 = r; } else { areas.push({ k, c1: c, c2: e, r1: r, r2: r }); }
                    }
                    c = e + 1;
                }
            }
            const byLook = new Map();
            areas.forEach((x) => { const a = H.colName(x.c1 + 1) + (x.r1 + 1) + (x.c1 !== x.c2 || x.r1 !== x.r2 ? ':' + H.colName(x.c2 + 1) + (x.r2 + 1) : ''); byLook.set(x.k, (byLook.get(x.k) || []).concat(a)); });
            [...byLook].slice(0, MAX).forEach(([k, list]) => out.push(list.slice(0, 20).join(', ') + ': ' + k));
            if (!byLook.size) { out.push('no special formatting'); }
        });
        return out.join('\n');
    };
    const presLooks = () => {
        const out = [];
        const P = pres();
        const W = P.GetWidth(), Hh = P.GetHeight();
        const T = P.GetMaster(0).GetTheme().ThemeInfo.Theme;
        const cs = T.themeElements.clrScheme.colors;
        const col = (i) => { const c = cs[i]; c.Calculate(T, null, null, P.GetMaster(0).Master); return hex(c.RGBA.R, c.RGBA.G, c.RGBA.B); };
        const map = P.GetMaster(0).Master.clrMap.color_map;
        out.push('theme: color:' + col(map[TX]) + '; background:' + col(map[BG]) + '; accent:' + [0, 1, 2, 3, 4, 5].map(col).join(' ') + '; font-family:' + T.themeElements.fontScheme.majorFont.latin + ' / ' + T.themeElements.fontScheme.minorFont.latin);
        const pct = (v, f) => r1(v / f * 100) + '%';
        for (let i = 0; i < P.GetSlidesCount(); i++) {
            const s = P.GetSlideByIndex(i);
            let bg = '';
            try { const x = s.Slide.cSld.Bg && s.Slide.cSld.Bg.bgPr && s.Slide.cSld.Bg.bgPr.Fill; if (x && x.fill && x.fill.color) { x.calculate(T, null, null, null); const c = x.getRGBAColor(); bg = ' background:' + hex(c.R, c.G, c.B); } } catch (e) { bg = ''; }
            out.push('slide ' + (i + 1) + ':' + bg);
            drawingsOf(s).forEach((d, k) => {
                const type = d.GetClassType();
                const ph = type === 'shape' ? H.phType(d) : '';
                const ps = type === 'shape' ? H.shapeParas(d) : [];
                const text = ps.map(plainOf).join(' ').trim();
                ps.forEach(fresh);
                const run = ps.reduce((r, p) => r || runsOf(p).find((x) => String(x.GetText() || '').trim()), null);
                let look = {};
                if (run) { try { look = prOf(run.Run.Get_CompiledPr(false)); } catch (e) { look = {}; } }
                try { d.Drawing.recalculate(); } catch (e) { /* sizes as stored */ }
                const D = d.Drawing;
                const box = [D.x, D.y, D.extX, D.extY].map((v) => (v || 0) * 36000);
                let fill;
                try { const f = D.brush && D.brush.fill && D.brush.fill.color && D.brush.getRGBAColor(); if (f) { fill = hex(f.R, f.G, f.B); } } catch (e) { fill = undefined; }
                out.push('  shape ' + (k + 1) + ' (' + (ph || type) + '): left:' + pct(box[0], W) + '; top:' + pct(box[1], Hh) + '; width:' + pct(box[2], W) + '; height:' + pct(box[3], Hh) + (fill ? '; background:' + fill : '') + (run ? '; text ' + cssText(look) : '') + (text ? ' "' + text.slice(0, 40) + '"' : ''));
            });
        }
        return out.join('\n');
    };

    // ------------------------------------------------------------ entry points
    JD.look = (e) => { const k = window.__app; return k === 'doc' ? docLook(e) : (k === 'sheet' ? sheetLook(e) : presLook(e)); };
    JD.looks = () => { const k = window.__app; return k === 'doc' ? docLooks() : (k === 'sheet' ? sheetLooks() : presLooks()); };
    JD.takeNotes = () => { const n = notes; notes = []; return n; };
})();
