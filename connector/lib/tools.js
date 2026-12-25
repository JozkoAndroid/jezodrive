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
const Diagram = require('./diagram');
const Office = require('./office');

const VERSION = require('../package.json').version || '1.0.0';
const GUIDE = path.join(ROOT, 'docs', 'slides-format.md');
const GUIDE_NAME = /^\s*slides?[\s_-]*(format[\s_-]*)?guide\s*$/i;
const LOOK_GUIDE = path.join(ROOT, 'docs', 'connector-formatting.md');
const LOOK_GUIDE_NAME = /^\s*(format(ting)?|style|edit)[\s_-]*guide\s*$/i;
const SEARCH_LIMIT = 40;

const INSTRUCTIONS = `JezoDrive is the owner's document drive. You work in their "Claude" folder and its sub-folders, plus any JezoDrive link the owner gives you.
- Open or change only documents the owner names or links. Create a document only when the owner asks for one in JezoDrive.
- Name a document by id, link or title (part of the title is enough when it fits one document). Use list_documents only to browse or search.
- Read a document before changing it, unless you created or read it earlier in this conversation. Change it with edit_document: edits for changes, text only to replace everything.
- edit_document changes everything, not only words: colours, fonts, sizes, alignment, borders, page setup, themes, tables, charts, shapes, rows, columns, slides. Each edit is a place (old_text, cell, slide or target) plus new_text, style (normal CSS) and/or action. Make documents look good without being asked for each detail, in the same call: create_document takes edits too. All targets and actions: read_document "format guide".
- Every type is read and written as plain text in the same format:
  slides, markdown, richtext, word: Markdown (slides: a line with only --- starts a new slide).
  excel: "## Sheet" then a Markdown table (row numbers first, column letters on top; =formulas; =↑ copies the formula above; a row label 5-9 covers rows that read the same). Change cells with cell + new_text.
  powerpoint: "## Slide n", "# Title", "- bullet", "Notes: ...". kanban: "## Board", "- Card", indented card text.
  diagram: a mind map as "# Centre" with indented "- Branch" lines, or a Mermaid flowchart. JezoDrive draws it; never write XML or coordinates.
- To match or change an existing look, read_document with formatting: true shows colours, fonts, sizes and shape numbers.
- Saves are instant for everyone who has the document open. The reply confirms the save, so do not read the document again to check it. For slides and diagrams the reply also lists layout problems: fix those.
- If a save reports that it may have been saved, read the document before trying again; never create the same document twice.
- Uploaded files (PDF, Office, images) can be read, not changed.
- When you create a document, give the owner its edit link.`;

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

const docRef = z.string().min(1).describe('Document id, title (or a unique part of it) or link from this server');

