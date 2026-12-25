// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a change goes (target) and what it does besides text and look
// (action), written as short plain words and turned into plain objects.
'use strict';

const num = (s) => (s === undefined ? undefined : Number(s));
const range = (o, a, b) => { o.from = Number(a); o.to = Number(b || a); return o; };
const colNum = (s) => s.toUpperCase().split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

const HELP = {
    doc: 'all, headings, "heading 2", title, paragraphs, lists, quotes, links, tables, "table 1", "table 1 header", "table 1 row 2", "table 1 rows 2-4", "table 1 column 2", "table 1 cell B2", page, header, footer',
    sheet: 'give cell, for example A1:D1, B:B, 3:3 or Sheet2!A1; or target "sheet" / "sheet Name"',
    presentation: 'theme, titles, texts, all, or with slide: title, body, "shape 2" (numbers from read_document with formatting), "table 1", "table 1 row 1"',
    pad: 'all, headings, "heading 2", title, paragraphs, lists, quotes, links, code, images, tables, "table 1", "table 1 header", "table 1 row 2", "table 1 column 2", "table 1 cell B2"',
    slide: 'deck, headings, paragraphs, bullets, links, code, tables, images, "slide 2", "slide 2 title"; or old_text for words',
    code: 'headings, "heading 2", paragraphs, lists; or old_text for words',
    kanban: '"card Title", "board Title", cards, boards, all; or old_text with a card or board title',
    diagram: 'all, boxes, lines, page, "A -> B" for one line; or old_text with a box label',
};

