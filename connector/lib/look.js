// SPDX-License-Identifier: AGPL-3.0-or-later
// Colours, formatting and structure for the documents that are not Office:
// rich text (hyperjson), slides and Markdown (text), kanban. Diagrams: see
// diagram.js. Styles come from css.js, places and actions from place.js.
'use strict';
const Css = require('./css');
const Place = require('./place');

const clone = (x) => JSON.parse(JSON.stringify(x));
// Markdown marks around words Claude copied from read_document
const plainLine = (l) => String(l).replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2').replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, '$1$2').replace(/\\([\\*_#`[\]|<>~.-])/g, '$1').trim();
const plainLines = (t) => String(t || '').split('\n').map(plainLine).filter(Boolean);
const rowsOf = (text) => String(text || '').split('\n').filter((l) => l.trim() && !/^\s*\|?[\s:|-]+\|?\s*$/.test(l))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')));
const notFound = (needle) => new Error(`old_text "${needle.slice(0, 80)}" was not found. Copy it from read_document (inside one paragraph).`);

const PARA = ['align', 'line', 'before', 'after', 'indent', 'indentRight', 'firstLine', 'margin', 'padding', 'border'];
const pick = (st, keys) => { const o = {}; keys.forEach((k) => { if (st[k] !== undefined) { o[k] = st[k]; } }); return o; };

// ------------------------------------------------------------ rich text
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TD', 'TH', 'PRE', 'DIV', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'CAPTION', 'FIGURE', 'BODY', 'DL', 'DT', 'DD', 'HR']);
const isEl = (n) => Array.isArray(n);
const tagOf = (n) => (isEl(n) ? String(n[0]).toUpperCase() : '');
const kidsOf = (n) => (isEl(n) && Array.isArray(n[2]) ? n[2] : []);
const walk = (kids, fn, up = []) => kids.forEach((n) => { if (isEl(n)) { fn(n, up); walk(kidsOf(n), fn, up.concat([n])); } });
const setStyle = (el, css) => {
    el[1] = el[1] || {};
    const s = Css.merge(el[1].style, css);
    if (s) { el[1].style = s; } else { delete el[1].style; }
};
// The same property set on words inside would win over the new one
const clearInside = (el, css) => walk(kidsOf(el), (n) => { if (n[1] && n[1].style) { const off = {}; Object.keys(css).forEach((k) => { off[k] = ''; }); setStyle(n, off); } });
const textOf = (n) => (typeof n === 'string' ? n : kidsOf(n).map(textOf).join(''));

// The text nodes of one block (not of blocks inside it)
const inlineNodes = (block) => {
    const out = [];
    const go = (el) => kidsOf(el).forEach((k, i) => {
        if (typeof k === 'string') { out.push({ parent: el, i, text: k }); } else if (isEl(k) && !BLOCKS.has(tagOf(k))) { if (tagOf(k) === 'BR') { out.push({ text: ' ', br: true }); } else { go(k); } }
    });
    go(block);
    return out;
};
const eachBlock = (kids, fn) => {
    const go = (list) => list.forEach((n) => { if (isEl(n) && BLOCKS.has(tagOf(n))) { fn(n); go(kidsOf(n)); } });
    go(kids);
};
// Puts each occurrence of the words in a span of its own (or reuses the span around it)
const styleWords = (kids, needle, css) => {
    let hits = 0;
    const blocks = [];
    eachBlock(kids, (block) => {
        const nodes = inlineNodes(block);
        const full = nodes.map((n) => n.text.replace(/\u00a0/g, ' ')).join('');
        const places = [];
        for (let k = full.indexOf(needle); k !== -1; k = full.indexOf(needle, k + needle.length)) { places.push([k, k + needle.length]); }
        if (!places.length) { return; }
        hits += places.length;
        blocks.push(block);
        if (!Object.keys(css).length) { return; }
        const jobs = new Map(); // parent -> Map(index -> pieces)
        let at = 0;
        nodes.forEach((n) => {
            const from = at;
            at += n.text.length;
            if (n.br) { return; }
            const cuts = places.map(([s, e]) => [Math.max(s, from) - from, Math.min(e, at) - from]).filter(([s, e]) => e > s);
            if (!cuts.length) { return; }
            const whole = cuts.length === 1 && cuts[0][0] === 0 && cuts[0][1] === n.text.length;
            if (whole && tagOf(n.parent) === 'SPAN' && kidsOf(n.parent).length === 1) { setStyle(n.parent, css); return; }
            const pieces = [];
            let p = 0;
            cuts.forEach(([s, e]) => {
                if (s > p) { pieces.push(n.text.slice(p, s)); }
                const span = ['SPAN', {}, [n.text.slice(s, e)]];
                setStyle(span, css);
                pieces.push(span[1].style ? span : span[2][0]);
                p = e;
            });
            if (p < n.text.length) { pieces.push(n.text.slice(p)); }
            if (!jobs.has(n.parent)) { jobs.set(n.parent, new Map()); }
            jobs.get(n.parent).set(n.i, pieces);
        });
        jobs.forEach((byIndex, parent) => { parent[2] = [].concat(...parent[2].map((k, i) => (byIndex.has(i) ? byIndex.get(i) : [k]))); });
    });
    return { hits, blocks };
};

