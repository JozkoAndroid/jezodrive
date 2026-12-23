// SPDX-License-Identifier: AGPL-3.0-or-later
// Text formats of Word, Excel and PowerPoint documents (lib/office/markdown.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../lib/office/markdown');

test('inline formatting', () => {
    const r = M.inline('a **b** *c* ~~d~~ `e` [f](http://x.y) 2 * 3');
    assert.deepStrictEqual(r.filter((x) => x.b).map((x) => x.text), ['b']);
    assert.deepStrictEqual(r.filter((x) => x.i).map((x) => x.text), ['c']);
    assert.deepStrictEqual(r.filter((x) => x.s).map((x) => x.text), ['d']);
    assert.strictEqual(r.find((x) => x.code).text, 'e');
    assert.strictEqual(r.find((x) => x.link).link, 'http://x.y');
    assert.ok(r.map((x) => x.text).join('').endsWith('2 * 3'));
});

test('word blocks', () => {
    const b = M.blocks('# Title\n\nText\n- a\n  - b\n1. one\n> quote\n| A | B |\n|---|---|\n| 1 | x\\|y |\n```\ncode\n```');
    assert.deepStrictEqual(b.map((x) => x.t), ['h', 'p', 'li', 'li', 'li', 'p', 'table', 'code']);
    assert.strictEqual(b[3].level, 1);
    assert.strictEqual(b[4].ordered, true);
    assert.strictEqual(b[5].quote, true);
    assert.strictEqual(b[6].rows[1][1][0][0].text, 'x|y');
    assert.deepStrictEqual(b[7].lines, ['code']);
    assert.strictEqual(M.plainLine('- **Revenue** up'), 'Revenue up');
});

test('excel sheets as read back', () => {
    const s = M.sheets('## Data (A1:C3)\n|   | A | B | C |\n|---|---|---|---|\n| 1 | Name | Score | |\n| 3 | Ann | 5 | =SUM(B1:B2) → 5 |\n\n## Empty (empty)');
    assert.strictEqual(s[0].name, 'Data');
    assert.deepStrictEqual(s[0].cells.find((c) => c.row === 3 && c.col === 3), { row: 3, col: 3, value: '=SUM(B1:B2)' });
    assert.strictEqual(s[1].name, 'Empty');
});

test('excel row ranges and =↑ as read back', () => {
    const s = M.sheets('## Data\n|   | A | B |\n|---|---|---|\n| 2 | x | =A2 → x |\n| 3-5 |  | =↑ |');
    const b = s[0].cells.filter((c) => c.col === 2).map((c) => c.row + ':' + c.value);
    assert.deepStrictEqual(b, ['2:=A2', '3:=↑', '4:=↑', '5:=↑']);
});

test('excel plain table starts at A1', () => {
    const s = M.sheets('## Budget\n| Item | Cost |\n|---|---|\n| Train | 40 |');
    assert.deepStrictEqual(s[0].cells.find((c) => c.value === 'Train'), { row: 2, col: 1, value: 'Train' });
});

test('cell references', () => {
    assert.deepStrictEqual(M.cellRef('B3'), { sheet: null, col: 2, row: 3 });
    assert.deepStrictEqual(M.cellRef("'My sheet'!aa10"), { sheet: 'My sheet', col: 27, row: 10 });
    assert.throws(() => M.cellRef('hello'));
    assert.deepStrictEqual(M.grid('| a | b |\n|---|---|\n| 1 | 2 |'), [['a', 'b'], ['1', '2']]);
    assert.deepStrictEqual(M.grid('7'), [['7']]);
});

test('powerpoint slides', () => {
    const s = M.slides('## Slide 1\n# Hello\nSub\n\n## Slide 2\n# Plan\n- one\n  - two\nNotes: say hi');
    assert.strictEqual(s.length, 2);
    assert.strictEqual(s[0].title, 'Hello');
    assert.strictEqual(s[1].body[1].level, 1);
    assert.strictEqual(s[1].notes, 'say hi');
});
