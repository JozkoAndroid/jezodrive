// SPDX-License-Identifier: AGPL-3.0-or-later
// Diagram documents (draw.io, stored by CryptPad as x2js JSON of the
// mxfile XML) as text Claude reads and writes:
// - a mind map is a Markdown outline: "# Centre", "- Branch", "  - Sub"
//   (Mermaid "mindmap" text works too);
// - anything else is a Mermaid flowchart: "flowchart TD", "A[Box] --> B{Question?}".
// Writing lays the diagram out again; edits change label text and keep the layout.
'use strict';
const Css = require('./css');
const Place = require('./place');

// ---------- the stored JSON ----------

const arr = (v) => (v === undefined || v === null || v === '' ? [] : (Array.isArray(v) ? v : [v]));
const str = (v) => (v === undefined || v === null ? '' : String(v));

const EMPTY_MODEL = {
    _dx: 1200, _dy: 800, _grid: 1, _gridSize: 10, _guides: 1, _tooltips: 1, _connect: 1, _arrows: 1,
    _fold: 1, _page: 1, _pageScale: 1, _pageWidth: 827, _pageHeight: 1169, _math: 0, _shadow: 0,
};
const newId = (n) => `jd${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`.slice(0, 14) + (n === undefined ? '' : `-${n}`);

const pagesOf = (obj) => arr(obj && obj.mxfile && obj.mxfile.diagram);
const modelOf = (page) => (page && typeof page.mxGraphModel === 'object' ? page.mxGraphModel : null);

// Every cell of a page, with UserObject/object wrappers unpacked
const cellsOf = (page) => {
    const model = modelOf(page);
    const root = model && model.root;
    if (!root || typeof root !== 'object') { return []; }
    const out = [];
    arr(root.mxCell).forEach((c) => { if (c && typeof c === 'object') { out.push({ cell: c, label: str(c._value), wrap: null }); } });
    ['UserObject', 'object'].forEach((k) => arr(root[k]).forEach((w) => {
        if (!w || typeof w !== 'object' || typeof w.mxCell !== 'object') { return; }
        out.push({ cell: Object.assign({}, w.mxCell, { _id: w._id }), label: str(w._label), wrap: w });
    }));
    return out;
};

// ---------- labels: draw.io HTML <-> plain text ----------

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return Object.prototype.hasOwnProperty.call(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
});
const isHtml = (style) => /(^|;)html=1(;|$)/.test(str(style));
const plain = (label, style) => {
    let s = str(label);
    if (isHtml(style) || /<(br|div|p|span|b|i|font)\b/i.test(s)) {
        s = decode(s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n').replace(/<[^>]*>/g, ''));
    }
    return s.replace(/\u200b/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
};
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Words of 25+ characters (links, long compounds) get invisible break points
// so they wrap inside the box instead of running out of it.
const breakable = (text) => String(text).replace(/[^\s\u200b]{25,}/g, (w) => w.match(/.{1,16}/gu).join('\u200b'));
const htmlLabel = (text) => escHtml(breakable(text)).replace(/\n/g, '<br>');

// ---------- draw.io XML -> stored JSON (what the app's x2js makes) ----------

const NUM = /^[+-]?(0|(([1-9]\d*)(\.\d+)?))$/;
const xmlValue = (v) => (NUM.test(v) ? parseFloat(v) : v);
const parseXml = (xml) => {
    const top = { kids: [] };
    const stack = [top];
    const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    let pos = 0;
    while ((m = TOKEN.exec(xml))) {
        if (m.index !== pos) { throw new Error(`The draw.io XML is broken near "${xml.slice(pos, pos + 40)}".`); }
        pos = TOKEN.lastIndex;
        const cur = stack[stack.length - 1];
        if (m[2]) {
            if (stack.length < 2 || cur.name !== m[2]) { throw new Error(`The draw.io XML closes <${m[2]}> that is not open.`); }
            stack.pop();
        } else if (m[3]) {
            const el = { name: m[3], attrs: [], kids: [], text: '' };
            let a;
            ATTR.lastIndex = 0;
            while ((a = ATTR.exec(m[4] || ''))) { el.attrs.push([a[1], decode(a[2] !== undefined ? a[2] : a[3])]); }
            cur.kids.push(el);
            if (!m[5]) { stack.push(el); }
        } else if (m[1] !== undefined || m[6] !== undefined) {
            if (cur !== top) { cur.text += m[1] !== undefined ? m[1] : decode(m[6]); }
        }
    }
    if (pos !== xml.length || stack.length !== 1) { throw new Error('The draw.io XML is not complete: an element is not closed.'); }
    const toJson = (el) => {
        const o = {};
        el.attrs.forEach(([k, v]) => { o[`_${k}`] = xmlValue(v); });
        const groups = new Map();
        el.kids.forEach((k) => { if (!groups.has(k.name)) { groups.set(k.name, []); } groups.get(k.name).push(toJson(k)); });
        groups.forEach((list, k) => { o[k] = list.length === 1 ? list[0] : list; });
        const text = el.text.trim();
        if (!el.attrs.length && !el.kids.length) { return text ? xmlValue(text) : ''; }
        if (text) { o.__text = text; }
        return o;
    };
    return top.kids.map((k) => ({ name: k.name, json: toJson(k) }));
};
const XML_START = /^\s*(?:```[\w-]*\s*\n)?\s*(<\?xml|<mxfile\b|<mxGraphModel\b|<diagram\b|<root\b|<mxCell\b|<UserObject\b|<object\b)/;
const isXml = (text) => XML_START.test(String(text || ''));
// pages [{ name, model }] from draw.io XML: a whole mxfile, one mxGraphModel or bare cells
const pagesFromXml = (text) => {
    const xml = String(text).replace(/^\s*```[\w-]*\s*\n/, '').replace(/\n\s*```\s*$/, '').trim();
    const els = parseXml(xml);
    const modelOfEl = (json) => (json && typeof json.mxGraphModel === 'object' ? json.mxGraphModel : null);
    let pages = [];
    els.forEach(({ name, json }) => {
        if (name === 'mxfile') { arr(json.diagram).forEach((d) => pages.push({ name: d._name, id: d._id, model: modelOfEl(d) })); }
        if (name === 'diagram') { pages.push({ name: json._name, id: json._id, model: modelOfEl(json) }); }
        if (name === 'mxGraphModel') { pages.push({ model: json }); }
    });
    if (!pages.length) {
        // bare cells: <root>...</root> or a list of mxCell/UserObject
        const root = els.find((e) => e.name === 'root');
        const cellsRoot = root ? root.json : {};
        if (!root) {
            els.forEach(({ name, json }) => { if (/^(mxCell|UserObject|object)$/.test(name)) { cellsRoot[name] = arr(cellsRoot[name]).concat([json]); } });
        }
        pages = [{ model: { root: cellsRoot } }];
    }
    pages = pages.filter((p) => p.model && typeof p.model === 'object');
    if (!pages.length) { throw new Error('No diagram found in the draw.io XML (expected <mxGraphModel> with <root> and <mxCell> elements).'); }
    pages.forEach((p) => {
        const root = p.model.root && typeof p.model.root === 'object' ? p.model.root : {};
        // the two cells every draw.io page has
        const cells = arr(root.mxCell);
        const ids = new Set(cells.map((c) => str(c._id)));
        const base = [];
        if (!ids.has('0')) { base.push({ _id: 0 }); }
        if (!ids.has('1')) { base.push({ _id: 1, _parent: 0 }); }
        const all = base.concat(cells);
        root.mxCell = all.length === 1 ? all[0] : all;
        p.model.root = root;
        const count = cellsOf({ mxGraphModel: p.model }).filter((c) => String(c.cell._vertex) === '1' || String(c.cell._edge) === '1').length;
        if (!count) { throw new Error('The draw.io XML has no shapes (cells with vertex="1" or edge="1").'); }
    });
    return pages;
};

// ---------- text -> tree / graph ----------

const inlinePlain = (s) => String(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|[^*\w])[*_]([^*_]+)[*_](?=$|[^*\w])/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1').replace(/<br\s*\/?>/gi, '\n').trim();

const indentOf = (line) => line.replace(/\t/g, '    ').match(/^ */)[0].length;

// Indented lines to a tree: [{text, kids}], deeper indent = child
const treeFromIndented = (items) => {
    const top = { kids: [] };
    const stack = [{ indent: -1, node: top }];
    items.forEach(({ indent, text }) => {
        while (stack.length > 1 && stack[stack.length - 1].indent >= indent) { stack.pop(); }
        const node = { text, kids: [] };
        stack[stack.length - 1].node.kids.push(node);
        stack.push({ indent, node });
    });
    return top.kids;
};

// Markdown outline: "# Centre", "## Branch", "- item" (any depth)
const parseOutline = (text, fallbackTitle) => {
    const items = [];
    let root = null;
    let headDepth = 0;
    String(text).split('\n').forEach((line) => {
        if (!line.trim() || /^\s*(```|<!--)/.test(line) || /^\s*(---+|\*\*\*+)\s*$/.test(line)) { return; }
        const h = /^\s*(#{1,6})\s+(.*)$/.exec(line);
        if (h) {
            const level = h[1].length;
            if (level === 1 && !root) { root = inlinePlain(h[2]); headDepth = 0; return; }
            headDepth = (level - 1) * 1000;
            items.push({ indent: headDepth, text: inlinePlain(h[2]) });
            return;
        }
        const b = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
        const body = b ? b[2] : line.trim();
        items.push({ indent: headDepth + 1 + indentOf(b ? b[1] : line), text: inlinePlain(body) });
    });
    let kids = treeFromIndented(items.filter((i) => i.text));
    if (!root) {
        if (kids.length === 1) { return kids[0]; }
        root = fallbackTitle || 'Mind map';
    }
    return { text: root, kids };
};

