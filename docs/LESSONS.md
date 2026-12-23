# Lessons: errors, causes, fixes

Read this at the start of every session (CLAUDE.md says so). Add every new
error here the day it happens: what broke, why, the fix, how to avoid it.
**(owner)** marks bugs the owner reported.

## Rules that came out of these

1. Reproduce first, then fix, then check the fix in a real browser (Playwright)
   on desktop and phone. A fix that was not seen working is not done.
2. Never `git checkout <file>` to undo one edit: it throws away every
   uncommitted change in that file. Use Edit, or `git diff` and undo by hand.
3. A test that matches by substring will match the wrong thing. Give test data
   a unique per-run prefix.
4. Check claims about prices, limits and terms against the live source before
   repeating them. Quote only text that is on the page today.
5. Upstream CryptPad files: change as little as possible, mark each change with
   a `JezoDrive` comment, prefer `customize/` overrides.
6. LESS is compiled in the browser: escape `/` (`~"1 / 2"`), and remember that
   upstream app stylesheets load after ours (raise specificity with `html &`).
7. Background jobs and servers in this container die at the 2-hour limit.
   Restart them; write long outputs to files, never through `tail` or pipes.
8. GitHub from this container: GraphQL, `gh workflow run`, secrets and
   `gh issue list` return 403. Use `gh api repos/JozkoAndroid/jezodrive/...`.
   Restart a workflow by pushing a change to it (oracle-launch.yml listens).
9. GitHub's cron schedule is unreliable (runs late or not at all). Anything
   that must keep going chains itself and has a second watcher.
10. Secrets never in chat, repo or public Actions logs.

## Server and hosting

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| Oracle retry script: `JSONDecodeError` at "Finding a public subnet" | OCI CLI prints nothing for an empty list | `ocij` wrapper, script creates the network itself | Treat empty CLI output as an empty list |
| "TooManyRequests" from Oracle | Retrying too fast | `--no-retry`, backoff, in-run pause | Respect rate limits in every loop |
| `--minutes 0.05` broke bash arithmetic | Bash has integers only | Validate whole minutes | Validate script arguments |
| Oracle chain runs ended in under a minute and re-chained | "Slow down" answer ended the run | Pause inside the run (runs last ~8 min) | Make each chained run do real work |
| **(owner)** A1 retries silently stopped (2026-12-18 19:56) | GitHub network failed in checkout; only "no room" started the next run | Any run that did not find a server or hit an Oracle error starts the next; watchdog restarts a dead chain | Chains must survive infrastructure failures |
| nginx `ssl_prefer_server_ciphers` duplicate (emerg) | Ubuntu's nginx.conf sets it at http level | TLS settings inside the server blocks | Test configs with Ubuntu's real nginx.conf (`nginx -t`) |
| nginx 502 | Variable `proxy_pass` with `localhost` needs a resolver | Use `127.0.0.1` | No hostnames in variable proxy_pass |
| **(owner)** Office "y" answered as no | Uncertain (input handling) | Hardened prompts, `--reconfigure-office` | Give every installer question a reconfigure path |
| **(owner)** DuckDNS token "can't paste" | Hidden input by design | Prints "got N characters" | Confirm hidden input by its length |
| **(owner)** No first-admin link printed | Printed after the installer looked | Owner found it in journalctl | Wait for the server before reading its output |
| **(owner)** /admin/: "LESS variable @cp_shadow-color is undefined" | Variables through a nested `@import` inside a selector in our wrapper | Concatenate the files instead | Compile every app stylesheet after LESS changes |
| **(owner)** Deploy "Load key: error in libcrypto" | Secret pasted without BEGIN/END lines, or with extra spaces | Workflow rebuilds the key from the base64 body | Parse pasted secrets defensively, log only lengths |
| Site check ran once in 3 hours although set to every 15 minutes (2026-12-18) | GitHub's schedule skips runs, more so for new or changed crons | Site check starts its own next run (like the A1 chain); the A1 chain and the schedule restart it when it dies | Never rely on GitHub's schedule alone for monitoring; check the run list after adding a cron |
| First Windows release failed: "failed to decode pubkey: Missing comment in public key" (2026-12-19) | Tauri CLI checks the signing key against `plugins > updater > pubkey`, which is empty in the repo | Release build passes the public key from the secret with `--config` | Run a full release build (keys set) before announcing a release; read the CLI's checks, not only the docs |
| Release could only start from a tag, and tag pushes are blocked from this container (403) | Release trigger was tag-only | `apps/release-version` on `main` also starts a release, and fills in a release that has no installer | Every owner-facing action must have a path that works by a normal push |
| Port 3010 taken | CryptPad workers use it | Connector on 3100 | Check ports CryptPad uses before picking one |
| EADDRINUSE on restart | Old process still exiting | Kill by cwd, wait for the free port | Wait for the port, not a fixed sleep |
| Backup would stop at about 1.4 GB of data | 14 full nightly archives on a 20 GB free MEGA account | Mirror + dated changes folders + small daily archive (`jezodrive-backup`), restore helper | Multiply retention by data size before choosing a backup scheme |
| Closing registration could lock out the first admin | `RESTRICT_REGISTRATION` also blocks the `/install/` sign-up | Deploy writes the decree only once an `ADD_ADMIN_KEY` line exists, and only once | Check bootstrap paths before closing a door |
| Fonts downloaded twice after mapping the loading screen to our fonts | LESS adds `?ver=` to font URLs, plain CSS does not, so the browser sees two URLs | No @font-face in pre-loading.css; system font for "Loading..." | Count font requests after any font change |
| Owner saw a 10 GB storage bar | `defaultStorageLimit` was 10 GB in the first setup (16 Dec); later 1 TB; no limit decrees on the server | Default 1 GB, owner 5 GB once by deploy, limits set in Admin > Overview within 15 GB | Every limit has one place: Admin > Overview |
| Deleted documents never left MEGA | The backup moved replaced files from `data/archive` into `changes/` too | No `--backup-dir` for `data/archive`; purge timer removes archives after 14 days | When something is deleted, check every copy (server, mirror, changes) |
| Backup could not be proven | No restore was ever tried | `jezodrive-restore --test` after every backup, result in the status file and Admin | A backup counts only after a test restore |


