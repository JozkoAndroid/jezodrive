# JezoDrive slide format

How to write Markdown slides for JezoDrive, for people and for Claude. The
Claude connector gives Claude the basics in its tool description and this
whole guide when it reads the document "slides guide".

## Basics

- One Markdown document is one deck. A line with only `---` starts a new slide.
- Everything CryptPad's Markdown supports works: headings, lists, tables,
  images from the drive, code blocks, ` ```mermaid `, ` ```mathjax `,
  ` ```markmap `.
- Start each slide with one `#` heading. It is centred.

## Auto-fit

- A slide that is too full shrinks its text until it fits, down to half size.
- If it still does not fit, the editor marks it with a red bar at the top and a
  warning that names the slide. Presentations never show the mark.
- Half size is hard to read. Aim for 6 bullets or about 60 words per slide.
  Split the slide rather than relying on auto-fit.

## Themes

One comment anywhere in the deck sets the look of every slide:

```markdown
<!-- theme: paper -->
```

| Theme | Look |
| --- | --- |
| `default` (or no comment) | The text and background colours from the Theme menu |
| `paper` | Warm off-white, serif headings, brick-red accents |
| `midnight` | Dark navy, light text, amber accents |
| `chalk` | Chalkboard green, chalk-yellow headings |
| `bold` | White, left-aligned heavy headings, blue bar; title slides in solid blue |

People can also pick one in Theme > Design; it writes the same comment.

## Layouts

A comment inside a slide sets its layout. Put it on its own line, usually first.

| Layout | What it does |
| --- | --- |
| `<!-- layout: title -->` | Everything centred, bigger heading. For the first slide and section breaks. The line after the heading is a muted subtitle. |
| `<!-- layout: columns -->` | Headings at the top stay full width; the rest is split into columns. |
| `<!-- layout: image-left -->` | The first image (or diagram, or embed) fills the left half; everything else goes on the right, centred vertically. |
| `<!-- layout: image-right -->` | The same, image on the right. |

- Columns split where a `<!-- column -->` line is. Two markers make three
  columns. A slide with markers but no layout comment becomes columns too.
  Without markers, `columns` splits the blocks in half.
- Leave a blank line before and after each comment line.
- `<!-- style: background-color:#23392F; color:#fff -->` gives one slide its own
  look: `background-color`, `background`, `color`, `font-family`, `text-align`.
- Unknown names are ignored. Comments inside code blocks do nothing.
- Theme > Design sets the layout of the slide with the cursor.

````markdown
<!-- layout: columns -->
# Light vs dark reactions

**Light reactions**

- In the thylakoids
- Make ATP and oxygen

<!-- column -->

**Calvin cycle**

- In the stroma
- Makes glucose
````

## Print and PDF

File > Print gives one 16:9 page per slide, laid out exactly as on screen
(theme, layouts, auto-fit). Choose "Save as PDF" in the print dialog. Embeds
are printed as they look after loading, not in the state someone clicked them
into. Safari ignores the 16:9 page size and prints on A4 or Letter.

## Interactive embeds

A ` ```embed ` block is a small web page that runs inside the slide: buttons,
quizzes, charts, simulations, anything in HTML, CSS and JavaScript.

````markdown
# Quick check

```embed 50
<style>
  body { text-align: center; }
  button { padding: 0.2em 1em; margin: 0 0.3em; border-radius: 0.3em; }
</style>
<p>What is 7 × 8?</p>
<button onclick="answer(54)">54</button>
<button onclick="answer(56)">56</button>
<p id="out"></p>
<script>
  function answer(n) {
    document.getElementById('out').textContent = n === 56 ? 'Correct' : 'Try again';
  }