// Mermaid mindmap: indentation tree, node shapes stripped
const MM_SHAPE = /^\s*(?:[\w-]+\s*)?(\(\(|\)\)|\(\-|\{\{|\(|\[|\))([\s\S]*?)(\)\)|\(\(|-\)|\}\}|\)|\]|\()\s*$/;
const mindmapLabel = (s) => {
    let t = s.replace(/:::[\w\s-]+$/, '').trim();
    const m = MM_SHAPE.exec(t);
    if (m) { t = m[2]; }
    t = t.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/^`([\s\S]*)`$/, '$1');
    return inlinePlain(t);
};
const parseMermaidMindmap = (text, fallbackTitle) => {
    const lines = String(text).split('\n');
    const start = lines.findIndex((l) => /^\s*mindmap\s*$/.test(l));
    const items = lines.slice(start + 1)
        .filter((l) => l.trim() && !/^\s*(%%|::icon|```)/.test(l))
        .map((l) => ({ indent: indentOf(l), text: mindmapLabel(l) }))
        .filter((i) => i.text);
    const kids = treeFromIndented(items);
    if (kids.length === 1) { return kids[0]; }
    return { text: fallbackTitle || 'Mind map', kids };
};

// Mermaid flowchart (and plain "A -> B" lines)
const SHAPES = [
    ['(((', ')))', 'circle'], ['((', '))', 'circle'], ['([', '])', 'stadium'], ['[[', ']]', 'subroutine'],
    ['[(', ')]', 'database'], ['[/', '/]', 'parallelogram'], ['[\\', '\\]', 'parallelogram'], ['[/', '\\]', 'trapezoid'],
    ['[\\', '/]', 'trapezoid'], ['{{', '}}', 'hexagon'], ['[', ']', 'box'], ['(', ')', 'round'], ['{', '}', 'decision'], ['>', ']', 'flag'],
];
const ID = /^[A-Za-z0-9_\u00c0-\uffff][\w\u00c0-\uffff]*/;
const LINK = [
    // with text in the middle: A-- text -->B, A-. text .->B, A== text ==>B
    /^\s*(<?)(--|==|-\.)\s+([^\n]*?)\s+(-{2,}>|={2,}>|\.-+>|-{3,}|={3,}|\.-+)\s*/,
    /^\s*(<?)(-{2,}>|={2,}>|-\.+-?>|-{3,}|={3,}|-\.+-|--[ox]|==[ox]|->)\s*(?:\|([^|]*)\|\s*)?/,
];
const SIMPLE_LINK = /\s*(<?(?:-{1,3}>|={2,3}>|-\.+->|-{3}|={3}))\s*(?:\|([^|]*)\|\s*)?/;
const unentity = (s) => s.replace(/\u0001(\w+)\u0002/g, (m, n) => {
    if (n === 'quot') { return '"'; }
    if (n === 'amp') { return '&'; }
    if (/^\d+$/.test(n)) { return String.fromCodePoint(Number(n)); }
    return `#${n};`;
});
const parseNodeAt = (s, i, nodes, order) => {
    const rest = s.slice(i);
    const m = ID.exec(rest);
    if (!m) { return null; }
    let j = i + m[0].length;
    const id = m[0];
    let label = null;
    let shape = null;
    for (const [open, close, name] of SHAPES) {
        if (!s.startsWith(open, j)) { continue; }
        let k = j + open.length;
        let text;
        if (s[k] === '"' && s.indexOf(`"${close}`, k + 1) !== -1) {
            const q = s.indexOf(`"${close}`, k + 1);
            text = s.slice(k + 1, q);
            k = q + 1;
        } else {
            const c = s.indexOf(close, k);
            if (c === -1) { continue; }
            text = s.slice(k, c);
            k = c;
        }
        label = text;
        shape = name;
        j = k + close.length;
        break;
    }
    if (!nodes.has(id)) { nodes.set(id, { id, label: id, shape: 'box' }); order.push(id); }
    const n = nodes.get(id);
    if (label !== null) { n.label = inlinePlain(unentity(label).replace(/\\n/g, '\n')); n.shape = shape; }
    return { id, end: j };
};
const parseFlowchart = (text) => {
    const lines = String(text).replace(/\r/g, '').split('\n');
    let dir = 'TD';
    const nodes = new Map();
    const order = [];
    const edges = [];
    let started = false;
    const statements = [];
    lines.forEach((line) => {
        const t = line.trim();
        if (!t || /^(```|%%|<!--)/.test(t)) { return; }
        const head = /^(flowchart|graph)\s*(TD|TB|BT|LR|RL)?\b/i.exec(t);
        if (head && !started) { started = true; dir = (head[2] || 'TD').toUpperCase(); return; }
        // Mermaid entities such as #quot; must not split the line at their ";"
        t.replace(/#(\w+);/g, '\u0001$1\u0002').split(';').forEach((x) => { if (x.trim()) { statements.push(x.trim()); } });
    });
    statements.forEach((st) => {
        if (/^(classDef|class|style|linkStyle|click|direction|subgraph|end)\b/.test(st)) { return; }
        // plain "Text -> Text" lines (labels with spaces or no brackets)
        if (!/[[({]/.test(st)) {
            const parts = st.split(SIMPLE_LINK);
            const names = parts.filter((x, k) => k % 3 === 0).map((x) => (x || '').trim());
            if (parts.length >= 4 && names.some((x) => !ID.test(x) || ID.exec(x)[0] !== x)) {
                const add = (x) => { if (x && !nodes.has(x)) { nodes.set(x, { id: x, label: inlinePlain(unentity(x)), shape: /\?$/.test(x) ? 'decision' : 'box' }); order.push(x); } };
                names.forEach(add);
                for (let k = 1; k + 2 < parts.length; k += 3) {
                    const a = names[(k - 1) / 3];
                    const b = names[(k + 2) / 3];
                    const link = parts[k];
                    if (a && b) { edges.push({ from: a, to: b, label: parts[k + 1] ? inlinePlain(parts[k + 1]) : '', arrow: />$/.test(link), dashed: /\./.test(link), thick: /=/.test(link), both: /^</.test(link) }); }
                }
                return;
            }
        }
        let i = 0;
        let left = [];
        const group = () => {
            const ids = [];
            for (;;) {
                while (st[i] === ' ') { i++; }
                const n = parseNodeAt(st, i, nodes, order);
                if (!n) { break; }
                ids.push(n.id);
                i = n.end;
                const amp = /^\s*&\s*/.exec(st.slice(i));
                if (!amp) { break; }
                i += amp[0].length;
            }
            return ids;
        };
        left = group();
        while (left.length && i < st.length) {
            let m = null;
            let label = '';
            let link = '';
            for (const re of LINK) {
                m = re.exec(st.slice(i));
                if (m) {
                    if (re === LINK[0]) { link = m[1] + m[2] + m[4]; label = m[3]; } else { link = m[1] + m[2]; label = m[3] || ''; }
                    break;
                }
            }
            if (!m) { break; }
            i += m[0].length;
            const right = group();
            if (!right.length) { break; }
            left.forEach((a) => right.forEach((b) => edges.push({
                from: a, to: b, label: inlinePlain(label), arrow: /[>ox]$/.test(link), dashed: /\./.test(link), thick: /=/.test(link), both: /^</.test(link),
            })));
            left = right;
        }
    });
    return { dir, nodes: order.map((id) => nodes.get(id)), edges };
};

// Which form a text is in
const kindOf = (text) => {
    const t = String(text || '');
    if (/^\s*(```\w*\s*\n)?\s*mindmap\s*$/m.test(t) && !/^\s*(flowchart|graph)\b/m.test(t)) { return 'mermaid-mindmap'; }
    if (/^\s*(```\w*\s*\n)?\s*(flowchart|graph)\b/m.test(t)) { return 'flowchart'; }
    const lines = t.split('\n').filter((l) => l.trim());
    if (lines.length && lines.filter((l) => /\s(-{1,3}>|={2,}>|-{3})\s|-->|==>/.test(l)).length >= Math.max(1, lines.length / 2)) { return 'flowchart'; }
    return 'outline';
};

// ---------- sizes, colours, cells ----------

const PALETTE = [
    ['#dbeafe', '#3b82f6'], ['#dcfce7', '#22c55e'], ['#fef3c7', '#f59e0b'], ['#ffe4e6', '#f43f5e'],
    ['#ede9fe', '#8b5cf6'], ['#ccfbf1', '#14b8a6'], ['#ffedd5', '#f97316'], ['#e2e8f0', '#64748b'],
];
const INK = '#1e293b';

const measure = (text, size, bold, maxW, minW) => {
    const cw = size * (bold ? 0.62 : 0.56);
    const lines = String(text || ' ').split('\n');
    const pad = 28;
    let w = Math.max(...lines.map((l) => Math.max(1, l.length) * cw)) + pad;
    let rows = 0;
    if (w > maxW) {
        // words wrap whole, so a line holds a little less than its width
        lines.forEach((l) => { rows += Math.max(1, Math.ceil((l.length * cw * 1.12) / (maxW - pad))); });
        w = maxW;
    } else { rows = lines.length; }
    w = Math.max(minW, Math.round(w / 10) * 10);
    const h = Math.max(size * 2.4, Math.round(rows * size * 1.35 + 18));
    return { w, h: Math.round(h / 2) * 2 };
};

const vertex = (id, label, style, x, y, w, h) => ({
    _id: id, _value: htmlLabel(label), _style: style, _vertex: 1, _parent: 1,
    mxGeometry: { _x: Math.round(x), _y: Math.round(y), _width: w, _height: h, _as: 'geometry' },
});
const edge = (id, src, dst, style, label) => ({
    _id: id, _value: label ? htmlLabel(label) : '', _style: style, _edge: 1, _parent: 1, _source: src, _target: dst,
    mxGeometry: { _relative: 1, _as: 'geometry' },
});

// ---------- mind map layout ----------

const H_GAP = 56;
const V_GAP = 14;
const mindmapCells = (tree) => {
    const base = newId();
    let n = 0;
    const cells = [];
    const styleFor = (depth, col) => {
        if (depth === 0) { return { size: 18, bold: true, style: `rounded=1;whiteSpace=wrap;html=1;arcSize=30;fillColor=${INK};strokeColor=none;fontColor=#ffffff;fontSize=18;fontStyle=1;` }; }
        const [fill, line] = col;
        if (depth === 1) { return { size: 14, bold: true, style: `rounded=1;whiteSpace=wrap;html=1;arcSize=40;fillColor=${fill};strokeColor=${line};strokeWidth=2;fontColor=${INK};fontSize=14;fontStyle=1;` }; }
        return { size: 12, bold: false, style: `rounded=1;whiteSpace=wrap;html=1;arcSize=40;fillColor=${fill};strokeColor=${line};fontColor=${INK};fontSize=12;` };
    };
    // sizes and subtree heights
    const prep = (node, depth, col) => {
        const st = styleFor(depth, col);
        const sz = measure(node.text, st.size, st.bold, depth === 0 ? 260 : 220, depth === 0 ? 120 : 60);
        node.st = st; node.w = sz.w; node.h = sz.h; node.depth = depth; node.col = col;
        node.kids.forEach((k, i) => prep(k, depth + 1, depth === 0 ? PALETTE[i % PALETTE.length] : col));
        const kidsH = node.kids.reduce((s, k) => s + k.sh, 0) + V_GAP * Math.max(0, node.kids.length - 1);
        node.sh = Math.max(node.h, kidsH);
    };
    prep(tree, 0, null);
    // place a subtree: x0 is the edge next to the parent, dir +1 right / -1 left
    const place = (node, x0, top, dir) => {
        node.x = dir > 0 ? x0 : x0 - node.w;
        node.y = top + (node.sh - node.h) / 2;
        const kidsH = node.kids.reduce((s, k) => s + k.sh, 0) + V_GAP * Math.max(0, node.kids.length - 1);
        let y = top + (node.sh - kidsH) / 2;
        node.kids.forEach((k) => {
            place(k, dir > 0 ? node.x + node.w + H_GAP : node.x - H_GAP, y, dir);
            y += k.sh + V_GAP;
        });
    };
    // split the branches: right side first, about half the height each
    const total = tree.kids.reduce((s, k) => s + k.sh, 0);
    let cut = tree.kids.length;
    if (tree.kids.length > 1) {
        let best = Infinity;
        let acc = 0;
        for (let k = 1; k < tree.kids.length; k++) {
            acc += tree.kids[k - 1].sh;
            if (Math.abs(acc - total / 2) < best) { best = Math.abs(acc - total / 2); cut = k; }
        }
    }
    const right = tree.kids.slice(0, cut);
    const left = tree.kids.slice(cut);
    tree.x = -tree.w / 2;
    tree.y = -tree.h / 2;
    [[right, 1], [left, -1]].forEach(([side, dir]) => {
        const h = side.reduce((s, k) => s + k.sh, 0) + V_GAP * 2 * Math.max(0, side.length - 1);
        let y = -h / 2;
        side.forEach((k) => {
            place(k, dir > 0 ? tree.x + tree.w + H_GAP * 1.4 : tree.x - H_GAP * 1.4, y, dir);
            y += k.sh + V_GAP * 2;
        });
    });
    // cells, shifted so the drawing starts at 40,40
    const all = [];
    const walk = (node) => { all.push(node); node.kids.forEach(walk); };
    walk(tree);
    const minX = Math.min(...all.map((a) => a.x));
    const minY = Math.min(...all.map((a) => a.y));
    const emit = (node, parentId) => {
        const id = `${base}-${n++}`;
        // boxes of several lines keep round corners instead of turning into blobs
        const st = node.h > node.st.size * 3.2 ? `${node.st.style}absoluteArcSize=1;arcSize=28;` : node.st.style;
        cells.push(vertex(id, node.text, st, node.x - minX + 40, node.y - minY + 40, node.w, node.h));
        if (parentId) {
            const line = node.col ? node.col[1] : '#64748b';
            cells.push(edge(`${base}-${n++}`, parentId, id, `edgeStyle=entityRelationEdgeStyle;curved=1;html=1;startArrow=none;endArrow=none;strokeWidth=${node.depth === 1 ? 3 : 2};strokeColor=${line};`));
        }
        node.kids.forEach((k) => emit(k, id));
    };
    emit(tree, null);
    return cells;
};

// ---------- flowchart layout (layers) ----------

const FLOW_STYLE = {
    box: 'rounded=1;arcSize=12;',
    round: 'rounded=1;arcSize=40;',
    stadium: 'rounded=1;arcSize=50;',
    circle: 'ellipse;',
    decision: 'rhombus;',
    hexagon: 'shape=hexagon;perimeter=hexagonPerimeter2;size=0.15;',
    database: 'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=12;',
    subroutine: 'shape=process;backgroundOutline=1;size=0.08;',
    parallelogram: 'shape=parallelogram;perimeter=parallelogramPerimeter;fixedSize=1;size=14;',
    trapezoid: 'shape=trapezoid;perimeter=trapezoidPerimeter;fixedSize=1;size=14;',
    flag: 'shape=step;perimeter=stepPerimeter;fixedSize=1;size=12;',
};
const FLOW_COLOUR = { decision: PALETTE[2], stadium: PALETTE[1], circle: PALETTE[1], database: PALETTE[4] };

const flowchartCells = (g) => {
    const base = newId();
    const horizontal = g.dir === 'LR' || g.dir === 'RL';
    const nodes = g.nodes.map((nd, i) => {
        const big = nd.shape === 'decision' || nd.shape === 'circle';
        const sz = measure(nd.label, 13, false, big ? 180 : 200, big ? 100 : 90);
        const w = nd.shape === 'decision' ? Math.max(sz.w * 1.5, 120) : nd.shape === 'circle' ? Math.max(sz.w, sz.h) : sz.w;
        const h = nd.shape === 'decision' ? Math.max(sz.h * 1.6, 70) : nd.shape === 'circle' ? Math.max(sz.w, sz.h)
            : nd.shape === 'database' ? sz.h + 18 : sz.h; // room for the cylinder's top
        return Object.assign({}, nd, { i, w: Math.round(w / 2) * 2, h: Math.round(h / 2) * 2, out: [], inn: [] });
    });
    const byId = new Map(nodes.map((nd) => [nd.id, nd]));
    g.edges.forEach((e) => { const a = byId.get(e.from); const b = byId.get(e.to); if (a && b && a !== b) { a.out.push(b); b.inn.push(a); } });
    // layers: longest path from the starts, ignoring edges that close a loop
    const state = new Map();
    const back = new Set();
    const dfs = (nd) => {
        state.set(nd, 1);
        nd.out.forEach((m) => {
            if (state.get(m) === 1) { back.add(nd.i + '>' + m.i); } else if (!state.get(m)) { dfs(m); }
        });
        state.set(nd, 2);
    };
    nodes.filter((nd) => !nd.inn.length).forEach((nd) => { if (!state.get(nd)) { dfs(nd); } });
    nodes.forEach((nd) => { if (!state.get(nd)) { dfs(nd); } });
    const layer = new Map();
    const depthOf = (nd, seen = new Set()) => {
        if (layer.has(nd)) { return layer.get(nd); }
        if (seen.has(nd)) { return 0; }
        seen.add(nd);
        const preds = nd.inn.filter((p) => !back.has(p.i + '>' + nd.i));
        const d = preds.length ? Math.max(...preds.map((p) => depthOf(p, seen) + 1)) : 0;
        layer.set(nd, d);
        return d;
    };
    nodes.forEach((nd) => depthOf(nd));
    const layers = [];
    nodes.forEach((nd) => { const d = layer.get(nd); (layers[d] = layers[d] || []).push(nd); });
    // order inside each layer by the average place of the neighbours (a few sweeps)
    const pos = new Map();
    layers.forEach((L) => L.forEach((nd, k) => pos.set(nd, k)));
    for (let sweep = 0; sweep < 4; sweep++) {
        const down = sweep % 2 === 0;
        const seq = down ? layers.slice(1) : layers.slice(0, -1).reverse();
        seq.forEach((L) => {
            L.forEach((nd) => {
                const nb = down ? nd.inn : nd.out;
                nd.bary = nb.length ? nb.reduce((s, m) => s + pos.get(m), 0) / nb.length : pos.get(nd);
            });
            L.sort((a, b) => a.bary - b.bary || a.i - b.i);
            L.forEach((nd, k) => pos.set(nd, k));
        });
    }
    // coordinates: layers along the flow, nodes side by side across it
    const GAP_ALONG = horizontal ? 80 : 60;
    const GAP_ACROSS = horizontal ? 30 : 40;
    let along = 0;
    layers.forEach((L) => {
        const thick = Math.max(...L.map((nd) => (horizontal ? nd.w : nd.h)));
        const width = L.reduce((s, nd) => s + (horizontal ? nd.h : nd.w), 0) + GAP_ACROSS * (L.length - 1);
        let across = -width / 2;
        L.forEach((nd) => {
            const size = horizontal ? nd.h : nd.w;
            if (horizontal) { nd.x = along + (thick - nd.w) / 2; nd.y = across; } else { nd.x = across; nd.y = along + (thick - nd.h) / 2; }
            across += size + GAP_ACROSS;
        });
        along += thick + GAP_ALONG;
    });
    if (g.dir === 'BT' || g.dir === 'RL') {
        nodes.forEach((nd) => { if (g.dir === 'BT') { nd.y = -nd.y - nd.h; } else { nd.x = -nd.x - nd.w; } });
    }
    const minX = Math.min(...nodes.map((nd) => nd.x));
    const minY = Math.min(...nodes.map((nd) => nd.y));
    const cells = [];
    const ids = new Map();
    nodes.forEach((nd, k) => {
        const id = `${base}-${k}`;
        ids.set(nd.id, id);
        const [fill, line] = FLOW_COLOUR[nd.shape] || PALETTE[0];
        const style = `${FLOW_STYLE[nd.shape] || FLOW_STYLE.box}whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=${line};fontColor=${INK};fontSize=13;`;
        cells.push(vertex(id, nd.label, style, nd.x - minX + 40, nd.y - minY + 40, nd.w, nd.h));
    });
    const nodeOf = new Map(nodes.map((nd) => [nd.id, nd]));
    g.edges.forEach((e, k) => {
        if (!ids.has(e.from) || !ids.has(e.to)) { return; }
        // a line back up the flow goes round the right side (or underneath for LR) instead of through the boxes
        const a = nodeOf.get(e.from);
        const b = nodeOf.get(e.to);
        const up = a && b && layer.get(b) <= layer.get(a) && a !== b;
        const round = !up ? '' : horizontal ? 'exitX=0.5;exitY=1;exitDx=0;exitDy=0;entryX=0.5;entryY=1;entryDx=0;entryDy=0;' : 'exitX=1;exitY=0.5;exitDx=0;exitDy=0;entryX=1;entryY=0.5;entryDx=0;entryDy=0;';
        const style = round + 'edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#64748b;fontColor=#1e293b;labelBackgroundColor=#ffffff;' +
            `endArrow=${e.arrow ? 'block;endFill=1' : 'none'};startArrow=${e.both ? 'block;startFill=1' : 'none'};` +
            (e.dashed ? 'dashed=1;' : '') + (e.thick ? 'strokeWidth=3;' : 'strokeWidth=1.5;');
        cells.push(edge(`${base}-e${k}`, ids.get(e.from), ids.get(e.to), style, e.label));
    });
    return cells;
};

// ---------- text -> stored JSON ----------

const cellsFromText = (text, title) => {
    if (/^\s*(?:[-*+]\s+)?<\/?[A-Za-z][\w:.-]*(\s|>|\/>)/m.test(text) && /<\/?(mxCell|mxGeometry|mxGraphModel|root|diagram|mxfile|svg|div)\b/.test(text)) {
        throw new Error('This looks like XML or HTML but is not a complete draw.io diagram. Write a mind map as "# Centre" and "- Branch" lines, or a Mermaid flowchart.');
    }
    const kind = kindOf(text);
    if (kind === 'flowchart') {
        const g = parseFlowchart(text);
        if (!g.nodes.length) { throw new Error('No boxes found. Write a flowchart like "flowchart TD" then "A[Start] --> B{Done?}".'); }
        return flowchartCells(g);
    }
    const tree = kind === 'mermaid-mindmap' ? parseMermaidMindmap(text, title) : parseOutline(text, title);
    if (!tree.text && !tree.kids.length) { throw new Error('The diagram text is empty. Write a mind map as "# Centre" and "- Branch" lines, or a flowchart.'); }
    return mindmapCells(tree);
};

// sections: [{ index, name, cells }]; pages not named stay as they are
const withPages = (obj, sections) => {
    const out = Object.assign({}, obj || {});
    const mxfile = Object.assign({ _type: 'embed' }, (obj && obj.mxfile) || {});
    const pages = pagesOf(obj).slice();
    sections.forEach(({ index, name, cells, model }) => {
        const old = pages[index];
        const page = Object.assign({ _id: newId(index), _name: name || `Page-${index + 1}` }, old || {});
        if (name) { page._name = name; }
        page.mxGraphModel = model
            ? Object.assign({}, EMPTY_MODEL, model)
            : Object.assign({}, EMPTY_MODEL, modelOf(old) || {}, { root: { mxCell: [{ _id: 0 }, { _id: 1, _parent: 0 }].concat(cells) } });
        delete page.__text;
        pages[index] = page;
    });
    const list = (sections.replaceAll ? pages.slice(0, sections.length) : pages).filter(Boolean);
    mxfile.diagram = list.length > 1 ? list : list[0];
    out.mxfile = mxfile;
    return out;
};
const PAGE_MARK = /^\s*<!--\s*page\s+(\d+)\s*(?::\s*(.*?))?\s*-->\s*$/im;
const sectionsOf = (text, title) => {
    const t = String(text || '');
    if (isXml(t)) {
        const out = pagesFromXml(t).map((p, index) => ({ index, name: p.name, model: p.model }));
        out.replaceAll = true; // a whole draw.io file replaces every page
        return out;
    }
    if (!PAGE_MARK.test(t)) { return [{ index: 0, cells: cellsFromText(t, title) }]; }
    const out = [];
    let cur = null;
    t.split('\n').forEach((line) => {
        const m = PAGE_MARK.exec(line);
        if (m) { cur = { index: Number(m[1]) - 1, name: m[2], lines: [] }; out.push(cur); return; }
        if (cur) { cur.lines.push(line); }
    });
    return out.filter((x) => x.index >= 0).map((x) => {
        const body = x.lines.join('\n');
        if (isXml(body)) { return { index: x.index, name: x.name, model: pagesFromXml(body)[0].model }; }
        return { index: x.index, name: x.name, cells: cellsFromText(body, x.name || title) };
    });
};

// ---------- stored JSON -> text ----------

const graphOf = (page) => {
    const all = cellsOf(page);
    const byId = new Map(all.map((c) => [str(c.cell._id), c]));
    const vertices = [];
    const edges = [];
    const edgeLabels = new Map();
    all.forEach((c) => {
        const cell = c.cell;
        const style = str(cell._style);
        if (String(cell._edge) === '1') {
            edges.push({ id: str(cell._id), from: str(cell._source), to: str(cell._target), label: plain(c.label, style), style });
        } else if (String(cell._vertex) === '1') {
            const parent = byId.get(str(cell._parent));
            if (parent && String(parent.cell._edge) === '1') {
                const t = plain(c.label, style);
                if (t) { edgeLabels.set(str(cell._parent), [edgeLabels.get(str(cell._parent)), t].filter(Boolean).join(' ')); }
                return;
            }
            const g = cell.mxGeometry || {};
            vertices.push({ id: str(cell._id), label: plain(c.label, style), style, x: Number(g._x) || 0, y: Number(g._y) || 0, w: Number(g._width) || 0, h: Number(g._height) || 0, size: (Number(g._width) || 0) * (Number(g._height) || 0) });
        }
    });
    edges.forEach((e) => { if (!e.label && edgeLabels.has(e.id)) { e.label = edgeLabels.get(e.id); } });
    const vIds = new Set(vertices.map((v) => v.id));
    return { vertices, edges: edges.filter((e) => vIds.has(e.from) && vIds.has(e.to) && e.from !== e.to) };
};

const outlineLine = (s) => s.replace(/\n/g, ' ');

// ---------- stored JSON -> draw.io XML (for the picture) ----------

const escAttr = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
const xmlOf = (name, node) => {
    if (node === null || typeof node !== 'object') { return `<${name}>${escHtml(str(node))}</${name}>`; }
    const attrs = Object.keys(node).filter((k) => k[0] === '_' && k !== '__text')
        .map((k) => ` ${k.slice(1)}="${escAttr(node[k])}"`).join('');
    const kids = Object.keys(node).filter((k) => k[0] !== '_')
        .map((k) => arr(node[k]).map((c) => xmlOf(k, c)).join('')).join('');
    const text = node.__text !== undefined ? escHtml(str(node.__text)) : '';
    return kids || text ? `<${name}${attrs}>${text}${kids}</${name}>` : `<${name}${attrs}/>`;
};
const toXml = (obj) => (obj && obj.mxfile ? xmlOf('mxfile', obj.mxfile) : '');

// ---------- quick check (no browser): what would look broken ----------

const styleNum = (style, key, def) => {
    const m = new RegExp(`(^|;)${key}=([\\d.]+)`).exec(str(style));
    return m ? Number(m[2]) : def;
};
const short = (t) => { const one = outlineLine(t); return one.length > 32 ? `${one.slice(0, 30)}…` : one; };
const checkDiagram = (obj) => {
    const pages = pagesOf(obj);
    const problems = [];
    let boxes = 0;
    let lines = 0;
    pages.forEach((page, pi) => {
        const where = pages.length > 1 ? `Page ${pi + 1}: ` : '';
        const all = cellsOf(page);
        const ids = new Set(all.map((c) => str(c.cell._id)));
        const g = graphOf(page);
        boxes += g.vertices.length;
        lines += all.filter((c) => String(c.cell._edge) === '1').length;
        const dangling = all.filter((c) => String(c.cell._edge) === '1' && ((c.cell._source !== undefined && !ids.has(str(c.cell._source))) || (c.cell._target !== undefined && !ids.has(str(c.cell._target)))));
        if (dangling.length) { problems.push(`${where}${dangling.length} line${dangling.length > 1 ? 's point' : ' points'} to a box that does not exist.`); }
        g.edges.filter((e) => e.label.length > 30).slice(0, 3).forEach((e) => {
            problems.push(`${where}Line label "${short(e.label)}" is long and will cross other lines: keep it to a few words.`);
        });
        const parentOf = new Map(all.map((c) => [str(c.cell._id), str(c.cell._parent)]));
        g.vertices.forEach((v) => {
            if (v.label.length > 150) { problems.push(`${where}"${short(v.label)}": ${v.label.length} characters. Shorten it; long labels make huge boxes.`); }
            if (!v.label || !v.w || !v.h || /(^|;)(text|edgeLabel)(;|$)/.test(v.style)) { return; }
            const size = styleNum(v.style, 'fontSize', 12);
            const bold = (styleNum(v.style, 'fontStyle', 0) & 1) === 1;
            const round = /rhombus|ellipse|hexagon|triangle|cloud/.test(v.style);
            const usable = round ? v.w * 0.7 : v.w;
            const wraps = /whiteSpace=wrap/.test(v.style);
            // a fair estimate of the rendered text (Helvetica averages ~0.55 em
            // a character); flag only clear overflow, half a line of slack
            const cw = size * (bold ? 0.58 : 0.52);
            const textLines = v.label.split('\n');
            const lineH = size * 1.2;
            let tooBig;
            if (wraps) {
                const room = Math.max(20, usable - 6);
                const longestWord = Math.max(...v.label.split(/\s+/).map((w) => Math.min(w.length, 25))) * cw;
                const rows = textLines.reduce((n, l) => n + Math.max(1, Math.ceil((l.length * cw) / room)), 0);
                tooBig = rows * lineH > (round ? v.h * 0.75 : v.h) + size * 0.6 || longestWord > room + size;
            } else {
                tooBig = Math.max(...textLines.map((l) => l.length)) * cw > usable + size || textLines.length * lineH > v.h + size * 0.6;
            }
            if (tooBig) { problems.push(`${where}"${short(v.label)}": the text is bigger than its box (${Math.round(v.w)}x${Math.round(v.h)}). Shorten it or make the box bigger.`); }
        });
        // boxes on top of each other (same parent, neither inside the other)
        const V = g.vertices.filter((v) => v.w && v.h);
        let overlaps = 0;
        const named = [];
        for (let i = 0; i < V.length; i++) {
            for (let j = i + 1; j < V.length; j++) {
                const a = V[i];
                const b = V[j];
                if (parentOf.get(a.id) !== parentOf.get(b.id)) { continue; }
                const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
                const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
                if (ix <= 2 || iy <= 2) { continue; }
                const inside = (p, q) => p.x >= q.x && p.y >= q.y && p.x + p.w <= q.x + q.w && p.y + p.h <= q.y + q.h;
                if (inside(a, b) || inside(b, a)) { continue; }
                if (ix * iy < 0.1 * Math.min(a.size, b.size)) { continue; }
                overlaps++;
                if (named.length < 3) { named.push(`"${short(a.label || a.id)}" and "${short(b.label || b.id)}"`); }
            }
        }
        if (overlaps) { problems.push(`${where}${overlaps} pair${overlaps > 1 ? 's' : ''} of boxes overlap: ${named.join(', ')}${overlaps > 3 ? ', ...' : ''}. Shorten the text, or write the whole diagram again with text so it is laid out again.`); }
    });
    if (!boxes) { problems.push('The diagram is empty.'); }
    return { boxes, lines, problems };
};

// A tree (connected, one path between any two boxes, no edge labels) reads as an outline
const asOutline = (g) => {
    const { vertices: V, edges: E } = g;
    // only lines without arrows: a chain of arrows is a flowchart, not a mind map
    if (V.length < 2 || E.length !== V.length - 1 || E.some((e) => e.label || !/endArrow=none/.test(e.style)) || V.some((v) => !v.label)) { return null; }
    const nb = new Map(V.map((v) => [v.id, []]));
    E.forEach((e) => { nb.get(e.from).push(e.to); nb.get(e.to).push(e.from); });
    const indeg = new Map(V.map((v) => [v.id, 0]));
    E.forEach((e) => indeg.set(e.to, indeg.get(e.to) + 1));
    const starts = V.filter((v) => indeg.get(v.id) === 0);
    const root = starts.length === 1 && E.every((e) => indeg.get(e.to) === 1)
        ? starts[0]
        : V.slice().sort((a, b) => nb.get(b.id).length - nb.get(a.id).length || b.size - a.size)[0];
    const byId = new Map(V.map((v) => [v.id, v]));
    const seen = new Set([root.id]);
    const lines = [`# ${outlineLine(root.label)}`];
    const cx = (v) => v.x + v.w / 2;
    const cy = (v) => v.y + v.h / 2;
    const walk = (v, depth) => {
        const kids = nb.get(v.id).filter((k) => !seen.has(k)).map((k) => byId.get(k));
        kids.forEach((k) => seen.add(k.id));
        // right side top to bottom, then left side top to bottom (mind maps); else left to right
        const sideways = kids.some((k) => Math.abs(cx(k) - cx(v)) > Math.abs(cy(k) - cy(v)));
        kids.sort(sideways
            ? (a, b) => ((cx(a) < cx(v)) - (cx(b) < cx(v))) || (cy(a) - cy(b))
            : (a, b) => (cx(a) - cx(b)) || (cy(a) - cy(b)));
        kids.forEach((k) => { lines.push(`${'  '.repeat(depth)}- ${outlineLine(k.label)}`); walk(k, depth + 1); });
    };
    walk(root, 0);
    return seen.size === V.length ? lines.join('\n') : null;
};

const shapeOf = (style) => {
    const s = str(style);
    if (/(^|;)rhombus(;|$)|shape=rhombus/.test(s)) { return ['{', '}']; }
    if (/(^|;)ellipse(;|$)|shape=ellipse|shape=doubleEllipse/.test(s)) { return ['((', '))']; }
    if (/shape=cylinder/.test(s)) { return ['[(', ')]']; }
    if (/shape=hexagon/.test(s)) { return ['{{', '}}']; }
    if (/shape=parallelogram/.test(s)) { return ['[/', '/]']; }
    if (/shape=process/.test(s)) { return ['[[', ']]']; }
    if (/arcSize=(4\d|50)/.test(s) && /rounded=1/.test(s)) { return ['([', '])']; }
    return ['[', ']'];
};
const mermaidText = (s) => {
    const t = outlineLine(s) || ' ';
    return /["[\](){}|<>;]/.test(t) || /^\s|\s$/.test(t) ? `"${t.replace(/"/g, "'")}"` : t;
};

const asFlowchart = (g) => {
    const { vertices: V, edges: E } = g;
    const ids = new Map();
    V.forEach((v, i) => ids.set(v.id, `n${i + 1}`));
    // left to right when the boxes connected by lines mostly sit side by side
    let across = 0;
    let down = 0;
    const byId = new Map(V.map((v) => [v.id, v]));
    E.forEach((e) => { const a = byId.get(e.from); const b = byId.get(e.to); across += Math.abs((b.x + b.w / 2) - (a.x + a.w / 2)); down += Math.abs((b.y + b.h / 2) - (a.y + a.h / 2)); });
    const lines = [`flowchart ${across > down * 1.2 ? 'LR' : 'TD'}`];
    V.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x)).forEach((v) => {
        const [o, c] = shapeOf(v.style);
        lines.push(`  ${ids.get(v.id)}${o}${mermaidText(v.label)}${c}`);
    });
    E.forEach((e) => {
        const s = e.style;
        const arrow = !/endArrow=none/.test(s);
        const both = /startArrow=(?!none)/.test(s);
        const dashed = /dashed=1/.test(s);
        let link = dashed ? (arrow ? '-.->' : '-.-') : (arrow ? '-->' : '---');
        if (both && arrow) { link = '<' + link; }
        lines.push(`  ${ids.get(e.from)} ${link}${e.label ? `|${outlineLine(e.label).replace(/\|/g, '/')}|` : ''} ${ids.get(e.to)}`);
    });
    return lines.join('\n');
};

const pageText = (page) => {
    const g = graphOf(page);
    if (!g.vertices.length) { return '(empty diagram)'; }
    if (!g.edges.length && g.vertices.length === 1) { return `# ${outlineLine(g.vertices[0].label)}`; }
    return asOutline(g) || asFlowchart(g);
};

const toText = (obj) => {
    const pages = pagesOf(obj);
    if (!pages.length) { return '(empty diagram)'; }
    if (pages.length === 1) { return pageText(pages[0]); }
    return pages.map((p, i) => `<!-- page ${i + 1}: ${str(p._name) || 'Page'} -->\n${pageText(p)}`).join('\n\n');
};

// ---------- public ----------


// A longer label makes its box bigger (around the same centre) instead of
// spilling out; the check then reports any box it now overlaps.
const growToFit = (cell, text) => {
    const g = cell.mxGeometry;
    if (String(cell._vertex) !== '1' || !g || typeof g !== 'object' || /(^|;)(text|edgeLabel)(;|$)/.test(str(cell._style))) { return; }
    const w = Number(g._width) || 0;
    const h = Number(g._height) || 0;
    if (!w || !h) { return; }
    const style = str(cell._style);
    const round = /rhombus|ellipse|hexagon|triangle|cloud/.test(style);
    const sz = measure(text, styleNum(style, 'fontSize', 12), (styleNum(style, 'fontStyle', 0) & 1) === 1, Math.max(w / (round ? 1.4 : 1), 220), 0);
    const nw = Math.max(w, Math.round(sz.w * (round ? 1.4 : 1)));
    const nh = Math.max(h, Math.round(sz.h * (round ? 1.5 : 1)));
    if (nw === w && nh === h) { return false; }
    g._x = Math.round((Number(g._x) || 0) - (nw - w) / 2);
    g._y = Math.round((Number(g._y) || 0) - (nh - h) / 2);
    g._width = nw;
    g._height = nh;
    return true;
};

// Laid out by JezoDrive (mind map or flowchart), with nothing drawn by hand:
// such a page can simply be laid out again.
const isOurLayout = (page) => {
    const all = cellsOf(page);
    const edges = all.filter((c) => String(c.cell._edge) === '1');
    const boxes = all.filter((c) => String(c.cell._vertex) === '1');
    if (!boxes.length || all.some((c) => c.wrap)) { return false; }
    const mind = edges.every((c) => /entityRelationEdgeStyle;curved=1/.test(str(c.cell._style)));
    const flow = edges.every((c) => /edgeStyle=\w+;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;/.test(str(c.cell._style)));
    return (mind || flow) && boxes.every((c) => /whiteSpace=wrap;html=1;/.test(str(c.cell._style)));
};

// Colours and styles somebody set on a page JezoDrive laid out: what differs
// from the look the layout itself gives. They survive a new layout.
const edgeKey = (e, byId) => `${(byId.get(e.from) || {}).label}\u0000${(byId.get(e.to) || {}).label}`;
const ownStyles = (page) => {
    const own = { boxes: new Map(), lines: new Map() };
    if (!page || !isOurLayout(page)) { return own; }
    try {
        const g = graphOf(page);
        const plainPage = { mxGraphModel: { root: { mxCell: cellsFromText(pageText(page), '') } } };
        const d = graphOf(plainPage);
        const was = new Map(d.vertices.map((v) => [v.label.replace(/\s+/g, ' '), v]));
        g.vertices.forEach((v) => { const w = was.get(v.label.replace(/\s+/g, ' ')); if (w && w.style !== v.style) { own.boxes.set(v.label.replace(/\s+/g, ' '), v.style); } });
        const gi = new Map(g.vertices.map((v) => [v.id, v]));
        const di = new Map(d.vertices.map((v) => [v.id, v]));
        const lines = new Map(d.edges.map((e) => [edgeKey(e, di), e.style]));
        g.edges.forEach((e) => { const k = edgeKey(e, gi); if (lines.has(k) && lines.get(k) !== e.style) { own.lines.set(k, e.style); } });
    } catch (e) { /* drawn in a way the text cannot say: nothing to keep */ }
    return own;
};
const keepStyles = (before, after) => {
    const pages = pagesOf(after);
    pagesOf(before).forEach((old, i) => {
        const page = pages[i];
        if (!page || page === old) { return; }
        const own = ownStyles(old);
        if (!own.boxes.size && !own.lines.size) { return; }
        const g = graphOf(page);
        const byId = new Map(g.vertices.map((v) => [v.id, v]));
        const cells = new Map(cellsOf(page).map((c) => [str(c.cell._id), c.cell]));
        g.vertices.forEach((v) => { const s = own.boxes.get(v.label.replace(/\s+/g, ' ')); if (s) { const c = cells.get(v.id); c._style = s; growToFit(c, v.label); } });
        g.edges.forEach((e) => { const s = own.lines.get(edgeKey(e, byId)); if (s) { cells.get(e.id)._style = s; } });
    });
    return after;
};
const fromText = (obj, text) => {
    const md = (obj && obj.metadata) || {};
    return keepStyles(obj, withPages(obj, sectionsOf(text, md.title || md.defaultTitle)));
};

const applyEdits = (obj, edits) => {
    const out = JSON.parse(JSON.stringify(obj || {}));
    const pages = pagesOf(out);
    let grown = false;
    edits.forEach((e, n) => {
        const where = edits.length > 1 ? ` (edit ${n + 1})` : '';
        const old = String(e.old_text || '');
        const hits = [];
        pages.forEach((p) => cellsOf(p).forEach((c) => {
            const t = plain(c.label, c.cell._style);
            const count = old ? t.split(old).length - 1 : 0;
            for (let k = 0; k < count; k++) { hits.push({ c, t }); }
        }));
        if (hits.length !== 1) {
            throw new Error(hits.length
                ? `old_text occurs ${hits.length} times${where}. Include more of the label so it is unique.`
                : `old_text was not found in any label${where}. Labels are matched one at a time: read the diagram again and copy text from one label.`);
        }
        const { c, t } = hits[0];
        const next = t.replace(old, () => String(e.new_text || ''));
        const html = isHtml(c.cell._style);
        const value = html ? htmlLabel(next) : next;
        if (c.wrap) { c.wrap._label = value; } else {
            // a cell that only held its label in the stored HTML: change it in place
            c.cell._value = value;
        }
        if (growToFit(c.cell, next)) { grown = true; }
    });
    // A box that needs more room pushes its neighbours away on a page
    // JezoDrive laid out; on drawn pages it grows where it is.
    if (grown && pages.every(isOurLayout)) { return fromText(out, toText(out)); }
    return out;
};

// ---------- look: style, target, action (css.js, place.js) ----------

// Values change in their place: the order of the keys tells isOurLayout
const setKeys = (cell, keys) => {
    let s = str(cell._style);
    if (s && !/;$/.test(s)) { s += ';'; }
    Object.keys(keys).forEach((k) => {
        const re = new RegExp(`(^|;)${k}=[^;]*;`);
        const v = keys[k];
        if (v === null || v === undefined) { s = s.replace(re, '$1'); } else if (re.test(s)) { s = s.replace(re, (m, a) => `${a}${k}=${v};`); } else { s += `${k}=${v};`; }
    });
    cell._style = s;
};
const hash = (v) => (v === 'none' ? 'none' : `#${v.toLowerCase()}`);
const BOX = ['fill', 'color', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'align', 'valign', 'border', 'stroke', 'radius', 'shape', 'width', 'height', 'x', 'y', 'rotate', 'padding'];
const LINE = ['color', 'stroke', 'border', 'size', 'bold', 'italic', 'font', 'fill', 'shape'];
const SHAPE_NAME = { rectangle: 'box', rect: 'box', square: 'box', rounded: 'round', 'rounded rectangle': 'round', pill: 'stadium', ellipse: 'circle', oval: 'circle', diamond: 'decision', rhombus: 'decision', cylinder: 'database', cloud: 'cloud', note: 'note', document: 'document', person: 'person', triangle: 'triangle' };
const EXTRA_SHAPE = { cloud: 'ellipse;shape=cloud;', note: 'shape=note;size=12;', document: 'shape=document;boundedLbl=1;', person: 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;', triangle: 'triangle;' };
const SHAPE_PARTS = /(^|;)(rounded|arcSize|absoluteArcSize|shape|perimeter|size|fixedSize|boundedLbl|backgroundOutline|verticalLabelPosition)=[^;]*(?=;|$)|(^|;)(ellipse|rhombus|triangle|hexagon|swimlane)(?=;|$)/g;
const fontStyle = (style, st) => {
    let n = styleNum(style, 'fontStyle', 0);
    [['bold', 1], ['italic', 2], ['underline', 4], ['strike', 8]].forEach(([k, bit]) => { if (st[k] !== undefined) { n = st[k] ? n | bit : n & ~bit; } });
    return n;
};
const textKeys = (cell, st) => {
    const o = {};
    if (st.font) { o.fontFamily = st.font.replace(/[;=]/g, ''); }
    if (st.size) { o.fontSize = Math.round(st.size); }
    if (['bold', 'italic', 'underline', 'strike'].some((k) => st[k] !== undefined)) { o.fontStyle = fontStyle(cell._style, st); }
    return o;
};
const strokeKeys = (b) => (b.line === 'none' ? { strokeColor: 'none' } : { strokeColor: hash(b.color), strokeWidth: Math.max(1, Math.round(b.pt / 0.75 * 2) / 2), dashed: /dash|dot/.test(b.line) ? 1 : null, dashPattern: b.line === 'dotted' ? '1 3' : null });
const styleBox = (cell, st, label) => {
    Css.only(st, BOX, 'A box');
    const g = cell.mxGeometry || {};
    const o = textKeys(cell, st);
    if (st.fill !== undefined) { o.fillColor = hash(st.fill); o.gradientColor = null; }
    if (st.color !== undefined) { o.fontColor = st.color === 'none' ? null : hash(st.color); }
    if (st.align) { o.align = st.align === 'justify' ? 'left' : st.align; }
    if (st.valign) { o.verticalAlign = st.valign === 'center' ? 'middle' : st.valign; }
    if (st.rotate !== undefined) { o.rotation = Math.round(st.rotate); }
    if (st.padding) { o.spacing = Math.round(st.padding.top.pt / 0.75); }
    const b = (st.border && (st.border.all || st.border.top)) || st.stroke;
    if (b) { Object.assign(o, strokeKeys(b)); }
    if (st.shape) {
        const name = SHAPE_NAME[st.shape.toLowerCase()] || st.shape.toLowerCase();
        const parts = EXTRA_SHAPE[name] || FLOW_STYLE[name];
        if (!parts) { throw new Error(`"${st.shape}" is not a shape here. Use: ${Object.keys(SHAPE_NAME).join(', ')}, hexagon, parallelogram, trapezoid.`); }
        cell._style = parts + str(cell._style).replace(SHAPE_PARTS, '$1$3').replace(/;{2,}/g, ';').replace(/^;/, '');
    }
    if (st.radius) { Object.assign(o, st.radius.pt || st.radius.pct ? { rounded: 1, absoluteArcSize: st.radius.pct ? null : 1, arcSize: Math.round(st.radius.pct || st.radius.pt / 0.75 * 2) } : { rounded: 0 }); }
    setKeys(cell, o);
    const px = (v) => Math.round(v.unit && v.unit !== 'px' ? v.pt / 0.75 : v.n);
    [['x', '_x'], ['y', '_y'], ['width', '_width'], ['height', '_height']].forEach(([k, a]) => { if (st[k] && !st[k].auto && st[k].pct === undefined) { g[a] = px(st[k]); } });
    if (!st.height && (st.size || st.bold || st.shape)) { growToFit(cell, label); }
};
const LINE_SHAPE = { straight: { edgeStyle: 'none', curved: 0 }, curved: { edgeStyle: 'orthogonalEdgeStyle', curved: 1 }, orthogonal: { edgeStyle: 'orthogonalEdgeStyle', curved: 0 } };
const styleLine = (cell, st) => {
    Css.only(st, LINE, 'A line');
    const o = textKeys(cell, st);
    if (st.color !== undefined) { o.strokeColor = hash(st.color); }
    if (st.fill !== undefined) { o.labelBackgroundColor = hash(st.fill); }
    const b = (st.border && st.border.all) || st.stroke;
    if (b) { Object.assign(o, strokeKeys(b), st.color !== undefined ? { strokeColor: hash(st.color) } : {}); }
    if (st.shape) {
        const x = LINE_SHAPE[st.shape.toLowerCase()];
        if (!x) { throw new Error(`"${st.shape}" is not a line shape. Use: straight, curved, orthogonal.`); }
        Object.assign(o, x);
    }
    setKeys(cell, o);
};
const one = (list, name, what) => {
    const n = name.trim().toLowerCase();
    const exact = list.filter((x) => x.label.trim().toLowerCase() === n);
    const some = exact.length ? exact : list.filter((x) => x.label.toLowerCase().includes(n));
    if (!some.length) { throw new Error(`There is no ${what} "${name}".`); }
    if (some.length > 1) { throw new Error(`"${name}" fits ${some.length} boxes. Write the whole label.`); }
    return some[0];
};
const LAYOUT_ERROR = 'This page was drawn by hand, so JezoDrive does not arrange it again. Write the diagram again with text for a new layout.';
// One edit with style, target or action. Returns the new document.
const look = (obj, e, notes) => {
    let out = JSON.parse(JSON.stringify(obj || {}));
    const st = e.style ? Css.parse(e.style) : null;
    const a = e.action ? Place.action(e.action, 'diagram') : null;
    const pl = e.target ? Place.place(e.target, 'diagram') : null;
    const pages = pagesOf(out);
    const graphs = pages.map((p) => ({ page: p, g: graphOf(p), cells: new Map(cellsOf(p).map((c) => [str(c.cell._id), { cell: c.wrap ? c.wrap.mxCell : c.cell }])) }));
    const arrange = (page) => {
        if (!isOurLayout(page)) { return; }
        const i = pages.indexOf(page);
        out = keepStyles(obj, withPages(out, [{ index: i, cells: cellsFromText(pageText(page), '') }]));
    };
    // The new box or line, wherever the layout put it
    const styleNew = (find, st2, how) => { pagesOf(out).some((p) => { const g = graphOf(p); const hit = find(g); if (hit) { how(cellsOf(p).find((c) => str(c.cell._id) === hit.id).cell, st2, hit.label); } return hit; }); };
    if (a && a.act === 'layout') {
        graphs.forEach(({ page, g }, i) => {
            if (!isOurLayout(page)) { throw new Error(LAYOUT_ERROR); }
            let text;
            if (a.dir === 'mindmap') {
                const flat = { vertices: g.vertices, edges: g.edges.map((x) => Object.assign({}, x, { style: 'endArrow=none' })) };
                text = asOutline(flat);
                if (!text) { throw new Error('Only a tree without line labels can be a mind map.'); }
            } else { text = asFlowchart(g).replace(/^flowchart \w+/, `flowchart ${a.dir}`); }
            out = keepStyles(out, withPages(out, [{ index: i, cells: cellsFromText(text, '') }]));
        });
        return out;
    }
    if (pl && pl.what === 'line') {
        const at = graphs.map((x) => { try { return [x, one(x.g.vertices, pl.a, 'box'), one(x.g.vertices, pl.b, 'box')]; } catch (err) { return err; } });
        const hit = at.find(Array.isArray);
        if (!hit) { throw at[0]; }
        const [{ page, g, cells }, A, B] = hit;
        const line = g.edges.find((x) => x.from === A.id && x.to === B.id) || g.edges.find((x) => x.from === B.id && x.to === A.id);
        if (a && a.act === 'connect') {
            const like = g.edges[0] ? g.edges[0].style.replace(/(exit|entry)(X|Y|Dx|Dy)=[^;]*;/g, '') : 'edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#64748b;fontColor=#1e293b;labelBackgroundColor=#ffffff;endArrow=block;endFill=1;strokeWidth=1.5;';
            const cell = edge(newId('e'), A.id, B.id, like, String(e.new_text || ''));
            modelOf(page).root.mxCell = arr(modelOf(page).root.mxCell).concat([cell]);
            arrange(page);
            if (st) { styleNew((x) => x.edges.filter((l) => (x.vertices.find((v) => v.id === l.from) || {}).label === A.label && (x.vertices.find((v) => v.id === l.to) || {}).label === B.label).pop(), st, styleLine); }
            return out;
        }
        if (!line) { throw new Error(`There is no line between "${A.label}" and "${B.label}".`); }
        const cell = cells.get(line.id).cell;
        if (a && /^(disconnect|delete)$/.test(a.act)) { modelOf(page).root.mxCell = arr(modelOf(page).root.mxCell).filter((c) => c !== cell); return out; }
        if (a) { throw new Error(`Possible for a line: connect, disconnect.`); }
        if (e.new_text !== undefined) { cell._value = htmlLabel(String(e.new_text)); }
        if (st) { styleLine(cell, st); }
        return out;
    }
    if (pl) {
        if (a) { throw new Error('That action needs old_text (a box label) or target "A -> B".'); }
        if (!st) { throw new Error('Give style (CSS) for this target.'); }
        if (pl.what === 'page') { Css.only(st, ['fill'], 'The page'); pages.forEach((p) => { modelOf(p)._background = hash(st.fill); }); return out; }
        const boxes = /^(all|boxes|cards)$/.test(pl.what), lines = /^(all|lines)$/.test(pl.what);
        if (!boxes && !lines) { throw new Error(`Diagrams have no target "${e.target}". Possible: ${Place.HELP.diagram}.`); }
        graphs.forEach(({ g, cells }) => {
            if (boxes) { g.vertices.forEach((v) => styleBox(cells.get(v.id).cell, st, v.label)); }
            if (lines && pl.what === 'lines') { g.edges.forEach((x) => styleLine(cells.get(x.id).cell, st)); }
        });
        return out;
    }
    if (!e.old_text) { throw new Error(`Give old_text (a box label) or target (${Place.HELP.diagram}).`); }
    const label = String(e.old_text).replace(/^\s*(#+|[-*])\s+/, '');
    const found = graphs.map((x) => { try { return [x, one(x.g.vertices, label, 'box')]; } catch (err) { return err; } });
    const hit = found.find(Array.isArray);
    if (!hit) { throw found[0] || new Error('The diagram is empty.'); }
    const [{ page, g, cells }, box] = hit;
    const cell = cells.get(box.id).cell;
    if (a && a.act === 'add') {
        const text = String(e.new_text || '').replace(/^\s*[-*]\s+/, '').trim();
        if (!text) { throw new Error('Give new_text: the label of the new box.'); }
        const kids = g.edges.filter((x) => x.from === box.id).map((x) => g.vertices.find((v) => v.id === x.to)).filter(Boolean);
        const like = kids[0] || box;
        const lineLike = g.edges[0] ? g.edges[0].style.replace(/(exit|entry)(X|Y|Dx|Dy)=[^;]*;/g, '') : 'edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#64748b;endArrow=block;endFill=1;strokeWidth=1.5;';
        const sz = measure(text, styleNum(like.style, 'fontSize', 12), false, 220, 90);
        const nb = vertex(newId('b'), text, like.style, 0, 0, sz.w, sz.h);
        // below its brothers, or right of the parent; then down until nothing is there
        const last = kids[kids.length - 1];
        let x = last ? last.x : box.x + box.w + 60;
        let y = last ? last.y + last.h + 20 : box.y;
        const free = () => !g.vertices.some((v) => x < v.x + v.w + 10 && x + sz.w > v.x - 10 && y < v.y + v.h + 10 && y + sz.h > v.y - 10);
        for (let i = 0; i < 200 && !free(); i++) { y += 20; }
        Object.assign(nb.mxGeometry, { _x: Math.round(x), _y: Math.round(y) });
        const list = arr(modelOf(page).root.mxCell);
        modelOf(page).root.mxCell = list.concat([nb, edge(newId('l'), box.id, nb._id, lineLike, '')]);
        arrange(page);
        if (st) { styleNew((x) => x.vertices.filter((v) => v.label.replace(/\s+/g, ' ') === text.replace(/\s+/g, ' ')).pop(), st, styleBox); }
        return out;
    }
    if (a && a.act === 'delete') {
        const gone = new Set([box.id]);
        if (asOutline(g)) { // a branch goes with everything below it
            for (let more = true; more;) { more = false; g.edges.forEach((x) => { if (gone.has(x.from) && !gone.has(x.to)) { gone.add(x.to); more = true; } }); }
        }
        if (gone.size === g.vertices.length) { throw new Error('That would delete the whole diagram.'); }
        const root = modelOf(page).root;
        const dead = new Set(arr(root.mxCell).filter((c) => gone.has(str(c._id)) || gone.has(str(c._source)) || gone.has(str(c._target)) || gone.has(str(c._parent))));
        root.mxCell = arr(root.mxCell).filter((c) => !dead.has(c));
        ['object', 'UserObject'].forEach((k) => { if (root[k]) { root[k] = arr(root[k]).filter((c) => !gone.has(str(c._id))); } });
        if (gone.size > 1) { notes.push(`${gone.size} boxes deleted (the branch)`); }
        arrange(page);
        return out;
    }
    if (a) { throw new Error(`Possible actions: ${Place.ACTIONS.diagram}.`); }
    if (e.new_text !== undefined) { out = applyEdits(out, [{ old_text: e.old_text, new_text: e.new_text }]); return look(out, { old_text: e.new_text, style: e.style }, notes); }
    styleBox(cell, st, box.label);
    return out;
};
const describe = (obj) => {
    const out = [];
    const show = (style, keys) => keys.map(([k, name]) => { const m = new RegExp(`(^|;)${k}=([^;]+)`).exec(str(style)); return m && m[2] !== 'none' ? `${name}:${m[2]}` : ''; }).filter(Boolean).join('; ');
    pagesOf(obj).forEach((p, i, all) => {
        const g = graphOf(p);
        const byId = new Map(g.vertices.map((v) => [v.id, v]));
        out.push(`${all.length > 1 ? `page ${i + 1}` : 'page'}: ${isOurLayout(p) ? 'arranged by JezoDrive' : 'drawn by hand'}${modelOf(p) && modelOf(p)._background ? `; background:${modelOf(p)._background}` : ''}`);
        g.vertices.forEach((v) => out.push(`box "${short(v.label)}": ${show(v.style, [['fillColor', 'background'], ['strokeColor', 'border-color'], ['fontColor', 'color'], ['fontSize', 'font-size'], ['fontFamily', 'font-family']])}; left:${Math.round(v.x)}; top:${Math.round(v.y)}; width:${Math.round(v.w)}; height:${Math.round(v.h)}`));
        g.edges.forEach((e) => out.push(`line "${short((byId.get(e.from) || {}).label || '')} -> ${short((byId.get(e.to) || {}).label || '')}": ${show(e.style, [['strokeColor', 'color'], ['strokeWidth', 'width'], ['dashed', 'dashed']])}`));
    });
    return out.join('\n');
};

const newDocument = (title, text) => {
    const metadata = { title, defaultTitle: title, type: 'diagram' };
    return withPages({ metadata }, sectionsOf(text || `# ${title}`, title));
};

const pageCount = (obj) => pagesOf(obj).length;

module.exports = { toText, fromText, applyEdits, look, describe, newDocument, checkDiagram, toXml, pageCount, _test: { parseOutline, parseMermaidMindmap, parseFlowchart, kindOf, plain, graphOf, parseXml, pagesFromXml } };
