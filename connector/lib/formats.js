// SPDX-License-Identifier: AGPL-3.0-or-later
// Converts pad content to the text Claude reads and writes, and back.
// Writes keep everything they do not change (metadata, kanban colours,
// rich text root attributes).
'use strict';
const { marked } = require('./cryptpad');
const { parseHTML } = require('linkedom');
const TurndownService = require('turndown');
const Diagram = require('./diagram');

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
    boards.forEach((b) => {
        const was = findBoard(b.title);
        const id = was ? was.id : randomId();
        usedBoards.add(id);
        const board = Object.assign({}, was || {}, { id, title: b.title, item: [] });
        b.cards.forEach((c) => {
            const old = findItem(c.title);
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
        return [p.tag, p.attrs, markdownToHjsonChildren(text), p.meta];
    }
    if (app === 'kanban') {
        return Object.assign({}, obj || {}, { content: kanbanFromText(obj && obj.content, text) });
    }
    if (app === 'diagram') { return Diagram.fromText(obj, text); }
    throw new Error(`Writing ${app} documents is not supported yet.`);
};

// Apply [{old_text, new_text}] in order to the current text. Each old_text
// must occur exactly once. Rich text keeps its formatting when every edit
// stays inside one run of plain text.
const applyEdits = (app, obj, edits) => {
    if (app === 'diagram') { return Diagram.applyEdits(obj, edits); }
    if (app === 'pad') {
        const p = padParts(obj);
        let kids = p.children;
        let inPlace = true;
        for (const e of edits) {
            if (/[\n*_#`[\]|<>]/.test(e.new_text)) { inPlace = false; break; }
            const next = replaceInTextNodes(kids, e.old_text, e.new_text);
            if (!next) { inPlace = false; break; }
            kids = next;
        }
        if (inPlace) { return [p.tag, p.attrs, kids, p.meta]; }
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
    parse, toText, fromText, applyEdits, newDocument, titleOf, typeOf, metadataOf,
    htmlToMarkdown: toMarkdown,
    _test: { hjsonToHtml, markdownToHjsonChildren, kanbanToText, parseKanbanText, kanbanFromText, replaceInTextNodes },
};