</script>
```
````

- `50` is the height in percent of the slide (10 to 100, default 60). The
  width is the full slide width, or the column or half it sits in.
- Write HTML as for a page body; a full page with `<html>` works too. Inline
  `<script>` and `<style>` are fine. It always runs in standards mode.
- Defaults: the text is as big as the slide's body text and uses the theme's
  text colour, buttons and inputs use the same font, the background is the
  slide's. Size things in `em` to stay in proportion. Your own CSS overrides
  the defaults.
- Theme colours are CSS variables: `--jd-fg` (text), `--jd-bg` (background),
  `--jd-accent`, `--jd-muted`. Read them in scripts with
  `getComputedStyle(document.documentElement).getPropertyValue('--jd-accent')`,
  for example for chart colours. The embed restarts when the theme changes.
- Libraries: load them from `cdn.jsdelivr.net`, `unpkg.com` or
  `cdnjs.cloudflare.com` with a normal `<script src>`. Other hosts work only if
  they send `Cross-Origin-Resource-Policy: cross-origin`, or for ES modules
  (`<script type="module">`, `import`) if they send CORS headers (esm.sh does).
  Example: `<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>`.
- For charts that fill the embed: `body { margin: 0; height: 100vh }`, the
  canvas at 100% width and height, and Chart.js `maintainAspectRatio: false`.
- The embed is sandboxed. It cannot read the rest of the slides, cookies or
  storage: `localStorage` and `document.cookie` throw, so keep state in
  variables. Popups, form submission and navigating the slide page are blocked.
- It restarts when its own code changes. Editing other slides normally leaves
  it running.
- Clicking into an embed gives it the keyboard; arrow keys then go to the
  embed. Click outside it to move between slides again.
- Embeds can load anything from the internet, which tells those servers the
  viewer's IP address. Prefer the CDNs above.

## Documents from your drive

An ` ```embed ` block that holds only a JezoDrive document link shows that
document on the slide instead of running code. In the editor: put the cursor
where it should go, press **Embed** (after Insert) and choose the document.

````markdown
# Notes from last lesson

```embed 60
https://jezodrive.duckdns.org/pad/#/2/pad/view/…/
```
````

- Works for rich text, code and Markdown documents, kanban boards and other
  Markdown slides. Other kinds (office files, sheets, forms, whiteboards)
  show a card with an **Open** button instead.
- Read only and scrollable on the slide. Each embed has a header with the
  document's name, **Refresh** and **Open** (opens it in its own app; anyone
  whose drive has the document's edit link gets the editable version).
- Changes made to the document show up by themselves within about 30
  seconds, while the slide is on screen. The scroll position is kept.
- A code document in HTML mode runs as a live page, like an ordinary embed.
  Markdown code documents are rendered; other languages are highlighted.
- Use the **view** link (Share > View only): everyone who can see the slides
  can see the link. Embed inserts the view link for you, and documents
  without one cannot be embedded.
- **Kanban boards** are the exception: Embed inserts their **edit** link, so
  everyone who sees the slides can open the board with Open and work on it
  (no account needed). For a board others should only see, paste its view
  link instead.
- A deleted or password protected document shows "Document not available".
- Only documents on this server can be embedded. Viewers need no account,
  just the slide link.
- Live documents work in Markdown slides only, not in the Presentation
  (PowerPoint) editor.

## Checklist for Claude

1. One idea per slide, a `#` heading on each, `---` between slides.
2. At most about 6 bullets or 60 words per slide.
3. Set a theme once at the top; use `title` for the first slide and
   `columns`/`image-left`/`image-right` where they help.
4. Embeds: no fixed pixel font sizes, theme colours from the `--jd-*`
   variables, libraries from the CDNs above, no `localStorage`, no cookies, no
   popups.
5. Give each embed a height that leaves room for the heading (50 to 75).
6. Creating or changing slides answers with the text check (length,
   headings, themes, layouts); fix what it reports. Run `check_document` only
   for decks with interactive embeds or when the owner asks how it looks: it
   renders the deck (10 to 30 s), says which slides shrank and which embeds
   failed, and with `pictures: true` (and `slides` to pick a few) shows them.