## Pages outside the apps

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| **(owner)** Faint logo on the home page (2026-12-19) | Logo SVGs pick their colour with `prefers-color-scheme`, which follows the computer's setting, not the theme chosen in JezoDrive; light logo on light page when they differ | Logos on our pages are CSS masks in the text colour; remaining `<img>` logos flip when theme and system differ; QA rule `logo` | Never colour an `<img>` SVG by media query in a themable app; test with system and app theme set opposite |
| **(owner)** "Prezentácia" twice on the home page | Slovak used the same word for PowerPoint and Markdown slides | Own SK name; QA checks every app name is unique per language | Check names across apps, not only per string |
| Contact page sent users to CryptPad's chat, forum and email | Upstream page kept | Own contact page; QA rule flags links to CryptPad's sites | Grep links (href), not only visible words, for the old brand |
| Owner's screenshot did not arrive with a queued message | Images in a message sent while I was working were not kept | Worked from the description, wrote it in QUESTIONS.md | When a referenced screenshot is missing, say so at once and reproduce from the words |
| Page titles said "CryptPad: ..." before the language loaded | Static `<title>` in 42 HTML files | sed in UPSTREAM.md after-merge steps, `main_title` string | Check the HTML before the JavaScript runs |
| Admin tab broke on reload | Category key had `-`; the URL hash is split on `-` | Key `jdoverview` | No `-` in sidebar category keys |
| Admin could not read `/jd-status.json` | The inner frame's `<base>` points to the main origin, so the fetch was cross-origin | `window.location.origin + '/jd-status.json'` | Build URLs from `window.location` inside the sandbox |
| Deleting an account gave ENOENT | Accounts that never opened their drive have no pin list | Fall back to archiving the login block | Test admin actions on a brand-new account |
| Slovak admin texts used "ty" | Written by hand, the file uses the formal "vy" | Rewrote them formal | Check SK formality in every new string |
| Admin account table scrolled sideways on phones | Four columns in 390 px | Cards on phones, labels from `data-label` | Look at every new table on a phone |
| Four different sign-in designs | Login, register, install and the connector page each kept their upstream or quick look | One `.jd_auth()` look; the connector page copies it | Compare sibling pages side by side |
| New sign-in styles did nothing inside the form | Upstream rules use `#userForm`; an id outweighs any number of classes | Put the new rules under `.cp-container #userForm` too | Read the specificity of the rule you override |


## Loading bug (CryptPad upstream)

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| **(owner)** "Cannot read properties of undefined (reading 'keys')" 9 of 10 loads | `whenReady = waitFor(fn)` used as a message listener; extension postMessages decremented nthen's shared counter and skipped a step | Plain listener calling `waitFor()` once; guard on `!secret` | Never use a `waitFor` callback as a repeatable event handler |
| I first said the crash was not in CryptPad code | Answered before the stack trace | Corrected | No root-cause claims without evidence |

## Slides

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| Embed blocked by frame-src | Relative src resolved against the inner base URL (main origin) | Absolute `ApiConfig.httpSafeOrigin + '/slide-embed/host.html'` | Use absolute origins in the sandbox |
| Warning hidden under the modal | z-index 9001 | 9002 | Check stacking against CryptPad's modals |
| Embed text tiny | 6vh too small | Computed 687.5/N vh | Compare sizes numerically with the slide text |
| Dark themes hid embed text | Body colour not passed | Pass theme colours | Test every feature in dark mode |
| Print: images overflowed | app-print.less `* { max-height: none }` | Print `* { max-height: 100% }` | Print-preview every print change |
| LESS broke `grid-template`/`aspect-ratio` | LESS evaluates `/` | `~"..."` | See rule 6 |

