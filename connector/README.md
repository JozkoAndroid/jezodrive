# JezoDrive connector for Claude

Lets Claude (claude.ai, the desktop and mobile apps, and Claude Code) read,
write and create documents in JezoDrive. It is an MCP server with its own
sign-in, running next to CryptPad on the same server.

## What Claude can reach

- Everything in one shared folder of yours, called "Claude" below, including
  its sub-folders.
- Any other document whose link you paste into the chat.
- Nothing else: not the rest of your drive, not your account.

Claude can list, read, edit, rewrite and create slides, Markdown, code,
rich text, kanban boards, diagrams (mind maps and flowcharts) and Word,
Excel and PowerPoint documents (the ones made in JezoDrive's Office
editors). It cannot delete anything.

Claude can also read uploaded files: PDF (text, not scans), Word, PowerPoint
(with speaker notes), Excel (with formulas), OpenDocument, text and code
files, and images (it sees the picture). Uploaded files cannot be changed.
Old `.doc`, `.xls` and `.ppt` files must be saved in the new format first.

Word, Excel and PowerPoint documents made in JezoDrive (`lib/office/`) are
read and written by OnlyOffice's own document engine, run in Node without a
browser. The engine stays open for a few minutes (6 on a small server, 20
otherwise; `JD_OFFICE_WARM_MIN`) and keeps the last document, so the first call
costs about 0.4 s of CPU and every further change under 0.1 s. Its compiled
code is kept in `office-cache` in the data folder. It uses about 250 MB while
open and gives that back before a diagram picture. It needs the Office editors
installed (`OFFICE=yes`).

- Word reaches Claude as Markdown (headings, lists, bold, italic, links,
  tables). Edits keep the formatting around them; text without a "- " or
  "#" keeps its paragraph type. A rewrite loses what Markdown cannot show.
- Excel: one Markdown table per sheet, row numbers in the first column,
  formulas as `=SUM(B2:B3) → 70`. A formula copied down a column shows once;
  the cells below show `=↑ → value`, and rows that read the same share one
  line (`81-139`), which keeps big sheets short. Both forms can be written
  back. Claude edits cells (`cell: "B3"`, a
  value, a formula or a whole table from there) or rewrites named sheets;
  sheets it does not name stay as they are.
