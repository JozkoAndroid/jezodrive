// SPDX-License-Identifier: AGPL-3.0-or-later
// The difference between two versions of a document, as ChainPad operations.
// ChainPad compares letter by letter, which takes time in proportion to the
// square of the change: rewriting a 6 KB diagram kept the server's one CPU
// busy for over 20 seconds. This one matches whole pieces of text first and
// looks at words only inside what really changed, so it always stays fast.
'use strict';

const PIECE = /[^"\n>\\]*(?:\\[^]?|["\n>]|$)/gu; // up to a quote, line end, tag end or escape
const WORD = /[\w\u0080-\uffff]+|[^\w\u0080-\uffff]/g; // non-ASCII together, so no emoji is cut in half
const MAX_EDITS = 300; // word level: beyond this many differences, replace the region
const JOIN = 6; // unchanged letters between two changes that are not worth two operations

const split = (s, re) => (s.match(re) || []).filter(Boolean);
const lowSurrogate = (s, i) => { const c = s.charCodeAt(i); return c >= 0xdc00 && c <= 0xdfff; };

// Word level (Myers' O(ND) algorithm): out(offset, removed, inserted)
const words = (oldS, newS, base, out) => {
    const a = split(oldS, WORD);
    const b = split(newS, WORD);
    const n = a.length;
    const m = b.length;
    const max = Math.min(MAX_EDITS, n + m);
    const v = new Int32Array(2 * max + 3);
    const trace = [];
    let found = -1;
    for (let d = 0; d <= max && found < 0; d++) {
        trace.push(v.slice(max + 1 - d - 1, max + 1 + d + 2));
        for (let k = -d; k <= d; k += 2) {
            const i = max + 1 + k;
            let x = (k === -d || (k !== d && v[i - 1] < v[i + 1])) ? v[i + 1] : v[i - 1] + 1;
            let y = x - k;
            while (x < n && y < m && a[x] === b[y]) { x++; y++; }
            v[i] = x;
            if (x >= n && y >= m) { found = d; break; }
        }
    }
    if (found < 0) { return void out(base, oldS.length, newS); }
    // walk back: which words of a and b are kept
    const keep = [];
    let x = n;
    let y = m;
    for (let d = found; d > 0; d--) {
        const t = trace[d]; // v[k - 1 .. k + 1] around -d..d, shifted
        const at = (k) => t[k + d + 1];
        const k = x - y;
        const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
        const pk = down ? k + 1 : k - 1;
        const px = at(pk);
        const py = px - pk;
        while (x > px && y > py && x > 0 && y > 0 && a[x - 1] === b[y - 1]) { x--; y--; keep.push([x, y]); }
        x = px;
        y = py;
    }
    while (x > 0 && y > 0) { x--; y--; keep.push([x, y]); }
    keep.reverse().push([n, m]);
    let i = 0;
    let j = 0;
    let off = base;
    keep.forEach(([ki, kj]) => {
        const del = a.slice(i, ki).join('');
        const ins = b.slice(j, kj).join('');
        if (del || ins) { out(off, del.length, ins); }
        off += del.length + (ki < n ? a[ki].length : 0);
        i = ki + 1;
        j = kj + 1;
    });
};

const region = (oldS, newS, base, out) => {
    if (oldS === newS) { return; }
    let p = 0;
    const shortest = Math.min(oldS.length, newS.length);
    while (p < shortest && oldS.charCodeAt(p) === newS.charCodeAt(p)) { p++; }
    if (p && (lowSurrogate(oldS, p) || lowSurrogate(newS, p))) { p--; }
    let s = 0;
    while (s < shortest - p && oldS.charCodeAt(oldS.length - 1 - s) === newS.charCodeAt(newS.length - 1 - s)) { s++; }
    if (s && (lowSurrogate(oldS, oldS.length - s) || lowSurrogate(newS, newS.length - s))) { s--; }
    const o = oldS.slice(p, oldS.length - s);
    const w = newS.slice(p, newS.length - s);
    if (!o || !w) { return void out(base + p, o.length, w); }
    words(o, w, base + p, out);
};

// Pieces that occur once in both texts and keep their order (patience diff)
const anchors = (a, b) => {
    const seen = new Map();
    a.forEach((t, i) => { const e = seen.get(t); if (e) { e.a++; } else { seen.set(t, { a: 1, ai: i, b: 0, bi: 0 }); } });
    b.forEach((t, i) => { const e = seen.get(t); if (e) { e.b++; e.bi = i; } });
    const pairs = [];
    seen.forEach((e, t) => { if (e.a === 1 && e.b === 1 && t.length > 2) { pairs.push([e.ai, e.bi]); } });
    pairs.sort((p, q) => p[0] - q[0]);
    // longest increasing run of positions in b
    const tails = [];
    const prev = [];
    pairs.forEach((p, i) => {
        let lo = 0;
        let hi = tails.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][1] < p[1]) { lo = mid + 1; } else { hi = mid; } }
        prev[i] = lo ? tails[lo - 1] : -1;
        tails[lo] = i;
    });
    const res = [];
    for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) { res.push(pairs[i]); }
    return res.reverse();
};

const diff = (oldS, newS) => {
    const ops = [];
    const out = (offset, toRemove, toInsert) => {
        if (!toRemove && !toInsert) { return; }
        const last = ops[ops.length - 1];
        const gap = last ? offset - (last.offset + last.toRemove) : Infinity;
        if (gap <= JOIN) {
            last.toInsert += oldS.substr(last.offset + last.toRemove, gap) + toInsert;
            last.toRemove += gap + toRemove;
            return;
        }
        ops.push({ type: 'Operation', offset, toRemove, toInsert });
    };
    if (oldS === newS) { return ops; }
    const a = split(oldS, PIECE);
    const b = split(newS, PIECE);
    let p = 0;
    let off = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) { off += a[p].length; p++; }
    let ea = a.length;
    let eb = b.length;
    while (ea > p && eb > p && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
    const ma = a.slice(p, ea);
    const mb = b.slice(p, eb);
    let i = 0;
    let j = 0;
    anchors(ma, mb).concat([[ma.length, mb.length]]).forEach(([ai, bi]) => {
        const o = ma.slice(i, ai).join('');
        region(o, mb.slice(j, bi).join(''), off, out);
        off += o.length + (ai < ma.length ? ma[ai].length : 0);
        i = ai + 1;
        j = bi + 1;
    });
    return ops;
};

module.exports = { diff };
