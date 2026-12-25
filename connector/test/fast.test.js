// SPDX-License-Identifier: AGPL-3.0-or-later
// The fast replacements (diff, cryptography) give the same results as the originals.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { diff } = require('../lib/fastdiff');

const ROOT = path.resolve(__dirname, '..', '..');
const apply = (doc, ops) => ops.slice().reverse().reduce((d, op) => d.slice(0, op.offset) + op.toInsert + d.slice(op.offset + op.toRemove), doc);
let seed = 42;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };

test('diff: applying it gives the new text, operations are in order', () => {
    const bits = ['a', 'word', ' ', '\n', '"', '\\"', '\\n', '<b>', '😀', '😁', 'ü', '{"x":1}', ',', 'word word'];
    const text = (n) => Array.from({ length: n }, () => bits[rnd(bits.length)]).join('');
    for (let i = 0; i < 3000; i++) {
        const a = text(rnd(60));
        let b = text(rnd(60));
        if (rnd(3)) { // mostly the same text with a few changes
            b = a;
            for (let k = rnd(4); k >= 0; k--) { const at = rnd(b.length + 1); b = b.slice(0, at) + text(rnd(4)) + b.slice(at + rnd(5)); }
        }
        const ops = diff(a, b);
        assert.strictEqual(apply(a, ops), b);
        ops.forEach((op, k) => {
            assert.ok(op.toRemove || op.toInsert);
            if (k) { assert.ok(op.offset > ops[k - 1].offset + ops[k - 1].toRemove); }
        });
    }
    assert.deepStrictEqual(diff('same', 'same'), []);
});

test('diff: small changes stay small, rewrites are fast', () => {
    const lines = Array.from({ length: 3000 }, (_, i) => `{"id":"cell-${i}","value":"Text number ${i} here"}`);
    const a = JSON.stringify({ content: lines });
    const b = JSON.stringify({ content: lines.map((l, i) => (i === 1500 ? l.replace('here', 'there') : l)) });
    const ops = diff(a, b);
    assert.strictEqual(ops.length, 1);
    assert.ok(ops[0].toInsert.length < 10);
    const c = JSON.stringify({ content: lines.map((l, i) => `{"id":"new-${(i * 7919) % 3000}","value":"Other words ${i}"}`) });
    const start = process.cpuUsage().user;
    assert.strictEqual(apply(a, diff(a, c)), c);
    assert.ok(process.cpuUsage().user - start < 2000000, 'a full rewrite of 150 KB stays fast');
});

test('native cryptography gives the same bytes as tweetnacl', (t) => {
    let sodium;
    try { sodium = require(path.join(ROOT, 'node_modules/sodium-native')); } catch (e) { return void t.skip('sodium-native is not installed'); }
    const file = path.join(ROOT, 'node_modules/tweetnacl/nacl-fast');
    const fresh = () => { delete require.cache[require.resolve(file)]; const m = require(file); delete require.cache[require.resolve(file)]; return m; };
    const js = fresh();
    const fast = fresh();
    const util = { encodeUTF8: null };
    assert.strictEqual(require('../lib/fastcrypto').install(fast, util, sodium), true);
    const eq = (x, y) => assert.deepStrictEqual(x && Buffer.from(x).toString('hex'), y && Buffer.from(y).toString('hex'));
    for (const n of [0, 1, 31, 64, 5000]) {
        const msg = js.randomBytes(n), nonce = js.randomBytes(24), key = js.randomBytes(32);
        const box = js.secretbox(msg, nonce, key);
        eq(fast.secretbox(msg, nonce, key), box);
        eq(fast.secretbox.open(box, nonce, key), msg);
        eq(fast.secretbox.open(js.randomBytes(box.length), nonce, key), null);
        const kp = js.sign.keyPair.fromSeed(key), kf = fast.sign.keyPair.fromSeed(key);
        eq(kf.publicKey, kp.publicKey);
        eq(kf.secretKey, kp.secretKey);
        const signed = js.sign(msg, kp.secretKey);
        eq(fast.sign(msg, kp.secretKey), signed);
        eq(fast.sign.open(signed, kp.publicKey), msg);
        eq(fast.sign.open(signed, js.randomBytes(32)), null);
        eq(fast.hash(msg), js.hash(msg));
    }
    assert.throws(() => fast.secretbox(new Uint8Array(3), new Uint8Array(3), new Uint8Array(32)));
    assert.strictEqual(util.encodeUTF8(new TextEncoder().encode('\ufeffä😀')), '\ufeffä😀');
    assert.throws(() => util.encodeUTF8(new Uint8Array([0xff, 0xfe])));
});