- PowerPoint: `## Slide n`, `# Title`, bullets, tables, `Notes:`. Claude
  edits text in place (formatting kept) or replaces, adds and deletes
  whole slides (new slides use the deck's own layouts).
- Documents made with an older Office editor version must be opened once
  in JezoDrive (that updates them) before Claude can change them.

Diagrams reach Claude as text. A mind map is a Markdown outline (`# Centre`,
`- Branch`, indented `- Sub-branch`); anything else is a Mermaid flowchart
(`flowchart TD`, `A[Box] --> B{Question?}`, `-->|yes|` for a label on a
line). When Claude writes one, JezoDrive lays it out with colours (mind map:
branches left and right of the centre; flowchart: top to bottom or left to
right, loops go round the side). Long text wraps inside its box. Changing a
label keeps the layout and anything moved by hand; a label that needs more
room makes its box bigger (on a layout JezoDrive made, the page is laid out
again so nothing overlaps); rewriting lays it out again. Diagrams with several
pages show each page under `<!-- page n: name -->`. draw.io XML is also
accepted and drawn exactly as written, but Claude is told to use it only for
exact positions: writing coordinates takes Claude minutes, the outline
seconds. Broken or partial XML is refused with an error.

`/jd-status.json` lists the last 40 tool calls (tool, seconds, characters in
and out, time; no titles or ids). The gaps between calls are the time Claude
spent writing, the seconds are the server's.

Rich text and kanban boards reach Claude as Markdown. When Claude rewrites a
rich text document, blocks that read the same as before keep their colours
and alignment; edits only touch the words that change.

Claude can change how things look, not only the words: colours, fonts, sizes,
alignment, borders, page setup, themes, tables, charts, shapes, rows, columns,
slides, box and line styles, card colours. One rule for every type: an edit
says where (`old_text`, `cell`, `slide` or `target`) and what (`new_text`,
`style` as normal CSS, `action` such as `merge` or `add row`). The full list
is [`docs/connector-formatting.md`](../docs/connector-formatting.md), which
Claude reads as "format guide". The code: `lib/css.js` (styles), `lib/place.js`
(places and actions), `lib/look.js` (rich text, slides, Markdown, kanban),
`lib/diagram.js`, `lib/office/look.js` (Word, Excel, PowerPoint).

## Set up (once)

1. On the server, choose the connector password:
   ```bash
   sudo jezodrive-connector set-password
   ```
   This password is only for connecting Claude. Make it different from your
   JezoDrive password (why: see "Why a separate password" below).
2. In JezoDrive, log in and create a shared folder named `Claude`
   (New > Shared folder).
3. Right-click the folder > Share > Link > choose **Edit** > Copy link.
4. On the server, save the link:
   ```bash
   sudo jezodrive-connector set-folder
   ```
   Paste the link when asked (it is not shown). The command checks that the
   folder opens.
5. Check:
   ```bash
   sudo jezodrive-connector status
   ```

Never paste the password or the folder link into a chat.

## Add it to Claude

claude.ai, desktop and mobile:

1. Settings > Connectors > Add custom connector.
2. Name: `JezoDrive`. URL: `https://jezodrive.duckdns.org/claude/mcp`.
3. Add, then Connect. A JezoDrive page asks for the connector password.
4. In a chat, turn the connector on from the tools menu if it is off.

Claude Code:

```bash
claude mcp add --transport http jezodrive https://jezodrive.duckdns.org/claude/mcp
```

Then run `/mcp` inside Claude Code, pick `jezodrive` and sign in in the browser.

Claude stays signed in. The sign-in lasts 60 days from the last use.

## Why a separate password

- Your JezoDrive password never leaves your browser. It turns into the keys
  that unlock your account, and the server never sees it, so the server
  cannot check it for Claude.
- The connector holds only the link to your Claude folder. With the separate
  password, Claude can reach that folder and nothing else of your account.
- You can change it or sign Claude out without touching your account.

## Why it stays connected

- Sign-in pages under way survive a restart of the connector: the page
  carries its own signed request, and codes are kept in `state.json`.
- When Claude renews its access and the answer is lost, the old renewal
  token works for 2 more minutes, so Claude does not have to sign in again.
- Deploys restart the connector only when its code or settings changed.
- The MCP endpoint keeps no session, so any call can go to a fresh process.

## Take access away

- Sign out every Claude client: `sudo jezodrive-connector sign-out`.
- Stop the connector completely:
  `sudo systemctl disable --now jezodrive-connector`.
- Make the saved folder link useless: in JezoDrive open the folder's
  Access settings and change its password (your own folder only). Then save
  the new link with `set-folder`.

## Tools Claude sees

| Tool | What it does |
| --- | --- |
| `list_documents` | Lists the folder, newest first. Can filter by title and search inside documents. Only needed to browse: every other tool takes a title. |
| `read_document` | Returns a document or uploaded file as text (or a picture), with its links. Long text comes in parts of 40,000 characters. With `formatting` it also lists fonts, colours, sizes and shapes. `slides guide` returns [`docs/slides-format.md`](../docs/slides-format.md), `format guide` [`docs/connector-formatting.md`](../docs/connector-formatting.md). |
| `edit_document` | `edits`: changes words, look and structure in one place each (the usual way; up to 60 in one save). `text`: replaces the whole document; title and settings are kept, old versions stay in History. |
| `create_document` | Creates slides, Markdown, code, rich text, a kanban board, a diagram (mind map or flowchart) or a Word, Excel or PowerPoint document. Can create it in a sub-folder and style it in the same call (`edits`). |
| `check_document` | Optional. Slides: renders the deck in the real slide app (10 to 30 s): which slides shrank or do not fit, which embeds failed; with `pictures`, also pictures of the slides (off on the 1 GB server). Diagrams: a picture of each page (up to 6) drawn by draw.io's own engine, in 1 to 3 seconds (a few more on the 1 GB server, where Chromium starts only with 350 MB free and closes right after), nothing loaded from the internet. |

A document is named by its id, its link or its title (part of the title is
enough when it fits one document; if it fits several, Claude gets the list).
After slides or a diagram are created or changed, the reply already carries
a quick check (slides: length, headings, themes, layouts; diagrams: text
bigger than its box, boxes on top of each other, long line labels, lines to
nowhere), so no extra call is needed. A save that JezoDrive does not confirm
within 20 seconds is reported as "probably saved, read before trying again";
a new document is always filed once, so a retry cannot make a copy.

Five tools, so Claude asks for at most five permissions. In Claude:
Settings > Connectors > JezoDrive, set the tools to "Always allow" once and
Claude never asks again. Claude is told to open only documents you name or
link and to create documents only when you ask for one.

Writes go through ChainPad with the same JSON merge the browser uses. If you
type in a document while Claude edits it, both changes are kept.

## How it works

- `server.js`: Express app.
  - `/claude/mcp`: the MCP endpoint (Streamable HTTP, stateless).
  - `/claude/oauth/*`: OAuth 2.1 with dynamic client registration, PKCE,
    refresh-token rotation and a password sign-in page.
  - `/.well-known/oauth-*`: discovery documents.
- `lib/drive.js`, `lib/pads.js`: read and write pads with CryptPad's own client
  code (`src/common`, chainpad, chainpad-netflux, chainpad-listmap), over
  CryptPad's websocket on `127.0.0.1:3000`.
- `lib/formats.js`: converts each document type to text and back.
- `lib/files.js`: downloads an uploaded file's encrypted blob, decrypts it
  and extracts the text (unpdf, mammoth, fflate).
- `lib/render.js`: slide previews. A headless Chromium (playwright-core)
  opens the deck's view link and measures and photographs each slide.
  - `deploy-steps.sh` installs Chromium in `/opt/jezodrive-browsers`.
  - It needs about 200 MB of memory while it works and closes after 5
    minutes without use. Set `JD_RENDER=off` in
    `/etc/jezodrive/jezodrive.env` to switch it off on a small server.
  - The deploy health check prints a "slide previews" line.
- `lib/auth.js`: the OAuth provider and the sign-in page (same look as the
  drive's sign-in pages, English, German or Slovak from the browser).
  Tokens and codes are stored only as SHA-256 hashes.
  - Redirects are only allowed to claude.ai, claude.com and loopback
    addresses.
  - After 5 wrong passwords, sign-in is locked for 15 minutes.
- `cli.js`: the owner commands above.
- Service: `deploy/systemd/jezodrive-connector.service`, user `jdconnector`,
  port 3100. Data is in `/var/lib/jezodrive-connector`:
  - `config.json`: password hash and folder link.
  - `state.json`: clients, token and code hashes, the key that signs open
    sign-in pages.
  - This folder is not backed up. If it is lost, run the set-up again.
- nginx sends `/claude/` and `/.well-known/oauth-` to it
  (`deploy/nginx/jezodrive.conf.template`).

Your account pins the pads Claude creates the next time your drive is open.
Nothing is removed for not being used (docs/STORAGE.md, "Deleting").

## Tests

```bash
npm test                      # unit tests, no server needed
JD_PUBLIC_URL=http://localhost:8080 JD_TEST_PASSWORD='...' npm run e2e
```

Optional for the end-to-end test: `JD_RENDER=off` skips the preview step, and
`JD_TEST_FILE=name.pdf` also reads an uploaded file with that name.

The end-to-end test needs a running JezoDrive and connector. It follows the
same steps as Claude: discovery, registration, sign-in, tokens, every tool and
refresh. It also runs the SDK's own OAuth client, which Claude Code uses.