## Connector (Claude)

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| **(owner)** "This sign-in page has expired" after Allow | CSP `form-action 'self'` blocked the redirect back to claude.ai; the second click found the request already used | `form-action 'self' <redirect origin>` | Test OAuth in a real browser, not only with HTTP calls |
| UserObject add did nothing | Setter needs `outer: true, loggedIn: true`; new folder lacked root/filesData | Set both, initialise the folder | Log swallowed errors while spiking |
| Host check failed behind nginx | `$host` has no port | Compare `req.hostname` | Test behind the real proxy |
| Connector ignored SIGTERM with Chromium running | Playwright's own signal handlers | `handleSIGTERM: false`, own handler | Test `systemctl restart` timing |
| Embeds "unfinished" when not taking pictures | Lazy iframes never load off screen | Scroll each slide into view | Lazy content needs to be on screen |
| **(owner)** "This sign-in page has expired" after entering the connector password | Open sign-in pages lived only in memory; every deploy restarts the connector | The page carries its own signed request; codes kept in `state.json`; the connector restarts only when it changed | Nothing a person is in the middle of may live only in memory |
| Claude had to sign in again after a lost answer | Refresh tokens were single use with no grace | Old refresh token works 2 more minutes | Assume any answer can be lost |
| Claude could not read sheets, docs or presentations made in JezoDrive | Their content is OnlyOffice's format plus changes only the editor can apply; x2t alone misses the changes | The connector opens the document in the real editor (headless) and uses its Export; needs about 700 MB free, so not on the 1 GB server | Check where an app really keeps its content before promising to read it |
| Headless export never downloaded | Waited for `.btn-primary`; the dialog's OK button is `button.ok`; the pending download promise then crashed the process | Click `button.ok`; catch the download promise | List a dialog's buttons before clicking by class |


## Drive, design, office, PDF

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| **(owner)** Logo plus a second "JezoDrive" title in the drive | Old title kept next to the new logo | Hide the drive title on desktop | Look at the whole bar after adding branding |
| **(owner)** "CryptPad" logo/name on the creation screen and user menu | Upstream assets | Wordmark override, text hidden | Grep for CryptPad/CryptDrive after every UI change |
| **(owner)** Dark mode: blank template and Create unreadable | Light-only colours | Yellow template, ink Create button | Rule: light and dark for every change |
| Sidebar styles not applying | drive.less loads later with the same selectors | `html &` prefix | See rule 6 |
| Separator still 18px | drive.less selector has an id | Scope under `#cp-app-drive-content` | Match upstream specificity |
| Python replace hit the wrong place (count 2, or first `msg = undefined;`) | Non-unique search text | Assert count == 1 before replacing | Always assert uniqueness in scripted edits |
| **(owner)** Phone: tap selected the file but did not open it | Desktop double-click model | One tap opens on touch | Test phone flows by tapping |
| `.doc` upload: "Failed reading converted file" | x2t cannot convert old .doc reliably | `.doc` not auto-converted | Test every listed file type |
| **(owner)** Safe links: address-bar link "does not provide access" for others | `NEW_USER_SETTINGS` sets `unsafeLinks: false` for every account, so the default looked like a choice | Safe links forced off, setting removed | Check where a setting's default comes from |
| Reverted my own uncommitted handler | `git checkout` on a file with other edits | Re-added it | See rule 2 |
| pdf.js release download 403 | Proxy blocks the GitHub release asset | Build from a git clone (`scripts/build-pdfjs.sh`) | Prefer git clones over release downloads here |
| Save after PDF edit showed "Leave page?" | pdf.js keeps `_hasChanges` true | beforeunload stopper after a save | Test the whole save-reload cycle |
| Access button in Share closed the dialog but Access never opened | `common-modal.js` blocks new dialogs until a tab button's onClose runs; `closeModal()` skips it | Close through the tab's Cancel button with a swapped `opts.onClose` | Open a dialog from a dialog through its own close path |
| Share/Access dialogs had uppercase, square buttons and a grey "Cancel" | The secure iframe (`app-secure.less`) never loaded the Studio rules | `.font_main()` in `app-secure.less`; Cancel colour in studio.less | Check dialogs too, not only pages |
| Settings: double hairlines between rows | Row bottom border plus the next row's inset line | `border-width: 0 1px`, bottom border only on the last row | Zoom screenshots at 2x when drawing lists |
| Long titles and file names cut with "..." and no way to read them | Toolbar title, page title and drive names had no tooltip | Full name as `title` (tippy shows it) | QA check `truncated` |
| Settings page name cut to "Einstellu..." on phones | Title and the empty filler split the free room evenly | Filler does not grow next to a page name | QA check `truncated` on phone, all languages |
| Empty strip under the top bar (Settings, Teams) | The bottom toolbar row stayed 17 px tall with nothing in it | Hide the row when all its groups are empty (`:has`) | Look at pages without app buttons too |
| Phone toolbar cut off at the right (Code, Slides, Kanban, Form) | Overflow test summed the groups only (no padding/gaps) and ran before the user count grew | Measure the row's `scrollWidth`, re-check after the user list updates; phones drop the viewer count and the collapse arrow; theme chip shows only its swatch | QA check `cut` |
| Slide "too full" bubble covered the slide title | Absolutely positioned over the preview | Own line above the preview | QA check `overlap` |
| PDF toolbar 6 px wider than a 390 px phone | pdf.js margins; our inline `<style>` was blocked by the viewer's CSP (`style-src 'self'`) | `jd-viewer.css` loaded with a `<link>` | Check `document.styleSheets` when a style has no effect; sandboxed pages block inline styles |
| Loading text in English for every language | `pre-loading.js` placeholder had fixed words | Words picked from the saved language or the frame's `lang` | Run the matrix in every language |
| Slovak Kanban called a column "stĺpec", "nástenka", "tabuľka" and "tabulu" (typo) | Upstream translations by different people | One word, "stĺpec", in our Slovak strings | Read every app's buttons in all three languages side by side |
| Kanban arrows and pencil 20 px tall on phones; "Show text tools" 21 px | Desktop sizes on touch screens | 32 px minimum on touch screens (`pointer: coarse`) | QA warning `small` |