const tableRows = (table) => { const out = []; walk(kidsOf(table), (n, up) => { if (tagOf(n) === 'TR' && !up.some((u) => tagOf(u) === 'TABLE')) { out.push({ row: n, body: up[up.length - 1] || table }); } }); return out; };
const cellsIn = (row) => kidsOf(row).filter((c) => /^T[DH]$/.test(tagOf(c)));
const tableCells = (table, pl) => {
    const rows = tableRows(table);
    const out = [];
    rows.forEach(({ row, body }, r) => cellsIn(row).forEach((cell, c) => {
        const ok = !pl.part || (pl.part === 'last' && r === rows.length - 1) || (pl.part === 'row' && r + 1 >= pl.from && r + 1 <= pl.to) || (pl.part === 'column' && c + 1 >= pl.from && c + 1 <= pl.to) ||
            (pl.part === 'cell' && r + 1 >= pl.r1 && r + 1 <= pl.r2 && c + 1 >= pl.c1 && c + 1 <= pl.c2);
        if (ok) { out.push({ cell, row, body, r, c }); }
    }));
    if (!out.length) { throw new Error(`The table has ${rows.length} rows and ${rows.length ? cellsIn(rows[0].row).length : 0} columns; there is no such row, column or cell.`); }
    return out;
};
const TABLE = Css.TEXT.concat(['align', 'valign', 'line', 'border', 'padding', 'width', 'height']);
const styleTable = (table, pl, st) => {
    Css.only(st, TABLE, 'A table');
    const cells = tableCells(table, pl);
    const own = Object.assign({}, st);
    if (!pl.part) { delete own.width; }
    delete own.border;
    const css = Css.toCss(own);
    const b = st.border;
    const max = (k) => Math.max(...cells.map((x) => x[k])), min = (k) => Math.min(...cells.map((x) => x[k]));
    const [r0, r1, c0, c1] = [min('r'), max('r'), min('c'), max('c')];
    cells.forEach(({ cell, r, c }) => {
        const sides = {};
        if (b) {
            [['top', r === r0], ['bottom', r === r1], ['left', c === c0], ['right', c === c1]].forEach(([s, outer]) => { const v = (outer ? b[s] : b.inside) || b.all; if (v) { sides[s] = v; } });
        }
        const all = Object.assign({}, css, b ? Css.toCss({ border: sides }) : {});
        clearInside(cell, css);
        setStyle(cell, all);
    });
    if (b) { setStyle(table, { 'border-collapse': 'collapse' }); }
    if (st.width && !pl.part) { setStyle(table, Css.toCss({ width: st.width })); }
};
const emptyCell = (like, text) => { const attrs = clone(like[1] || {}); delete attrs.colspan; delete attrs.rowspan; return [like[0], attrs, [text ? text : ['BR', {}, []]]]; };
const tableAct = (table, pl, a, e, removeTable) => {
    const cells = tableCells(table, pl);
    if (a.act === 'insert' && a.of === 'row') {
        const given = rowsOf(e.new_text);
        const ref = a.where === 'before' ? cells[0] : cells[cells.length - 1];
        const like = tagOf(cellsIn(ref.row)[0]) === 'TH' && a.where !== 'before' ? (tableRows(table)[ref.r + 1] || ref).row : ref.row;
        const width = cellsIn(like).length;
        const make = (vals) => ['TR', clone(like[1] || {}), Array.from({ length: width }, (_, i) => { const c = emptyCell(cellsIn(like)[i], vals && vals[i]); if (tagOf(c) === 'TH' && ref.r > 0) { c[0] = 'TD'; } return c; })];
        const list = given.length ? given.map(make) : Array.from({ length: a.count }, () => make());
        // after a header row the new row belongs to the body
        let body = ref.body;
        let at = body[2].indexOf(ref.row) + (a.where === 'before' ? 0 : 1);
        const tb = kidsOf(table).find((k) => tagOf(k) === 'TBODY');
        if (tagOf(body) === 'THEAD' && a.where !== 'before' && tb) { body = tb; at = 0; }
        body[2].splice(at, 0, ...list);
        return;
    }
    if (a.act === 'insert') {
        const ref = a.where === 'before' ? cells[0] : cells[cells.length - 1];
        const given = rowsOf(e.new_text).map((r) => (r.length > 1 ? r.slice(1).concat(r[0]) : r)[r.length > 1 ? r.length - 1 : 0]);
        tableRows(table).forEach(({ row }, r) => {
            const list = cellsIn(row);
            const like = list[Math.min(ref.c, list.length - 1)];
            const add = Array.from({ length: a.count }, (_, k) => emptyCell(like, k === 0 && given[r]));
            row[2].splice(row[2].indexOf(like) + (a.where === 'before' ? 0 : 1), 0, ...add);
        });
        return;
    }
    if (a.act === 'delete' && (a.of === 'table' || (!a.of && !pl.part))) { removeTable(); return; }
    if (a.act === 'delete') {
        const col = (a.of || pl.part) === 'column';
        if (!pl.part) { throw new Error(`Say which ${a.of} to delete, for example target "table 1 ${a.of} 2".`); }
        const rows = tableRows(table);
        if (col) {
            const idx = new Set(cells.map((x) => x.c));
            rows.forEach(({ row }) => { const gone = cellsIn(row).filter((_, i) => idx.has(i)); row[2] = row[2].filter((k) => !gone.includes(k)); });
        } else {
            const idx = new Set(cells.map((x) => x.r));
            if (idx.size === rows.length) { removeTable(); return; }
            rows.forEach(({ row, body }, i) => { if (idx.has(i)) { body[2] = body[2].filter((k) => k !== row); } });
        }
        return;
    }
    throw new Error('That action does not work on a table here. Possible: add row, add column, delete row, delete column, delete table.');
};
const removeNode = (root, node) => {
    const go = (el) => { const i = el[2].indexOf(node); if (i !== -1) { el[2].splice(i, 1); return true; } return el[2].some((k) => isEl(k) && Array.isArray(k[2]) && go(k) && (k[2].length || !/^(UL|OL|TBODY|THEAD|TABLE|BLOCKQUOTE)$/.test(tagOf(k)) || (el[2].splice(el[2].indexOf(k), 1), true))); };
    go(root);
};

