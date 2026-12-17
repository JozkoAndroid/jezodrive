// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('assert');
const path = require('path');
const { zipSync, strToU8 } = require('fflate');
const { ROOT } = require('../lib/cryptpad');
const Nacl = require(path.join(ROOT, 'node_modules/tweetnacl'));
const Files = require('../lib/files');

// Encrypts like www/file/file-crypto.js: 2-byte metadata length, the
// metadata box (nonce 0), then 128 KiB chunks with the nonce counting up.
const encrypt = (metadata, data, key) => {
    const nonce = new Uint8Array(24);
    const bump = () => { for (let i = 23; i >= 0; i--) { if (nonce[i] !== 255) { nonce[i]++; return; } nonce[i] = 0; } };
    const meta = Nacl.secretbox(strToU8(JSON.stringify(metadata)), nonce, key);
    bump();
    const parts = [Buffer.from([meta.length >> 8, meta.length & 255]), Buffer.from(meta)];
    for (let i = 0; i < data.length; i += 131072) {
        parts.push(Buffer.from(Nacl.secretbox(data.subarray(i, i + 131072), nonce, key)));
        bump();
    }
    return new Uint8Array(Buffer.concat(parts));
};

test('decrypts a multi-chunk upload and rejects a wrong key', () => {
    const key = Nacl.randomBytes(32);
    const data = Buffer.alloc(300000);
    for (let i = 0; i < data.length; i++) { data[i] = i % 251; }
    const out = Files.decryptBlob(encrypt({ name: 'big.bin', type: 'application/octet-stream' }, data, key), key);
    assert.strictEqual(out.metadata.name, 'big.bin');
    assert.ok(out.content.equals(data));
    assert.throws(() => Files.decryptBlob(encrypt({ name: 'x' }, data, key), Nacl.randomBytes(32)), /cannot be decrypted/);
});

test('pptx: slide order from presentation.xml, text and notes', async () => {
    const sp = (t) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
    const zip = zipSync({
        'ppt/presentation.xml': strToU8('<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId2"/><p:sldId id="2" r:id="rId1"/></p:sldIdLst></p:presentation>'),
        'ppt/_rels/presentation.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>'),
        'ppt/slides/slide1.xml': strToU8(sp('Second &amp; last')),
        'ppt/slides/slide2.xml': strToU8(sp('First')),
        'ppt/slides/_rels/slide2.xml.rels': strToU8('<Relationships><Relationship Id="rId9" Target="../notesSlides/notesSlide1.xml"/></Relationships>'),
        'ppt/notesSlides/notesSlide1.xml': strToU8('<p:notes><a:p><a:t>Say hello</a:t></a:p><a:p><a:t>1</a:t></a:p></p:notes>'),
    });
    const { text } = await Files.extract({ metadata: { name: 'deck.pptx' }, content: Buffer.from(zip) });
    assert.strictEqual(text, '## Slide 1\nFirst\n\nNotes: Say hello\n\n## Slide 2\nSecond & last');
});

test('xlsx: shared strings, numbers and formulas by sheet', async () => {
    const zip = zipSync({
        'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Marks" sheetId="1" r:id="rId1"/></sheets></workbook>'),
        'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
        'xl/sharedStrings.xml': strToU8('<sst><si><t>Name</t></si><si><t>Mark</t></si><si><t>Ana</t></si></sst>'),
        'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData>' +
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
            '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><f>B2*2</f><v>4</v></c></row>' +
            '</sheetData></worksheet>'),
    });
    const { text } = await Files.extract({ metadata: { name: 'marks.xlsx' }, content: Buffer.from(zip) });
    assert.strictEqual(text, '## Sheet: Marks\n1: Name | Mark\n2: Ana |  | 4 (=B2*2)');
});

test('odt headings and paragraphs; text, images and old formats', async () => {
    const zip = zipSync({ 'content.xml': strToU8('<office:text><text:h text:outline-level="2">Intro</text:h><text:p>One<text:line-break/>two</text:p><text:p/></office:text>') });
    assert.strictEqual((await Files.extract({ metadata: { name: 'a.odt' }, content: Buffer.from(zip) })).text, '## Intro\n\nOne\ntwo');
    assert.strictEqual((await Files.extract({ metadata: { name: 'a.csv' }, content: Buffer.from('a,b') })).text, 'a,b');
    const img = await Files.extract({ metadata: { name: 'p.PNG' }, content: Buffer.from([137, 80, 78, 71]) });
    assert.deepStrictEqual(img, { image: 'iVBORw==', mime: 'image/png' });
    await assert.rejects(Files.extract({ metadata: { name: 'old.doc' }, content: Buffer.alloc(4) }), /Save it as \.docx/);
    await assert.rejects(Files.extract({ metadata: { name: 'x.pptx' }, content: Buffer.from('not a zip') }), /damaged/);
});
