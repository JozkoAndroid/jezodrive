// SPDX-License-Identifier: AGPL-3.0-or-later
// The look of things is written as CSS in every document type, because Claude
// already knows CSS. parse() turns "color:#c00; font-weight:bold" into one
// plain object that the Office engine, rich text, slides, kanban and diagram
// code all read.
'use strict';

const NAMES = {
    black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', orange: 'FFA500',
    purple: '800080', pink: 'FFC0CB', gray: '808080', grey: '808080', silver: 'C0C0C0', maroon: '800000', navy: '000080',
    teal: '008080', olive: '808000', lime: '00FF00', aqua: '00FFFF', cyan: '00FFFF', magenta: 'FF00FF', fuchsia: 'FF00FF',
    brown: 'A52A2A', gold: 'FFD700', beige: 'F5F5DC', ivory: 'FFFFF0', coral: 'FF7F50', salmon: 'FA8072', tomato: 'FF6347',
    crimson: 'DC143C', indigo: '4B0082', violet: 'EE82EE', turquoise: '40E0D0', khaki: 'F0E68C', lavender: 'E6E6FA',
    tan: 'D2B48C', chocolate: 'D2691E', firebrick: 'B22222', darkred: '8B0000', darkgreen: '006400', darkblue: '00008B',
    darkorange: 'FF8C00', darkgray: 'A9A9A9', darkgrey: 'A9A9A9', lightgray: 'D3D3D3', lightgrey: 'D3D3D3',
    lightblue: 'ADD8E6', lightgreen: '90EE90', lightyellow: 'FFFFE0', lightpink: 'FFB6C1', skyblue: '87CEEB',
    steelblue: '4682B4', royalblue: '4169E1', dodgerblue: '1E90FF', slategray: '708090', slategrey: '708090',
    seagreen: '2E8B57', forestgreen: '228B22', limegreen: '32CD32', midnightblue: '191970', hotpink: 'FF69B4',
    orchid: 'DA70D6', plum: 'DDA0DD', whitesmoke: 'F5F5F5', gainsboro: 'DCDCDC', dimgray: '696969', dimgrey: '696969',
};
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
const hsl = (h, s, l) => {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0), f(8), f(4)].map((v) => hex2(v * 255)).join('');
};
// "RRGGBB", 'none', or null when it is no colour
const color = (v) => {
    const s = String(v).trim().toLowerCase();
    if (/^(none|transparent|auto|inherit|initial|unset|default)$/.test(s)) { return 'none'; }
    if (NAMES[s]) { return NAMES[s]; }
    let m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
    if (m) { return m[1].toUpperCase(); }
    if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(s))) { return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase(); }
    if ((m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s))) { return [m[1], m[2], m[3]].map(hex2).join(''); }
    if ((m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(s))) { return hsl(Number(m[1]), m[2] / 100, m[3] / 100); }
    return null;
};

const PT = { pt: 1, px: 0.75, cm: 72 / 2.54, mm: 72 / 25.4, in: 72, em: 12, rem: 12, pc: 12 };
// A length as { pt } or { pct } or { n } (a plain number)
const length = (v) => {
    const m = /^(-?[\d.]+)\s*(pt|px|cm|mm|in|em|rem|pc|%)?$/.exec(String(v).trim().toLowerCase());
    if (!m || !Number.isFinite(Number(m[1]))) { return null; }
    const n = Number(m[1]);
    if (m[2] === '%') { return { pct: n }; }
    return m[2] ? { pt: Math.round(n * PT[m[2]] * 100) / 100, unit: m[2], n } : { n, pt: n };
};
const WORD_SIZE = { 'xx-small': 7, 'x-small': 8, small: 10, medium: 12, large: 14, 'x-large': 18, 'xx-large': 24 };
const LINE = /^(none|hidden|solid|dashed|dotted|double|thin|medium|thick)$/;
const border = (v) => {
    const out = { pt: 1, line: 'solid', color: '000000' };
    let seen = false;
    for (const part of String(v).trim().replace(/\s*,\s*/g, ',').split(/\s+/)) {
        const l = length(part);
        if (/^(none|hidden|0|0px)$/i.test(part)) { return { line: 'none' }; }
        if (LINE.test(part.toLowerCase())) {
            const p = part.toLowerCase();
            seen = true;
            if (p === 'thin') { out.pt = 0.75; } else if (p === 'medium') { out.pt = 1.5; } else if (p === 'thick') { out.pt = 2.25; } else { out.line = p; }
        } else if (l) { out.pt = l.pt; seen = true; } else {
            const c = color(part);
            if (!c) { return null; }
            out.color = c;
            seen = true;
        }
    }
    return seen ? out : null;
};

