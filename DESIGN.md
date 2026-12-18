<!--
SPDX-FileCopyrightText: 2026 JezoDrive contributors

SPDX-License-Identifier: AGPL-3.0-or-later
-->

# JezoDrive design: Studio

Chosen 2026-12-18 from three mockups (direction C on the owner's "JezoDrive redesign mockups" canvas).
This file is the source of truth for the outer UI. Where code and this file disagree, fix the code or update this file in the same commit.

## Idea
Slides come first. The drive opens on big covers of your decks, the editor gives most of the screen to the slide preview, and a highlighter yellow marks where you are. Everything else is quiet: warm paper neutrals, black ink buttons, one accent.

Rules that hold everywhere:
1. One primary (ink) button per screen or dialog.
2. Yellow means "you are here" only: active tab, selected slide, the source lines of the current slide, text selection. Never a button, never a text color, never decoration. At most about 10% of a screen.
3. In light mode yellow is never the only cue (it is 1.3:1 against the background). The active item is also bold with dark text, and a selected thumbnail gets a dark 1px ring outside the yellow.
4. Real content only. Empty places get a short sentence and one action, not illustrations.

## Colors
CryptPad's LESS runs color functions (`lighten`, `fade`) on its theme variables, so the LESS uses the hex values. The OKLCH values are the design values; regenerate the hex from them when a color changes.

| Token | Use | Light | Dark |
|---|---|---|---|
| bg | page | `oklch(98.4% .006 95)` #fbfaf5 | `oklch(17.5% .01 95)` #12100c |
| raise | cards, inputs, editor | #ffffff | `oklch(21.5% .011 95)` #1b1914 |
| sunk | preview area, icon tiles, chips | `oklch(95.6% .009 95)` #f2f0ea | `oklch(15.5% .009 95)` #0d0c08 |
| border | inputs, cards, dividers | `oklch(89% .012 95)` #dddbd2 | white 10% |
| rule | list row lines | `oklch(93% .01 95)` #eae8e1 | white 6% |
| text | body text | `oklch(21% .016 95)` #1b1810 | `oklch(94% .008 95)` #edebe5 |
| muted | secondary text, icons | `oklch(47% .018 95)` #5e5b50 | `oklch(72% .016 95)` #a7a59a |
| ink / on-ink | primary button | text / #fbfaf6 | text / #13120d |
| hi / on-hi | "you are here" | `oklch(90% .15 98)` #f9df5c / #1d1807 | `oklch(86% .16 98)` #edd13d / #181404 |
| hover | hover fill | #f0eee7 | #211f19 |
| focus | focus ring | ink | hi |

Checked contrast (WCAG): text on bg 16.9 (dark 15.9), muted on bg 6.5 (dark 7.7), muted on sunk 6.0 (dark 7.9), on-hi on hi 13.2 (dark 12.1), on-ink on ink 17.0 (dark 15.8). Code highlight of the current slide: hi at 22% over raise (dark 9%).

Slide themes (paper, midnight, chalk, bold, default) keep their own colors. The UI never tints a slide.

## Type
Self-hosted woff2 in `customize/fonts/` (all SIL OFL 1.1, add `.license` files for REUSE). No Google Fonts at runtime: CryptPad's content security policy allows fonts only from its own origin, and outside fonts would tell Google who visits.

| Role | Font | Sizes (px) |
|---|---|---|
| Headings, wordmark, document titles | Bricolage Grotesque 650-700, letter-spacing -0.02em | 34 page title, 20 section and editor title, 19 phone section |
| UI and body | Public Sans 400/500/600 | 15 list names (phone), 14 body and buttons, 13 meta, 12 captions |
| Markdown editor | Red Hat Mono 400/500 | 13.5 desktop, 14 phone, line height 23 |

Line height 1.5 for UI text, 1.1 for big headings. Numbers that line up (times, counts, "3 of 5") use tabular figures. Sentence case everywhere.

## Space, shape, depth
- 4px grid. Page padding 32 desktop, 16 phone. Card gap 24, list row 48 (56 on phone).
- Radius: buttons, tabs, search, chips are pills (999). Deck covers 10, big preview 12, thumbnails 4-6, icon tiles 8.
- One shadow for raised things: `0 1px 2px` + `0 4px 14px` of warm black at 8% and 6%. In dark mode a 1px white 6% ring instead of a shadow.
- No gradients, no glass, no colored side borders.

## Components
- **Buttons** 38px (44 on phone, 52 for the phone's bottom actions). Primary: ink fill. Secondary: raise fill with border. Ghost: no fill, for icon buttons and back. Pressed: scale 0.97.
- **New button**: "+ New" in ink, opens every type with slides first, then folders and uploads. On Recent the last deck card is a big dashed "+ New" that opens the same document types.
- **Tabs** (Recent, My files, Claude, Trash): pills, muted text; the active one is hi with on-hi text, weight 600.
- **Search**: pill input with a search icon, raise fill.
- **Deck cover**: the deck's thumbnail at 16:9 with title (600, 15) and "5 slides · Just now" (muted, 13). Hover lifts it 2px. CryptPad stores thumbnails per browser, so a deck opened elsewhere has none: fall back to a cover drawn from the deck's theme and title. A dashed "New slides" card ends the row.
- **File row**: 48px, icon tile (30px, sunk), name (500), then muted columns (type, "Yesterday 21:27") under CryptPad's sortable header. One column, not the mockup's 340px columns, because the header is what sorts the list. List is the default view; the grid stays one click away.
- **Filmstrip**: all slides as thumbnails under the preview, number and title under each. The selected one has the yellow ring. On the phone the thumbnails are small, so each one gets a 44px tall hit area.
- **Theme chip** in the editor bar: swatch of the slide theme plus its name; opens the existing Design dialog.
- **Phone tab bar**: floating, 64px, 12px from the edges, raise fill with the shadow; the active tab is hi.
- **States**: every control has hover (fine pointers only), pressed, focus (2px ring in the focus color, 2px offset), disabled (45% opacity, no pointer) and, where it waits, a loading state that keeps its width.

## Screens
- **Drive, desktop**: top bar with the wordmark; the bar under it holds "+ New". The left column keeps CryptPad's folders (Search, Recent, Drive with nested folders, Templates, Trash) as pills, because top tabs cannot show nested folders. Recent shows "Pick up where you left off" with the latest 3 decks and a big "+ New" card, then "Recent files".
- **Slide editor, desktop**: bar with back, title, "Saved", theme chip, Share, Present (primary). Markdown left (about 40%), preview right (about 60%) on the sunk background with the filmstrip under it. The current slide's source lines are highlighted.
- **Drive, phone**: wordmark and New, search, "Your slides" as a sideways row of covers, "Recent files" list, tab bar.
- **Slide editor, phone**: opens on the preview: big slide, "Themes and layouts · 3 of 5", filmstrip, a note with the slide's layout and the deck's theme. Bottom: Edit (secondary) and Present (primary). Edit switches to the Markdown editor; the preview is one tap back.
- Other CryptPad apps (rich text, sheets, OnlyOffice) keep their own editors. They only get the colors, fonts and the top bar.

The root folder is "My files" (not "Drive"). Product name: "CryptDrive" reads "JezoDrive" in every language (`customize/messages.js`). Dates read "Today 15:54", "Yesterday 21:27", "17 Dec".

## Light and dark
Follows the system setting by default (CryptPad already does this in `www/common/boot2.js`). The moon button in the top bar switches it by hand and the choice is remembered (CryptPad's existing theme setting).

## Motion
Only to show what changed: press scale, card lift, menu open. 160-200ms, `cubic-bezier(.23,1,.32,1)`. Nothing moves on page load. With reduced motion on, all transitions are off.

## Words
English, German (du, like CryptPad's German) and Slovak (vy, like CryptPad's Slovak). Strings that CryptPad already translates keep its wording. New strings go in `customize/translations/messages.js`, `messages.de.js` and a new `messages.sk.js`:

| English | Deutsch | Slovensky |
|---|---|---|
| Pick up where you left off | Mach weiter, wo du aufgehört hast | Pokračujte tam, kde ste prestali |
| Your slides | Deine Folien | Vaše prezentácie |
| Recent files | Zuletzt verwendet | Nedávne súbory |
| My files | Meine Dateien | Moje súbory |
| Back to the drive | Zurück zum Drive | Späť na Drive |
| Present | Präsentieren | Prezentovať |
| Edit | Bearbeiten | Upraviť |
| This slide | Diese Folie | Táto snímka |
| {0} of {1} | {0} von {1} | {0} z {1} |
| Dark theme | Dunkles Design | Tmavý režim |

## Where it goes in the code
- Colors: edit `customize/src/less2/include/studio-colors.less` and `studio-colors-dark.less`, then run `node scripts/jezodrive-colortheme.js`. It writes `colortheme.less` and `colortheme-dark.less` in the same folder: the `customize.dist` file followed by our values (a file in `customize/` replaces the one at the same path in `customize.dist/`). Concatenated, not `@import`ed: the admin page imports the theme inside a ruleset, and variables from a nested import come out undefined there. Run it again after each CryptPad update.
- Fonts: `customize/fonts/` and an override of `customize/src/less2/include/font.less`.
- Drive top bar, covers and list: `www/common/drive-ui.js` and `drive.less`. Toolbar: `www/common/toolbar.js` and `toolbar.less`.
- Slide editor layout, filmstrip, phone mode: `www/slide/` (`inner.js`, `slide.js`, `app-slide.less`).
- New home and login pages: `customize/pages/`.
- Logo: `python3 scripts/jezodrive-logo.py` draws every SVG into `customize/logo/` (icon filled and outline, wordmark, favicon, 16 px favicon, tab icon) and copies the wordmark into `customize/loading.js`, `customize/pre-loading.js` and `customize/CryptPad_logo_grey.svg`. Then `node scripts/jezodrive-favicons.js` renders the PNG/ICO tab icons (`customize/favicon/`, one icon for every app) and the 180 px iPhone icon. Top bar: CSS masks in `studio.less` (outline drawing + name; filled drawing fades in on hover; drawing only below 600 px). Tab icon: `customize/pre-loading.js` adds the SVG (follows light/dark) and keeps the ICO as fallback.

## Open
- Logo outline: the figures' outline is 6 units, the drive's 8. At the drive's thickness the figures are nearly solid at 32-40 px, so the hover (outline to filled) would show no change.
- PNG/ICO tab icons use the light-mode ink; only the SVG tab icon follows dark mode.
