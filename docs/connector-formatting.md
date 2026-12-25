# JezoDrive format guide

Everything `edit_document` can change besides words. Claude reads this with
`read_document` "format guide". The same edits work in `create_document`
(`edits`), so a document can be made and styled in one call.

One edit = **where** + **what**:

| Where (one of) | |
| --- | --- |
| `old_text` | exact words, inside one paragraph, cell or label |
| `cell` | Excel: `B3`, `A1:D1`, `B:B`, `3:3`, `Sheet2!A1`, several with commas |
| `slide` | slide number (slides, PowerPoint) |
| `target` | a part, see each type below |

| What (any of) | |
| --- | --- |
| `new_text` | the new words |
| `style` | CSS, see next section |
| `action` | something to do, see each type below |

All edits of one call are saved together. If one fails, nothing is saved and
the error says which one and why. Up to 60 edits a call.

## style

Normal CSS, `name:value; name:value`. Colours: `#1F4E79`, `rgb()`, names, or
`none` to take a colour away. Lengths: pt, px, cm, mm, in.

- Words: `color`, `background`, `font-family`, `font-size`, `font-weight`,
  `font-style`, `text-decoration` (underline, line-through), `text-transform`,
  `letter-spacing`, `vertical-align` (sub, super). Short forms work: `bold`,
  `italic`, `underline`.
- Paragraphs: `text-align`, `line-height`, `margin-top`, `margin-bottom`,
  `margin-left` (indent), `text-indent`, `border`, `border-bottom`...
- Boxes, cells, tables: `width`, `height`, `border`, `border-inside`,
  `vertical-align`, `padding`, `white-space`.
- Extra: `number-format` (Excel: `0.00 €`, `0%`, `dd.mm.yyyy`), `left`, `top`,
  `border-radius`, `transform:rotate(15deg)`, `shape`, `layout`, `theme`,
  `accent`, `size` (page), `columns`, `page-break-before`.

A style that does not fit the place is refused with the list that does.

## Word

- target: all, title, headings, "heading 2", paragraphs, lists, quotes, links,
  tables, "table 1", "table 1 header", "table 1 row 2", "table 1 rows 2-4",
  "table 1 column 2", "table 1 cell B2", page, header, footer
- page: `size:A4 landscape; margin:2cm; columns:2`
- header, footer: `new_text` with `{page}` and `{pages}`, plus style
- action with old_text: "page break", delete, contents (table of contents),
  "chart column" / bar / line / pie (`new_text`: a Markdown table; it goes
  after old_text)
- action with a table as target: "add row", "add row above", "add column",
  "delete row", "delete column", "delete table", merge

## Excel

- place: `cell`, or target "sheet" / "sheet Name"
- action: merge, unmerge, "insert rows 2", "insert columns 1", "delete rows",
  "delete columns", freeze (all above and left of the cell stays), unfreeze,
  autofit, "sort asc by B", "sort desc by B", filter, unfilter, table, clear,
  "clear formatting", "chart column A1:B6" (bar, line, pie, area; `cell` is
  where it goes), "delete charts", "rename to Name", "add sheet",
  "delete sheet", "move to 1", hide, show
- Columns widen by themselves so numbers fit.

```json
[{"cell":"A1:D1","style":"background:#1F4E79; color:white; font-weight:bold"},
 {"cell":"B2:D20","style":"number-format:#,##0.00 €"},
 {"cell":"A2","action":"freeze"},
 {"cell":"F2","action":"chart column A1:B6","new_text":"Costs"}]
```

## PowerPoint

- target "theme" (whole deck): `background:#0F1626; color:#E8EBF2;
  accent:#F5B942 #4F9DDE; font-family:Georgia`. Text colours adapt by
  themselves when only the background is given.
- target: titles, texts, all; with `slide`: title, body, "shape 2" (numbers
  from read_document with `formatting`), "table 1", "table 1 row 1"
- slide style: `background`, `layout`
- shapes: `left`, `top`, `width`, `height`, `background`, `border`,
  `border-radius`, `transform`, `shape`
- action with slide: "add text", "add rectangle", "add rounded rectangle",
  ellipse, triangle, diamond, arrow, star, line (`new_text`: its words),
  "chart column" / bar / line / pie (`new_text`: Markdown table),
  "move to 3", duplicate, delete, hide, show; on a shape: front, back, delete

## Slides (Markdown)

- target "theme" (whole deck): `theme:midnight` (or paper, chalk, bold), or own
  colours: `background:#0F1626; color:#E8EBF2; accent:#F5B942;
  font-family:Georgia`
- target: headings, "heading 2", paragraphs, bullets, quotes, links, code,
  tables, images: every slide. "slide 2 title": only there.
- `slide` + style: `background`, `color`, `font-family`, `text-align`,
  `layout:title` (or columns, image-left, image-right)
- `slide` + action: "move to 3", duplicate, delete. `slide` + new_text writes
  that slide again.
- old_text + style: words. Sizes: `1.3em` is 1.3 times the normal text.

## Rich text

- target: all, title, headings, "heading 2", paragraphs, lists, quotes, links,
  code, images, tables and "table 1 ..." as in Word
- action: delete (with old_text: that paragraph); on tables "add row",
  "add column", "delete row", "delete column", "delete table"

## Markdown documents

- old_text, or target headings, "heading 2", paragraphs, lists: text styles and
  `text-align`. They become `<span style>` in the text.
- Code documents are plain text and have no formatting.

## Kanban

- old_text or target "card Title", "board Title", cards, boards
- style: `background` with one of red, orange, yellow, light green, green,
  cyan, blue, purple, or none (the nearest one is taken)
- action: "move to Done" (card), "move to 1" (its place), delete

## Diagrams

- old_text (a box label), or target boxes, lines, page, "A -> B" (one line)
- boxes: `background`, `color`, `border`, `font-size`, `font-family`,
  `border-radius`, `shape` (box, rounded, pill, circle, diamond, database,
  cloud, note, document, person, hexagon, parallelogram), `width`, `height`,
  `left`, `top`
- lines: `color`, `border:2px dashed red`, `shape` (straight, curved,
  orthogonal); new_text writes the label
- action: add (old_text: the box it hangs on, new_text: label), connect,
  disconnect (target "A -> B"), delete (a mind map branch goes with all
  below it), "layout down" / right / up / left / mindmap
- Own colours stay when the diagram is arranged again.
