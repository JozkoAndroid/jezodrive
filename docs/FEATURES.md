# Feature audit (2026-12-19)

Every app and every button, where the same feature exists more than once,
whether the results match, and one example each. Checked on the local test
server with a script that opens every app and reads every toolbar button and
menu (desktop, English); PDF export was clicked in every app.

## The bar every document shares

| Button | What it does |
| --- | --- |
| Logo | Back to the drive. Windows app: brings the main window to the front (one drive window). Guests (no account): every document they opened from a link is in their drive, kept in that browser |
| Title (pencil) | Rename the document (phones: tap the name) |
| File | Menu below |
| Share | Link for others: edit or view only, with or without an account. **Access** inside it (owners, password, delete, history size) |
| People (1 0) | Who is here: editors and viewers (phones show editors only). The panel always starts closed; the button opens it |
| Initials | Account menu: **Notifications** (count badge on the picture; errors that popped up are kept there until dismissed), Settings, Administration (admins), About, Log out; **More** opens Documentation, Home page, Log out everywhere (Teams too, only for accounts that already belong to a team). A click anywhere else, also into the document (Office, rich text), closes the menu |

**One row**: in every document and uploaded file (PDF, images...) the
whole bar is one 48 px row: small logo, name, Saved, File, the app's own
buttons (Insert, Tools, Theme, Embed, Preview, Present...), Share, people,
profile. Phones show File and Share as icons. When the app's buttons would
leave the name less than 140 px they first become icons (phones), then go
behind **...** (More), which shows them with their words as a second line;
picking one closes it again (a submenu keeps it open). More only appears when
it saves room. The old ^ button (hide the second row) is gone. Inside
Office there is one profile picture (ours). Phones and tablets start with
Office's left and right icon bars hidden (View > Left panel / Right panel
brings them back, remembered on that device); phones also show only
Office's tab row until a tab is tapped (View > Always show toolbar keeps
the tools open).

**File menu** (same order in every app): New, Save as template,
History, Import a template, Import, Make a copy, Export, **Save as PDF**
(office) or **Save as PDF or print** (all others), Move to trash,
Properties, Help.

## Apps and their own buttons

