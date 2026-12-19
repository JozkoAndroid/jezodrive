// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { zipSync, strToU8 } = require('fflate');
const { createReadable, safeName, parseApiConfig } = require('../lib/readable');

const keys = () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pub = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64');
    const sign = (msg) => crypto.sign(null, Buffer.from(msg), privateKey).toString('base64');
    return { pub, sign };
};

const apiConfig = (adminKeys) => `define(function(){;\nreturn {\n\t"adminKeys": ${JSON.stringify(adminKeys)},\n\t"x": {"y": 1}\n};\n});`;

const start = async (adminKeys, now) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jd-readable-'));
    const r = createReadable({ dataDir, apiBase: 'http://api', now, fetchImpl: async () => ({ text: async () => apiConfig(adminKeys) }) });
    const app = express();
    app.get('/claude/readable/status', r.status);
    app.post('/claude/readable', r.upload);
    const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
    const url = `http://127.0.0.1:${server.address().port}/claude/readable`;
    return { dataDir, url, close: () => server.close() };
};

const post = (url, k, body, time, extra = {}) => {
    const sha = crypto.createHash('sha256').update(body).digest('hex');
    return fetch(url, {
        method: 'POST',
        body,
        headers: Object.assign({
            'content-type': 'application/zip',
            'x-jd-key': k.pub,
            'x-jd-time': String(time),
            'x-jd-sighead': k.sign(`jd-readable-head:${time}:${body.length}`),
            'x-jd-sig': k.sign(`jd-readable:${time}:${sha}`),
            'x-jd-failed': '1',
        }, extra),
    });
};

test('readable copy: names', () => {
    assert.strictEqual(safeName('Docs/a.md'), 'Docs/a.md');
    assert.strictEqual(safeName('./Docs//a.md'), 'Docs/a.md');
    assert.strictEqual(safeName('../etc/passwd'), null);
    assert.strictEqual(safeName('Docs/'), null);
    assert.deepStrictEqual(parseApiConfig(apiConfig(['k'])).adminKeys, ['k']);
});

test('readable copy: owner uploads, others cannot', async () => {
    let t = Date.now();
    const owner = keys();
    const other = keys();
    const s = await start([owner.pub], () => t);
    try {
        const zip1 = Buffer.from(zipSync({
            'My files/notes.md': strToU8('# Notes\n\nhello'),
            'My files/Deck.md': [strToU8('# Slide\n'.repeat(50)), { level: 6 }],
            '../escape.txt': strToU8('no'),
            'Folder/': new Uint8Array(0),
            'empty.txt': new Uint8Array(0),
        }, { level: 0 }));
        let res = await post(s.url, other, zip1, t);
        assert.strictEqual(res.status, 403);
        res = await post(s.url, owner, zip1, t, { 'x-jd-sig': other.sign('x') });
        assert.strictEqual(res.status, 400);
        res = await post(s.url, owner, zip1, t - 60 * 60 * 1000);
        assert.strictEqual(res.status, 403);
        res = await post(s.url, owner, zip1, t);
        assert.strictEqual(res.status, 200, await res.clone().text());
        const j = await res.json();
        assert.strictEqual(j.files, 3);
        const dir = path.join(s.dataDir, 'readable');
        assert.strictEqual(fs.readFileSync(path.join(dir, 'My files/notes.md'), 'utf8'), '# Notes\n\nhello');
        assert.strictEqual(fs.readFileSync(path.join(dir, 'My files/Deck.md'), 'utf8'), '# Slide\n'.repeat(50));
        assert.ok(fs.existsSync(path.join(dir, 'empty.txt')));
        assert.ok(!fs.existsSync(path.join(s.dataDir, 'escape.txt')));
        assert.ok(!fs.existsSync(path.join(s.dataDir, 'readable-upload.zip')));
        // the same request again is refused
        res = await post(s.url, owner, zip1, t);
        assert.strictEqual(res.status, 403);
        // a same-size edit is listed for the backup; a removed file goes
        t += 1000;
        const zip2 = Buffer.from(zipSync({ 'My files/notes.md': strToU8('# Notes\n\nHELLO') }));
        res = await post(s.url, owner, zip2, t);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(fs.readFileSync(path.join(s.dataDir, 'readable-changed.txt'), 'utf8'), 'My files/notes.md\n');
        assert.ok(!fs.existsSync(path.join(dir, 'My files/Deck.md')));
        const st = await (await fetch(s.url + '/status')).json();
        assert.strictEqual(st.last, new Date(t).toISOString());
        assert.deepStrictEqual(Object.keys(st), ['last']);
    } finally { s.close(); }
});
