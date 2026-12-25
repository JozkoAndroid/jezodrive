// SPDX-License-Identifier: AGPL-3.0-or-later
// Converts pad content to the text Claude reads and writes, and back.
// Writes keep everything they do not change (metadata, kanban colours,
// rich text root attributes).
'use strict';
const { marked } = require('./cryptpad');
const { parseHTML } = require('linkedom');
const TurndownService = require('turndown');
const Diagram = require('./diagram');
const Look = require('./look');

// Public document types and the CryptPad app behind each.
const APP = { slides: 'slide', markdown: 'code', code: 'code', richtext: 'pad', kanban: 'kanban', diagram: 'diagram' };
const TYPES = Object.keys(APP);
const SUPPORTED_APPS = ['slide', 'code', 'pad', 'kanban', 'diagram'];

const randomId = () => Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);

const parse = (raw) => {
    if (!raw) { return null; }
    try { return JSON.parse(raw); } catch (e) { throw new Error('This document is damaged (not valid JSON).'); }
};

const metadataOf = (app, obj) => {
    if (!obj) { return {}; }
    if (app === 'pad') {
        const last = Array.isArray(obj) && obj[obj.length - 1];
        return (last && !Array.isArray(last) && typeof last === 'object' && last.metadata) || {};
    }
    return obj.metadata || {};
};

const titleOf = (app, obj) => {
    const md = metadataOf(app, obj);
    return md.title || md.defaultTitle || '';
};

const typeOf = (app, obj) => {
    if (app === 'slide') { return 'slides'; }
    if (app === 'pad') { return 'richtext'; }
    if (app === 'kanban') { return 'kanban'; }
    if (app === 'diagram') { return 'diagram'; }
    if (app === 'code') {
        const mode = obj && obj.highlightMode;
        return (!mode || mode === 'gfm' || mode === 'markdown') ? 'markdown' : 'code';
    }
    return app;
};

