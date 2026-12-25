// SPDX-License-Identifier: AGPL-3.0-or-later
// Formatting (style, target, action) in the documents that are not Office
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('../lib/formats');
const Css = require('../lib/css');
const { checkDeck } = require('../lib/slidecheck');

const make = (type, text) => F.newDocument(type, 'T', text);
const run = (type, obj, ...edits) => edits.reduce((o, e) => F.applyEdits(F.APP[type], o, [e]), obj);
const text = (type, obj) => F.toText(F.APP[type], obj);
const html = (obj) => JSON.stringify(obj[2]);

test('css: parse, write back, merge', () => {
    assert.deepStrictEqual(Css.toCss(Css.parse('color:#c00; bold; text-align:center')), { color: '#CC0000', 'font-weight': 'bold', 'text-align': 'center' });
    assert.strictEqual(Css.merge('color:red; margin:0', { color: '#00FF00' }), 'margin:0; color:#00FF00');
    assert.strictEqual(Css.merge('color:red', { color: '' }), '');
    assert.throws(() => Css.parse('colour-ish:red'), /not supported/);
});

test('rich text: words, blocks, tables; the text stays the same', () => {
    const md = '# Head\n\nSome **bold** words here.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nEnd';
    let d = make('richtext', md);
    d = run('richtext', d, { old_text: 'bold words', style: 'color:red' }, { target: 'headings', style: 'text-align:center' }, { target: 'table 1 header', style: 'background:#1F4E79; color:white' });
    assert.strictEqual(text('richtext', d), md);
    assert.match(html(d), /"H1",\{"id":"head","style":"text-align:center"\}/);
    assert.match(html(d), /\["SPAN",\{"style":"color:#FF0000"\},\[" words"\]\]/);
    assert.match(html(d), /background-color:#1F4E79/);
    // styling the same words again does not nest
    const again = run('richtext', d, { old_text: 'End', style: 'color:red' }, { old_text: 'End', style: 'color:blue' });
    assert.match(html(again), /\["P",\{\},\[\["SPAN",\{"style":"color:#0000FF"\},\["End"\]\]\]\]/);
    d = run('richtext', d, { target: 'table 1 row 2', action: 'add row', new_text: '| 3 | 4 |' }, { target: 'table 1', action: 'add column', new_text: 'C' }, { target: 'table 1 row 2', action: 'delete' });
    assert.match(text('richtext', d), /\| A \| B \| C \|\n\| --- \| --- \| --- \|\n\| 3 \| 4 \|/);
    assert.throws(() => run('richtext', d, { target: 'table 3', style: 'color:red' }), /has 1 table/);
    assert.throws(() => run('richtext', d, { old_text: 'nope', style: 'color:red' }), /not found/);
});

test('rich text: an edit with Markdown leaves the other blocks alone', () => {
    let d = make('richtext', '# Head\n\nFirst\n\n- a\n- b\n\nA [link](https://x.y) here');
    d = run('richtext', d, { target: 'headings', style: 'color:red' }, { old_text: 'First', style: 'color:blue' }, { old_text: 'b', new_text: 'b\n- **c**' });
    assert.strictEqual(text('richtext', d), '# Head\n\nFirst\n\n- a\n- b\n- **c**\n\nA [link](https://x.y) here');
    assert.match(html(d), /"H1",\{"id":"head","style":"color:#FF0000"\}/);
    assert.match(html(d), /"SPAN",\{"style":"color:#0000FF"\},\["First"\]/);
    // words around a link change, the link stays
    d = run('richtext', d, { old_text: 'A link here', new_text: 'The link there' });
    assert.match(text('richtext', d), /The \[link\]\(https:\/\/x\.y\) there/);
    // the whole text written again: blocks that read the same keep their look
    d = F.fromText('pad', d, text('richtext', d).replace('There', 'x') + '\n\nNew');
    assert.match(html(d), /"H1",\{"id":"head","style":"color:#FF0000"\}/);
});

test('slides: deck, one slide, words, order', () => {
    let d = make('slides', '<!-- theme: paper -->\n# One\n\nHello\n\n---\n\n# Two\n\n- point');
    d = run('slides', d, { target: 'theme', style: 'background:#0F1626; color:white; accent:gold' }, { slide: 2, style: 'background:#23392F; layout:title' }, { old_text: 'point', style: 'color:red' }, { old_text: 'point', style: 'font-size:1.5em' });
    assert.strictEqual(d.metadata.backColor, '#0F1626');
    assert.match(d.metadata.slideOptions.style, /cp-app-slide-frame\{color:#FFFFFF !important/);
    assert.match(d.content, /- <span style="color:#FF0000; font-size:1\.5em">point<\/span>/);
    assert.match(d.content, /<!-- layout: title -->\n<!-- style: background-color:#23392F -->\n# Two/);
    d = run('slides', d, { slide: 1, action: 'delete' });
    assert.match(d.content, /^<!-- theme: paper -->\n/); // the deck keeps its theme
    d = run('slides', d, { target: 'theme', style: 'theme:midnight' });
    assert.strictEqual(d.metadata.backColor, undefined);
    assert.doesNotMatch(d.metadata.slideOptions.style, /0F1626/);
    assert.deepStrictEqual(checkDeck(d.content).problems, []);
    assert.throws(() => run('slides', d, { slide: 9, style: 'color:red' }), /no slide 9/);
});

test('markdown words get a span, code blocks stay, code has no looks', () => {
    const d = run('markdown', make('markdown', '# T\n\nword\n\n```\nword\n```'), { old_text: 'word', style: 'color:red' });
    assert.strictEqual(d.content, '# T\n\n<span style="color:#FF0000">word</span>\n\n```\nword\n```');
    assert.throws(() => run('code', F.newDocument('code', 'T', 'x = 1', { language: 'python' }), { old_text: 'x', style: 'color:red' }), /plain text/);
});

test('kanban: colours, moves, renames keep the colour', () => {
    let d = make('kanban', '## A\n- one\n- two\n\n## B');
    d = run('kanban', d, { old_text: 'one', style: 'background:#d00' }, { target: 'card one', action: 'move to B' }, { old_text: 'one', new_text: 'uno' }, { target: 'board B', action: 'move to 1' });
    assert.strictEqual(text('kanban', d), '## B\n- uno\n\n## A\n- two');
    assert.strictEqual(Object.values(d.content.items).find((i) => i.title === 'uno').color, 'color1');
    assert.throws(() => run('kanban', d, { target: 'card two', action: 'move to C' }), /Boards: B, A/);
});

test('diagram: styles survive edits and new layouts', () => {
    let d = make('diagram', 'flowchart TD\nA[Start] --> B{Ok?}\nB -->|yes| C[Go]');
    d = run('diagram', d, { old_text: 'Start', style: 'background:#1F4E79; color:white' }, { target: 'lines', style: 'shape:curved; color:red' }, { old_text: 'Go', action: 'add', new_text: 'Party', style: 'shape:cloud' }, { action: 'layout right' }, { old_text: 'Go', new_text: 'Go and do this very long thing until it is all done' }, { target: 'Party -> Start', action: 'connect', new_text: 'again' });
    const t = text('diagram', d);
    assert.match(t, /^flowchart LR/);
    assert.match(t, /-->\|again\|/);
    const looks = F.looks('diagram', d);
    assert.match(looks, /box "Start": background:#1f4e79; border-color:#3b82f6; color:#ffffff/);
    assert.match(looks, /line "Start -> Ok\?": color:#ff0000/);
    const mind = run('diagram', make('diagram', '# M\n- a\n  - a1\n- b'), { old_text: 'a', action: 'delete' });
    assert.strictEqual(text('diagram', mind), '# M\n- b');
});

test('a failing edit in a list names itself', () => {
    const d = make('richtext', 'one two');
    assert.throws(() => F.applyEdits('pad', d, [{ old_text: 'one', style: 'color:red' }, { old_text: 'three', style: 'color:red' }]), /Edit 2: .*Nothing was saved/);
});
