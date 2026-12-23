// SPDX-License-Identifier: AGPL-3.0-or-later
// The MCP tools Claude sees. Answers are plain, compact text to keep
// Claude's token use low.
'use strict';
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { ROOT } = require('./cryptpad');
const F = require('./formats');
const { checkDeck } = require('./slidecheck');
const Render = require('./render');
const Office = require('./office');

const VERSION = require('../package.json').version || '1.0.0';
const GUIDE = path.join(ROOT, 'docs', 'slides-format.md');
const SEARCH_LIMIT = 40;

const INSTRUCTIONS = `JezoDrive is the owner's document drive (a CryptPad server). You work in their "Claude" folder and can also open any document link from this server that the owner gives you.
- Find documents with list_documents. Read one before you change it.
- For small changes use edit_document (cheaper than rewriting with write_document).
- Before you write or restyle slides, call slides_guide once in the conversation. After writing slides, run check_slides and fix what it reports.
- For new documents use slides or markdown; for mind maps and flowcharts use diagram. Use word, excel, powerpoint, richtext or kanban when the owner asks for them.
- diagram: a mind map is a Markdown outline ("# Centre", "- Branch", indented "- Sub-branch"); anything with arrows is a Mermaid flowchart ("flowchart TD", A[Box] --> B{Question?} -->|yes| C). JezoDrive lays it out with colours, so write only the words: no XML, no coordinates, no styles (that takes minutes; the outline takes seconds). draw.io XML is accepted only when the owner asks for exact positions. edit_document changes label text and keeps the layout; write_document lays it out again.
- Word, Excel and PowerPoint documents made in JezoDrive are read, edited, rewritten and created like the others (1-3 seconds a call); people who have them open see the change at once.
  word: Markdown. excel: "## Sheet" sections with tables (first column row numbers, header row column letters; =↑ is the formula above copied down, a row label like 5-9 covers rows that read the same); edit cells with cell and new_text. powerpoint: "## Slide n", "# Title", "- bullet", "Notes: ..."; edit text with old_text (one line) or replace a slide with slide and new_text.
- Uploaded files (PDF, Office, OpenDocument, images) can be read, not changed.
- Rich text, kanban and Word are shown as Markdown. Formatting Markdown cannot express (colours, alignment, images) is kept by edit_document but lost by write_document.
- When you create a document, give the owner its edit link. Share the view link only if they ask for one.`;

const LABEL = { slide: 'slides', code: 'markdown/code', pad: 'richtext', kanban: 'kanban', diagram: 'diagram', file: 'uploaded file', link: 'link', doc: 'word', sheet: 'excel', presentation: 'powerpoint' };
const CREATE_TYPES = F.TYPES.concat(Object.keys(Office.APP_OF));
const day = (t) => (t ? new Date(t).toISOString().slice(0, 10) : '');

const ok = (text) => ({ content: [{ type: 'text', text }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: (e && e.message) || String(e) }] });
const run = (fn) => async (args) => {
    try {
        const out = await fn(args || {});
        return typeof out === 'string' ? ok(out) : out;
    } catch (e) { return fail(e); }
};
const PAGE = 40000; // characters per read_document answer

const docRef = z.string().min(1).describe('Document id from list_documents, or a full document link from this server');

const header = (d) => {
    const kind = d.type === 'file' ? `uploaded file${d.info ? `, ${d.info}` : ''}` : `${d.type}${d.info ? `, ${d.info}` : ''}`;
    const lines = [`${d.title || 'Untitled'} (${kind}${d.language && d.type === 'code' ? `, ${d.language}` : ''}${d.id ? `, id ${d.id}` : ''}${d.path ? `, folder ${d.path}` : ''})`];
    if (d.links.edit) { lines.push(`Edit link: ${d.links.edit}`); }
    if (d.links.view) { lines.push(`View link: ${d.links.view}`); }
    return lines.join('\n');
};

// The last 40 tool calls: name, seconds, characters in and out, when. Numbers
// only (no titles, ids or text): the status file shows them publicly, so a
// slow chat can be split into server time and the time Claude spent writing.
const TIMINGS = process.env.JD_CONNECTOR_DATA ? path.join(process.env.JD_CONNECTOR_DATA, 'timings.json') : null;
const calls = [];
try { calls.push(...JSON.parse(fs.readFileSync(TIMINGS, 'utf8')).slice(-40)); } catch (e) { /* none yet */ }
let saving = null;
const timed = (name, handler) => async (args, extra) => {
    const start = Date.now();
    const out = await handler(args, extra);
    if (TIMINGS) {
        const size = (out && out.content || []).reduce((s, c) => s + (c.text ? c.text.length : c.data ? c.data.length : 0), 0);
        calls.push({
            at: new Date(start).toISOString().slice(0, 19) + 'Z', tool: name, secs: Math.round((Date.now() - start) / 100) / 10,
            in_chars: JSON.stringify(args || {}).length, out_chars: size, ok: !(out && out.isError),
            ...(name === 'create_document' && args && /^[a-z]+$/.test(args.type || '') ? { type: args.type } : {}),
        });
        if (calls.length > 40) { calls.splice(0, calls.length - 40); }
        clearTimeout(saving);
        saving = setTimeout(() => fs.writeFile(TIMINGS, JSON.stringify(calls), () => {}), 500);
    }
    return out;
};