// ---------- rich text: hyperjson <-> Markdown ----------

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s) => escapeHtml(s).replace(/"/g, '&quot;');
const VOID = new Set(['AREA', 'BASE', 'BR', 'COL', 'EMBED', 'HR', 'IMG', 'INPUT', 'LINK', 'META', 'SOURCE', 'TRACK', 'WBR']);

const hjsonToHtml = (node) => {
    if (typeof node === 'string') { return escapeHtml(node); }
    if (!Array.isArray(node)) { return ''; }
    const [tag, attrs = {}, children = []] = node;
    const t = String(tag).toLowerCase();
    const a = Object.keys(attrs).map((k) => ` ${k}="${escapeAttr(attrs[k])}"`).join('');
    if (VOID.has(String(tag).toUpperCase())) { return `<${t}${a}>`; }
    return `<${t}${a}>${(children || []).map(hjsonToHtml).join('')}</${t}>`;
};

let turndown;
const toMarkdown = (html) => {
    if (!turndown) {
        turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
        // Tables as Markdown pipe tables (far fewer tokens than HTML).
        const cell = (c) => c.textContent.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
        turndown.addRule('table', {
            filter: 'table',
            replacement(content, node) {
                const rows = Array.from(node.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map(cell));
                if (!rows.length) { return ''; }
                const width = Math.max(...rows.map((r) => r.length));
                const line = (r) => `| ${Array.from({ length: width }, (_, i) => r[i] || '').join(' | ')} |`;
                return `\n\n${[line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n')}\n\n`;
            },
        });
        // "- item" instead of turndown's "-   item".
        turndown.addRule('listItem', {
            filter: 'li',
            replacement(content, node, options) {
                const parent = node.parentNode;
                let prefix = `${options.bulletListMarker} `;
                if (parent && parent.nodeName === 'OL') {
                    const start = Number(parent.getAttribute('start')) || 1;
                    prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
                }
                const body = content.replace(/^\n+/, '').replace(/\n+$/, '\n')
                    .replace(/\n(?=.)/g, `\n${' '.repeat(prefix.length)}`);
                return prefix + body + (node.nextSibling && !/\n$/.test(body) ? '\n' : '');
            },
        });
        // CryptPad's magic lines and cursors never reach the text.
        turndown.remove((n) => /\bnon-realtime\b/.test(n.getAttribute && n.getAttribute('class') || ''));
    }
    return turndown.turndown(html).trim();
};

// Whitespace text between blocks (marked's newlines) is not content.
const BLOCK_PARENTS = new Set(['BODY', 'UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'BLOCKQUOTE', 'DIV']);
const domToHjson = (el) => {
    if (el.nodeType === 3) { return el.textContent; }
    if (el.nodeType !== 1) { return undefined; }
    const attrs = {};
    for (const at of Array.from(el.attributes)) {
        if (at.name && at.value) { attrs[at.name] = at.value; }
    }
    const kids = [];
    for (const c of Array.from(el.childNodes)) {
        if (c.nodeType === 3 && BLOCK_PARENTS.has(el.tagName) && !c.textContent.trim()) { continue; }
        const h = domToHjson(c);
        if (h !== undefined && h !== '') { kids.push(h); }
    }
    return [el.tagName.toUpperCase(), attrs, kids];
};

const markdownToHjsonChildren = (text) => {
    const html = marked.parse(String(text || ''), { gfm: true, breaks: false });
    const { document } = parseHTML(`<!DOCTYPE html><html><body>${html}</body></html>`);
    const body = domToHjson(document.body);
    return body[2];
};

const DEFAULT_BODY_ATTRS = {
    class: 'cke_editable cke_editable_themed cke_contents_ltr cke_show_borders',
    contenteditable: 'true',
    spellcheck: 'false',
};

const padParts = (obj) => {
    const arr = Array.isArray(obj) ? obj : ['BODY', Object.assign({}, DEFAULT_BODY_ATTRS), []];
    const meta = arr.length > 3 ? arr[arr.length - 1] : { metadata: {} };
    return { tag: arr[0] || 'BODY', attrs: arr[1] || {}, children: arr[2] || [], meta };
};

// Replace old with new inside a single text node, keeping all formatting.
// Returns the new hyperjson, or null when the text is not found exactly once
// inside one text node.
const replaceInTextNodes = (children, oldText, newText) => {
    let hits = 0;
    const count = (n) => {
        if (typeof n === 'string') { hits += n.split(oldText).length - 1; return; }
        if (Array.isArray(n)) { (n[2] || []).forEach(count); }
    };
    children.forEach(count);
    if (hits !== 1) { return null; }
    const swap = (n) => {
        if (typeof n === 'string') { return n.includes(oldText) ? n.replace(oldText, () => newText) : n; }
        if (Array.isArray(n)) { return [n[0], n[1], (n[2] || []).map(swap)]; }
        return n;
    };
    return children.map(swap);
};

// The same inside one paragraph whose words are in several text nodes (some
// bold, some linked): the first one takes the new text.
// Word by word: [{ at, del, put }]
const wordOps = (a, b) => {
    const A = a.match(/\s+|[\p{L}\p{N}_]+|./gu) || [], B = b.match(/\s+|[\p{L}\p{N}_]+|./gu) || [];
    if (A.length * B.length > 4e6) { return [{ at: 0, del: a.length, put: b }]; }
    const L = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
    for (let i = A.length - 1; i >= 0; i--) { for (let j = B.length - 1; j >= 0; j--) { L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]); } }
    const ops = [];
    let i = 0, j = 0, at = 0, cur = null;
    while (i < A.length || j < B.length) {
        if (i < A.length && j < B.length && A[i] === B[j]) { at += A[i].length; i++; j++; cur = null; continue; }
        if (!cur) { cur = { at, del: 0, put: '' }; ops.push(cur); }
        if (j >= B.length || (i < A.length && L[i + 1][j] >= L[i][j + 1])) { cur.del += A[i].length; at += A[i].length; i++; } else { cur.put += B[j]; j++; }
    }
    return ops;
};
const replaceInBlock = (children, oldText, newText) => {
    const kids = JSON.parse(JSON.stringify(children));
    const found = [];
    Look.eachBlock(kids, (block) => {
        const nodes = Look.inlineNodes(block);
        const full = nodes.map((n) => n.text.replace(/\u00a0/g, ' ')).join('');
        for (let k = full.indexOf(oldText); k !== -1; k = full.indexOf(oldText, k + oldText.length)) { found.push({ nodes, at: k }); }
    });
    if (found.length !== 1 || found[0].nodes.some((n) => n.br)) { return null; }
    // Only the words that differ change, so bold words and links around them
    // stay. From the end to the start: earlier places stay right.
    const empty = [];
    wordOps(oldText, newText).reverse().forEach((op) => {
        const s = found[0].at + op.at, e = s + op.del;
        let at = 0;
        let first = true;
        const nodes = found[0].nodes;
        nodes.forEach((n, i) => {
            const from = at;
            const was = n.text;
            at += was.length;
            // a pure insertion goes to the text before it
            if (s === e ? !first || (at < s) || (from > s) : at <= s || from >= e) { return; }
            if (s === e && from === s && i > 0) { return; }
            const a = Math.max(0, s - from), b = Math.min(was.length, e - from);
            n.text = was.slice(0, a) + (first ? op.put : '') + was.slice(b);
            n.parent[2][n.i] = n.text;
            first = false;
            if (!n.text && n.parent[2].length === 1) { empty.push(n.parent); }
        });
    });
    if (empty.length) { // a link or bold word whose text is gone
        const clean = (el) => { el[2] = el[2].filter((k) => !empty.includes(k)); el[2].forEach((k) => { if (Array.isArray(k) && Array.isArray(k[2])) { clean(k); } }); };
        clean(['BODY', {}, kids]);
    }
    return kids;
};

// Rich text from new Markdown: blocks that read the same as before stay as
// they are, with their colours and alignment.
const blockMd = (b) => toMarkdown(hjsonToHtml(b));
const keepBlocks = (before, md) => {
    const old = new Map();
    before.forEach((b) => { const k = blockMd(b); if (k) { old.set(k, (old.get(k) || []).concat([b])); } });
    return markdownToHjsonChildren(md).map((b) => { const same = old.get(blockMd(b)); return same && same.length ? same.shift() : b; });
};
// One rich text edit on Markdown text: only the blocks it touches are written again
const replaceBlocks = (children, oldText, newText, where) => {
    const mds = children.map(blockMd);
    const starts = [];
    let text = '';
    mds.forEach((m, i) => { if (m && text) { text += '\n\n'; } starts[i] = text.length; text += m; });
    const n = text.split(oldText).length - 1;
    if (n !== 1) {
        throw new Error(n === 0
            ? `old_text was not found${where}. Read the document again and copy the text exactly.`
            : `old_text occurs ${n} times${where}. Include more surrounding text so it is unique.`);
    }
    const s = text.indexOf(oldText), e = s + oldText.length;
    let a = 0;
    mds.forEach((m, i) => { if (m && starts[i] <= s) { a = i; } });
    let b = a;
    mds.forEach((m, i) => { if (m && starts[i] < e) { b = Math.max(b, i); } });
    const end = starts[b] + mds[b].length;
    const part = text.slice(starts[a], s) + newText + text.slice(e, Math.max(end, e));
    const list = children.slice(a, b + 1);
    return children.slice(0, a).concat(keepBlocks(list, part), children.slice(b + 1));
};
const padText = (children, e, where = '') => {
    const next = String(e.new_text);
    if (!/[\n*_#`[\]|<>]/.test(next)) {
        const plain = replaceInTextNodes(children, e.old_text, next) || replaceInBlock(children, e.old_text, next);
        if (plain) { return plain; }
    }
    return replaceBlocks(children, e.old_text, next, where);
};

// ---------- kanban <-> Markdown ----------
//   ## Board title
//   - Card title
//     Card text (indented two spaces)
//     tags: one, two

const kanbanToText = (content) => {
    const c = content || {};
    const out = [];
    (c.list || []).forEach((bid) => {
        const b = (c.data || {})[bid];
        if (!b) { return; }
        out.push(`## ${b.title || 'Untitled'}`);
        (b.item || []).forEach((iid) => {
            const it = (c.items || {})[iid];
            if (!it) { return; }
            out.push(`- ${(it.title || '').replace(/\n/g, ' ')}`);
            if (it.body) { String(it.body).split('\n').forEach((l) => out.push(l ? `  ${l}` : '')); }
            if (Array.isArray(it.tags) && it.tags.length) { out.push(`  tags: ${it.tags.join(', ')}`); }
        });
        out.push('');
    });
    return out.join('\n').trim();
};

const parseKanbanText = (text) => {
    const boards = [];
    let board = null;
    let card = null;
    String(text || '').replace(/\r/g, '').split('\n').forEach((line) => {
        let m;
        if ((m = /^#{1,3}\s+(.*)$/.exec(line)) && !/^\s/.test(line)) {
            board = { title: m[1].trim(), cards: [] };
            boards.push(board);
            card = null;
        } else if ((m = /^[-*]\s+(.*)$/.exec(line))) {
            if (!board) { board = { title: 'Cards', cards: [] }; boards.push(board); }
            card = { title: m[1].trim(), body: [], tags: null };
            board.cards.push(card);
        } else if (card && (m = /^\s{2,}tags:\s*(.*)$/i.exec(line))) {
            card.tags = m[1].split(',').map((t) => t.trim()).filter(Boolean);
        } else if (card && /^\s{2,}/.test(line)) {
            card.body.push(line.replace(/^ {2}/, ''));
        } else if (card && !line.trim()) {
            card.body.push('');
        }
    });
    return boards;
};

const kanbanFromText = (old, text) => {
    const prev = old || { data: {}, items: {}, list: [] };
    const boards = parseKanbanText(text);
    const usedBoards = new Set();
    const usedItems = new Set();
    const findBoard = (title) => Object.values(prev.data || {}).find((b) => b.title === title && !usedBoards.has(b.id));
    const findItem = (title) => Object.values(prev.items || {}).find((i) => i.title === title && !usedItems.has(i.id));
    const next = { data: {}, items: {}, list: [] };
    // A new title in the place of one that is gone is a renamed card or board:
    // it keeps its colour, its tags and its id.
    const titles = new Set(boards.map((b) => b.title));
    const cardTitles = new Set([].concat(...boards.map((b) => b.cards.map((c) => c.title))));
    const renamed = (ids, i, all, used, still) => { const x = (all || {})[(ids || [])[i]]; return x && !used.has(x.id) && !still.has(x.title) ? x : undefined; };
    boards.forEach((b, bi) => {
        const was = findBoard(b.title) || (boards.length === (prev.list || []).length ? renamed(prev.list, bi, prev.data, usedBoards, titles) : undefined);
        const id = was ? was.id : randomId();
        usedBoards.add(id);
        const board = Object.assign({}, was || {}, { id, title: b.title, item: [] });
        b.cards.forEach((c, ci) => {
            const old = findItem(c.title) || (was && (was.item || []).length === b.cards.length ? renamed(was.item, ci, prev.items, usedItems, cardTitles) : undefined);
            const iid = old ? old.id : randomId();
            usedItems.add(iid);
            while (c.body.length && !c.body[c.body.length - 1].trim()) { c.body.pop(); }
            const item = Object.assign({}, old || {}, { id: iid, title: c.title });
            if (c.body.length) { item.body = c.body.join('\n'); } else { delete item.body; }
            if (c.tags) { item.tags = c.tags; } else if (old && old.tags && c.tags === null) { delete item.tags; }
            next.items[iid] = item;
            board.item.push(iid);
        });
        next.data[id] = board;
        next.list.push(id);
    });
    return next;
};

// ---------- public API ----------

const toText = (app, obj) => {
    if (!obj) { return ''; }
    if (app === 'slide' || app === 'code') { return obj.content || ''; }
    if (app === 'pad') { return toMarkdown(padParts(obj).children.map(hjsonToHtml).join('')); }
    if (app === 'kanban') { return kanbanToText(obj.content); }
    if (app === 'diagram') { return Diagram.toText(obj); }
    throw new Error(`Reading ${app} documents is not supported yet.`);
};

const fromText = (app, obj, text) => {
    if (app === 'slide' || app === 'code') {
        return Object.assign({}, obj || {}, { content: String(text) });
    }
    if (app === 'pad') {
        const p = padParts(obj);
        return [p.tag, p.attrs, keepBlocks(p.children, text), p.meta];
    }
    if (app === 'kanban') {
        return Object.assign({}, obj || {}, { content: kanbanFromText(obj && obj.content, text) });
    }
    if (app === 'diagram') { return Diagram.fromText(obj, text); }
    throw new Error(`Writing ${app} documents is not supported yet.`);
};

// One edit with style, target or action
const look = (app, obj, e, notes) => {
    if (e.cell) { throw new Error('cell is only for Excel documents.'); }
    if (e.slide && app !== 'slide') { throw new Error('slide is only for slides and PowerPoint documents.'); }
    if (!e.style && !e.action && e.new_text === undefined) { throw new Error('Give new_text, style or action.'); }
    if (app === 'diagram') { return Diagram.look(obj, e, notes); }
    if (app === 'slide') { return Look.slide(obj, e, notes); }
    if (app === 'kanban') { return Object.assign({}, obj, { content: Look.kanban(obj && obj.content, e) }); }
    if (app === 'pad') { const p = padParts(obj); return [p.tag, p.attrs, Look.pad(p.children, e, padText, notes), p.meta]; }
    if (typeOf(app, obj) !== 'markdown') { throw new Error('Code documents are plain text: they have no colours or formatting.'); }
    if (!e.style) { throw new Error('Markdown documents have no actions: use new_text or style.'); }
    return Object.assign({}, obj, { content: Look.markdown(String(obj.content || ''), e, notes) });
};
// How the document looks now, in the words style uses
const looks = (app, obj) => {
    if (app === 'diagram') { return Diagram.describe(obj); }
    if (app === 'slide') { return Look.slideLooks(obj); }
    if (app === 'kanban') { return Look.kanbanLooks(obj && obj.content); }
    if (app === 'pad') { return Look.padLooks(padParts(obj).children); }
    return 'Formatting is in the text itself (Markdown and <span style>).';
};

// Apply [{old_text, new_text}] in order to the current text. Each old_text
// must occur exactly once. Rich text keeps its formatting when every edit
// stays inside one run of plain text.
const isLook = (e) => Boolean(e.style || e.action || e.target || (e.slide && !e.old_text));
// notes: gets remarks for Claude ("styled in 3 places")
const applyEdits = (app, obj, edits, notes = []) => {
    if (edits.some(isLook)) {
        return edits.reduce((o, e, i) => {
            try { return isLook(e) || (app === 'slide' && e.slide) ? look(app, o, e, notes) : applyEdits(app, o, [e]); } catch (err) { throw edits.length > 1 ? new Error(`Edit ${i + 1}: ${err.message} Nothing was saved.`) : err; }
        }, obj);
    }
    if (app === 'diagram') { return Diagram.applyEdits(obj, edits); }
    if (app === 'pad') {
        const p = padParts(obj);
        const kids = edits.reduce((k, e, i) => padText(k, e, edits.length > 1 ? ` (edit ${i + 1})` : ''), p.children);
        return [p.tag, p.attrs, kids, p.meta];
    }
    let text = toText(app, obj);
    edits.forEach((e, i) => {
        const n = e.old_text ? text.split(e.old_text).length - 1 : 0;
        if (n !== 1) {
            const where = edits.length > 1 ? ` (edit ${i + 1})` : '';
            throw new Error(n === 0
                ? `old_text was not found${where}. Read the document again and copy the text exactly.`
                : `old_text occurs ${n} times${where}. Include more surrounding text so it is unique.`);
        }
        text = text.replace(e.old_text, () => e.new_text);
    });
    return fromText(app, obj, text);
};

const newDocument = (type, title, text, opts = {}) => {
    const app = APP[type];
    if (!app) { throw new Error(`Unknown type "${type}". Use one of: ${TYPES.join(', ')}.`); }
    const metadata = { title, defaultTitle: title, type: app };
    if (app === 'slide') { return { content: String(text || ''), metadata }; }
    if (app === 'code') {
        return { content: String(text || ''), highlightMode: type === 'markdown' ? 'gfm' : (opts.language || 'javascript'), metadata };
    }
    if (app === 'pad') {
        return ['BODY', Object.assign({}, DEFAULT_BODY_ATTRS), markdownToHjsonChildren(text), { metadata }];
    }
    if (app === 'kanban') {
        return { content: kanbanFromText(null, text || '## To do\n\n## In progress\n\n## Done'), metadata };
    }
    if (app === 'diagram') { return Diagram.newDocument(title, text); }
    throw new Error(`Creating ${type} documents is not supported.`);
};

module.exports = {
    APP, TYPES, SUPPORTED_APPS,
    parse, toText, fromText, applyEdits, looks, newDocument, titleOf, typeOf, metadataOf,
    htmlToMarkdown: toMarkdown,
    _test: { hjsonToHtml, markdownToHjsonChildren, kanbanToText, parseKanbanText, kanbanFromText, replaceInTextNodes },
};