// "table 2 row 3", "slide 2 title", "heading 1"... -> { what, n, part, from, to, slide }
const place = (target, app) => {
    const raw = String(target || '').trim();
    let t = raw.toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, ' ');
    const out = {};
    let m = /^slide (\d+)(?: |, ?|: ?|$)/.exec(t);
    if (m) {
        out.slide = Number(m[1]);
        t = t.slice(m[0].length).trim();
        if (!t) { out.what = 'slide'; return out; }
    }
    if ((m = /^tables?(?: (\d+))?(?: (header|first row|last row|rows?|columns?|cells?)(?: ([a-z]?\d+|[a-z])(?: ?[-:] ?([a-z]?\d+|[a-z]))?)?)?$/.exec(t)) || (m = /^table( header)$/.exec(t))) {
        if (m.length === 2) { m = [m[0], undefined, 'header']; }
        out.what = 'table';
        if (m[1]) { out.n = Number(m[1]); }
        const part = (m[2] || '').replace(/s$/, '');
        const index = (s) => (/^[a-z]$/.test(s) ? colNum(s) : Number(s));
        if (part === 'header' || part === 'first row') { out.part = 'row'; range(out, 1); } else if (part === 'last row') { out.part = 'last'; } else if (part === 'row' || part === 'column') {
            if (!m[3]) { throw new Error(`target "${raw}": say which ${part}, for example "table 1 ${part} 2".`); }
            out.part = part;
            range(out, index(m[3]), m[4] && index(m[4]));
        } else if (part === 'cell') {
            const a = /^([a-z])(\d+)$/.exec(m[3] || '');
            const b = /^([a-z])(\d+)$/.exec(m[4] || m[3] || '');
            if (!a || !b) { throw new Error(`target "${raw}": write the cell like "table 1 cell B2".`); }
            Object.assign(out, { part: 'cell', c1: colNum(a[1]), r1: Number(a[2]), c2: colNum(b[1]), r2: Number(b[2]) });
        }
        return out;
    }
    if ((m = /^headings? ([1-6])$/.exec(t))) { out.what = 'heading'; out.n = Number(m[1]); return out; }
    if ((m = /^(?:shape|box|object|picture|image|chart) (\d+)$/.exec(t)) && app === 'presentation') { out.what = 'shape'; out.n = Number(m[1]); return out; }
    if ((m = /^sheet(?: (.+))?$/.exec(t)) && app === 'sheet') { out.what = 'sheet'; if (m[1]) { out.name = raw.replace(/^sheet\s+/i, '').replace(/^["']|["']$/g, ''); } return out; }
    if ((m = /^(card|board) (.+)$/.exec(t)) && app === 'kanban') { out.what = m[1]; out.name = raw.replace(/^\s*(card|board)\s+/i, '').replace(/^["']|["']$/g, ''); return out; }
    if ((m = /^(.+?)\s*(?:->|→|--+>?)\s*(.+)$/.exec(raw)) && app === 'diagram') { out.what = 'line'; out.a = m[1].trim(); out.b = m[2].trim(); return out; }
    const WORDS = {
        all: /^(all|everything|document|whole document|text|all text)$/, headings: /^headings?$/, title: /^title$/, titles: /^(titles|all titles|slide titles)$/,
        subtitle: /^subtitle$/, body: /^(body|content)$/, paragraphs: /^(paragraphs?|body text|normal text|texts?)$/, lists: /^(lists?|bullets?|list items?)$/,
        quotes: /^(quotes?|blockquotes?)$/, links: /^links?$/, code: /^code( blocks?)?$/, page: /^(page|pages|page setup|canvas)$/, header: /^(page )?header$/, footer: /^(page )?footer$/,
        theme: /^(theme|deck|presentation|slides|all slides)$/, cards: /^(cards|all cards)$/, boards: /^(boards|all boards|columns)$/, boxes: /^(boxes|all boxes|shapes)$/, lines: /^(lines|all lines|arrows|edges)$/, images: /^images?$/,
    };
    const hit = Object.keys(WORDS).find((k) => WORDS[k].test(t));
    if (hit) { out.what = app === 'presentation' && hit === 'paragraphs' ? 'body' : hit; return out; }
    throw new Error(`target "${raw}" is not known here. Possible: ${HELP[app] || HELP.doc}.`);
};

// Excel ranges: "A1:D1", "Sheet2!B:B", "3:5", "A1, C1:C4" -> [{ sheet, a1 }]
const ranges = (text) => {
    let sheet;
    return String(text || '').split(/,(?=(?:[^']*'[^']*')*[^']*$)/).map((s) => s.trim()).filter(Boolean).map((s) => {
        const m = /^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?(.+)$/.exec(s);
        const a1 = m[3].replace(/\$/g, '').replace(/\s+/g, '').toUpperCase();
        if (m[1] || m[2]) { sheet = (m[1] ? m[1].replace(/''/g, "'") : m[2]).trim(); }
        if (!/^([A-Z]{1,3}\d{1,7}(:[A-Z]{1,3}\d{1,7})?|[A-Z]{1,3}(:[A-Z]{1,3})?|\d{1,7}(:\d{1,7})?)$/.test(a1)) { throw new Error(`"${s}" is not a cell range. Write A1, A1:D5, B:B (columns) or 3:3 (rows), with "Sheet name!" in front when needed.`); }
        return { sheet, a1: /^([A-Z]{1,3}|\d{1,7})$/.test(a1) ? `${a1}:${a1}` : a1 };
    });
};

const CHART = {
    column: 'bar', columns: 'bar', bar: 'horizontalBar', bars: 'horizontalBar', 'stacked column': 'barStacked', 'stacked bar': 'horizontalBarStacked', line: 'lineNormal', lines: 'lineNormal',
    pie: 'pie', doughnut: 'doughnut', donut: 'doughnut', area: 'area', scatter: 'scatter',
};
const CHART_RE = /^(?:add |insert )?(?:an? )?(?:(stacked column|stacked bar|columns?|bars?|lines?|pie|doughnut|donut|area|scatter) chart|chart(?:[: ]+(stacked column|stacked bar|columns?|bars?|lines?|pie|doughnut|donut|area|scatter))?)(?: (?:of |from )?(.+))?$/;
const SHAPES = {
    text: 'rect', 'text box': 'rect', textbox: 'rect', rectangle: 'rect', box: 'rect', shape: 'rect', 'rounded rectangle': 'roundRect', ellipse: 'ellipse', circle: 'ellipse', oval: 'ellipse', triangle: 'triangle',
    diamond: 'diamond', arrow: 'rightArrow', 'right arrow': 'rightArrow', 'left arrow': 'leftArrow', 'up arrow': 'upArrow', 'down arrow': 'downArrow', star: 'star5', chevron: 'chevron', hexagon: 'hexagon', cloud: 'cloud', heart: 'heart', callout: 'wedgeRoundRectCallout', line: 'line',
};
const ACTIONS = {
    sheet: 'merge, unmerge, insert rows 2, insert columns 1, delete rows, delete columns, freeze, unfreeze, autofit, sort asc|desc by B, filter, unfilter, table, clear, clear formatting, chart column|bar|line|pie|area A1:B6, delete charts, rename to Name, add sheet, delete sheet, move to 1, hide, show',
    doc: 'add row [above], add column [left], delete row, delete column, delete table, merge, page break, delete, contents, chart column|bar|line|pie (new_text: Markdown table)',
    presentation: 'add text|rectangle|rounded rectangle|ellipse|triangle|diamond|arrow|star|line, chart column|bar|line|pie (new_text: Markdown table), move to 3, duplicate, delete, hide, show, front, back; for tables: add row, add column, delete row, delete column, merge',
    pad: 'delete, add row [above], add column [left], delete row, delete column, delete table',
    kanban: 'move to Board, delete, move to 1 (boards)',
    slide: 'for a slide: move to 3, duplicate, delete',
    diagram: 'add (new_text: label), connect, disconnect, delete, layout down|right|up|left|mindmap',
};
const action = (text, app) => {
    const raw = String(text || '').trim();
    const t = raw.toLowerCase().replace(/\s+/g, ' ').replace(/[.!]$/, '');
    let m;
    const unknown = () => new Error(`action "${raw}" is not known${ACTIONS[app] ? `. Possible: ${ACTIONS[app]}` : ' for this kind of document'}.`);
    if (!ACTIONS[app]) { throw new Error('This kind of document has no actions: use new_text or style.'); }
    if (/^(sheet|doc|presentation)$/.test(app) && (m = CHART_RE.exec(t))) {
        return { act: 'chart', type: CHART[m[1] || m[2] || 'column'], range: m[3] ? raw.slice(raw.length - m[3].length) : undefined };
    }
    if ((m = /^(?:insert|add) (?:(\d+) )?(rows?|columns?|cols?)(?: (\d+))?(?: (above|before|left|below|after|right))?$/.exec(t))) {
        return { act: 'insert', of: /^row/.test(m[2]) ? 'row' : 'column', count: Number(m[1] || m[3] || 1), where: m[4] ? (/above|before|left/.test(m[4]) ? 'before' : 'after') : undefined };
    }
    if ((m = /^(?:delete|remove) (?:the |this )?(rows?|columns?|cols?|tables?|sheet|charts?|slide)$/.exec(t))) { return { act: 'delete', of: m[1].replace(/s$/, '').replace(/^col$/, 'column') }; }
    if (/^(delete|remove)$/.test(t)) { return { act: 'delete' }; }
    if (/^(un-?merge|split)( cells)?$/.test(t)) { return { act: 'unmerge' }; }
    if (/^merge( cells)?$/.test(t)) { return { act: 'merge' }; }
    if (app === 'sheet') {
        if (/^(freeze|freeze panes)$/.test(t)) { return { act: 'freeze' }; }
        if (/^unfreeze( panes)?$/.test(t)) { return { act: 'unfreeze' }; }
        if (/^auto-?fit( columns)?$/.test(t)) { return { act: 'autofit' }; }
        if ((m = /^sort(?: (asc|ascending|desc|descending))?(?: by ([a-z]{1,3}))?(?: (asc|ascending|desc|descending))?(?: (?:with )?(no )?header)?$/.exec(t))) {
            return { act: 'sort', desc: /^desc/.test(m[1] || m[3] || ''), col: m[2] && colNum(m[2]), header: m[4] ? false : (/header$/.test(t) ? true : undefined) };
        }
        if (/^(filter|auto-?filter|add filter)$/.test(t)) { return { act: 'filter' }; }
        if (/^(unfilter|remove filter)$/.test(t)) { return { act: 'unfilter' }; }
        if (/^(table|format as table|make table)$/.test(t)) { return { act: 'table' }; }
        if (/^clear (formatting|formats?|styles?)$/.test(t)) { return { act: 'clearFormat' }; }
        if (/^clear( contents?| values?)?$/.test(t)) { return { act: 'clear' }; }
        if ((m = /^rename (?:(?:sheet )?to )?(.+)$/.exec(raw.replace(/^rename/i, 'rename').replace(/\bTo\b/, 'to')))) { return { act: 'rename', name: m[1].replace(/^["']|["']$/g, '').slice(0, 31) }; }
        if (/^(add|new|insert) sheet$/.test(t)) { return { act: 'addSheet' }; }
    }
    if ((m = /^move (?:to )?(?:position |slide )?(\d+)$/.exec(t))) { return { act: 'move', to: Number(m[1]) }; }
    if (app === 'kanban' && (m = /^move to (.+)$/i.exec(raw))) { return { act: 'move', board: m[1].replace(/^["']|["']$/g, '') }; }
    if (/^(hide|show|duplicate|front|back)$/.test(t)) { return { act: t }; }
    if (/^(bring to front|send to back)$/.test(t)) { return { act: t.split(' ').pop() }; }
    if (app === 'doc') {
        if (/^(insert |add )?page ?break( before)?$/.test(t)) { return { act: 'pageBreak' }; }
        if (/^(add |insert )?(table of )?contents$/.test(t)) { return { act: 'contents' }; }
    }
    if (app === 'presentation' && (m = /^(?:add|insert) (?:an? )?(.+)$/.exec(t))) {
        const s = SHAPES[m[1]] || SHAPES[m[1].replace(/ shape$/, '')];
        if (s) { return { act: 'add', shape: s, text: /^text/.test(m[1]) }; }
    }
    if (app === 'diagram') {
        if (/^add( box| child)?$/.test(t)) { return { act: 'add' }; }
        if (/^connect$/.test(t)) { return { act: 'connect' }; }
        if (/^(disconnect|delete line)$/.test(t)) { return { act: 'disconnect' }; }
        if ((m = /^(?:layout|direction)[: ]+(down|right|up|left|td|tb|lr|bt|rl|mind ?map)$/.exec(t))) { return { act: 'layout', dir: { down: 'TD', td: 'TD', tb: 'TD', right: 'LR', lr: 'LR', up: 'BT', bt: 'BT', left: 'RL', rl: 'RL' }[m[1]] || 'mindmap' }; }
    }
    throw unknown();
};

module.exports = { place, ranges, action, HELP, ACTIONS, SHAPES, colNum, num };