const inTable = (up) => up.some((u) => tagOf(u) === 'TABLE');
const padTargets = (kids, pl) => {
    const out = [];
    const H = /^H[1-6]$/;
    const hasBlock = (n) => kidsOf(n).some((k) => BLOCKS.has(tagOf(k)));
    walk(kids, (n, up) => {
        const t = tagOf(n);
        const ok = {
            all: BLOCKS.has(t) && !hasBlock(n) && !/^(HR|UL|OL|TR|TABLE|TBODY|THEAD)$/.test(t), headings: H.test(t), heading: t === `H${pl.n}`, title: t === 'H1' && !out.length,
            paragraphs: t === 'P' && !inTable(up) && !up.some((u) => tagOf(u) === 'BLOCKQUOTE'), body: BLOCKS.has(t) && !hasBlock(n) && !H.test(t) && !/^(HR|UL|OL|TR|TABLE|TBODY|THEAD)$/.test(t),
            lists: t === 'LI', quotes: t === 'BLOCKQUOTE', links: t === 'A', code: t === 'PRE' || (t === 'CODE' && !up.some((u) => tagOf(u) === 'PRE')), images: t === 'IMG' || t === 'MEDIA-TAG',
        }[pl.what];
        if (ok) { out.push(n); }
    });
    return out;
};
const PAD_TEXT = Css.TEXT.concat(PARA);
// children: the hyperjson children of the page; replace(kids, e): the plain text edit
const pad = (children, e, replace, notes) => {
    let kids = clone(children);
    const st = e.style ? Css.parse(e.style) : null;
    const a = e.action ? Place.action(e.action, 'pad') : null;
    const pl = e.target ? Place.place(e.target, 'pad') : null;
    const root = ['BODY', {}, kids];
    if (pl && pl.what === 'table') {
        const tables = [];
        walk(kids, (n) => { if (tagOf(n) === 'TABLE') { tables.push(n); } });
        if (!tables.length) { throw new Error('The document has no table.'); }
        if (pl.n > tables.length) { throw new Error(`The document has ${tables.length} table${tables.length > 1 ? 's' : ''}.`); }
        if (a && !pl.n && tables.length > 1) { throw new Error(`Say which table, for example "table 1" (there are ${tables.length}).`); }
        (pl.n ? [tables[pl.n - 1]] : tables).forEach((t) => { if (a) { tableAct(t, pl, a, e, () => removeNode(root, t)); } if (st) { styleTable(t, pl, st); } });
        return root[2];
    }
    if (pl) {
        if (a) { throw new Error('Actions here need a table as target, or old_text.'); }
        if (e.new_text !== undefined) { throw new Error('new_text needs old_text. target is only for style and action.'); }
        if (/^(page|header|footer|theme|boxes|lines|cards|boards|titles|subtitle|slide)$/.test(pl.what)) { throw new Error(`Rich text has no target "${e.target}". Possible: ${Place.HELP.pad}.`); }
        const list = padTargets(kids, pl);
        if (!list.length) { throw new Error(`The document has no ${e.target}.`); }
        Css.only(st, pl.what === 'images' ? ['width', 'height', 'border', 'radius', 'margin'] : (pl.what === 'links' ? Css.TEXT : PAD_TEXT), 'Text');
        const css = Css.toCss(st);
        list.forEach((n) => { clearInside(n, css); setStyle(n, css); });
        return kids;
    }
    if (a) {
        const needle = plainLines(e.old_text)[0];
        if (a.act !== 'delete' || !needle) { throw new Error('Here an action needs a table as target, or "delete" with old_text.'); }
        let hit = null;
        eachBlock(kids, (b) => { if (inlineNodes(b).map((n) => n.text).join('').includes(needle)) { hit = hit || b; } });
        if (!hit) { throw notFound(needle); }
        removeNode(root, hit);
        return root[2];
    }
    if (!e.old_text) { throw new Error(`Give old_text or target (${Place.HELP.pad}).`); }
    Css.only(st, PAD_TEXT, 'Text');
    if (e.new_text !== undefined) { kids = clone(replace(kids, e)); }
    plainLines(e.new_text !== undefined ? e.new_text : e.old_text).forEach((needle) => {
        const { hits, blocks } = styleWords(kids, needle, Css.toCss(pick(st, Css.TEXT)));
        if (!hits) { throw notFound(needle); }
        const para = Css.toCss(pick(st, PARA));
        if (Object.keys(para).length) { blocks.forEach((b) => setStyle(b, para)); }
        if (hits > 1) { notes.push(`"${needle.slice(0, 40)}" styled in ${hits} places`); }
    });
    return kids;
};
const padLooks = (children) => {
    const out = [];
    walk(children, (n) => {
        const s = n[1] && n[1].style;
        if (s && out.length < 200) { const t = textOf(n).replace(/\s+/g, ' ').trim(); out.push(`${BLOCKS.has(tagOf(n)) ? `${tagOf(n).toLowerCase()} ` : ''}"${t.slice(0, 50)}": ${s}`); }
    });
    return out.join('\n') || 'no special formatting';
};

