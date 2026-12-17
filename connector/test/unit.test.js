// SPDX-License-Identifier: AGPL-3.0-or-later
// Unit tests that need no server: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('../lib/formats');
const { checkDeck } = require('../lib/slidecheck');
const { hashPassword, checkPassword, redirectAllowed } = require('../lib/auth');

test('slides and markdown keep metadata and other fields', () => {
    const obj = { content: 'old', highlightMode: 'gfm', metadata: { title: 'T', users: { a: 1 } } };
    const next = F.fromText('code', obj, 'new');
    assert.deepStrictEqual(next, { content: 'new', highlightMode: 'gfm', metadata: { title: 'T', users: { a: 1 } } });
    assert.strictEqual(F.typeOf('code', obj), 'markdown');
    assert.strictEqual(F.typeOf('code', { highlightMode: 'python' }), 'code');
});

test('rich text round trip through Markdown keeps root and metadata', () => {
    const doc = F.newDocument('richtext', 'R', '# Head\n\nSome **bold** and *it*.\n\n1. one\n2. two\n\n- a\n- b');
    assert.strictEqual(doc[0], 'BODY');
    assert.match(doc[1].class, /cke_editable/);
    assert.deepStrictEqual(doc[3], { metadata: { title: 'R', defaultTitle: 'R', type: 'pad' } });
    assert.strictEqual(F.toText('pad', doc), '# Head\n\nSome **bold** and *it*.\n\n1. one\n2. two\n\n- a\n- b');
    // no whitespace-only text nodes between blocks
    assert.ok(doc[2].every((n) => typeof n !== 'string'));
});

test('rich text in-place edit keeps formatting', () => {
    const doc = ['BODY', { class: 'x' }, [['P', { style: 'color:red' }, ['Hello ', ['B', {}, ['world']]]]], { metadata: {} }];
    const out = F.applyEdits('pad', doc, [{ old_text: 'Hello', new_text: 'Hi' }]);
    assert.deepStrictEqual(out[2], [['P', { style: 'color:red' }, ['Hi ', ['B', {}, ['world']]]]]);
    // text across formatting falls back to a Markdown rewrite
    const out2 = F.applyEdits('pad', doc, [{ old_text: 'Hello **world**', new_text: 'Bye' }]);
    assert.strictEqual(F.toText('pad', out2), 'Bye');
});

test('edits must match exactly once', () => {
    const obj = { content: 'a b a' };
    assert.throws(() => F.applyEdits('slide', obj, [{ old_text: 'a', new_text: 'x' }]), /occurs 2 times/);
    assert.throws(() => F.applyEdits('slide', obj, [{ old_text: 'z', new_text: 'x' }]), /not found/);
    assert.strictEqual(F.applyEdits('slide', obj, [{ old_text: 'a b', new_text: '$&' }]).content, '$& a');
});

test('kanban text round trip keeps ids, colours and tags', () => {
    const old = { data: { 1: { id: 1, title: 'Todo', item: [5], color: 'red' } }, items: { 5: { id: 5, title: 'Card', body: 'b', color: 'blue', tags: ['x'] } }, list: [1] };
    const text = F._test.kanbanToText(old);
    assert.strictEqual(text, '## Todo\n- Card\n  b\n  tags: x');
    const next = F._test.kanbanFromText(old, `${text}\n- New card\n## Done`);
    assert.strictEqual(next.data[1].color, 'red');
    assert.strictEqual(next.items[5].color, 'blue');
    assert.deepStrictEqual(next.items[5].tags, ['x']);
    assert.strictEqual(next.list.length, 2);
    assert.strictEqual(next.data[1].item.length, 2);
});

test('slide check', () => {
    assert.deepStrictEqual(checkDeck('# A\n\n- x\n\n---\n\n# B').problems, []);
    const long = `# A\n\n${'word '.repeat(70)}`;
    assert.match(checkDeck(long).problems[0], /71 words/);
    const p = checkDeck('<!-- theme: neon -->\n<!-- layout: sideways -->\n# A\n\n```embed 150\nx\n```').problems.join('\n');
    assert.match(p, /unknown theme "neon"/);
    assert.match(p, /unknown layout "sideways"/);
    assert.match(p, /embed height "150"/);
    assert.match(checkDeck('# A\n\n```js\nx\n\n---\n\ny\n```').problems.join('\n'), /not closed/);
});

test('password hashing', () => {
    const h = hashPassword('correct horse battery');
    assert.ok(checkPassword('correct horse battery', h));
    assert.ok(!checkPassword('wrong', h));
    assert.ok(!checkPassword('x', 'garbage'));
});

test('redirect allow-list', () => {
    assert.ok(redirectAllowed('https://claude.ai/api/mcp/auth_callback'));
    assert.ok(redirectAllowed('https://claude.com/api/mcp/auth_callback'));
    assert.ok(redirectAllowed('http://localhost:5555/callback'));
    assert.ok(redirectAllowed('http://127.0.0.1:5555/callback'));
    assert.ok(!redirectAllowed('http://claude.ai/cb'));
    assert.ok(!redirectAllowed('https://claude.ai.evil.com/cb'));
    assert.ok(!redirectAllowed('https://evil.example/cb'));
    assert.ok(redirectAllowed('https://example.org/cb', ['example.org']));
});
