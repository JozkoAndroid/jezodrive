// SPDX-License-Identifier: AGPL-3.0-or-later
// The text formats Claude uses for Office documents, turned into plain data
// the engine (ops.js) builds from:
// - Word: Markdown, one paragraph per line.
// - Excel: "## Sheet name" then a Markdown table.
// - PowerPoint: "## Slide n", then "# Title", body lines, "Notes: ...".
'use strict';

// ---------- inline text: **bold**, *italic*, ~~strike~~, `code`, [link](url)

const opens = (rest, mk) => {
    if (!rest || /^\s/.test(rest)) { return false; }
    for (let k = rest.indexOf(mk); k !== -1; k = rest.indexOf(mk, k + 1)) {
        if (k > 0 && !/\s/.test(rest[k - 1]) && !(mk === '*' && rest[k + 1] === '*')) { return true; }
        if (k === 0 && mk !== '*') { return false; }
    }
    return false;
};

const inline = (src, base) => {
    const st = Object.assign({ b: false, i: false, s: false }, base || {});
    const out = [];
    let buf = '';
    const push = (extra) => {
        if (buf) { out.push(Object.assign({ text: buf, b: st.b, i: st.i, s: st.s }, extra)); }
        buf = '';
    };
    const s = String(src || '');
    for (let k = 0; k < s.length;) {
        const rest = s.slice(k);
        let m;
        if (rest[0] === '\\' && /^\\[\\`*_~[\]|#<>-]/.test(rest)) { buf += rest[1]; k += 2; continue; }
        if (/^<br\s*\/?>/i.test(rest)) { buf += '\n'; k += /^<br\s*\/?>/i.exec(rest)[0].length; continue; }
        if (rest[0] === '`' && (m = /^`([^`]+)`/.exec(rest))) {
            push(); out.push({ text: m[1], b: st.b, i: st.i, s: st.s, code: true }); k += m[0].length; continue;
        }
        if (rest[0] === '[' && (m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest))) {
            push();
            inline(m[1], st).forEach((r) => out.push(Object.assign(r, { link: m[2] })));
            k += m[0].length; continue;
        }
        if (rest.startsWith('**') && (st.b || opens(rest.slice(2), '**'))) { push(); st.b = !st.b; k += 2; continue; }
        if (rest.startsWith('~~') && (st.s || opens(rest.slice(2), '~~'))) { push(); st.s = !st.s; k += 2; continue; }
        if (rest[0] === '*' && (st.i || opens(rest.slice(1), '*'))) { push(); st.i = !st.i; k += 1; continue; }
        buf += rest[0];
        k += 1;
    }
    push();
    return out;
};

const plainOf = (runs) => runs.map((r) => r.text).join('');
const styled = (runs) => runs.some((r) => r.b || r.i || r.s || r.code || r.link);

// ---------- tables

const splitRow = (line) => {
    const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    const cells = [];
    let cur = '';
    for (let k = 0; k < t.length; k++) {
        if (t[k] === '\\' && t[k + 1] === '|') { cur += '\\|'; k++; continue; }
        if (t[k] === '|') { cells.push(cur.trim()); cur = ''; continue; }
        cur += t[k];
    }
    cells.push(cur.trim());
    return cells;
};
const isRule = (cells) => cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
const tableRows = (lines) => lines.map(splitRow).filter((cells) => !isRule(cells));

// ---------- Word: Markdown blocks

const LIST = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const lineBlock = (line) => {
    const src = line.replace(/\s+$/, '');
    let m;
    if ((m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line))) { return { t: 'h', level: m[1].length, runs: inline(m[2]), src }; }
    if ((m = LIST.exec(line))) {
        const level = Math.min(8, Math.floor(m[1].replace(/\t/g, '    ').length / 2));
        return { t: 'li', ordered: /\d/.test(m[2]), level, runs: inline(m[3]), src };
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { return { t: 'hr' }; }
    if ((m = /^\s*>\s?(.*)$/.exec(line))) { return { t: 'p', quote: true, runs: inline(m[1]), src }; }
    return { t: 'p', runs: inline(line.trim()), src: src.trim() };
};

