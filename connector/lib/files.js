// SPDX-License-Identifier: AGPL-3.0-or-later
// Uploaded files (PDF, Office, OpenDocument, text, images): download the
// encrypted blob from CryptPad, decrypt it like www/file/file-crypto.js does,
// and turn it into text Claude can read (or an image Claude can look at).
'use strict';
const path = require('path');
const { ROOT, Hash } = require('./cryptpad');
const Nacl = require(path.join(ROOT, 'node_modules/tweetnacl'));
const { unzipSync, strFromU8 } = require('fflate');

const MAX_DOWNLOAD = 60 * 1024 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;
const CYPHER_CHUNK = 131088; // 128 KiB plaintext + 16 bytes MAC

// ---------- download and decrypt ----------

const increment = (n) => {
    for (let l = n.length - 1; l >= 0; l--) {
        if (n[l] !== 255) { n[l] += 1; return; }
        n[l] = 0;
    }
    throw new Error('E_NONCE_TOO_LARGE');
};

const decryptBlob = (u8, key) => {
    const nonce = new Uint8Array(24);
    const metaLength = (u8[0] << 8) | u8[1];
    const meta = Nacl.secretbox.open(u8.subarray(2, 2 + metaLength), nonce, key);
    increment(nonce);
    if (!meta) { throw new Error('This file cannot be decrypted (wrong key?).'); }
    const metadata = JSON.parse(Buffer.from(meta).toString('utf8'));
    const parts = [];
    for (let start = 2 + metaLength; start < u8.length; start += CYPHER_CHUNK) {
        const plain = Nacl.secretbox.open(u8.subarray(start, start + CYPHER_CHUNK), nonce, key);
        increment(nonce);
        if (!plain) { throw new Error('This file is damaged (a part failed to decrypt).'); }
        parts.push(Buffer.from(plain));
    }
    return { metadata, content: Buffer.concat(parts) };
};

const download = async (httpUrl, hash) => {
    const secret = Hash.getSecrets('file', hash);
    if (!secret || !secret.channel || !secret.keys || !secret.keys.cryptKey) { throw new Error('This is not a valid file link.'); }
    const url = `${httpUrl}${Hash.getBlobPathFromHex(secret.channel)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (res.status === 404) { throw new Error('This file does not exist any more.'); }
    if (!res.ok) { throw new Error(`JezoDrive refused the file download (HTTP ${res.status}).`); }
    const size = Number(res.headers.get('content-length') || 0);
    if (size > MAX_DOWNLOAD) { throw new Error(`This file is too big to read here (${Math.round(size / 1048576)} MB, limit 60 MB).`); }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > MAX_DOWNLOAD) { throw new Error('This file is too big to read here (limit 60 MB).'); }
    return decryptBlob(buf, secret.keys.cryptKey);
};

// ---------- text extraction ----------

const xmlText = (s) => s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

// DrawingML paragraphs (<a:p>), text runs (<a:t>), line breaks (<a:br/>).
const drawingParagraphs = (xml) => (xml.match(/<a:p[ >][\s\S]*?<\/a:p>/g) || [])
    .map((p) => xmlText(p.replace(/<a:br\/>/g, '\n').replace(/<a:t>/g, '').replace(/<\/a:t>/g, '')))
    .map((t) => t.trim()).filter(Boolean);

const zipFiles = (buf) => {
    try { return unzipSync(new Uint8Array(buf)); } catch (e) { throw new Error('This file is damaged or not really an Office file.'); }
};
const read = (zip, name) => (zip[name] ? strFromU8(zip[name]) : '');
const byNumber = (re) => (a, b) => Number(re.exec(a)[1]) - Number(re.exec(b)[1]);

const relTargets = (relsXml) => {
    const out = {};
    (relsXml.match(/<Relationship\b[^>]*>/g) || []).forEach((r) => {
        const id = /Id="([^"]+)"/.exec(r);
        const target = /Target="([^"]+)"/.exec(r);
        if (id && target) { out[id[1]] = target[1]; }
    });
    return out;
};

const pptx = (buf) => {
    const zip = zipFiles(buf);
    const re = /slide(\d+)\.xml$/;
    const slides = Object.keys(zip).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(byNumber(re));
    // Slide order comes from presentation.xml when it is there.
    const pres = read(zip, 'ppt/presentation.xml');
    const presRels = relTargets(read(zip, 'ppt/_rels/presentation.xml.rels'));
    const ordered = (pres.match(/<p:sldId\b[^>]*>/g) || [])
        .map((t) => /r:id="([^"]+)"/.exec(t)).filter(Boolean)
        .map((m) => `ppt/${presRels[m[1]] || ''}`.replace(/\/\.\//g, '/'))
        .filter((n) => zip[n]);
    const list = ordered.length ? ordered : slides;
    return list.map((name, i) => {
        const text = drawingParagraphs(read(zip, name));
        const rels = relTargets(read(zip, name.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels')));
        const notesRef = Object.values(rels).find((t) => /notesSlide\d+\.xml$/.test(t));
        const notes = notesRef ? drawingParagraphs(read(zip, path.posix.normalize(`ppt/slides/${notesRef}`)))
            .filter((t) => !/^\d+$/.test(t)) : [];
        return `## Slide ${i + 1}\n${text.join('\n')}${notes.length ? `\n\nNotes: ${notes.join('\n')}` : ''}`;
    }).join('\n\n');
};