const createServer = (getDrive, renderOpts = {}) => {
    const server = new McpServer({ name: 'jezodrive', version: VERSION }, { instructions: INSTRUCTIONS });
    const register = server.registerTool.bind(server);
    server.registerTool = (name, config, handler) => register(name, config, timed(name, handler));

    server.registerTool('list_documents', {
        title: 'List documents',
        description: 'List the documents in the Claude folder, newest first. query filters by title or folder; with search_text it also searches inside the 40 newest supported documents.',
        inputSchema: {
            query: z.string().optional().describe('Case-insensitive text to look for'),
            search_text: z.boolean().optional().describe('Also search inside documents (slower)'),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ query, search_text: searchText }) => {
        const drive = getDrive();
        const all = await drive.list();
        const q = String(query || '').toLowerCase().trim();
        const line = (d, extra) => `${d.id} | ${LABEL[d.app] || d.app} | ${d.title}${d.path ? ` | ${d.path}` : ''} | ${day(d.atime)}${extra || ''}`;
        if (!q) {
            return all.length ? `id | type | title | folder | last change\n${all.map((d) => line(d)).join('\n')}` : 'The Claude folder is empty.';
        }
        const out = [];
        const byTitle = all.filter((d) => `${d.title} ${d.path}`.toLowerCase().includes(q));
        byTitle.forEach((d) => out.push(line(d)));
        if (searchText) {
            const rest = all.filter((d) => !byTitle.includes(d) && (F.SUPPORTED_APPS.includes(d.app) || d.app === 'file')).slice(0, SEARCH_LIMIT);
            for (const d of rest) {
                try {
                    const r = await drive.read(d.id);
                    if (!r.text) { continue; }
                    const hits = r.text.split('\n').filter((l) => l.toLowerCase().includes(q)).slice(0, 3);
                    if (hits.length) { out.push(line(d, `\n    ${hits.map((h) => h.trim().slice(0, 160)).join('\n    ')}`)); }
                } catch (e) { /* skip unreadable documents */ }
            }
        }
        return out.length ? out.join('\n') : `Nothing matches "${query}".${searchText ? '' : ' Try search_text: true to search inside documents.'}`;
    }));

    server.registerTool('read_document', {
        title: 'Read a document',
        description: 'Read a document as text: slides, Markdown, rich text, kanban and Word as Markdown, code as code, Excel as one table per sheet (formulas as "=F → value"), PowerPoint as "## Slide n" sections, diagrams as an outline (mind maps) or a Mermaid flowchart. Uploaded PDF and Office files as text (read-only), images as pictures. Long text comes in parts; pass offset to continue.',
        inputSchema: {
            document: docRef,
            offset: z.number().int().min(0).optional().describe('Character offset to continue a long document'),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ document, offset = 0 }) => {
        const d = await getDrive().read(document);
        if (d.image) {
            return { content: [{ type: 'text', text: header(d) }, { type: 'image', data: d.image, mimeType: d.mime }] };
        }
        const text = d.text || '';
        if (offset >= text.length && offset > 0) { throw new Error(`offset ${offset} is past the end (${text.length} characters).`); }
        const part = text.slice(offset, offset + PAGE);
        const end = offset + part.length;
        const more = end < text.length
            ? `\n---\n[Characters ${offset}-${end} of ${text.length}. Call read_document with offset ${end} for more.]`
            : '';
        return `${header(d)}\n---\n${part}${more}`;
    }));

    server.registerTool('edit_document', {
        title: 'Edit a document',
        description: 'Replace text in a document. Each old_text must appear exactly once in the text read_document returns; edits apply in order to the latest version, so changes others make at the same time are kept. Word: old_text is part of one paragraph (formatting kept) or whole lines (replaced by new_text as Markdown). Excel: cell plus new_text (a value, =formula, or a table filled from that cell), or old_text from one cell. PowerPoint: old_text from one line, or slide plus new_text (that slide in the read format; empty deletes it; one past the last adds one). Diagram: old_text from one label (the layout stays).',
        inputSchema: {
            document: docRef,
            edits: z.array(z.object({
                old_text: z.string().min(1).optional().describe('Exact text to replace, unique in the document'),
                new_text: z.string().describe('Replacement text (empty deletes)'),
                cell: z.string().optional().describe('Excel only: cell such as B3 or Sheet2!B3'),
                slide: z.number().int().min(1).optional().describe('PowerPoint only: slide number to replace'),
            })).min(1).max(30),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, run(async ({ document, edits }) => {
        edits.forEach((e, i) => {
            if (!e.old_text && !e.cell && !e.slide) { throw new Error(`Edit ${i + 1}: give old_text (or cell for Excel, slide for PowerPoint).`); }
        });
        const d = await getDrive().edit(document, edits);
        return `Saved ${edits.length} edit${edits.length > 1 ? 's' : ''} to "${d.title || d.id || 'the document'}".`;
    }));

    server.registerTool('write_document', {
        title: 'Rewrite a document',
        description: 'Replace the whole text of a document (same format read_document returns). Prefer edit_document for small changes. Title and settings are kept.',
        inputSchema: { document: docRef, text: z.string().describe('The complete new text') },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    }, run(async ({ document, text }) => {
        const d = await getDrive().write(document, text);
        return `Saved "${d.title || d.id || 'the document'}".`;
    }));

    server.registerTool('create_document', {
        title: 'Create a document',
        description: 'Create a document in the Claude folder and return its links. Types: slides (Markdown deck, read slides_guide first), markdown, code, richtext (written as Markdown), kanban (## Board, then "- Card" lines; indented lines are the card text; "  tags: a, b"), word (Markdown), excel ("## Sheet name" then a Markdown table starting at A1; =formulas allowed), powerpoint ("## Slide" sections with "# Title", "- bullet" lines, tables and "Notes: ..."), diagram (mind map: "# Centre" then "- Branch" lines, indented for sub-branches; flowchart: Mermaid "flowchart TD" or "LR" with A[Box] --> B{Question?} -->|yes| C; JezoDrive lays it out with colours, so do not write XML or coordinates).',
        inputSchema: {
            type: z.enum(CREATE_TYPES),
            title: z.string().min(1).max(200),
            text: z.string().describe('Content, in the format described for the type'),
            folder: z.string().optional().describe('Sub-folder path such as "Biology/Week 3"; created if missing'),
            language: z.string().optional().describe('For code: CodeMirror mode, e.g. python, javascript, htmlmixed, css, shell'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, run(async (args) => {
        const d = await getDrive().create(args);
        return `Created ${header(Object.assign({}, d, { language: args.language }))}`;
    }));

    server.registerTool('check_slides', {
        title: 'Check a slide deck',
        description: 'Check a slide deck: guide rules (length, headings, themes, layouts, embeds), then render it in the real slide app and report how far auto-fit shrank each slide, overflowing slides and embed errors. With pictures: true it also returns pictures of the slides (up to 12; choose with slides). Run it after writing slides.',
        inputSchema: {
            document: docRef,
            pictures: z.boolean().optional().describe('Also return slide pictures (costs tokens)'),
            slides: z.array(z.number().int().min(1)).max(12).optional().describe('Slide numbers to picture, e.g. [1, 4]; default all (max 12)'),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ document, pictures, slides }) => {
        const d = await getDrive().read(document);
        if (d.type !== 'slides') { throw new Error(`This is a ${d.type} document, not slides.`); }
        const r = checkDeck(d.text);
        const n = `${r.slides} slide${r.slides === 1 ? '' : 's'}`;
        const lines = [r.problems.length
            ? `${n}. Guide check, ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''}:\n${r.problems.join('\n')}`
            : `${n}. Guide check: no problems.`];
        const content = [];
        if (renderOpts.enabled === false) {
            lines.push('Rendering is switched off on this server.');
        } else {
            try {
                const out = await Render.renderDeck(d.links.view, Object.assign({}, renderOpts, { which: slides, images: Boolean(pictures) }));
                const shrunk = out.slides.filter((s) => s.fit < 100 || s.overflow);
                const head = `Rendered${out.theme && out.theme !== 'default' ? ` (theme ${out.theme})` : ''}:`;
                lines.push(shrunk.length ? head : `${head} every slide fits at full size.`);
                shrunk.forEach((s) => lines.push(s.overflow
                    ? `Slide ${s.n}: DOES NOT FIT even at half size. Split it.`
                    : `Slide ${s.n}: text shrunk to ${s.fit}%${s.fit < 75 ? ' (hard to read: shorten or split)' : ''}.`));
                out.slides.filter((s) => s.embeds && s.embedsDone < s.embeds)
                    .forEach((s) => lines.push(`Slide ${s.n}: ${s.embeds - s.embedsDone} embed(s) did not finish loading (a library that failed to load, or an error).`));
                if (out.errors.length) { lines.push(`Script errors: ${out.errors.slice(0, 5).join(' | ')}`); }
                out.slides.filter((s) => s.image).forEach((s) => {
                    content.push({ type: 'text', text: `Slide ${s.n}${s.layout && s.layout !== 'default' ? ` (layout ${s.layout})` : ''}:` });
                    content.push({ type: 'image', data: s.image, mimeType: 'image/jpeg' });
                });
            } catch (e) {
                lines.push(`Rendering failed: ${e.message}`);
            }
        }
        return { content: [{ type: 'text', text: lines.join('\n') }].concat(content) };
    }));

    server.registerTool('slides_guide', {
        title: 'Slide format guide',
        description: 'How JezoDrive slides work: separators, auto-fit, themes, layouts, columns, interactive embeds and print. Read before writing slides.',
        inputSchema: {},
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async () => fs.readFileSync(GUIDE, 'utf8')));

    return server;
};

module.exports = { createServer, INSTRUCTIONS };