const blocks = (md) => {
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\s*```/.test(line)) {
            const code = [];
            for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) { code.push(lines[i]); }
            out.push({ t: 'code', lines: code });
            continue;
        }
        if (!line.trim()) { continue; }
        if (/^\s*\|/.test(line)) {
            const tl = [];
            for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) { tl.push(lines[i]); }
            i--;
            const rows = tableRows(tl).map((cells) => cells.map((c) => c.split(/<br\s*\/?>/i).map((p) => inline(p))));
            if (rows.length) { out.push({ t: 'table', rows }); }
            continue;
        }
        out.push(lineBlock(line));
    }
    return out;
};

// A line of read_document output (or of Claude's old_text) as plain text.
const plainLine = (line) => {
    const b = lineBlock(line);
    return b.runs ? plainOf(b.runs) : '';
};
const plainInline = (text) => plainOf(inline(text));

// ---------- Excel

const COL = /^[A-Z]{1,3}$/;
const colNum = (s) => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colName = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; } return s; };

const cellValue = (raw) => {
    let v = String(raw).replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n');
    if (/^=/.test(v)) { v = v.replace(/\s+→\s+[\s\S]*$/, ''); }
    return v;
};

// "## Name" sections with a table each. Tables in the read_document layout
// (a header row of column letters, then row numbers in the first column) go
// to those cells; other tables start at A1.
const sheets = (md) => {
    const out = [];
    let cur = null;
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const h = /^##\s+(.+?)\s*$/.exec(line);
        if (h) {
            cur = { name: h[1].replace(/\s+\([A-Z]+\d+(:[A-Z]+\d+)?\)$/, '').replace(/\s+\(empty\)$/, '').trim(), cells: [] };
            out.push(cur);
            continue;
        }
        if (!/^\s*\|/.test(line)) { continue; }
        const tl = [];
        for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) { tl.push(lines[i]); }
        i--;
        if (!cur) { cur = { name: null, cells: [] }; out.push(cur); }
        const rows = tableRows(tl);
        if (!rows.length) { continue; }
        const head = rows[0];
        const coords = head.length > 1 && head[0] === '' && head.slice(1).every((c) => COL.test(c)) &&
            rows.slice(1).every((r) => /^\d+(-\d+)?$/.test(r[0]));
        if (coords) {
            const cols = head.slice(1).map(colNum);
            rows.slice(1).forEach((r) => {
                // "81-139": rows that read the same, written once
                const [from, to] = r[0].split('-').map(Number);
                for (let row = from; row <= (to || from) && row - from < 100000; row++) {
                    r.slice(1).forEach((v, k) => { if (cols[k]) { cur.cells.push({ row, col: cols[k], value: cellValue(v) }); } });
                }
            });
        } else {
            rows.forEach((r, ri) => r.forEach((v, ci) => cur.cells.push({ row: ri + 1, col: ci + 1, value: cellValue(v) })));
        }
    }
    return out;
};

// "Sheet 2!B3", "'My sheet'!B3" or "B3"
const cellRef = (ref) => {
    const m = /^(?:(?:'([^']+)'|([^!]+))!)?\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(String(ref || '').trim());
    if (!m) { throw new Error(`"${ref}" is not a cell address. Use for example B3 or Sheet2!B3.`); }
    return { sheet: m[1] || (m[2] && m[2].trim()) || null, col: colNum(m[3].toUpperCase()), row: Number(m[4]) };
};

// Rows of values for a cell edit: a Markdown table, tab-separated lines, or one value.
const grid = (text) => {
    const t = String(text === undefined || text === null ? '' : text).replace(/\r\n?/g, '\n');
    const lines = t.split('\n').filter((l) => l.trim());
    if (lines.length && lines.every((l) => /^\s*\|/.test(l))) { return tableRows(lines).map((r) => r.map(cellValue)); }
    // "Rent | 800 | 750": a row without the outer bars
    if (lines.length && lines.every((l) => /[^\\] \| /.test(l))) { return tableRows(lines.map((l) => `| ${l} |`)).map((r) => r.map(cellValue)); }
    if (lines.length > 1 || /\t/.test(t)) { return lines.map((l) => l.split('\t').map(cellValue)); }
    return [[cellValue(t)]];
};

// ---------- PowerPoint

const slideOf = (lines, headText) => {
    const slide = { title: '', body: [], notes: '' };
    let notes = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let m;
        if (notes !== null) { notes.push(line); continue; }
        if ((m = /^\s*notes?:\s*(.*)$/i.exec(line))) { notes = [m[1]]; continue; }
        if (!line.trim()) { continue; }
        if (!slide.title && (m = /^#\s+(.*)$/.exec(line))) { slide.title = m[1].trim(); continue; }
        if (/^\s*\|/.test(line)) {
            const tl = [];
            for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) { tl.push(lines[i]); }
            i--;
            slide.body.push({ table: tableRows(tl).map((r) => r.map((c) => plainInline(c.replace(/<br\s*\/?>/gi, '\n')))) });
            continue;
        }
        if ((m = LIST.exec(line))) {
            slide.body.push({ level: Math.min(8, Math.floor(m[1].replace(/\t/g, '    ').length / 2)), bullet: true, runs: inline(m[3]) });
            continue;
        }
        slide.body.push({ level: 0, bullet: false, runs: inline(line.replace(/^#{1,6}\s+/, '').trim()) });
    }
    if (!slide.title && headText && !/^slide\s*\d*$/i.test(headText)) { slide.title = headText; }
    slide.notes = notes ? notes.join('\n').trim() : '';
    return slide;
};

const slides = (md) => {
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let cur = null;
    lines.forEach((line) => {
        const h = /^##\s+(.*?)\s*$/.exec(line);
        if (h || /^\s*---\s*$/.test(line)) {
            cur = { head: h ? h[1] : '', lines: [] };
            out.push(cur);
            return;
        }
        if (!cur) {
            if (!line.trim()) { return; }
            cur = { head: '', lines: [] };
            out.push(cur);
        }
        cur.lines.push(line);
    });
    return out.map((s) => slideOf(s.lines, s.head)).filter((s) => s.title || s.body.length || s.notes);
};

module.exports = { inline, blocks, tableRows, plainLine, plainInline, plainOf, styled, sheets, cellRef, grid, slides, colName, colNum };