## Windows and Android apps

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| `BOOL` not found (windows crate 0.62) | Moved to `windows::core::BOOL` | Import from there | Read the crate changelog when bumping |
| Maven Central HTTP 429 in CI | Rate limit on GitHub runners | Gradle cache, 3 retries | Cache dependencies in CI |
| Windows MSVC cross-check failed on Linux | `ring` needs an MSVC compiler | Check with `x86_64-pc-windows-gnu` | |
| APK check grep failed | Newer apksigner prints "V2 Signer: certificate DN" | Match loosely | Don't grep exact tool output formats |
| Android got a second, looser set of "Open with" filters | Tauri adds `fileAssociations` filters on Android too | Empty list in `tauri.android.conf.json` | Read the merged manifest |
| No Slovak installer text | Tauri's NSIS has no Slovak | Own `Slovak.nsh` | |
| Native file upload stopped silently | `handleFile` waits for the upload options dialog | Pass default options `{ owned: true }` | Know which calls open a dialog |
| Uploaded file not found right after upload | The drive learns of it a moment later | Retry the lookup for up to 10 s | Don't assume the drive is updated in the callback |
| .md/.txt from the app showed the creation screen | Outer passes only `title` of `fromFileData` to non-Office apps | Pass `jdOpen` too | Check what crosses the outer/inner boundary |
| Android: downloads and print from editors do nothing (by design of WebView) | Blob URLs belong to the sandbox origin; WebView has no `window.print` | Route both through the outer page to `JezoNative` | Test every export path in the app shell |

## Tests and tooling

