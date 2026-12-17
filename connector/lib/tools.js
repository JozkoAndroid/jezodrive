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

const VERSION = require('../package.json').version || '1.0.0';
const GUIDE = path.join(ROOT, 'docs', 'slides-format.md');
const SEARCH_LIMIT = 40;

const INSTRUCTIONS = `JezoDrive is the owner's document drive (a CryptPad server). You work in their "Claude" folder and can also open any document link from this server that the owner gives you.
- Find documents with list_documents. Read one before you change it.
- For small changes use edit_document (cheaper than rewriting with write_document).
- Before you write or restyle slides, call slides_guide once in the conversation.
- Rich text and kanban boards are shown as Markdown. Rich text formatting that Markdown cannot express (colours, alignment) is lost when you rewrite a document.
- When you create a document, give the owner its edit link. Share the view link only if they ask for one.`;

const LABEL = { slide: 'slides', code: 'markdown/code', pad: 'richtext', kanban: 'kanban', file: 'file' };
const day = (t) => (t ? new Date(t).toISOString().slice(0, 10) : '');

const ok = (text) => ({ content: [{ type: 'text', text }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: (e && e.message) || String(e) }] });
const run = (fn) => async (args) => {
    try { return ok(await fn(args || {})); } catch (e) { return fail(e); }
};

const docRef = z.string().min(1).describe('Document id from list_documents, or a full document link from this server');

const header = (d) => {
    const lines = [`${d.title || 'Untitled'} (${d.type}${d.language && d.type === 'code' ? `, ${d.language}` : ''}${d.id ? `, id ${d.id}` : ''}${d.path ? `, folder ${d.path}` : ''})`];
    if (d.links.edit) { lines.push(`Edit link: ${d.links.edit}`); }
    if (d.links.view) { lines.push(`View link: ${d.links.view}`); }
    return lines.join('\n');
};

const createServer = (getDrive) => {
    const server = new McpServer({ name: 'jezodrive', version: VERSION }, { instructions: INSTRUCTIONS });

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
            const rest = all.filter((d) => !byTitle.includes(d) && F.SUPPORTED_APPS.includes(d.app)).slice(0, SEARCH_LIMIT);
            for (const d of rest) {
                try {
                    const r = await drive.read(d.id);
                    const hits = r.text.split('\n').filter((l) => l.toLowerCase().includes(q)).slice(0, 3);
                    if (hits.length) { out.push(line(d, `\n    ${hits.map((h) => h.trim().slice(0, 160)).join('\n    ')}`)); }
                } catch (e) { /* skip unreadable documents */ }
            }
        }
        return out.length ? out.join('\n') : `Nothing matches "${query}".${searchText ? '' : ' Try search_text: true to search inside documents.'}`;
    }));

    server.registerTool('read_document', {
        title: 'Read a document',
        description: 'Read a document as text: slides and Markdown as Markdown, code as code, rich text and kanban boards as Markdown. Also returns its edit and view links.',
        inputSchema: { document: docRef },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ document }) => {
        const d = await getDrive().read(document);
        return `${header(d)}\n---\n${d.text}`;
    }));

    server.registerTool('edit_document', {
        title: 'Edit a document',
        description: 'Replace text in a document. Each old_text must appear exactly once in the text read_document returns; edits apply in order to the latest version, so changes others make at the same time are kept.',
        inputSchema: {
            document: docRef,
            edits: z.array(z.object({
                old_text: z.string().min(1).describe('Exact text to replace, unique in the document'),
                new_text: z.string().describe('Replacement text (empty deletes)'),
            })).min(1).max(30),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, run(async ({ document, edits }) => {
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
        description: 'Create a document in the Claude folder and return its links. Types: slides (Markdown deck, read slides_guide first), markdown, code, richtext (written as Markdown), kanban (## Board, then "- Card" lines; indented lines are the card text; "  tags: a, b").',
        inputSchema: {
            type: z.enum(F.TYPES),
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
        description: 'Check a slide deck against the slide guide: too many words or bullets, missing headings, unknown themes or layouts, broken code blocks, embed sizes. Run it after writing slides.',
        inputSchema: { document: docRef },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, run(async ({ document }) => {
        const d = await getDrive().read(document);
        if (d.type !== 'slides') { throw new Error(`This is a ${d.type} document, not slides.`); }
        const r = checkDeck(d.text);
        const n = `${r.slides} slide${r.slides === 1 ? '' : 's'}`;
        return r.problems.length
            ? `${n}, ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''}:\n${r.problems.join('\n')}`
            : `${n}, no problems found.`;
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
