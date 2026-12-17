# JezoDrive slide format

How to write Markdown slides for JezoDrive, for people and for Claude. The
Claude connector (phase 4) gives Claude this guide.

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

## Interactive embeds

A ` ```embed ` block is a small web page that runs inside the slide: buttons,
quizzes, charts, simulations, anything in HTML, CSS and JavaScript.

````markdown
# Quick check

```embed 70
<!doctype html>
<html>
<style>
  body { margin: 0; font: 6vh system-ui, sans-serif; text-align: center; }
  button { font: inherit; padding: 0.2em 1em; margin: 0 0.3em; border-radius: 0.3em; }
</style>
<body>
  <p>What is 7 × 8?</p>
  <button onclick="answer(54)">54</button>
  <button onclick="answer(56)">56</button>
  <p id="out"></p>
  <script>
    function answer(n) {
      document.getElementById('out').textContent = n === 56 ? 'Correct' : 'Try again';
    }
  </script>
</body>
</html>
```
````

- `70` is the height in percent of the slide (10 to 100, default 60). The
  width is always the full slide width.
- Write a complete HTML page. Inline `<script>` and `<style>` are fine.
- Size text and elements with `vh`/`vw`: inside an embed they are relative to
  the embed, so it scales from the small editor preview to full screen.
  Buttons and inputs do not inherit the page font: give them `font: inherit`.
- Libraries: load them from `cdn.jsdelivr.net`, `unpkg.com` or
  `cdnjs.cloudflare.com` with a normal `<script src>`. Other hosts work only if
  they send `Cross-Origin-Resource-Policy: cross-origin`, or for ES modules
  (`<script type="module">`, `import`) if they send CORS headers (esm.sh does).
  Example: `<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>`.
- The embed is sandboxed. It cannot read the rest of the slides, cookies or
  storage: `localStorage` and `document.cookie` throw, so keep state in
  variables. Popups, form submission and navigating the slide page are blocked.
- It restarts when its own code changes. Editing other slides normally leaves
  it running.
- Clicking into an embed gives it the keyboard; arrow keys then go to the
  embed. Click outside it to move between slides again.
- Embeds can load anything from the internet, which tells those servers the
  viewer's IP address. Prefer the CDNs above.
- Not tested yet: how embeds look in print and PDF export.

## Checklist for Claude

1. One idea per slide, a `#` heading on each, `---` between slides.
2. At most about 6 bullets or 60 words per slide.
3. Embeds: complete HTML page, `vh`/`vw` sizes, libraries from the CDNs above,
   no `localStorage`, no cookies, no popups.
4. Give each embed a height that leaves room for the heading (60 to 75).