const SIDES = ['top', 'right', 'bottom', 'left'];
const box = (v) => {
    const parts = String(v).trim().split(/\s+/).map(length);
    if (!parts.length || parts.length > 4 || parts.some((p) => !p)) { return null; }
    const [t, r = t, b = t, l = r] = parts;
    return { top: t, right: r, bottom: b, left: l };
};

// The one list of what style understands. set(out, value) returns false when
// the value makes no sense.
const put = (key, fn) => (o, v) => { const x = fn(v); if (x === null || x === undefined) { return false; } o[key] = x; return true; };
const word = (map) => (v) => map[String(v).trim().toLowerCase()];
const text = (v) => String(v).trim().replace(/^['"]|['"]$/g, '') || null;
const bool = (v) => { const s = String(v).trim().toLowerCase(); return /^(true|yes|on|1|)$/.test(s) ? true : (/^(false|no|off|0|none)$/.test(s) ? false : null); };
const ALIGN = { left: 'left', start: 'left', center: 'center', centre: 'center', middle: 'center', right: 'right', end: 'right', justify: 'justify' };
const PROPS = {
    color: put('color', color),
    background: put('fill', color),
    border: (o, v) => { const b = border(v); if (!b) { return false; } o.border = Object.assign(o.border || {}, { all: b }); return true; },
    'font-family': put('font', (v) => text(String(v).split(',')[0])),
    'font-size': put('size', (v) => WORD_SIZE[String(v).trim()] || (length(v) && length(v).pt) || null),
    'font-weight': put('bold', (v) => (/^(bold|bolder|[6-9]00)$/i.test(v.trim()) ? true : (/^(normal|lighter|[1-5]00)$/i.test(v.trim()) ? false : null))),
    'font-style': put('italic', word({ italic: true, oblique: true, normal: false })),
    'text-decoration': (o, v) => {
        const s = String(v).toLowerCase();
        if (/none/.test(s)) { o.underline = false; o.strike = false; return true; }
        if (/underline/.test(s)) { o.underline = true; }
        if (/line-through/.test(s)) { o.strike = true; }
        return /underline|line-through/.test(s);
    },
    'text-transform': put('caps', word({ uppercase: true, none: false })),
    'text-align': put('align', word(ALIGN)),
    'vertical-align': (o, v) => {
        const s = String(v).trim().toLowerCase();
        if (/^(sub|super|baseline)$/.test(s)) { o.script = s; return true; }
        const x = { top: 'top', middle: 'center', center: 'center', bottom: 'bottom' }[s];
        if (!x) { return false; }
        o.valign = x;
        return true;
    },
    'line-height': put('line', (v) => { const l = length(v); return l && (l.pct ? { times: l.pct / 100 } : (l.unit ? { pt: l.pt } : { times: l.n })); }),
    'letter-spacing': put('spacing', (v) => (length(v) ? length(v).pt : null)),
    'text-indent': put('firstLine', (v) => (length(v) ? length(v).pt : null)),
    'margin-top': put('before', (v) => (length(v) ? length(v).pt : null)),
    'margin-bottom': put('after', (v) => (length(v) ? length(v).pt : null)),
    'margin-left': put('indent', (v) => (length(v) ? length(v).pt : null)),
    'margin-right': put('indentRight', (v) => (length(v) ? length(v).pt : null)),
    margin: put('margin', box),
    padding: put('padding', box),
    width: put('width', (v) => (/^auto$/i.test(v.trim()) ? { auto: true } : length(v))),
    height: put('height', (v) => (/^auto$/i.test(v.trim()) ? { auto: true } : length(v))),
    left: put('x', length),
    top: put('y', length),
    transform: put('rotate', (v) => { const m = /rotate\(\s*(-?[\d.]+)(deg)?\s*\)/.exec(v); return m ? Number(m[1]) : null; }),
    'white-space': put('wrap', word({ nowrap: false, normal: true, wrap: true, 'pre-wrap': true })),
    'border-radius': put('radius', length),
    // not CSS, but needed
    'number-format': put('format', (v) => String(v).trim() || null),
    size: put('page', text),
    columns: put('columns', (v) => (Number(v) >= 1 && Number(v) <= 6 ? Math.round(Number(v)) : null)),
    'page-break-before': put('pageBreak', word({ always: true, page: true, auto: false, avoid: false })),
    shape: put('shape', text),
    layout: put('layout', text),
    theme: put('theme', text),
    accent: put('accent', (v) => { const l = String(v).trim().split(/[\s,]+(?![^(]*\))/).map(color); return l.length && l.every(Boolean) ? l : null; }),
    line: put('stroke', border),
};
SIDES.forEach((side) => { PROPS[`border-${side}`] = (o, v) => { const b = border(v); if (!b) { return false; } o.border = o.border || {}; o.border[side] = b; return true; }; });
PROPS['border-inside'] = (o, v) => { const b = border(v); if (!b) { return false; } o.border = o.border || {}; o.border.inside = b; return true; };
['color', 'width', 'style'].forEach((k) => {
    PROPS[`border-${k}`] = (o, v) => {
        const b = border(v);
        if (!b) { return false; }
        const now = (o.border && o.border.all) || { pt: 1, line: 'solid', color: '000000' };
        o.border = Object.assign(o.border || {}, { all: Object.assign({}, now, k === 'color' ? { color: b.color } : (k === 'width' ? { pt: b.pt } : { line: b.line })) });
        return true;
    };
});
const ALIAS = {
    'background-color': 'background', bg: 'background', fill: 'background', highlight: 'background', 'text-color': 'color', 'font-color': 'color',
    font: 'font-family', align: 'text-align', valign: 'vertical-align', 'page-size': 'size', orientation: 'size', 'column-count': 'columns',
    'break-before': 'page-break-before', format: 'number-format', 'column-width': 'width', 'row-height': 'height', x: 'left', y: 'top', indent: 'margin-left',
    stroke: 'line', outline: 'border', 'text-decoration-line': 'text-decoration', 'accent-color': 'accent', accents: 'accent', wrap: 'white-space', 'text-wrap': 'white-space',
};
// Words that stand alone: "bold; italic"
const FLAGS = { bold: ['bold', true], italic: ['italic', true], underline: ['underline', true], strike: ['strike', true], strikethrough: ['strike', true], uppercase: ['caps', true], wrap: ['wrap', true], nowrap: ['wrap', false], landscape: ['page', 'landscape'], portrait: ['page', 'portrait'] };

const parse = (style) => {
    const src = style && typeof style === 'object' ? Object.keys(style).map((k) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${style[k]}`).join(';') : String(style || '');
    const out = {};
    // ; inside quotes belongs to the value (number formats such as "0.00;-0.00")
    const parts = src.match(/(?:"[^"]*"|'[^']*'|[^;])+/g) || [];
    parts.map((p) => p.trim()).filter(Boolean).forEach((p) => {
        const at = p.indexOf(':');
        let name = (at < 0 ? p : p.slice(0, at)).trim().toLowerCase();
        const value = at < 0 ? '' : p.slice(at + 1).trim().replace(/\s*!important$/i, '');
        if (at < 0 && FLAGS[name]) { out[FLAGS[name][0]] = FLAGS[name][1]; return; }
        name = ALIAS[name] || name;
        if (/^(bold|italic|underline|strike)$/.test(name) && bool(value) !== null) { out[name] = bool(value); return; }
        const set = PROPS[name];
        if (!set) { throw new Error(`style: "${name}" is not supported. Use: ${Object.keys(PROPS).filter((k) => !/^border-|^margin-/.test(k)).join(', ')}, border-top/right/bottom/left/inside, margin-top/bottom/left/right.`); }
        const v = name === 'number-format' ? value.replace(/^(["'])([\s\S]*)\1$/, '$2') : value;
        if (!set(out, v)) { throw new Error(`style: "${value}" is not a value for ${name}.`); }
    });
    if (!Object.keys(out).length) { throw new Error('style is empty. Write CSS, for example "color:#c00; font-weight:bold".'); }
    return out;
};

// The style names of an object, in the words Claude used (for errors)
const CSS_OF = {
    color: 'color', fill: 'background', font: 'font-family', size: 'font-size', bold: 'font-weight', italic: 'font-style', underline: 'text-decoration', strike: 'text-decoration', caps: 'text-transform',
    align: 'text-align', valign: 'vertical-align', script: 'vertical-align', line: 'line-height', spacing: 'letter-spacing', firstLine: 'text-indent', before: 'margin-top', after: 'margin-bottom', indent: 'margin-left', indentRight: 'margin-right',
    margin: 'margin', padding: 'padding', width: 'width', height: 'height', x: 'left', y: 'top', rotate: 'transform', wrap: 'white-space', radius: 'border-radius', format: 'number-format', page: 'size', columns: 'columns', pageBreak: 'page-break-before',
    shape: 'shape', layout: 'layout', theme: 'theme', accent: 'accent', stroke: 'line', border: 'border',
};
// Refuses what a place cannot have, so nothing is dropped silently.
const only = (st, keys, place) => {
    const bad = Object.keys(st).filter((k) => !keys.includes(k));
    if (bad.length) { throw new Error(`${place} cannot have ${bad.map((k) => CSS_OF[k] || k).join(', ')}. Possible: ${keys.map((k) => CSS_OF[k] || k).filter((k, i, a) => a.indexOf(k) === i).join(', ')}.`); }
};

// Back to CSS for documents that are HTML inside: { property: value }.
// An empty value means: take the property away.
const r2 = (n) => Math.round(n * 100) / 100;
const len = (l) => (l.auto ? 'auto' : (l.pct !== undefined ? `${l.pct}%` : (l.unit ? `${l.n}${l.unit}` : `${l.n}px`)));
const edgeCss = (b) => (b.line === 'none' ? 'none' : `${r2(Math.max(b.pt / 0.75, 1))}px ${b.line} #${b.color}`);
const toCss = (st) => {
    const o = {};
    const hex = (v) => (v === 'none' ? '' : `#${v}`);
    if (st.color !== undefined) { o.color = hex(st.color); }
    if (st.fill !== undefined) { o['background-color'] = hex(st.fill); }
    if (st.font) { o['font-family'] = /[^\w-]/.test(st.font) ? `'${st.font.replace(/['";<>]/g, '')}'` : st.font; }
    if (st.size) { o['font-size'] = `${st.size}pt`; }
    if (st.bold !== undefined) { o['font-weight'] = st.bold ? 'bold' : 'normal'; }
    if (st.italic !== undefined) { o['font-style'] = st.italic ? 'italic' : 'normal'; }
    if (st.underline !== undefined || st.strike !== undefined) { o['text-decoration'] = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ') || 'none'; }
    if (st.caps !== undefined) { o['text-transform'] = st.caps ? 'uppercase' : 'none'; }
    if (st.script) { o['vertical-align'] = st.script; }
    if (st.valign) { o['vertical-align'] = st.valign === 'center' ? 'middle' : st.valign; }
    if (st.spacing !== undefined) { o['letter-spacing'] = `${st.spacing}pt`; }
    if (st.align) { o['text-align'] = st.align; }
    if (st.line) { o['line-height'] = st.line.times ? String(r2(st.line.times)) : `${st.line.pt}pt`; }
    if (st.margin) { ['top', 'right', 'bottom', 'left'].forEach((s) => { o[`margin-${s}`] = len(st.margin[s]); }); }
    if (st.before !== undefined) { o['margin-top'] = `${st.before}pt`; }
    if (st.after !== undefined) { o['margin-bottom'] = `${st.after}pt`; }
    if (st.indent !== undefined) { o['margin-left'] = `${st.indent}pt`; }
    if (st.indentRight !== undefined) { o['margin-right'] = `${st.indentRight}pt`; }
    if (st.firstLine !== undefined) { o['text-indent'] = `${st.firstLine}pt`; }
    if (st.padding) { o.padding = ['top', 'right', 'bottom', 'left'].map((s) => len(st.padding[s])).join(' '); }
    if (st.width) { o.width = len(st.width); }
    if (st.height) { o.height = len(st.height); }
    if (st.radius) { o['border-radius'] = len(st.radius); }
    if (st.wrap !== undefined) { o['white-space'] = st.wrap ? 'normal' : 'nowrap'; }
    if (st.border) {
        if (st.border.all) { o.border = edgeCss(st.border.all); }
        ['top', 'right', 'bottom', 'left'].forEach((s) => { if (st.border[s]) { o[`border-${s}`] = edgeCss(st.border[s]); } });
    }
    return o;
};
// "a:b; c:d" plus changes -> "a:b; c:d"
const merge = (style, css) => {
    const map = new Map();
    (String(style || '').match(/(?:"[^"]*"|'[^']*'|\([^)]*\)|[^;])+/g) || []).forEach((p) => { const i = p.indexOf(':'); if (i > 0) { map.set(p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim()); } });
    Object.keys(css).forEach((k) => {
        map.delete(k);
        if (k === 'border') { ['top', 'right', 'bottom', 'left'].forEach((s) => map.delete(`border-${s}`)); }
        if (k === 'background-color') { map.delete('background'); }
        if (css[k] !== '') { map.set(k, css[k]); }
    });
    return [...map].map(([k, v]) => `${k}:${v}`).join('; ');
};

const TEXT = ['color', 'fill', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'caps', 'script', 'spacing'];

module.exports = { parse, only, toCss, merge, color, length, border, TEXT, CSS_OF, NAMES };