// ------------------------------------------------------------ Markdown and slides
// Lines with what they are; code blocks and comments are left alone
const mdLines = (text) => {
    let fence = null;
    let slide = 1;
    return text.split('\n').map((l) => {
        const f = /^\s*(`{3,}|~{3,})/.exec(l);
        let kind = 'p';
        // a line with only --- starts a slide even inside a code block (slide.js)
        if (/^\s*---\s*$/.test(l)) { kind = 'cut'; } else if (fence) { kind = 'code'; if (f && f[1][0] === fence[0] && f[1].length >= fence.length) { fence = null; } } else if (f) { fence = f[1]; kind = 'code'; } else if (/^\s*<!--/.test(l)) { kind = 'comment'; } else if (/^#{1,6}\s/.test(l)) { kind = `h${/^#+/.exec(l)[0].length}`; } else if (/^\s*([-*+]|\d+[.)])\s/.test(l)) { kind = 'li'; } else if (/^\s*>/.test(l)) { kind = 'quote'; } else if (/^\s*\|/.test(l)) { kind = 'table'; } else if (!l.trim()) { kind = 'blank'; }
        const at = slide;
        if (kind === 'cut') { slide++; }
        return { l, kind, slide: at };
    });
};
const spanCss = (st) => {
    const css = Css.toCss(pick(st, Css.TEXT.concat('align')));
    if (css['text-align']) { css.display = 'block'; }
    return css;
};
const SPAN = /^(<span style=")([^"]*)(">)([\s\S]*)(<\/span>)$/;
const wrapWords = (s, css) => {
    const m = SPAN.exec(s);
    const style = Css.merge(m ? m[2] : '', css).replace(/"/g, "'");
    const inner = m ? m[4] : s;
    return style ? `<span style="${style}">${inner}</span>` : inner;
};
const wrapLine = (l, css) => {
    const m = /^(\s*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|>\s?)?)(.*?)(\s*#*\s*)$/.exec(l);
    return m[2] ? m[1] + wrapWords(m[2], css) + m[3] : l;
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const styleMdWords = (text, needle, css, slide) => {
    let hits = 0;
    const re = new RegExp(`<span style="[^"]*">${esc(needle)}</span>|${esc(needle)}`, 'g');
    const out = mdLines(text).map((x) => {
        if (/^(code|comment|cut)$/.test(x.kind) || (slide && x.slide !== slide)) { return x.l; }
        // not inside an HTML tag or a link address
        return x.l.split(/(<(?!span style|\/span)[^>]*>|\]\([^)]*\))/).map((part, i) => (i % 2 ? part : part.replace(re, (s) => { hits++; return wrapWords(s, css); }))).join('');
    }).join('\n');
    return { hits, text: out };
};
const MD_KIND = { headings: /^h\d$/, title: /^h1$/, titles: /^h1$/, paragraphs: /^p$/, lists: /^li$/, quotes: /^quote$/, all: /^(h\d|p|li|quote)$/, body: /^(p|li|quote)$/, subtitle: /^h2$/ };
const styleMdLines = (text, pl, css, slide) => {
    const re = pl.what === 'heading' ? new RegExp(`^h${pl.n}$`) : MD_KIND[pl.what];
    if (!re) { return null; }
    let n = 0;
    const out = mdLines(text).map((x) => { if ((slide && x.slide !== slide) || !re.test(x.kind)) { return x.l; } n++; return wrapLine(x.l, css); }).join('\n');
    return n ? out : null;
};

const mdWords = (text, e, st, notes, slide) => {
    let t = text;
    if (e.new_text !== undefined) {
        const n = t.split(e.old_text).length - 1;
        if (n !== 1) { throw new Error(n ? `old_text occurs ${n} times. Include more surrounding text so it is unique.` : 'old_text was not found. Copy the text exactly.'); }
        t = t.replace(e.old_text, () => e.new_text);
    }
    String(e.new_text !== undefined ? e.new_text : e.old_text).split('\n').forEach((line) => {
        const needle = line.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, '').trim();
        if (!needle) { return; }
        const r = styleMdWords(t, needle, spanCss(st), slide);
        if (!r.hits) { throw notFound(needle); }
        if (r.hits > 1) { notes.push(`"${needle.slice(0, 40)}" styled in ${r.hits} places`); }
        t = r.text;
    });
    return t;
};
const markdown = (text, e, notes) => {
    if (e.action) { throw new Error('Markdown documents have no actions: use new_text or style.'); }
    const st = Css.parse(e.style);
    Css.only(st, Css.TEXT.concat('align'), 'Markdown text');
    if (e.target) {
        const pl = Place.place(e.target, 'code');
        const out = styleMdLines(text, pl, spanCss(st));
        if (out === null) { throw new Error(`The document has no "${e.target}". Possible: ${Place.HELP.code}.`); }
        return out;
    }
    return mdWords(text, e, st, notes);
};

// Slides. Whole-deck styles are CSS rules in the deck's own style setting
// (Theme > slide options), a slide's look is a comment inside it.
const FRAME = ':is(#cp-app-slide-modal#cp-app-slide-modal#cp-app-slide-modal,#cp-app-slide-print,.jd-filmstrip) .cp-app-slide-frame';
const SLIDE_SEL = { headings: ':is(h1,h2,h3,h4,h5,h6)', titles: 'h1', title: 'h1', subtitle: 'h2', paragraphs: 'p', body: ':is(p,li)', all: ':is(h1,h2,h3,h4,h5,h6,p,li,td,th)', lists: 'li', quotes: 'blockquote', links: 'a', code: ':is(pre,code)', images: 'img', table: ':is(td,th)' };
const rule = (style, selector, css) => {
    const all = String(style || '');
    const at = all.indexOf(`${selector}{`);
    let before = all, body = '', after = '';
    if (at !== -1) { const end = all.indexOf('}', at); before = all.slice(0, at); body = all.slice(at + selector.length + 1, end); after = all.slice(end + 1).replace(/^\n/, ''); }
    const clean = Css.merge(body.replace(/\s*!important/g, ''), css);
    const text = clean ? `${selector}{${clean.split('; ').map((p) => `${p} !important`).join('; ')}}` : '';
    return [before.replace(/\n+$/, ''), text, after].filter(Boolean).join('\n');
};
const setComment = (lines, name, value) => {
    const re = new RegExp(`^\\s*<!--\\s*${name}\\s*:`, 'i');
    const at = lines.findIndex((l) => re.test(l));
    const line = value ? `<!-- ${name}: ${value} -->` : null;
    if (at !== -1) { if (line) { lines[at] = line; } else { lines.splice(at, 1); } } else if (line) { let i = 0; while (i < lines.length && (!lines[i].trim() || /^\s*<!--/.test(lines[i]))) { i++; } lines.splice(i, 0, line); }
    return lines;
};
const readComment = (lines, name) => { const re = new RegExp(`^\\s*<!--\\s*${name}\\s*:\\s*(.*?)\\s*-->\\s*$`, 'i'); const l = lines.find((x) => re.test(x)); return l ? re.exec(l)[1] : ''; };
// The slides as lists of lines (without the --- lines)
const slidesOf = (text) => { const out = [[]]; mdLines(text).forEach((x) => { if (x.kind === 'cut') { out.push([]); } else { out[out.length - 1].push(x.l); } }); return out; };
const joinSlides = (list) => list.map((l) => l.join('\n').replace(/^\n+|\n+$/g, '')).join('\n\n---\n\n');
// Text on slides scales with the slide, so sizes must be relative: 20pt is normal text
const slideCss = (st, style) => {
    const css = Css.toCss(st);
    const rel = /font-size\s*:\s*([\d.]+)\s*(em|rem|%)/i.exec(typeof style === 'string' ? style : JSON.stringify(style || {}).replace(/"/g, ''));
    if (css['font-size']) { css['font-size'] = rel ? `${rel[2] === '%' ? rel[1] / 100 : rel[1]}em` : `${Math.round(st.size / 20 * 100) / 100}em`; }
    return css;
};
const SLIDE_WORDS = Css.TEXT.concat('align');
const slide = (obj, e, notes) => {
    const out = Object.assign({}, obj, { metadata: clone(obj.metadata || {}) });
    const text = String(obj.content || '');
    const st = e.style ? Css.parse(e.style) : null;
    const pl = e.target ? Place.place(e.target, 'slide') : (e.slide ? { what: 'slide' } : null);
    const n = (pl && pl.slide) || e.slide;
    // The theme comment belongs to the deck, not to the slide it stands in
    const theme = readComment(text.split('\n'), 'theme');
    const slides = slidesOf(theme ? setComment(text.split('\n'), 'theme', '').join('\n') : text);
    const join = () => { const s = joinSlides(slides); return theme ? `<!-- theme: ${theme} -->\n${s}` : s; };
    if (n && n > slides.length) { throw new Error(`There is no slide ${n} (the deck has ${slides.length}).`); }
    if (e.action) {
        const a = Place.action(e.action, 'slide');
        if (!n) { throw new Error('Give slide: its number.'); }
        if (a.act === 'delete') { if (slides.length < 2) { throw new Error('A deck needs at least one slide.'); } slides.splice(n - 1, 1); } else if (a.act === 'duplicate') { slides.splice(n, 0, slides[n - 1].slice()); } else if (a.act === 'move') { const [s] = slides.splice(n - 1, 1); slides.splice(Math.min(a.to, slides.length + 1) - 1, 0, s); } else { throw new Error(`Possible actions: ${Place.ACTIONS.slide}.`); }
        out.content = join();
        return out;
    }
    if (e.old_text) {
        if (!st) { throw new Error('Give style or new_text.'); }
        Css.only(st, SLIDE_WORDS, 'Words on a slide');
        const css = slideCss(pick(st, SLIDE_WORDS), e.style);
        // sizes relative: spanCss would write points
        const t = Object.assign({}, e);
        out.content = mdWords(text, t, st, notes, n);
        if (css['font-size']) { out.content = out.content.split(`font-size:${st.size}pt`).join(`font-size:${css['font-size']}`); }
        return out;
    }
    if (!pl) { throw new Error(`Say where: old_text, slide or target (${Place.HELP.slide}).`); }
    if (e.new_text !== undefined) {
        if (!n || pl.what !== 'slide') { throw new Error('new_text needs old_text, or slide for a whole slide.'); }
        slides[n - 1] = String(e.new_text).replace(/^\s*---\s*$/gm, '').split('\n');
        if (!st) { out.content = join(); return out; }
    }
    if (!st) { throw new Error('Give style (CSS) for this target.'); }
    if (pl.what === 'slide') {
        Css.only(st, ['fill', 'color', 'font', 'align', 'layout'], 'A slide');
        const lines = slides[n - 1];
        if (st.layout) { setComment(lines, 'layout', st.layout === 'default' || st.layout === 'none' ? '' : st.layout); }
        const css = Css.toCss(pick(st, ['fill', 'color', 'font', 'align']));
        if (Object.keys(css).length) { setComment(lines, 'style', Css.merge(readComment(lines, 'style'), css)); }
        out.content = join();
        return out;
    }
    if (pl.what === 'theme' || (pl.what === 'all' && (st.theme || st.fill || st.accent))) {
        Css.only(st, ['theme', 'fill', 'color', 'accent', 'font', 'align'], 'The deck');
        if (st.theme) { const lines = text.split('\n'); out.content = setComment(lines, 'theme', st.theme === 'default' || st.theme === 'none' ? '' : st.theme).join('\n'); }
        const md = out.metadata;
        const o = Object.assign({}, md.slideOptions || {});
        const css = Css.toCss(pick(st, ['fill', 'color', 'font', 'align']));
        if (st.fill && st.fill !== 'none') { md.backColor = `#${st.fill}`; }
        if (st.color && st.color !== 'none') { md.color = `#${st.color}`; }
        let s = o.style || '';
        // a new theme brings its own colours and fonts: earlier ones of the deck go
        if (st.theme) { s = s.split('\n').filter((l) => !l.startsWith(FRAME)).join('\n'); delete md.backColor; delete md.color; if (st.fill && st.fill !== 'none') { md.backColor = `#${st.fill}`; } if (st.color && st.color !== 'none') { md.color = `#${st.color}`; } }
        if (Object.keys(css).length) { s = rule(s, FRAME, Object.assign({}, css, st.fill ? { '--jd-bg': css['background-color'] } : {}, st.accent ? { '--jd-accent': `#${st.accent[0]}` } : {})); }
        const head = Css.toCss(pick(st, ['color', 'font', 'align']));
        if (Object.keys(head).length) { s = rule(s, `${FRAME} ${SLIDE_SEL.headings}`, head); }
        if (st.accent) { s = rule(s, `${FRAME} :is(a,li::marker)`, {}); s = rule(s, `${FRAME} a`, { color: `#${st.accent[0]}` }); s = rule(s, `${FRAME} li::marker`, { color: `#${st.accent[0]}` }); }
        md.slideOptions = Object.assign(o, { style: s }, o.styleLess ? { styleLess: s } : {});
        return out;
    }
    if (n) { // one slide: its lines
        Css.only(st, SLIDE_WORDS, 'Text on a slide');
        const css = spanCss(st);
        const size = slideCss(st, e.style)['font-size'];
        if (size) { css['font-size'] = size; }
        const t = styleMdLines(text, pl, css, n);
        if (t === null) { throw new Error(`Slide ${n} has no "${e.target}".`); }
        out.content = t;
        return out;
    }
    const sel = pl.what === 'heading' ? `h${pl.n}` : SLIDE_SEL[pl.what];
    if (!sel) { throw new Error(`Slides have no target "${e.target}". Possible: ${Place.HELP.slide}.`); }
    Css.only(st, PAD_TEXT.concat('width', 'height', 'radius'), 'Text on slides');
    const o = Object.assign({}, out.metadata.slideOptions || {});
    const where = pl.what === 'table' && pl.part === 'row' && pl.from === 1 ? 'th' : sel;
    o.style = rule(o.style, `${FRAME} ${where}`, slideCss(st, e.style));
    if (o.styleLess) { o.styleLess = o.style; }
    out.metadata.slideOptions = o;
    return out;
};
const slideLooks = (obj) => {
    const md = obj.metadata || {};
    const out = [];
    const theme = readComment(String(obj.content || '').split('\n'), 'theme');
    out.push(`theme: ${theme || 'default'}${md.backColor ? `; background:${md.backColor}` : ''}${md.color ? `; color:${md.color}` : ''}`);
    const s = md.slideOptions && md.slideOptions.style;
    if (s) { out.push('deck CSS:', s.split(FRAME).join('slide').replace(/ !important/g, '')); }
    out.push('Slide backgrounds, layouts and styled words are in the text (comments and <span style>).');
    return out.join('\n');
};

// ------------------------------------------------------------ kanban
const PALETTE = ['FFD4D4', 'FFDECA', 'FFE69C', 'DBFFB7', 'AFFDC2', 'C9FFFE', 'C8D6FF', 'E4CAFF']; // color1..color8 (www/kanban)
const PALETTE_NAME = ['red', 'orange', 'yellow', 'light green', 'green', 'cyan', 'blue', 'purple'];
const hue = (h) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.04) { return null; }
    const x = max === r ? ((g - b) / d) % 6 : (max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return (x * 60 + 360) % 360;
};
const nearest = (hex) => {
    const h = hue(hex);
    if (h === null) { return ''; }
    const dist = PALETTE.map((p) => { const d = Math.abs(hue(p) - h); return Math.min(d, 360 - d); });
    return `color${dist.indexOf(Math.min(...dist)) + 1}`;
};
const kanban = (content, e) => {
    const c = clone(content || { list: [], data: {}, items: {} });
    const pl = e.target ? Place.place(e.target, 'kanban') : { what: 'any', name: plainLine(e.old_text) };
    const same = (t) => String(t || '').trim().toLowerCase();
    const find = (list, name) => { const n = same(name); const exact = list.filter((x) => same(x.title) === n); const some = exact.length ? exact : list.filter((x) => same(x.title).includes(n)); return n ? some : []; };
    const boards = (c.list || []).map((id) => c.data[id]).filter(Boolean);
    const items = [].concat(...boards.map((b) => (b.item || []).map((id) => c.items[id]))).filter(Boolean);
    let cards = [], cols = [];
    if (pl.what === 'cards') { cards = items; } else if (pl.what === 'boards') { cols = boards; } else if (pl.what === 'all') { cards = items; cols = boards; } else if (pl.what === 'card') { cards = find(items, pl.name); } else if (pl.what === 'board') { cols = find(boards, pl.name); } else if (pl.what === 'any') { cards = find(items, pl.name); if (!cards.length) { cols = find(boards, pl.name); } } else { throw new Error(`Kanban has no target "${e.target}". Possible: ${Place.HELP.kanban}.`); }
    if (!cards.length && !cols.length) { throw new Error(`No card or board "${pl.name || e.target}".`); }
    if (pl.name && cards.length + cols.length > 1) { throw new Error(`"${pl.name}" fits ${cards.length + cols.length} cards. Write the whole title.`); }
    if (e.new_text !== undefined) { cards.concat(cols).forEach((x) => { x.title = plainLine(e.new_text); }); }
    if (e.action) {
        const a = Place.action(e.action, 'kanban');
        if (a.act === 'delete') {
            const gone = new Set(cards.map((x) => x.id).concat(...cols.map((b) => b.item || [])));
            boards.forEach((b) => { b.item = (b.item || []).filter((id) => !gone.has(id)); });
            gone.forEach((id) => { delete c.items[id]; });
            cols.forEach((b) => { delete c.data[b.id]; c.list = c.list.filter((id) => id !== b.id); });
        } else if (a.act === 'move' && a.board) {
            if (!cards.length) { throw new Error('Only cards move to a board. For a board write "move to 1" (its place).'); }
            const [to] = find(boards, a.board);
            if (!to) { throw new Error(`There is no board "${a.board}". Boards: ${boards.map((b) => b.title).join(', ')}.`); }
            cards.forEach((x) => { boards.forEach((b) => { b.item = (b.item || []).filter((id) => id !== x.id); }); to.item.push(x.id); });
        } else if (a.act === 'move') {
            const move = (list, id) => { const at = list.indexOf(id); if (at !== -1) { list.splice(at, 1); list.splice(Math.min(a.to, list.length + 1) - 1, 0, id); } };
            cols.forEach((b) => move(c.list, b.id));
            cards.forEach((x) => boards.forEach((b) => move(b.item || [], x.id)));
        } else { throw new Error(`Possible actions: ${Place.ACTIONS.kanban}.`); }
    }
    if (e.style) {
        const st = Css.parse(e.style);
        Css.only(st, ['fill', 'color'], 'Cards and boards');
        const hex = st.fill !== undefined ? st.fill : st.color;
        const name = hex === 'none' ? '' : nearest(hex);
        if (!name && hex !== 'none' && !/^F{6}$/.test(hex)) { throw new Error(`Kanban colours: ${PALETTE_NAME.join(', ')}, or none.`); }
        cards.concat(cols).forEach((x) => { if (name) { x.color = name; } else { delete x.color; } });
    }
    return c;
};
const kanbanLooks = (content) => {
    const c = content || {};
    const out = [];
    const name = (x) => { const m = /^color([1-8])$/.exec(x.color || ''); return m ? PALETTE_NAME[m[1] - 1] : (x.color || ''); };
    (c.list || []).forEach((id) => {
        const b = (c.data || {})[id];
        if (!b) { return; }
        if (b.color) { out.push(`board "${b.title}": background:${name(b)}`); }
        (b.item || []).forEach((k) => { const it = (c.items || {})[k]; if (it && it.color) { out.push(`card "${it.title}": background:${name(it)}`); } });
    });
    return out.join('\n') || 'no colours';
};

module.exports = { pad, padLooks, markdown, slide, slideLooks, kanban, kanbanLooks, styleWords, inlineNodes, eachBlock, plainLines, plainLine, rowsOf, FRAME, _test: { rule, nearest, styleMdWords, slidesOf } };
