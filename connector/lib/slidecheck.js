// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks a Markdown deck against docs/slides-format.md without rendering it:
// slide size, headings, directives, embeds. The browser's auto-fit still
// shrinks what is too big; this catches it before anyone opens the deck.
'use strict';

// Keep in step with www/slide/slide.js.
const THEMES = ['default', 'paper', 'midnight', 'chalk', 'bold'];
const LAYOUTS = ['default', 'title', 'columns', 'image-left', 'image-right'];
const LAYOUT_ALIASES = { 'two-columns': 'columns', 'three-columns': 'columns', section: 'title', center: 'title' };
const MAX_WORDS = 60;
const MAX_BULLETS = 6;
const MAX_CODE_LINES = 14;

// Split exactly like the slide app (www/slide/slide.js): any line with only
// --- separates slides, even inside a code block.
const splitSlides = (md) => String(md || '').replace(/\r/g, '').split(/\n\s*---\s*\n/);

const checkSlide = (text, n, out) => {
    const lines = text.split('\n');
    let fence = null;
    let fenceLang = '';
    let codeLines = 0;
    let words = 0;
    let bullets = 0;
    let heading = false;
    let images = 0;
    const say = (msg) => out.push(`Slide ${n}: ${msg}`);
    lines.forEach((line) => {
        const f = /^\s*(```+|~~~+)\s*([\w-]*)\s*(\S*)/.exec(line);
        if (f && !fence) {
            fence = f[1]; fenceLang = f[2].toLowerCase(); codeLines = 0;
            if (fenceLang === 'embed') {
                const h = f[3] ? Number(f[3]) : 60;
                if (!(h >= 10 && h <= 100)) { say(`embed height "${f[3]}" must be a number from 10 to 100.`); }
                if (h > 80 && heading) { say(`embed ${h} leaves little room for the heading; 50 to 75 fits best.`); }
            }
            return;
        }
        if (fence) {
            if (line.trim().startsWith(fence)) {
                if (!['embed', 'mermaid', 'mathjax', 'markmap'].includes(fenceLang) && codeLines > MAX_CODE_LINES) {
                    say(`code block has ${codeLines} lines; more than ${MAX_CODE_LINES} gets small. Shorten it or split the slide.`);
                }
                fence = null;
            } else {
                codeLines++;
                // a document from the drive (docs/slides-format.md): the link
                // is visible to everyone who sees the slides; kanban boards
                // are meant for everyone to edit
                if (fenceLang === 'embed' && /^\s*https?:\/\/\S+#\/\d\/(?!kanban\/)[a-z]+\/edit\//.test(line)) {
                    say('embed shows a document through its edit link, so every viewer could edit it. Use the view link.');
                }
            }
            return;
        }
        const d = /^\s*<!--\s*(theme|layout)\s*:\s*([a-z0-9-]+)\s*-->\s*$/i.exec(line);
        if (d) {
            const kind = d[1].toLowerCase();
            const name = d[2].toLowerCase();
            if (kind === 'theme' && !THEMES.includes(name)) { say(`unknown theme "${name}". Themes: ${THEMES.join(', ')}.`); }
            if (kind === 'layout' && !LAYOUTS.includes(LAYOUT_ALIASES[name] || name)) { say(`unknown layout "${name}". Layouts: ${LAYOUTS.join(', ')}.`); }
            return;
        }
        if (/^\s*<!--.*-->\s*$/.test(line)) { return; }
        if (/^#\s/.test(line)) { heading = true; }
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) { bullets++; }
        images += (line.match(/!\[[^\]]*\]\([^)]*\)|<media-tag|<img\b/gi) || []).length;
        const plain = line.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, ' ');
        words += (plain.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
    });
    if (fence) { say('a code block is not closed (missing ```).'); }
    if (!text.trim()) { say('is empty (two --- in a row?).'); return; }
    if (!heading) { say('has no "# " heading.'); }
    if (words > MAX_WORDS) { say(`has ${words} words; above ${MAX_WORDS} the text shrinks. Split it.`); }
    if (bullets > MAX_BULLETS) { say(`has ${bullets} bullets; keep it to ${MAX_BULLETS}.`); }
    if (images > 1 && words > 30) { say(`has ${images} images and ${words} words; they will be small. Use image-left/right or split.`); }
};

const checkDeck = (md) => {
    const slides = splitSlides(md);
    const out = [];
    slides.forEach((s, i) => checkSlide(s, i + 1, out));
    const themes = (String(md).match(/<!--\s*theme\s*:/gi) || []).length;
    if (themes > 1) { out.push(`Deck: ${themes} theme lines; only the first one counts.`); }
    return { slides: slides.length, problems: out };
};

module.exports = { checkDeck, splitSlides };