const colIndex = (ref) => {
    const letters = /^[A-Z]+/.exec(ref);
    if (!letters) { return -1; }
    return letters[0].split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
};

const xlsx = (buf) => {
    const zip = zipFiles(buf);
    const shared = (read(zip, 'xl/sharedStrings.xml').match(/<si>[\s\S]*?<\/si>/g) || [])
        .map((si) => xmlText((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).join('')));
    const rels = relTargets(read(zip, 'xl/_rels/workbook.xml.rels'));
    const sheets = (read(zip, 'xl/workbook.xml').match(/<sheet\b[^>]*>/g) || []).map((s) => ({
        name: xmlText((/name="([^"]*)"/.exec(s) || [])[1] || 'Sheet'),
        file: `xl/${(rels[(/r:id="([^"]+)"/.exec(s) || [])[1]] || '').replace(/^\/?xl\//, '')}`,
    }));
    return sheets.map((sh) => {
        const xml = read(zip, sh.file);
        const rows = (xml.match(/<row\b[\s\S]*?<\/row>/g) || []).slice(0, 2000).map((row) => {
            const cells = [];
            (row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach((c) => {
                const ref = (/r="([A-Z]+\d+)"/.exec(c) || [])[1] || '';
                const type = (/t="([^"]+)"/.exec(c) || [])[1];
                let v = (/<v>([\s\S]*?)<\/v>/.exec(c) || [])[1];
                if (type === 's' && v !== undefined) { v = shared[Number(v)]; }
                else if (type === 'inlineStr') { v = xmlText((/<is>([\s\S]*?)<\/is>/.exec(c) || [])[1] || ''); }
                else if (v !== undefined) { v = xmlText(v); }
                const f = /<f>([\s\S]*?)<\/f>/.exec(c);
                if (f) { v = `${v === undefined ? '' : v} (=${xmlText(f[1])})`; }
                if (v !== undefined && v !== '') { cells[colIndex(ref)] = v; }
            });
            const num = (/<row\b[^>]*\br="(\d+)"/.exec(row) || [])[1];
            return cells.length ? `${num}: ${Array.from(cells, (x) => (x === undefined ? '' : x)).join(' | ')}` : '';
        }).filter(Boolean);
        return `## Sheet: ${sh.name}\n${rows.length ? rows.join('\n') : '(empty)'}`;
    }).join('\n\n');
};