| Error | Cause | Fix | Avoid |
| --- | --- | --- | --- |
| Lost console output | `tail` buffering plus `timeout` | Write to a file | See rule 7 |
| Extensions not loading in Playwright | Headless shell cannot load extensions | `channel: 'chromium'` | |
| `dragTo` did not reorder PDF pages | pdf.js uses its own pointer handling | Manual mouse down/move/up | |
| ICO small sizes empty | Renders ran in parallel on one page | Render one at a time, `img.decode()` | |
| Office apps "disabled" locally | Server started before OnlyOffice was installed | Restart the server | Restart after installing parts |
| `node --test test/` MODULE_NOT_FOUND | Directory argument | `test/*.test.js` | |
| Screenshots showed the wrong Settings category | `goto` with only a new `#hash` does not reload the page | `about:blank` before each category | Reload between hash-routed screenshots |
| QA flagged buttons "covered" by the loading screen | Drive and Teams show the loading screen again while shared folders load; it fades for 0.75 s | Wait until no `#cp-loading` is showing, skip the fading one | Wait for the app's own ready state, not a fixed delay |
| QA setup could not find the title | The toolbar exists before the creation screen | Ready = title visible and no creation screen | |
| QA "truncated without tooltip" on titles that have one | Tippy moves `title` to `data-original-title` | Accept `data-original-title` | |
| QA "X joined" notices covering buttons | Parallel QA sessions of one account greet each other | Notices are skipped (they fade by themselves) | |
| Share-link test: 6 people typing at once produced jumbled lines | Everyone typed at the very end of the document at the same moment, so letters interleaved (copies were still identical, nothing lost) | Each person types in their own line, like real co-editing: 10 people, all identical | Test concurrent editing at different places; same-spot typing is not a merge bug |
| Live test pad could not be made in the browser | Anonymous document creation is switched off (client-side) on the invite-only site | Create the throwaway document over the websocket with the connector's own code | |
| Playwright wait for the code editor timed out on phones | The phone layout hides the editor behind the preview | Wait for `attached`, type through CodeMirror itself | |
| Diagram zoom box still 20px after a CSS fix | `drawio.css` loads in the diagram wrapper; draw.io itself runs in a separate frame | Inject the rule into the draw.io frame on load (`www/diagram/inner.js`) | Check which frame an element lives in before styling it |
| Tab icon black (invisible on a dark tab bar) on drive, settings, admin | Those pages have no icon links in their HTML; notify.js adds the black PNG and ICO after our SVG, and Chrome takes the last one | `pre-loading.js` watches the head: PNG out of the icon list, SVG always the last icon link | Check the final `<head>` of every page type, not only pages with icon links in HTML |
| Profile description card narrower than the rows above it | Upstream fixes it at 40rem and gives the editor its own grey | Full row width, editor in the text-field colours (`studio-settings.less`) | |
| Admin page confusing: same limits on three pages, an invite e-mail field that sends nothing | Upstream admin has 14 pages; our Overview added a fourth way to set limits | Three pages like Settings; upstream items that repeat Overview are not shown; old `#quota`/`#users` links open Overview | When adding a simpler page, remove the old ones it replaces |
| Admin switches 12px tall, rows overlapping | Upstream `app-admin.less` sets every `.cp-checkmark` to 1.2rem; the Settings switch is 28px | `height: auto` for switches in `jd-admin.less` | |
| Windows app: two drive windows, settings only in one window | Every window is a separate page; the logo loads the drive where it is clicked; a language or theme change reloads only its own page | App: a drive link in a document window focuses the main window (`go_home`, `nav::is_home`). Web: `pre-loading.js` reloads on a `storage` event for the language or theme key | Think in windows and tabs, not one page |
| Recent documents missing from "Pick up where you left off" | The shelf was built for slide decks only | Latest documents of every type; the type icon when no thumbnail | Name a feature after what it shows |
| No New button on Recent (the app's start page) | Upstream shows New only in folders | New and Upload on Recent, saving in My files | Check the first page people see, not only My files |
| Ctrl+K did nothing inside rich text | CKEditor runs in its own frame and uses Ctrl+K for links | Quick open is also in File > Open a document; the shortcut works only outside the editor frame | Check which frame gets a shortcut before choosing one |
| Python string replace on `sframe-common.js` matched nothing | That line has a non-breaking space before `{` | Match the `\u00a0` too | When an exact match fails, print the line with `repr` |
| Quick open icons missing | `UI.getFileIcon` returns a DOM element, `[0]` gave undefined | Use it as it is | Check what a helper returns before indexing |
| Headings in an embedded Markdown document came out as plain text | `DiffMd.render(md, false, true)` uses the restricted renderer, which strips headings | Normal renderer; its iframes are removed afterwards (`stripActive`) | |
| The Drive library timed out inside a Playwright script | Its websocket work starved next to the browser in one process | Run document edits in a child process | One job per process in tests |
| Embed button stayed first in the slide toolbar | The toolbar sorts its buttons by CSS `order` (`UIElements.reorderDOM`), so DOM position is ignored | `order: 6` (after Insert, 5) in `app-slide.less` | Give new toolbar buttons an `order` |
| Present mode in the dark theme: dark text on a dark slide | The present modal sits outside the app container and took Bootstrap's default text colour | `color: @cryptpad_text_col` on `#cp-app-slide-modal` | Test Present in dark, not only the editor |
| Icons sat a few pixels left of centre in round buttons (star, Upload, Filter on phones) | `drive.less` gives every icon an 8 px right margin, meant for a label next to it | `margin: 0` on the icon where the button shows no label | Measure icon centre against button centre in the Playwright check |
| Recent page empty after starring a document | `manager.findFiles` got the same id twice (list + starred) and returned paths that did not resolve | Pass each id once | Deduplicate ids before `findFiles` |
| Every translation string failed to load ("Unexpected identifier") | ASCII double quotes inside a double-quoted string in `messages.js` | Typographic quotes; lint translations with `--no-ignore` | Lint the translation files after every edit |
| Filter menu cut off on phones | Dropdowns open from the button's left edge, past the screen's right edge | `createDropdown` shifts an overflowing menu back inside the screen | Check menus from right-hand buttons at 360-412 px |
| No way to delete on the phone home screen | Android's WebView does not reliably send `contextmenu` on a long press; covers had no menu at all | Press and hold (450 ms) opens the file menu on rows and covers | Test touch with real touch events (CDP), not clicks |
| A tap showed a tooltip like a mouse hover (avatar, bell) | Tippy tooltips react to the emulated mouseenter of a tap | No tooltips when the device has no hover | |
| "Disconnected" flashed on phones | The app drops its connection for a moment whenever it comes back to the front | The drive shows it only after 4 s offline | |
| MEGA showed deleted files and missed a new one | The readable copy was a once-a-day snapshot, uploaded only by the nightly backup; the new document came 4 s after the copy | Copy every hour while the drive is open on a computer; upload each new copy within minutes (`jezodrive-files.path`) | A copy for people to browse must follow the drive closely |
| Loading stuck forever on "Load drive", no message | A failed first connection (no answer within 30 s, or the join times out) is only logged by the worker: the drive channel never joins again. With a shared worker, every new window and tab waits on that broken worker | Watchdog on the loading screen: 25 s without progress, retry once with a worker of its own; then Try again / Repair (clears the cache) | Never let a loading screen wait without a limit. The sandbox frame's localStorage and sessionStorage are fakes that forget everything: keep state in the outer page |
| Print did nothing in the apps (rich text) and downloaded a PDF (Office) | CKEditor prints through a popup window, which the apps cannot open; OnlyOffice's print was wired to a PDF download | Apps: rich text prints the editor frame (Windows) or a copy (Android); Office print draws the PDF pages and opens the print window everywhere | Test print in the apps, not only in a browser |
| “Can't type” in slides Claude made | The editor worked, but the slide text was buried under thousands of letters of pictures written into the Markdown, and clicking the slide did nothing | Click a word on the slide: the cursor goes to it; data: pictures fold into an “image” chip. On phones slide.js cancels touches (swipe), so taps are handled from touchend | Test what a person tries first (clicking the slide), not only the editor |
| The same Word file opened from the app made a new copy every time | The drive looked for the fresh upload only in My files, so in a shared folder (Claude/PEL) it never opened and was opened again; the converted original could not go to the trash from a shared folder either; nothing remembered files already opened | Look in shared folders too; trash by path as a fallback; remember each opened file by its SHA-256 (settings.jd.opened) and open the existing document | Test drive features inside a shared folder, not only in My files |
| First visit slow (about 8 s before the bar moved) and a stall after updates | The browser compiled all page styles itself (2-3 s per page on a fast PC, much more on phones), again after every deploy; a tab could wait forever on a shared worker whose first connection had failed | Styles compiled at deploy with the browser's own compiler (deploy/css/build.js, served from /jd-css/); one worker per tab; auto retry after 15 s without progress | Compare precompiled output with the browser's byte for byte (light and dark) before using it |
| A guest who opened a link found nothing in the drive after clicking the logo | Guests open links without a drive (driveless mode), so nothing could be stored; the save question only came once they had a drive | The page remembers the link in the browser (JD_guest_opened) and the drive stores it on the next visit; guests with a drive store without being asked | Test guest flows starting from a link in a fresh browser, not from the drive |
| List/grid button gone on very small phones | The drive's button row was 321 px wide, so under about 320 px the last button was off screen | Under 340 px Files and New show as icons (label kept for screen readers); smaller logo under 300 px | Check phone layouts at 280 and 320 px too |
| Files needed a double tap in the Android app; the sidebar's ⋮ handle always showed **(owner)** | Touch was detected with "no fine pointer anywhere"; Samsung phones and tablets that support the S Pen report a fine pointer, so taps counted as mouse clicks. The handle is shown on every screen wider than 600 px | Touch is decided by the last press (pointerType), html.jd-touch marks it; no handle on touch, with a mouse its dots show on hover | Never detect touch with any-pointer alone; check pointerType of the actual press |
| Profile picture much bigger on big screens **(owner)** | CryptPad's avatar rules give a picture 64 px; only a phone rule shrank it. Tests used an account without a picture, so it never showed | The toolbar picture is fixed at 32 px | Test the account menu with a real profile picture, not only initials |
| Two theme buttons in slides **(owner)** | Our theme chip and CryptPad's Theme menu both opened the Design dialog | Only the chip; the menu's other entries (Options, colours, editor theme) moved into the dialog under More | Before adding a button, check what the bar already has |
| Keyboard popped up when switching ribbon tabs or scrolling in Office documents on Android **(owner)** | OnlyOffice focuses its hidden text box after every toolbar action; on a touch screen a focused text box opens the keyboard | On touch, the box has inputmode="none" until the page is tapped; once the keyboard is closed again it goes back to none | Any editor that refocuses a hidden input needs inputmode handling on touch |
| Chat header hidden under the bar on phones in Rich text | app-pad.less placed the chat and users panels at a fixed top: 74px, but our phone bar is 115 px tall | The panels sit at top: 0 inside the editor area | No fixed pixel offsets under the toolbar; position inside the container instead |
| Notification count vanished after a moment | The count was stored on the avatar button, which CryptPad redraws when the profile loads | Count and badge live on the menu container, which stays | Never store state on elements CryptPad redraws |
| A tapped button stayed highlighted on Android | Chrome on touch keeps :hover on the last tapped element; our hover colours applied | Our hover colours only under @media (hover: hover) | Put hover-only styling under (hover: hover); press feedback goes on :active |
| Long press never buzzed | navigator.vibrate is blocked in cross-origin iframes (the drive runs in the sandbox frame) and the app had no VIBRATE permission | The inner frame asks the outer page (EV_JD_NATIVE_HAPTIC), which calls JezoNative.haptic(); the app uses the system long-press feedback | Device APIs from the sandbox frame go through the outer page |
| Menu for a folder's empty space opened in the wrong place on touch | The touch menu is placed next to the pressed element, here the whole (very tall) list | Large targets use the finger position | Anchor menus to the pointer when the target is bigger than the screen |
| Widget's + Document sometimes only opened the drive **(owner)** | The link waiting for the WebView was dropped as soon as the first start page appeared; when the app's own start-up load replaced ours, the start page went to the drive | The link is kept until its page really starts; a plain start page or the drive that starts first sends it on | Clear a pending action only when it has visibly happened, not when it was handed on. Confirmed fixed by the owner on the phone with 1.1.2 |
| Nightly removal of deleted documents failed (issue "needs attention") | CryptPad's eviction opens its pin store without archivePath, so it falls back to ./data/archive in the app folder; systemd makes that folder read-only for the job (EROFS). Local runs passed because the repo folder is writable (they quietly made a stray data/ there) | The job runs from the data folder, where ./data/archive is the real archive; failures now put a short error (ids cut out) in /jd-status.json, the issue text and the deploy log; a deploy reruns a failed run | Test server jobs under their systemd sandbox (read-only app folder, e.g. unshare + read-only bind mount); make every background job report why it failed, not only that it failed |
| Drag and drop did nothing in the Windows app **(owner)** | Tauri's own file-drop handler replaces WebView2's, and then no HTML5 drag event reaches the page on Windows (Tauri docs: disable_drag_drop_handler). The browser was fine | Windows windows are built with disable_drag_drop_handler(); app 1.1.3. Phones cannot drag at all: files and folders got **Move to...** in their menu | When something fails only in the app, check what the app shell intercepts (drag, file drop, new windows, downloads) before the page code. Test drags with real OS mouse events too (Xvfb + xdotool), not only Playwright. Confirmed fixed by the owner: dragging in the Windows app 1.1.3 and Move to... on the phone |
| Drive did not load in the local check: "LESS: error evaluating function min" | LESS evaluates min(55vh, 420px) and fails on mixed units in the browser; the Node build passed it, so only the browser fallback broke | Escaped: ~"min(55vh, 420px)" | Escape CSS min(), max(), clamp() and calc() with mixed units in LESS, as with `/` (rule 6) |
| OnlyOffice's own switches to hide its profile picture and side bars did nothing | customization.layout (header.user, leftMenu, rightMenu, statusBar) only works with OnlyOffice's paid branding license: LayoutManager ignores it when canBrandingExt is false, as on our build | Hidden with CSS (.btn-current-user) and with OnlyOffice's own View settings in localStorage (de/sse/pe-hidden-leftmenu, -rightmenu), set before it loads and marked jd-auto- so a user's own choice wins; compactToolbar is not license-bound and works | Before relying on an OnlyOffice config option, check in app.js whether it goes through LayoutManager or FeaturesManager (license-bound) |
| Document name cut short in the one-row bar while "Saved" left a gap | CryptPad gives .cp-toolbar-spinner min-width: 200px | min-width 64px in the one-row bar | Measure every item of a new layout (Playwright boxes), not only the screenshot |
| Kanban shown in slides opened read only, even for its owner **(owner)** | Embed stored the view link on purpose (everyone who sees the slides sees the link), and Open opened exactly that link | Open looks the document up in the viewer's drive and opens the edit link when they have it; Embed now inserts a kanban's edit link (boards are for everyone to work on), other types keep the view link; the slide check allows kanban edit links | When a link is made read only for safety, give the people who already have edit rights their own way in |
| Buttons on the second line of the one-row bar sat far apart (Insert left, Tools right) | The bar inherits justify-content: space-between, which spreads every wrapped flex line | justify-content: flex-start on the one-row bar | A flex row that may wrap needs its justify-content checked on the second line too |
| Slide theme chip showed "Aa" and the theme name stacked | jQuery .toggle(true) writes an inline display: block, which beats the chip's display: inline-flex | Show with style.display = '' (and 'none' to hide) | Do not show elements with .show()/.toggle() when their CSS display is not block |
| (Avoided) Overflow check of the one-row bar | A row with flex-wrap never overflows (scrollWidth stays put); it wraps. An open dropdown can also widen scrollWidth | The More button decides by the name's free room and by whether the last item (profile) dropped below the first (logo) | Detect a too-full wrapping row by the position of its last item, not by scrollWidth |
| Code's Theme > Theme submenu on a phone scrolled the whole page sideways | A submenu opens 250 px to the right of its menu; our keep-on-screen shift only ran for top-level menus | The shift runs for submenus too (they overlap their menu on narrow screens) | Every popup, nested ones included, gets the same keep-on-screen rule |
| Tray of the More button stayed open after picking a menu entry | CryptPad's menu entries stop the click from bubbling, so a click handler on the bar never saw it | Capture-phase listener; 150 ms later it closes the tray if the item's menu is closed (a submenu keeps it open) | Listen in the capture phase when reacting to clicks inside CryptPad menus |
| QA script (scripts/qa/check.js) hung forever on the slides page | Promise.all over every frame's evaluate; an HTML embed in slides is a sandboxed frame without scripts, and Playwright never gets an answer from it | ask(): every frame question races a time limit (5 s, audit 20 s) | Never wait on all frames without a time limit; sandboxed frames do not answer |
| Rich text on a phone: five rows of formatting tools (160 px) above the text, or none at all on small screens | CryptPad hides the CKEditor toolbar when the window is under 800 px both ways; when shown, its float: left groups wrap | Tools always shown; on phones one nowrap row that scrolls sideways (inline-flex groups) | A sideways row needs every flex ancestor to allow shrinking |
| Rich text toolbar row made the editor 555 px wide on a 412 px phone | #cke_editor1 is a flex item; its min-width: auto is the min-content of the long row | min-width: 0 on the editor | Same as any overflow: auto child inside flex |
| "Unexpected end of JSON input" on the loading screen when someone opened a document at the same moment **(owner, phone QA)** | onRequestSync (a user joined) ran JSON.parse on the document while it was still empty during loading | Return early on empty content; the metadata follows once loaded | Guard every JSON.parse of getUserDoc() |
| Whiteboard bar took half a phone screen (350 px) and 133 to 213 px on computers | Upstream bar: every control in one wrapping flex row, colours and a 100 px preview always shown | One 49 px row of tools; thickness, opacity, colours and Clear open from a pen button | Measure the bar at 360, 412, 820, 1024, 1440 px |
| Tap on the board to close the pen panel drew a dot | Fabric starts a stroke on mousedown/touchstart | Capture-phase touchstart and mousedown on the board area close the panel and stop the event | Panels over a drawing surface need capture listeners |
| Adding a page scrolled the whole whiteboard bar 84 px to the left | The tools row was wider than the screen (align-items: center on a column flex gives max-content width), and focus scrolled the overflow: hidden parent | width: 100% and min-width: 0 on the row; row scrolling done by hand, not scrollIntoView (which scrolls every ancestor) | Check controls x stays 0 after each click in tests |
| Opening a Word file from the drive left an empty "Dokument - <date>" next to the file, again on every open; with a slow load, a second copy **(owner, Windows app)** | The new document went into the drive and the address bar lost the file's options the moment it was created, before the conversion finished. A reload, "Try again" or the auto retry in between opened a new empty document; the file stayed, so the next open converted it again | The new document stays out of the drive and the address bar keeps the file's options until the converted copy is saved; then it is stored where the file was, the address bar is replaced (no history entry) and the file goes to the trash. If the file cannot be read, the empty document is stored and the file kept | Reload the document window at 1.5 s and 3 s while it converts (drive, shared folder, app "open with"): exactly one document, file in the trash |
| Profile menu in a document only closed on clicks in the top bar | The outside-click handler is added to iframes that exist when the toolbar starts; the Office and rich text editor frames come later | The menus also close when focus moves into an iframe (window blur) | Test a click into the editor after opening any toolbar menu, Office and rich text |
| Documents loaded very slowly ("Loading shared folders" for a long time) **(owner, Windows app)** | The server (1 CPU, 952 MB) ran the upstream example layout: 2 front, 2 core, 2 storage nodes with 2 workers each, 24 Node.js processes. CryptPad used about 1.4 GB, 290 MB were in swap even when idle. Also the "http-storage" worker setting was ignored: the server reads "storage-http" | One node of each kind and one worker per pool (deploy/config/infra.js.template, config.js): 12 processes, about 600 MB locally. jd-status.json now shows load, free memory, swap and CryptPad memory | Size the server layout to the machine; check `server` in /jd-status.json after a deploy |
| History bar hard to use **(owner)**: six icon-only arrows, two thin colour rows, "0.x" in Office | Upstream design; every metadata change (someone opened the document) counted as a version, so Older stepped through identical text | Own bar: Older, slider, Newer, date and author, Restore, Close; a version is one editing session of content changes (`sframe-common-history.js`, `onlyoffice/history.js`) | Count versions by content, not by patches |
| Upstream files kept failing exact-text edits | Some upstream lines contain a non-breaking space (U+00A0) before `{` | Match a unique line nearby, or check with `cat -A` (shows `M-BM-`) | Look at the raw bytes when a known line does not match |
| Removing Calendar needed a worker change | The worker (`src/worker`, bundled into the committed `www/common/worker.bundle.min.js`) loads calendars itself; deploy does not run rollup | Edit `src/`, run `npm run api`, commit the bundle; a rebuild of untouched `src/` gives the same bytes | After any `src/worker` edit, rebuild and commit the bundle |
| Claude could read Office documents only slowly (15 s, headless editor) and not change them at all **(owner)** | The content is OnlyOffice's own binary plus change messages only its engine can apply; the connector exported through a browser | `connector/lib/office/`: OnlyOffice's sdkjs "native" build runs in a Node vm (child process), opens checkpoint + changes, edits with its document API and sends the changes as one encrypted message, like a co-editor. 1 to 3 s a call, about 250 MB only while it runs | Before building around a browser, check whether the library has a headless build (OnlyOffice ships one for its own server) |
| sdkjs in Node: one missing piece after another (XRegExp, jQuery, CTableId, fonts wasm, ZLib) | The native build expects its C++ host: it calls `window.native.*` and `CreateEmbedObject` for fonts, zip and more | Load order and stubs in `engine.js` (both sdk-all-min.js and sdk-all.js, a synchronous wasm instance, a fflate zip object, `native.GetFontBinary`) | When a library runs outside its host, list what it asks the host for first |
| Text inserted by the Office engine vanished; heading edits emptied the heading | The fonts were looked up in `dist/v9/fonts`, but the build keeps them in `dist/v9/fonts/fonts`; without fonts OnlyOffice cannot measure text and some edits quietly drop it | Font folder found by looking for arial.ttf | Check that a headless engine really has its fonts: a missing font gives wrong results, not an error |
| Excel edits produced no change messages | The spreadsheet API sends nothing until `isDocumentLoadComplete` is true, which only the browser start-up sets | Set it before editing | Compare a headless run with the browser on a document that was never opened before, not only on one with history |
| Slide text edits failed ("SaveDocumentState is not a function") | Paragraph Search uses Word-only code | Slides change the text of the touched runs directly | Test every document type through the same code path |
| A read right after a write waited 20 s | Netflux hands a still-joined channel to the next join; the old session's leave then cut the new one off | `pads.js` waits until the previous session on that channel has left | Wait for a channel leave to finish before joining it again |
| Editing the text of a list item turned it into a plain paragraph | A whole-line match with new text that had no "- " was taken as "make this a paragraph" | Without a Markdown prefix in old_text the paragraph keeps its type; formatting is changed only when old_text or new_text contains Markdown marks | Copying text without its Markdown prefix means "change the words", not "change the kind" |
| An imported Excel file showed the first cell's text in every column (header "Aufgabe" five times, column C a copy of B) | The file kept its text inside the cells (inline strings, written by openpyxl, SheetJS and similar tools); OnlyOffice's x2t converter then reuses one text for cells with the same style | `www/common/outer/x2t.js` turns inline strings into plain text values before converting | Test imports with files from tools other than Excel too, and compare every cell, not only the first column |
| A loop back in a connector-made flowchart (B -> C -> D -> B) was drawn straight through the boxes in between | draw.io's orthogonal router takes the shortest way between the box centres | Lines that go back up the flow leave and enter on the right side (bottom for left-to-right charts) | Open every generated layout in the real Diagram app and look at it, not only the stored data |
| A Mermaid label with `#quot;` split into two broken statements | `;` separates Mermaid statements and also ends entities | Entities are protected before the split and decoded in the label | Test labels with quotes, brackets and entities |
| A diagram request took 7 min 45 s and drew a column of raw XML lines | Claude wrote draw.io XML with coordinates (slow to write); the connector took any text that was not Mermaid as a mind-map outline, so every XML line became a branch | XML is converted like the Diagram app does (drawn as written); half XML is refused with an error; the instructions ask for the outline or Mermaid only (seconds to write); the last 40 call timings are in /jd-status.json | Unknown input must fail with an error, never be guessed into something; test with what Claude actually writes (ask a real chat), not only with the format we documented |
| A one-line change through the connector took 1.4 s | ChainPad waits a random 0-600 ms before sending a change, and the reply also waited for the "last change" date in the folder | Send the change at once (`chain.sync()`), update the date in the background: 0.4 s | Time each step of a tool call, not only the whole call |
