# JezoDrive plan

A fork of CryptPad (AGPL-3.0) with a new outer design, better MD slides, PDF editing, a Claude connector, and Windows and Android apps.

## Direction change (2026-12-17)
- The features in this plan are to be integrated into Schoolhelp rather than shipped as a separate JezoDrive app. Keep the feature list general.
- The CryptPad server stays (owner's decision). It is the separate AGPL service that Schoolhelp can embed through CryptPad's integration API, so Schoolhelp's own code does not have to become AGPL.
- If Schoolhelp code itself needs a feature, prefer permissive libraries (Yjs for sync, Marp or reveal.js for MD slides, pdf.js and pdf-lib for PDF). Office editing has no good permissive option and stays in the CryptPad service.
- Schoolhelp's architecture and its notes bugs are not known yet. They are needed before planning the integration.

## Decisions (agreed 2026-12-16)

### Instance and hosting
- Private instance: only the owner has an account. Guests open shared links without an account. Guests cannot create documents or upload files.
- The share button gives an edit link by default. A view-only link is one click away.
- Server: Oracle Cloud Always Free, home region Frankfurt. Ampere A1 limit since 2026-06-15: 2 OCPU, 12 GB RAM, 200 GB disk in total.
  - Only create resources marked "Always Free-eligible". Never upgrade the account.
  - Idle reclamation: an instance counts as idle when CPU p95 and network (and memory, A1 only) are all under 20% for 7 days. Oracle emails a warning, then stops it. `.github/workflows/server-watchdog.yml` starts a stopped `jezodrive*` server within 15 minutes.
  - 2026-12-18: A1 still out of capacity after days of retries, so the owner chose the small `VM.Standard.E2.1.Micro` (x86_64, 1/8 OCPU, 1 GB, 50 Mbps to the internet) for now: enough for 10-15 people at once with gzip in nginx, 3 GB swap and no Chromium previews (`JD_RENDER=off`). The A1 retry keeps running; moving over is a backup and restore (`deploy/README.md`, "Moving to the A1 server later").
- Domains (free, DuckDNS): `jezodrive.duckdns.org` (main), `sandbox.jezodrive.duckdns.org` (CryptPad sandbox), `embed.jezodrive.duckdns.org` (slide embeds). HTTPS from Let's Encrypt. deSEC dedyn.io registration is suspended (banner on desec.io, seen 2026-12-16).
  - DuckDNS sub-subdomains share the parent's records (per the DuckDNS spec). Test this once the server exists. Fallback: separate names (`jezodrive-sandbox`, `jezodrive-embed`; 5 free per account).
  - duckdns.org is on the Public Suffix List, so Let's Encrypt rate limits apply per name.
- Backups: nightly backup of the data folder to a separate MEGA account (free plan).
- Deployment: GitHub Actions deploys to the server on every push. The SSH key lives in the repo secrets, never in a Claude session.

### Code
- GitHub repo `JozkoAndroid/jezodrive`, AGPL-3.0, with its own name and branding (not "CryptPad"). Created private; switch it to Public (Settings > General > Danger Zone) before the server is used by others.
- Merge upstream CryptPad releases every few months through the `upstream` vendor branch (steps in `UPSTREAM.md`). Our changes go in `customize/`, separate files or small hooks. No rewrites of their core.
- Keep CryptPad's end-to-end encryption. It has no unencrypted mode, and removing it would break upstream sync.
- Send bug fixes upstream to CryptPad as pull requests.

### Loading bug ("Cannot read properties of undefined (reading 'keys')")
- cryptpad.fr runs v2026.10.2, the same as upstream main.
- Stack trace from the owner's browser: `sframe-common-outer.js:755:35`, called from `waitFor (nthen index.js:25:30)`, called from `common-util.js:85:19` (Util.mkAsync, the `hasChannelHistory` callback at line 748). So `secret` is undefined: the outer nThen chain reached line 753 before step 369 had run `todo()`.
- Root cause (verified in the code):
  1. `sframe-common-outer.js:292` registers `whenReady = waitFor(fn)` directly as a window `message` listener.
  2. nthen 0.1.8 (`index.js:19-26`) decrements the shared `calls` counter on every call of a waitFor callback, even when `fn` returns early.
  3. So every postMessage the outer window receives before the iframe's READY message (from browser extensions, other frames) decrements the counter. The counter is shared across steps, so the deficit carries forward. The chain then skips past step 369 while `getPadDataFromChannel` is still waiting. That call has no timeout and waits for the drive for v3 "safe" links, so the window for the race is large.
  4. Result: lines 720 to 753 run with `secret` undefined, and the page crashes at 755.
- Why it fails most of the time: v3 links wait for the drive, and extensions post messages during load.
- Confirmed trigger: the same link loads reliably in Incognito (extensions off). So postMessage events from browser extensions trigger the race.
- Fix:
  1. Make `whenReady` a plain listener that calls a separate `readyDone = waitFor()` exactly once, after registering the SFrameChannel waitFor.
  2. Add a guard at line 755: if `!secret`, fire `EV_PAD_NODATA` instead of crashing.
  3. Audit other places where a waitFor callback is used as a repeatable event handler.
  4. Make `window.onerror` (`www/common/boot2.js:82`, `sframe-boot2.js:53`) ignore errors from other origins, and stop blocking the page after it has loaded.
  5. Send fixes 1 to 3 upstream.
- Workarounds on cryptpad.fr until then: turn off "Safe links" in the CryptPad settings, so links carry the key and skip the drive lookup. Or block extensions from accessing cryptpad.fr.

### MD slides
- Auto-fit: shrink the font per slide until the content fits, down to a minimum readable size. Below that, mark the slide in the editor. No automatic splitting.
- Interactive embeds: a ` ```embed ` fenced block (HTML/CSS/JS) renders in an iframe with `sandbox="allow-scripts"` and no same-origin. The code is passed in via postMessage. It may load libraries from the internet.
  - Built (2026-12-17) differently from the first idea: the host page is `/slide-embed/host.html` on the sandbox origin, served by nginx with `Content-Security-Policy: sandbox allow-scripts` plus a permissive policy, so it always runs in an opaque origin. A separate `embed.` origin would have needed `frame-src` in the CSP that the `cryptpad-server` npm package builds; the `embed.` name stays reserved and unused.
  - Format guide for people and Claude: `docs/slides-format.md`.
- Auto-fit: built (2026-12-17) in `www/slide/slide.js` (`fitSlides`); editor warning in `inner.js`.
- Layouts, themes and print: built (2026-12-17). `<!-- theme: x -->` and `<!-- layout: x -->` comments in the Markdown (`layoutSlide`/`setTheme` in `slide.js`), Theme > Design dialog (`mkDesignButton` in `inner.js`), 16:9 print pages fitted like the screen. Format: `docs/slides-format.md`.
- Code hooks:
  - Rendering: `www/slide/slide.js` (draw at :103-122, `updateFontSize` at :44-62).
  - Markdown and sanitizer: `www/common/diffMarked.js` (renderer.code at :224-236, plugins at :529 and :914-955).
  - textFit is already bundled at `www/lib/textFit.min.js`.

### PDF
- Add text boxes, drawings, highlights, images and signatures. Fill forms. Reorder, rotate, delete, merge and split pages. Export the result.
- Editing the original text inside a PDF is out of scope.
- One editor at a time, with saved versions.
- Built (2026-12-18): opening a PDF from the drive shows pdf.js 6.5 with its editing tools (text box, drawing, highlight, image, signature, forms; Pages panel: delete, reorder, copy). Save in the top bar stores the result as the new version in the same drive place and deletes the old one when you own it. Code: `www/lib/pdfjs/modern` (`scripts/build-pdfjs.sh`, `web/jd-viewer.js`), `addPdfSave` in `www/file/inner.js`, `jdReplaceFile` in `www/common/cryptpad-common.js`. Browsers older than Chrome 125, Firefox 128 or Safari 18 get the old viewer without Save.
- Not built: rotate pages, merge another PDF, edit the original text.

### Office files
- `.docx/.xlsx/.pptx` open in CryptPad's existing OnlyOffice editors. They are not converted to MD slides.

### Claude connector (MCP)
- Built (2026-12-17) in `connector/`, see `connector/README.md`. Node.js, reusing CryptPad's client code (chainpad, chainpad-netflux, chainpad-listmap, chainpad-crypto, `src/common`).
- Access: one shared folder of the owner's ("Claude"), whose edit link is saved on the server, plus any document link the owner pastes. Changed from "Claude account + team": far less code (no CryptPad login), and Claude only sees that folder. Revoke with `jezodrive-connector sign-out` or by changing the folder password.
- Login: OAuth 2.1 (dynamic registration, PKCE, refresh rotation) with a single-user password page. Redirects only to claude.ai, claude.com and loopback. Works in Claude and Claude Code.
- Tools (five): list/search, read (by id, title or link; `slides guide`), edit (exact text replace, or `text` to rewrite), create (every type; sub-folders), optional `check_document`. Slide and diagram writes answer with a quick check. Writes keep metadata and merge with people typing at the same time. No delete.
- `check_document` draws diagrams with draw.io's viewer (pictures of up to 6 pages) and renders a deck in the real slide app (headless Chromium on the server, `/opt/jezodrive-browsers`): reports how far auto-fit shrank each slide, slides that do not fit, embeds that failed and their script errors; optional JPEG pictures of up to 12 slides. `JD_RENDER=off` for small servers.
- Uploaded files are readable (read only): PDF text, docx, pptx with notes, xlsx with formulas, odt/odp/ods, text, images as pictures. Rich text stays supported but slides and Markdown are the main formats for Claude.
- Service `jezodrive-connector` (user `jdconnector`, port 3100), nginx `/claude/` and `/.well-known/oauth-`.
- Later: OnlyOffice documents made in JezoDrive (their content lives in a different format), scanned PDFs (OCR).
- One-time migration script from cryptpad.fr.

### Apps
- Tauri for both Windows and Android.
- File types: `.docx .doc .odt .xlsx .xls .ods .pptx .ppt .odp .pdf .md .txt`.
- Windows "Open with": upload into the drive and open it there. After the upload is confirmed, the local file goes to the Recycle Bin. This can be switched off in settings.
- Installers are unsigned (free). Auto-updates come from GitHub Releases.
- Done 2026-12-19: release 1.1.0. Android opens JezoDrive links in the app (App Links, `/.well-known/assetlinks.json`) and has a home-screen widget. Windows links stay in the browser: an NSIS installer cannot claim web links (only MSIX can).

### Design
- Anti-slop rules apply DURING the build.
- 3 static mockups first (drive plus slide editor, desktop plus phone). The chosen one becomes `DESIGN.md`.
  - Done 2026-12-18: direction C "Studio" (slides first, highlighter yellow for "you are here"). Spec in `DESIGN.md`.
- Restyle the drive and toolbars through theming (`customize/`, LESS). Write new home and login pages. Rebuild drive structure only where a mockup or pain point justifies it.
  - Code: `www/common/drive-ui.js` (5,832 lines), `www/common/toolbar.js`.
- Light and dark themes, following the system setting, with a manual switch.
- Phone: full layouts for the drive and menus, and a phone mode for MD slides (editor/preview switch). OnlyOffice only gets fixes so it's usable.
- New screens in English, German and Slovak.

## Phases (one Claude session each, working from the repo and this file)
1. Server, domains and unmodified CryptPad, with backups and deploy pipeline
   1. Import upstream CryptPad as a vendor branch: branch `upstream` holds exact release snapshots without CryptPad's history (GitHub refuses shallow pushes), and `main` merges it. Done: 2026.10.2. Update steps in `UPSTREAM.md`.
   2. Oracle: guide the owner through creating a `VM.Standard.A1.Flex` instance (Always Free-eligible, Ubuntu 24.04 aarch64) with their own SSH key. Size it so normal memory use stays above 20%.
   3. Point DuckDNS `jezodrive` at the server IP. The token goes on the server only, never in chat or in the repo. Automated by `deploy/install.sh` (5-minute timer).
   4. Install nginx, Let's Encrypt (main, `sandbox.` and `embed.` names), and CryptPad as a systemd service. Configure both CryptPad origins.
      Written in `deploy/` (start: `deploy/bootstrap.sh`, see `deploy/README.md`). Node.js 26 LTS (what upstream's `node:lts` image runs). Code in `/opt/jezodrive`, data in `/var/lib/jezodrive` (outside the checkout; the code is read-only for the running server). nginx from upstream's simple example, ECDHE-only TLS (no dhparam needed); `embed.` answers 404 until phase 3.
   5. Nightly rclone backup of the data folder to MEGA. The owner types the MEGA login on the server. Written: 03:30 nightly, 14 days kept. The MEGA account must have 2FA off (rclone cannot answer a code at night).
   6. GitHub Actions deploy on push, with the SSH key in the repo secrets. Written: `.github/workflows/deploy.yml`; the key can only start the deploy (forced command + sudoers). `DEPLOY_HOST` is the name `jezodrive.duckdns.org`, not the IP. The workflow skips until the secrets exist.
   7. Check `/checkup` on the instance and the owner's slide link.
2. Fix the loading bug (see above) and send it upstream
3. Slide features
4. Claude connector
5. Redesign (load the mydesign, antislop and web-design-guidelines skills; 3 mockups first)
6. PDF editing
7. Windows app
8. Android app

## Owner to-do
- [x] Oracle account created (home region Frankfurt; turn on MFA if not done)
- [x] DuckDNS: `jezodrive.duckdns.org` added, token recreated, IP set to placeholder 127.0.0.1
- [x] GitHub account, connected to Claude; repo `jezodrive` created (private)
- [x] Separate MEGA account for backups
- [x] Error stack trace and Incognito test
- [x] Make the repo Public before running `deploy/bootstrap.sh` (the server downloads the code without a login)
- [x] Oracle VCN security list: allow TCP 80 and 443 (and 22) from 0.0.0.0/0