// One change: a place, and what happens there
const EDIT = z.object({
    old_text: z.string().min(1).optional().describe('Exact words from the document'),
    cell: z.string().optional().describe('Excel: B3, A1:D1, B:B, 3:3 or Sheet2!A1'),
    slide: z.number().int().min(1).optional().describe('Slides and PowerPoint: slide number'),
    target: z.string().optional().describe('A part instead of words, e.g. headings, "table 1 header", page, theme'),
    new_text: z.string().optional().describe('Replacement text (empty deletes)'),
    style: z.string().optional().describe('CSS, e.g. "color:#c00; font-weight:bold"'),
    action: z.string().optional().describe('e.g. merge, "add row", "sort desc by B", "page break"'),
});
const checkEdits = (edits) => edits.forEach((e, i) => {
    if (e.style !== undefined && !e.style.trim()) { delete e.style; }
    if (!e.old_text && !e.cell && !e.slide && !e.target && !e.action) { throw new Error(`Edit ${i + 1}: say where: old_text, cell (Excel), slide or target.`); }
    if (e.new_text === undefined && !e.style && !e.action) { throw new Error(`Edit ${i + 1}: say what changes: new_text, style or action.`); }
});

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
        description: 'Read a document as text: slides, Markdown, rich text, kanban and Word as Markdown, code as code, Excel as one table per sheet (formulas as "=F → value"), PowerPoint as "## Slide n" sections, diagrams as an outline (mind maps) or a Mermaid flowchart. Uploaded PDF and Office files as text (read-only), images as pictures. Long text comes in parts; pass offset to continue. document "slides guide" returns the full slide format guide (themes, layouts, interactive embeds), "format guide" everything edit_document can style and do.',
        inputSchema: {
            document: docRef,
            offset: z.number().int().min(0).optional().describe('Character offset to continue a long document'),
            formatting: z.boolean().optional().describe('Also list how it looks: fonts, colours, sizes, column widths, shapes with their numbers and places'),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ document, offset = 0, formatting }) => {
        const d = GUIDE_NAME.test(document)
            ? { title: 'Slide format guide', type: 'guide', text: fs.readFileSync(GUIDE, 'utf8'), links: {} }
            : LOOK_GUIDE_NAME.test(document)
                ? { title: 'Format guide', type: 'guide', text: fs.readFileSync(LOOK_GUIDE, 'utf8'), links: {} }
                : await getDrive().read(document, { looks: Boolean(formatting) && !offset });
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
        return `${header(d)}\n---\n${part}${more}${d.looks ? `\n---\nFormatting:\n${d.looks.slice(0, PAGE)}` : ''}`;
    }));

    // After a change to slides: the guide check (text only, instant), so
    // Claude needs no separate check call.
    const slideNote = (text) => {
        const r = checkDeck(text || '');
        return r.problems.length
            ? `\nSlide check, ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''}:\n${r.problems.join('\n')}`
            : `\nSlide check: ${r.slides} slide${r.slides === 1 ? '' : 's'}, no problems.`;
    };
    // Diagrams: the same idea (text overflowing its box, overlaps, broken lines).
    const diagramNote = (r) => (r.problems.length
        ? `\nDiagram check, ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''}:\n${r.problems.join('\n')}`
        : `\nDiagram check: ${r.boxes} box${r.boxes === 1 ? '' : 'es'}, ${r.lines} line${r.lines === 1 ? '' : 's'}, no problems.`);
    const checkDiagramPictures = async (dg) => {
        const lines = [`"${dg.title}": ${diagramNote(dg.check).trim()}`];
        const content = [];
        if (renderOpts.diagrams === false) {
            lines.push('Pictures are switched off on this server.');
        } else {
            try {
                if (renderOpts.small) { Office.release(); } // its memory is needed for the picture
                const out = await Render.renderDiagram(dg.xml, dg.pages, renderOpts);
                if (out.errors.length) { lines.push(`Drawing errors: ${out.errors.slice(0, 3).join(' | ')}`); }
                if (dg.pages > out.images.length) { lines.push(`Showing the first ${out.images.length} of ${dg.pages} pages.`); }
                out.images.forEach((img, i) => {
                    if (out.images.length > 1) { content.push({ type: 'text', text: `Page ${i + 1}:` }); }
                    content.push({ type: 'image', data: img, mimeType: 'image/jpeg' });
                });
            } catch (e) {
                lines.push(`Drawing failed: ${e.message}`);
            }
        }
        return { content: [{ type: 'text', text: lines.join('\n') }].concat(content) };
    };
    const afterChange = async (d, text) => {
        try {
            if (d.app === 'slide') { return slideNote(text !== undefined ? text : F.toText('slide', d.obj)); }
            if (d.app === 'diagram') { return diagramNote(Diagram.checkDiagram(d.obj)); }
        } catch (e) { /* the save itself worked */ }
        return '';
    };

    server.registerTool('edit_document', {
        title: 'Change a document',
        description: `Change a document: words, look and layout. Give edits (applied in order in one save; changes others make at the same time are kept) or text (replaces everything, in the format read_document returns; title and settings stay).
Each edit says where, then what.
Where: old_text (exact words from read_document, inside one paragraph, cell or label), cell (Excel: B3, A1:D1, B:B, 3:3, Sheet2!A1), slide (number), or target: headings, "heading 2", title, paragraphs, lists, links, "table 1", "table 1 header", "table 1 row 2", "table 1 column 2", page, header, footer, theme, "shape 3", boxes, lines, "A -> B", cards.
What:
- new_text: replacement. old_text must then be unique. Word: whole lines become Markdown. Excel: a value, =formula, or a table filled from that cell. PowerPoint: slide plus new_text writes that slide (empty deletes it, one past the last adds one).
- style: CSS such as "color:#1F4E79; font-weight:bold; background:#FFF2CC; font-size:14pt; text-align:center; border:1px solid #999; width:6cm; number-format:0.00 €". Without new_text every match gets it. Word page: target "page", "size:A4 landscape; margin:2cm". Deck look: target "theme", "background:#0F1626; color:#fff; accent:#F5B942 #4F9DDE; font-family:Georgia".
- action: Excel merge, freeze, autofit, "sort desc by B", filter, "insert rows 2", "delete columns", "chart column A1:C5", "rename to X", "add sheet"; tables "add row", "delete column"; Word "page break", contents, "chart pie" (new_text: Markdown table); PowerPoint "add text", "add rounded rectangle", duplicate, "move to 3", delete; kanban "move to Done"; diagram add, connect, delete, "layout right".`,
        inputSchema: {
            document: docRef,
            edits: z.array(EDIT).min(1).max(60).optional().describe('Changes (preferred)'),
            text: z.string().optional().describe('Instead of edits: the complete new text'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, run(async ({ document, edits, text }) => {
        if ((edits ? 1 : 0) + (text !== undefined ? 1 : 0) !== 1) { throw new Error('Give either edits (for changes) or text (to replace the whole document).'); }
        if (text !== undefined) {
            const d = await getDrive().write(document, text);
            return `Saved "${d.title || d.id || 'the document'}".${await afterChange(d, text)}`;
        }
        checkEdits(edits);
        const d = await getDrive().edit(document, edits);
        return `Saved ${edits.length} edit${edits.length > 1 ? 's' : ''} to "${d.title || d.id || 'the document'}".${(d.notes || []).map((n) => `\nNote: ${n}.`).join('')}${await afterChange(d)}`;
    }));

    server.registerTool('create_document', {
        title: 'Create a document',
        description: 'Create a document in the Claude folder and return its links. Only when the owner asks for a new document in JezoDrive. Types: slides (Markdown deck: a line with only --- starts a slide, each slide starts with "# Heading", at most about 6 bullets or 60 words a slide; optional "<!-- theme: paper|midnight|chalk|bold -->" once, "<!-- layout: title|columns|image-left|image-right -->" in a slide, "<!-- column -->" between columns, mermaid code blocks; more in read_document "slides guide"), markdown, code, richtext (written as Markdown), kanban (## Board, then "- Card" lines; indented lines are the card text; "  tags: a, b"), word (Markdown), excel ("## Sheet name" then a Markdown table starting at A1; =formulas allowed), powerpoint ("## Slide" sections with "# Title", "- bullet" lines, tables and "Notes: ..."), diagram (mind map: "# Centre" then "- Branch" lines, indented for sub-branches; flowchart: Mermaid "flowchart TD" or "LR" with A[Box] --> B{Question?} -->|yes| C; JezoDrive lays it out with colours, so do not write XML or coordinates).',
        inputSchema: {
            type: z.enum(CREATE_TYPES),
            title: z.string().min(1).max(200),
            text: z.string().describe('Content, in the format described for the type'),
            folder: z.string().optional().describe('Sub-folder path such as "Biology/Week 3"; created if missing'),
            language: z.string().optional().describe('For code: CodeMirror mode, e.g. python, javascript, htmlmixed, css, shell'),
            edits: z.array(EDIT).max(60).optional().describe('Look and layout for the new document, as in edit_document: style, action, target. For example [{"target":"headings","style":"color:#1F4E79"}] or [{"cell":"A1:D1","style":"background:#1F4E79; color:white; font-weight:bold"},{"cell":"A2","action":"freeze"}]'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, run(async (args) => {
        if (args.edits) { checkEdits(args.edits); }
        const d = await getDrive().create(args);
        const note = args.type === 'slides' ? slideNote(d.obj ? F.toText('slide', d.obj) : args.text)
            : args.type === 'diagram' ? diagramNote(Diagram.checkDiagram(d.obj || Diagram.newDocument(args.title, args.text))) : '';
        return `Created ${header(Object.assign({}, d, { language: args.language }))}${(d.notes || []).map((n) => `\n${n}`).join('')}${note}`;
    }));

    server.registerTool('check_document', {
        title: 'Check slides or a diagram',
        description: 'Only when the owner asks how slides or a diagram look, or a deck has interactive embeds. Creating or changing slides and diagrams already runs the quick text check. Slides: renders the deck in the real slide app (10-30 s), reports slides that shrank or do not fit and embed errors; pictures: true adds slide pictures (up to 12, choose with slides). Diagram: a picture of each page (up to 6) drawn by draw.io itself, a few seconds.',
        inputSchema: {
            document: docRef,
            pictures: z.boolean().optional().describe('Slides: also return slide pictures (costs tokens). Diagrams always get pictures.'),
            slides: z.array(z.number().int().min(1)).max(12).optional().describe('Slide numbers to picture, e.g. [1, 4]; default all (max 12)'),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ document, pictures, slides }) => {
        const doc = await getDrive().resolve(document);
        if (doc.app === 'diagram') { return checkDiagramPictures(await getDrive().diagram(doc)); }
        if (doc.app !== 'slide') { throw new Error('Only slides and diagrams can be checked.'); }
        const d = await getDrive().read(doc);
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

    return server;
};

module.exports = { createServer, INSTRUCTIONS };
