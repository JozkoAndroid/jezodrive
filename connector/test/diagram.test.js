// SPDX-License-Identifier: AGPL-3.0-or-later
// Diagrams (draw.io) as text: mind maps and flowcharts. npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('../lib/formats');

const MAP = '# Projekt\n- Verkauf\n  - Preise\n  - Ziel\n- Design\n  - Logo\n- Werbung\n- Kosten\n  - Versand';
const cells = (obj) => obj.mxfile.diagram.mxGraphModel.root.mxCell;

test('a mind map is created from an outline and reads back the same', () => {
    const doc = F.newDocument('diagram', 'Projekt', MAP);
    assert.strictEqual(doc.metadata.type, 'diagram');
    assert.strictEqual(doc.mxfile._type, 'embed');
    assert.strictEqual(cells(doc).filter((c) => c._vertex).length, 9);
    assert.strictEqual(cells(doc).filter((c) => c._edge).length, 8);
    assert.strictEqual(F.toText('diagram', doc), MAP);
    assert.strictEqual(F.typeOf('diagram', doc), 'diagram');
});

test('a Mermaid mind map works too', () => {
    const doc = F.newDocument('diagram', 'M', 'mindmap\n  root((Schule))\n    Mathe\n      Algebra\n    Deutsch');
    assert.strictEqual(F.toText('diagram', doc), '# Schule\n- Mathe\n  - Algebra\n- Deutsch');
});

test('a flowchart keeps shapes, labels and loops', () => {
    const doc = F.newDocument('diagram', 'F', 'flowchart TD\n  A([Start]) --> B{Paid?}\n  B -->|yes| C[Order]\n  B -->|no| D[Ask again]\n  D --> B');
    const text = F.toText('diagram', doc);
    assert.match(text, /^flowchart TD/);
    assert.match(text, /\(\[Start\]\)/);
    assert.match(text, /\{Paid\?\}/);
    assert.match(text, /-->\|yes\| /);
    assert.strictEqual((text.match(/-->/g) || []).length, 4);
    const loop = cells(doc).find((c) => c._edge && /exitX=1/.test(c._style));
    assert.ok(loop, 'the line back up goes round the side');
});

test('plain arrows between words make a flowchart', () => {
    const doc = F.newDocument('diagram', 'S', 'Idee sammeln -> Design machen -> Bestellen');
    assert.strictEqual(F.toText('diagram', doc), 'flowchart TD\n  n1[Idee sammeln]\n  n2[Design machen]\n  n3[Bestellen]\n  n1 --> n2\n  n2 --> n3');
});

test('labels are escaped and edits keep the layout', () => {
    const doc = F.newDocument('diagram', 'T', '# A & B <x>\n- Poster\n- Video');
    assert.strictEqual(cells(doc).find((c) => c._vertex)._value, 'A &amp; B &lt;x&gt;');
    const next = F.applyEdits('diagram', doc, [{ old_text: 'Poster', new_text: 'Plakat' }]);
    assert.match(F.toText('diagram', next), /- Plakat/);
    assert.deepStrictEqual(cells(next).map((c) => c.mxGeometry), cells(doc).map((c) => c.mxGeometry));
    assert.throws(() => F.applyEdits('diagram', doc, [{ old_text: 'o', new_text: 'x' }]), /occurs 2 times/);
    assert.throws(() => F.applyEdits('diagram', doc, [{ old_text: 'Missing', new_text: 'x' }]), /not found/);
});

test('diagrams drawn by hand read as text', () => {
    // as the Diagram app stores them: HTML labels, a wrapped object, one child as an object
    const obj = { mxfile: { _type: 'embed', diagram: { _id: 'p', _name: 'Page-1', mxGraphModel: { root: {
        mxCell: [{ _id: '0' }, { _id: '1', _parent: '0' },
            { _id: 'a', _value: '<b>Start</b><br>here', _style: 'ellipse;html=1;', _vertex: 1, _parent: '1', mxGeometry: { _x: 0, _y: 0, _width: 80, _height: 80 } },
            { _id: 'e', _value: '', _style: 'endArrow=classic;html=1;', _edge: 1, _parent: '1', _source: 'a', _target: 'b', mxGeometry: { _relative: 1 } },
            { _id: 'l', _value: 'ok', _style: 'edgeLabel;html=1;', _vertex: 1, _parent: 'e', mxGeometry: { _relative: 1 } }],
        UserObject: { _id: 'b', _label: 'End &amp; done', mxCell: { _style: 'rounded=0;html=1;', _vertex: 1, _parent: '1', mxGeometry: { _x: 0, _y: 200, _width: 120, _height: 60 } } },
    } } } } };
    assert.strictEqual(F.toText('diagram', obj), 'flowchart TD\n  n1((Start here))\n  n2[End & done]\n  n1 -->|ok| n2');
    const next = F.applyEdits('diagram', obj, [{ old_text: 'End & done', new_text: 'Finish' }]);
    assert.strictEqual(next.mxfile.diagram.mxGraphModel.root.UserObject._label, 'Finish');
});

test('rewriting keeps the title and other pages', () => {
    const doc = F.newDocument('diagram', 'Two', '<!-- page 1: One -->\n# One\n- a\n\n<!-- page 2: Two -->\n# Two\n- b');
    assert.strictEqual(doc.mxfile.diagram.length, 2);
    const next = F.fromText('diagram', doc, '<!-- page 2: Two -->\n# Zwei\n- c');
    assert.strictEqual(next.metadata.title, 'Two');
    assert.strictEqual(F.toText('diagram', next), '<!-- page 1: One -->\n# One\n- a\n\n<!-- page 2: Two -->\n# Zwei\n- c');
});

test('draw.io XML is drawn as written, half XML is refused', () => {
    const xml = '<mxGraphModel dx="800"><root><mxCell id="0"/><mxCell id="1" parent="0"/>\n' +
        '<mxCell id="a" value="&lt;b&gt;Hub&lt;/b&gt;&lt;br&gt;centre" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="300" y="200" width="120" height="50" as="geometry"/></mxCell>\n' +
        '<mxCell id="b" value="Leaf" style="html=1;" vertex="1" parent="1"><mxGeometry x="40" y="40" width="80" height="40" as="geometry"/></mxCell>\n' +
        '<mxCell id="e" style="endArrow=none;html=1;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>\n' +
        '</root></mxGraphModel>';
    const doc = F.newDocument('diagram', 'X', '```xml\n' + xml + '\n```');
    const c = cells(doc);
    assert.strictEqual(c.length, 5);
    assert.strictEqual(c[2]._value, '<b>Hub</b><br>centre');
    assert.deepStrictEqual(c[2].mxGeometry, { _x: 300, _y: 200, _width: 120, _height: 50, _as: 'geometry' });
    assert.strictEqual(F.toText('diagram', doc), '# Hub centre\n- Leaf');
    assert.throws(() => F.newDocument('diagram', 'X', '# T\n- <mxCell id="a" value="x" vertex="1"/>'), /not a complete draw.io diagram/);
    assert.throws(() => F.newDocument('diagram', 'X', '<mxGraphModel><root><mxCell id="2"'), /broken/);
    assert.throws(() => F.newDocument('diagram', 'X', '<mxGraphModel><root></root></mxGraphModel>'), /no shapes/);
});