| App | Own buttons | Export formats | PDF |
| --- | --- | --- | --- |
| Markdown slides | Click a word on the slide to change it (the cursor jumps to it in the text; on a phone the editor opens). Pictures written into the text show as a small “image” chip. Theme chip (shows the deck's theme; opens Design: theme, layout of the slide, and under More: Options, text and background colours with the Default theme, editor theme), Insert, **Embed** (show a document from the drive on the slide: rich text, code, Markdown, kanban, other slides; read only on the slide, scrolls, refreshes every 30 s; its Open button gives the editable version to anyone whose drive can edit it, and kanban boards are embedded with their edit link so everyone who sees the slides can work on them), Tools, Preview, Present | .md | Print window, one 16:9 page per slide |
| Document (Word) | OnlyOffice toolbar | .docx .odt .pdf | PDF file, one click |
| Sheet (Excel) | OnlyOffice toolbar | .xlsx .ods .pdf | PDF file, one click |
| Presentation (PowerPoint) | OnlyOffice toolbar | .pptx .odp .pdf | PDF file, one click |
| Rich text | Insert, Tools (comments, word count). Phones: the formatting tools are one row that scrolls sideways (word count at its end) | .html .md .doc | Print window |
| Code / Markdown | Theme (colours, language), Insert, Tools, Preview | file type of the language | Print window (the preview) |
| Kanban | Boards, cards, tags | .json | Print window: boards as columns |
| Whiteboard | Insert, Save as image. One slim bar on every screen: Draw, Select, Text, pen, Undo, Redo, Delete, pages. **Pages**: + Page adds one, the numbers switch (phones: the 2/5 button lists them); an empty last page disappears when you leave it; undo stays on its page. **Pen** button: thickness presets 2, 4, 8 (start), 16 px, opacity, colours, Clear (asks first) | .png .svg (the page on screen) | Print window: every page on its own sheet |
| Diagram (draw.io) | Theme (Sketch, Simple, Classic). Claude (connector) creates mind maps and flowcharts here, already laid out, and can read and change any diagram | .drawio | Print window: the diagram |
| Form | Responses, Preview form, Copy public link, Form settings | .json, answers .csv | Print window: the questions |
| PDF file | PDF editor: text, drawing, highlight, image, signature, forms, pages; Save | the PDF | it is one |
| Other uploaded files | Preview, Download | the file | (as uploaded) |

"Print window": the browser's print dialog, where "Save as PDF" is a
printer. The office apps make the PDF themselves and download it.

## The drive

| Part | What it does |
| --- | --- |
| Search (top bar) | Type two letters: matching names, tags (`#school`) and folders appear. Enter searches at once, Esc clears and goes back to Recent, Ctrl+F jumps into it. Phones: the magnifier button opens the search page |
| Bottom bar | Files (folder list), **New**, Upload, Filter and list/grid float at the bottom of the drive on every screen size; their menus open upwards. In Templates, New makes a template. Hidden while typing on a phone |
| New, Upload | On every drive page; from Recent they save in My files |
| Move to folder | Drag files and folders onto a folder (list, grid or the folder column), or **Move to...** in a file's menu: one tap on a folder, shared folders included. Works on phones too, where dragging is not possible. Dragging in the Windows app needs 1.1.3+ |
| Touch screens | One tap opens; press and hold = right-click (a file, a cover, or a folder's empty space for New folder and Upload), with a short buzz in the Android app (1.1.2+). Buttons shrink a little when pressed, no hover colour stays behind after a tap, and bars, menus and folder lists do not start a text selection |
| Starred (Recent) | Starred documents only (up to 12, a thumbnail if this device made one, otherwise the type icon), then the big + card; a short hint when nothing is starred. Recent files below lists everything you opened. Right-click a cover, or press and hold it on a phone, for the file menu. Phones: one row that scrolls sideways |
| Star | Right-click a document (phones: press and hold, or the ... button) > Star. A star shows next to its name; the cover on Recent has a filled star, tap it to remove the star. Stored in your drive, so every device sees it. Desktop: hover an unstarred cover to star it |
| Recent files | Everything you opened, newest first, grouped by day, week, month |
| Several windows (Windows app) or tabs | Changing the language or colour theme in one updates all the others at once |
| Quick open (everywhere) | **Ctrl+K** (Mac: Cmd+K) in the drive or any document, or File > Open a document (phones). Lists everything in My files and shared folders, starred first, then most recent; type part of a name, arrow keys choose, Enter opens it in a new tab (Windows app: a new window; Android: the same window, Back returns). The open document is left out. Inside rich text and the Office editors Ctrl+K still inserts a link: use the File menu there |

## The same feature in several places

| Feature | Where | Same result? | Difference | Example |
| --- | --- | --- | --- | --- |
| Upload a file | Drive: **Upload** button (new, next to New); drag and drop onto the drive or a folder; right-click empty space > Upload | Yes | Drag and drop puts it in the folder you drop on; the button and right-click use the open folder | Drop `Report.docx` on the folder "School": it lands in School |
| Open a file from the computer or phone | Windows app: double-click (once JezoDrive is the default app) or Open with; Android app: Open with or Share | Yes, same upload | No upload dialog; one file opens at once (Office: editor, PDF: PDF editor, .md/.txt: Code), several stay in the drive. The same file opened again (same content) opens what it became the first time instead of a new copy, as long as that is not in the trash | Double-click `Talk.pptx`: the Presentation editor opens |
| Upload inside a document | Insert in rich text, slides, whiteboard, diagram | No | The file is placed in the document (and stored in your drive); drive upload only stores it | Insert > Upload `photo.jpg` in slides: the picture appears on the slide |
| Create a document | Drive **New** (every drive page, Recent too); the big + card on Recent; File > New in any app | Yes, same editors | From a folder it goes in that folder; from Recent and File > New it goes in My files | New > Document in "School": the document lives in School |
| Word, Excel, PowerPoint | New > Document/Sheet/Presentation; opening an uploaded .docx/.xlsx/.pptx (or .odt/.ods/.odp, .xls, .ppt) | **Yes: the same editor** (OnlyOffice in the Document, Sheet or Presentation app) | The upload becomes a document in the same folder, keeps its name and the original goes to the trash. The document only appears in the drive once the converted copy is saved: a reload, "Try again" or a closed window during the conversion leaves just the file, and opening it again converts it again (no empty "Document - date") `.doc` (Word 97) stays a file: its conversion fails | Upload `Talk.pptx`, open it: the Presentation editor shows "Talk" |
| Open an uploaded file in an app | Opening it (office types); right-click > Open in Document/Sheet/Presentation/Code | Yes for office | Right-click works for any compatible file, opening only for the office types | Right-click `notes.md` > Open in Code |
| Share | Share in the bar; right-click > Share in the drive; share icon on shared folders | Yes, same dialog | none | Share > View only > Copy link |
| Access (owners, password, delete) | Inside Share (new); right-click > Access in the drive | Yes, same dialog | Not in the bar any more (moved into Share) | Share > Access > Password |
| Export | File > Export; right-click > Download in the drive | Yes for files | Drive Download saves documents in their app format without asking; Export asks for name and format | Right-click a kanban > Download: `.json` |
| PDF | File > Save as PDF (or print) in every app; office Export > .pdf | Yes | Office: a PDF file at once; others: the print window | Sheet > File > Save as PDF |
| Versions | File > History: a bar with **Older** and **Newer**, a slider, the date and author of the version shown, **Restore** and **Close** (Left/Right arrow keys, Esc). One step is one editing session (changes by the same person less than 2 minutes apart); opening a document is no version. Office documents the same. The drive has no history button: deleted files go to the trash first | No | History is automatic | Older until the text from Monday shows, then Restore |
| Copies | File > Make a copy; right-click > Make a copy; Save as template | Copies yes | A template shows up when you create a new document of that type | Save a slide deck as template "Lesson" |
| Delete | File > Move to trash; right-click > Move to trash; Access > Delete (owners: for everyone) | No | Trash only removes it from your drive; Access > Delete destroys it for everybody | Move to trash, then empty the trash |
| Properties | File > Properties; right-click > Properties | Yes | none | Shows size, owners, dates |
| Rename | Title in the bar; right-click > Rename | Yes | none | |
| Import | File > Import (replaces the content); uploading an office file (new document); File > Import a template | No | Import overwrites the open document | Import `old.md` into slides |
| Preview | Preview in code and slides; Present in slides | No | Preview shows it next to the text; Present is full screen | |

## Settings

Laid out like a phone's settings: a list of pages, grouped cards, switches for
on/off, segmented controls for short choices. Phones show the list, then one
page with a back button. Old links (`/settings/#security`) still work.

| Page | What is on it |
| --- | --- |
| General | Language (English, Deutsch, Slovenčina), Color theme (Automatic, Light, Dark), Download for Windows, Download for Android |
| Account | Account name, Display name, Avatar; Security: Change password (closed until tapped), 2FA, Log out other sessions; Delete account (closed until tapped) |
| Documents | Spellcheck, page width, open links directly (Rich text), comment notifications |
| Advanced | Editors: cursors, code indent/brackets/spellcheck/font size, kanban tag filter; Files: storing documents, duplicates, thumbnails, download limit, after-login page, tips; Data: backup, readable copy for the MEGA backup (owner only; also made by itself every hour while the drive is open on a computer, on MEGA minutes later, docs/STORAGE.md), import, history trim, cache, remove owned documents, public signing key |

Display name and picture are in Settings > Account. Public profiles were
removed (December 2026): no profile page, no profile links in user lists,
comments or mentions; old `/profile/` links open the drive. Old links to
`/settings/#notifications` open Documents.

Removed: feedback, safe links (always off), the old language dropdown. Only
English, German and Slovak are offered (`AppConfig.availableLanguages`).

## Samsung TV (view only)

- List with starred, recent, folders (same names, colours and shared folders as the drive) and older documents
- Opens documents, sheets, presentations, rich text, code, Markdown slides, kanban, forms, whiteboards, diagrams, PDFs, pictures, video and sound
- Up and down scroll, left and right turn pages or slides, OK zooms (sheets: next sheet, video and sound: play or pause)
- Back goes to the list, on the same card, then one folder up, then closes the app
- Never opens the TV keyboard, except for signing in

## Checks that must stay true

- Layout on every page, phone (390 px), tablet (820 px) and desktop
  (1280 px), English, German and Slovak, light and dark, with long titles,
  long file names and lots of text: `scripts/qa/check.js` (usage at the top
  of the file). It fails on hidden or cut-off buttons, text running out of
  its box or over other text, sideways scrolling, anything of ours over the
  OnlyOffice editor, and an Access button in a toolbar; it warns on text cut
  with "..." and no tooltip, and on touch targets under 24 px.
- Same toolbar button, same words in every app (same script, per language).
- New > Document and an uploaded .docx open the same editor (also Sheet and
  Presentation): same script with `--samples`.
- Every document app has a PDF entry in the File menu: same script.
- No "CryptPad" or "CryptDrive" on screen, in page titles or link previews.
  One credit remains on purpose: About shows "Based on CryptPad", which the
  AGPL licence notice and honesty call for. Link previews use our picture
  (`customize/images/opengraph_preview/og-default.png`).
- No Access button in any bar; the Share dialog has one (apps, file page,
  drive right-click > Share). It closes Share and opens the Access dialog.
  Code: `addAccessButton` in `www/common/inner/share.js`, `onAccess` in
  `www/secureiframe/inner.js` and `www/common/drive-ui.js`.
- Settings keep their four pages. Public profiles were removed (December
  2026): `src/worker/async-store.js` no longer shares a profile link, and
  `www/profile/inner.js` sends old links to the drive.
- Removed (December 2026): Calendar, Contacts (with friend requests and the
  document chat), Snapshots, and Teams for accounts without a team. The
  switches: `customize/application_config.js` (availablePadTypes),
  `src/common/common-constants.js` and `src/worker/async-store.js` (calendar;
  the worker bundle `www/common/worker.bundle.min.js` is rebuilt with
  `npm run api` and committed).
