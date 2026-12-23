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

const D = require('../lib/diagram');

test('the quick check finds text bigger than its box, overlaps, long line labels and broken lines', () => {
    const good = F.newDocument('diagram', 'P', MAP);
    assert.deepStrictEqual(D.checkDiagram(good).problems, []);
    assert.strictEqual(D.checkDiagram(good).boxes, 9);
    const drawn = F.newDocument('diagram', 'X', '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
        '<mxCell id="a" value="A very long label that cannot fit into this tiny box at all" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="60" height="30" as="geometry"/></mxCell>' +
        '<mxCell id="b" value="B" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="20" y="10" width="80" height="40" as="geometry"/></mxCell>' +
        '<mxCell id="e" value="yes, but only when everybody agreed to it" style="endArrow=classic;" edge="1" parent="1" source="a" target="zz"><mxGeometry relative="1" as="geometry"/></mxCell>' +
        '</root></mxGraphModel>');
    const p = D.checkDiagram(drawn).problems.join('\n');
    assert.match(p, /"A very long label.*bigger than its box/);
    assert.match(p, /1 pair of boxes overlap/);
    assert.match(p, /1 line points to a box that does not exist/);
    const flow = F.newDocument('diagram', 'F', 'flowchart TD\n A[Start] -->|yes, but only when everybody agreed| B[End]');
    assert.match(D.checkDiagram(flow).problems.join(), /Line label "yes, but only when everybody/);
});

test('a longer label grows its box; JezoDrive layouts are laid out again, drawn ones grow in place', () => {
    const doc = F.newDocument('diagram', 'P', MAP);
    const long = 'Logo in three sizes for the poster, the stickers and the video';
    const out = F.applyEdits('diagram', doc, [{ old_text: 'Logo', new_text: long }]);
    assert.strictEqual(F.toText('diagram', out), MAP.replace('Logo', long));
    assert.deepStrictEqual(D.checkDiagram(out).problems, []);
    const before = cells(doc).find((c) => c._value === 'Logo').mxGeometry;
    const after = cells(out).find((c) => String(c._value || '').startsWith('Logo in')).mxGeometry;
    assert.ok(after._width > before._width && after._height > before._height);
    // a short change keeps every position
    const small = F.applyEdits('diagram', doc, [{ old_text: 'Logo', new_text: 'Logos' }]);
    assert.deepStrictEqual(cells(small).map((c) => c.mxGeometry), cells(doc).map((c) => c.mxGeometry));
    // drawn by hand: grows around its centre, nothing else moves
    const drawn = F.newDocument('diagram', 'X', '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
        '<mxCell id="a" value="Hi" style="rounded=0;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="100" y="100" width="60" height="30" as="geometry"/></mxCell>' +
        '<mxCell id="b" value="B" style="ellipse;" vertex="1" parent="1"><mxGeometry x="400" y="100" width="40" height="40" as="geometry"/></mxCell></root></mxGraphModel>');
    const grown = F.applyEdits('diagram', drawn, [{ old_text: 'Hi', new_text: long }]);
    const g = cells(grown).find((c) => c._id === 'a').mxGeometry;
    assert.ok(g._width > 60 && g._height >= 30);
    assert.strictEqual(g._x + g._width / 2, 130);
    assert.deepStrictEqual(cells(grown).find((c) => c._id === 'b').mxGeometry, cells(drawn).find((c) => c._id === 'b').mxGeometry);
});

test('the stored diagram turns back into draw.io XML that parses to the same cells', () => {
    const doc = F.newDocument('diagram', 'P', 'flowchart LR\n A[Tom & Jerry "quoted"] -->|a<b| B((Done))');
    const xml = D.toXml(doc);
    assert.match(xml, /^<mxfile[^>]*><diagram /);
    assert.match(xml, /value="Tom &amp;amp; Jerry &quot;quoted&quot;"/);
    const again = D._test.pagesFromXml(xml);
    assert.strictEqual(again.length, 1);
    assert.strictEqual(F.toText('diagram', F.newDocument('diagram', 'P', xml)), F.toText('diagram', doc));
});

test('long words get break points so they wrap inside the box', () => {
    const doc = F.newDocument('diagram', 'P', '# Rechtsschutzversicherungsgesellschaften\n- x');
    const centre = cells(doc).find((c) => /Rechts/.test(c._value));
    assert.match(centre._value, /\u200b/);
    assert.strictEqual(F.toText('diagram', doc), '# Rechtsschutzversicherungsgesellschaften\n- x');
});