// OpenDocument (odt, odp, ods): content.xml
const openDocument = (buf, kind) => {
    const xml = read(zipFiles(buf), 'content.xml');
    if (kind === 'ods') {
        return (xml.match(/<table:table\b[\s\S]*?<\/table:table>/g) || []).map((t) => {
            const name = xmlText((/table:name="([^"]*)"/.exec(t) || [])[1] || 'Sheet');
            const rows = (t.match(/<table:table-row\b[\s\S]*?<\/table:table-row>/g) || []).slice(0, 2000).map((r) =>
                (r.match(/<table:table-cell\b[\s\S]*?(?:\/>|<\/table:table-cell>)/g) || [])
                    .map((c) => xmlText(c.replace(/<\/text:p>/g, ' ')).trim()).join(' | ').replace(/( \| )+$/, ''))
                .filter((r) => r.replace(/[ |]/g, ''));
            return `## Sheet: ${name}\n${rows.join('\n') || '(empty)'}`;
        }).join('\n\n');
    }
    const blocks = [];
    const re = /<(text:h|text:p)\b([^>]*)>([\s\S]*?)<\/\1>|<draw:page\b[^>]*draw:name="([^"]*)"/g;
    let m;
    let page = 0;
    while ((m = re.exec(xml))) {
        if (m[4] !== undefined) { page++; blocks.push(`## Slide ${page}`); continue; }
        const text = xmlText(m[3].replace(/<text:line-break\/>/g, '\n').replace(/<text:tab\/>/g, '\t')).trim();
        if (!text) { continue; }
        const level = m[1] === 'text:h' ? Number((/text:outline-level="(\d)"/.exec(m[2]) || [])[1] || 1) : 0;
        blocks.push(level ? `${'#'.repeat(Math.min(level, 6))} ${text}` : text);
    }
    return blocks.join('\n\n');
};

const pdf = async (buf) => {
    const { getDocumentProxy, extractText } = await import('unpdf');
    const doc = await getDocumentProxy(new Uint8Array(buf));
    const { totalPages, text } = await extractText(doc, { mergePages: false });
    const pages = text.map((t, i) => `## Page ${i + 1}\n${String(t).trim()}`);
    const chars = text.join('').replace(/\s/g, '').length;
    let out = pages.join('\n\n');
    if (chars < 20 * totalPages) {
        out += '\n\n(Almost no text found: this PDF is probably scanned images. Its text cannot be read here.)';
    }
    return { text: out, info: `${totalPages} page${totalPages === 1 ? '' : 's'}` };
};

const docx = async (buf) => {
    const mammoth = require('mammoth');
    const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(buf) });
    return require('./formats').htmlToMarkdown(value);
};

const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'css', 'js', 'mjs', 'ts', 'py', 'java', 'c', 'h', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'sh', 'yml', 'yaml', 'toml', 'ini', 'tex', 'srt', 'vtt', 'log', 'sql']);
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const OLD_OFFICE = { doc: 'docx', xls: 'xlsx', ppt: 'pptx' };

// Returns { text, info } or { image: base64, mime }.
const extract = async ({ metadata, content }) => {
    const name = String(metadata.name || metadata.filename || metadata.title || '');
    const mime = String(metadata.type || '');
    const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1];
    const e = (ext || '').toLowerCase();
    if (e === 'pdf' || mime === 'application/pdf') { return pdf(content); }
    if (e === 'docx' || /wordprocessingml/.test(mime)) { return { text: await docx(content) }; }
    if (e === 'pptx' || /presentationml/.test(mime)) { return { text: pptx(content) }; }
    if (e === 'xlsx' || /spreadsheetml/.test(mime)) { return { text: xlsx(content) }; }
    if (['odt', 'odp', 'ods'].includes(e)) { return { text: openDocument(content, e) }; }
    const img = IMAGE_TYPES[e] || (/^image\/(png|jpeg|gif|webp)$/.test(mime) ? mime : null);
    if (img) {
        if (content.length > MAX_IMAGE) { throw new Error('This image is too big to show here (limit 4 MB).'); }
        return { image: content.toString('base64'), mime: img };
    }
    if (OLD_OFFICE[e]) { throw new Error(`Old .${e} files cannot be read. Save it as .${OLD_OFFICE[e]} and upload it again.`); }
    if (TEXT_EXT.has(e) || /^text\//.test(mime) || /json|xml|javascript/.test(mime)) { return { text: content.toString('utf8') }; }
    throw new Error(`Files of this type (${e || mime || 'unknown'}) cannot be read yet.`);
};

module.exports = { download, decryptBlob, extract, _test: { pptx, xlsx, openDocument } };
