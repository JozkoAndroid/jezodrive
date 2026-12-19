# JezoDrive apps for Windows and Android

The apps are a thin native window around https://jezodrive.duckdns.org/drive/.
Every change to the website is live in the apps at once. Only the native shell
(file opening, downloads, offline screen, updates) needs app updates.

Code: `apps/tauri/` (Tauri 2). Builds and releases: `.github/workflows/apps.yml`.

## What the apps do

- Start with the JezoDrive logo, check that the server answers, then open the drive.
- No connection or server down: a "You're offline" screen (German "Keine Verbindung",
  Slovak "Ste offline") with a Retry button. It also retries by itself every 5 seconds
  and as soon as the network is back.
- Open documents from the system: PDF, Word (.docx, .doc), Excel (.xlsx, .xls),
  PowerPoint (.pptx, .ppt), OpenDocument (.odt, .ods, .odp), Markdown (.md) and
  text (.txt). The file is handed to the drive, which uploads it and opens the editor.
  Files up to 200 MB.
- Downloads: saved to the Downloads folder. On Android a short message confirms
  "Saved to Downloads".
- Links to other websites open in the normal browser.
- Windows: a JezoDrive page opened in a new tab opens in a new app window.
- Android: Back goes back inside the app; on the first page it puts the app in the
  background (it stays signed in and loaded). The app
  works on phones and tablets, portrait and landscape, split screen, light and dark.
- Export as PDF on Android uses the system print dialog: choose "Save as PDF".

## Install on Windows

1. Download https://github.com/JozkoAndroid/jezodrive/releases/latest/download/JezoDrive-Setup.exe
2. Open it. Windows may show "Windows protected your PC" because the installer is
   not signed with a paid certificate: click **More info**, then **Run anyway**.
3. The installer needs no administrator rights and takes a few seconds.
   JezoDrive starts from the Start menu.

### Make JezoDrive the default app for a file type

Windows never lets an installer take over a file type by itself, so you choose once
per type (for example .docx, .xlsx, .pptx, .pdf):

- Windows 11: right-click a file > **Open with** > **Choose another app** > select
  **JezoDrive** > **Always**.
- Windows 10: right-click a file > **Open with** > **Choose another app** > select
  **JezoDrive** > tick **Always use this app to open .docx files** > **OK**.
- Or for all types at once: **Settings** > **Apps** > **Default apps** > search
  "JezoDrive" > set each file type.

Double-click then uploads the file to your drive and opens it. Several files
selected together all arrive. If JezoDrive is already open, the file goes to the
open window.

## Install on Android

1. On the phone or tablet, open
   https://github.com/JozkoAndroid/jezodrive/releases/latest/download/JezoDrive.apk
   (or tap **Download for Android** on the JezoDrive Settings page).
2. Open the downloaded file. Android asks to allow **Install unknown apps** for your
   browser: allow it, go back, tap **Install**. If Play Protect warns about an unknown
   app, tap **More details** > **Install anyway**.
3. Open JezoDrive from the home screen.

### Open files with JezoDrive

- In the Files app, mail or chat: tap a document, choose **JezoDrive** (tap **Always**
  to make it the default), or use **Share** > **JezoDrive**. Several files can be
  shared at once.

### Home-screen widget

Long-press the home screen > **Widgets** > **JezoDrive** > drag **New in JezoDrive**
onto the screen. **+ Document** and **+ Slides** open the new-document screen in the
app (blank or one of your templates, then **Create**); the logo opens your drive.
From 1.1.2 this also works when the app was closed: before, it sometimes only opened
the drive.

### Shared links open in the app

From version 1.1.0, a JezoDrive link tapped in mail, chat or the browser opens in the
app (drive, documents, invites). Android checks this once, at install, against
https://jezodrive.duckdns.org/.well-known/assetlinks.json (the public fingerprint of
the app's signing key). If links still open in the browser: Android **Settings** >
**Apps** > **JezoDrive** > **Open by default** > turn on **Open supported links**.
Links to /claude/ (Claude's sign-in) always stay in the browser.

On Windows, links open in the browser: a classic installer (NSIS) cannot claim web
links; only a Microsoft Store (MSIX) package can.

## Updates

- Website changes: live immediately, nothing to install.
- Windows: the app checks GitHub Releases at start and every 6 hours, downloads the
  update in the background and asks "A new version of JezoDrive is ready. Restart now?".
  **Restart now** installs it in a few seconds; **Later** asks again at the next check.
- Android: once a day the app checks for a newer release and offers **Download**. Install
  the new APK over the old one; your login and data stay.

## Owner setup (one time, before the first release)

The release builds are signed. The keys are created inside GitHub and stored only as
repository secrets; nobody needs to see them.

1. Create a token: GitHub > your picture > **Settings** > **Developer settings** >
   **Personal access tokens** > **Fine-grained tokens** > **Generate new token**.
   Name "JezoDrive app keys", expiration 7 days, **Repository access: Only select
   repositories** > `jezodrive`, **Repository permissions: Secrets: Read and write**
   (optional: **Variables: Read and write**). Generate and copy it.
2. Save it in the repository: **Settings** > **Secrets and variables** > **Actions** >
   **New repository secret**, name `SECRETS_TOKEN`, paste the token.
3. Run the key workflow: **Actions** > **App keys** > **Run workflow** (leave
   "replace" at `no`). After about a minute it shows a green check. It stores
   `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `TAURI_UPDATER_PUBKEY`,
   `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
4. Delete `SECRETS_TOKEN` again (and the token on GitHub). It is only needed for step 3.

Never run the key workflow with "replace = yes" after the first release: installed
Windows apps would stop updating and Android would refuse to install new APKs over
the old ones (everyone would have to reinstall). GitHub cannot export secrets, so
there is no backup; that is the price of never exposing the keys.

## Make a release

1. Merge the app changes into `main`.
2. Write the new version (higher than the last release, e.g. `1.1.0`) into
   `apps/release-version` and push to `main`. (Pushing a tag `app-v1.1.0` works too.)
3. The **Apps** workflow builds Windows and Android (about 15 minutes) and publishes
   the release "JezoDrive app 1.1.0" with `JezoDrive-Setup.exe`, `JezoDrive.apk`,
   the versioned files and `latest.json` (for the Windows updater). The links
   `.../releases/latest/download/JezoDrive-Setup.exe` and `.../JezoDrive.apk` always
   point to the newest release. If a release exists but has no installer yet (for
   example one made by hand on GitHub), the next push to `main` fills it in.

Without the keys a release build stops with a message pointing to the owner setup.

## Test builds

Every push that changes `apps/` builds both apps. Download them from
**Actions** > **Apps** > the run > **Artifacts** (`JezoDrive-windows`, `JezoDrive-android`).
Test builds do not update themselves. If the Android keys are not set up yet, the
test APK is signed with a throwaway key: uninstall it before installing another build.

## For developers

- `apps/tauri/src/`: the bundled start page and offline screen (`index.html?offline=1&next=<url>`).
- `apps/tauri/src-tauri/src/`: Rust. `desktop.rs` (windows, single instance, offline
  screen via WebView2, updater), `files.rs` (files from Explorer, saving downloads),
  `nav.rs` (which URLs stay in the app), `bridge-desktop.js` (JezoNative on Windows).
- `apps/tauri/src-tauri/gen/android/app/src/main/java/org/duckdns/jezodrive/`: Kotlin.
  `MainActivity.kt` (splash, insets, bar colours, intents, printing), `JezoBridge.kt`
  (JezoNative on Android), `JezoFiles.kt` (Open with / Share, saving to Downloads),
  `JezoDownloads.kt`, `JezoWebViewClient.kt` (offline screen), `UpdateCheck.kt`.
  The generated Android project is committed on purpose; `tauri android init` would
  overwrite these changes.
- File types: Windows takes them from `bundle.fileAssociations` in `tauri.conf.json`;
  Android has its own intent filters in `AndroidManifest.xml`, so
  `tauri.android.conf.json` empties the list for Android (otherwise the build adds a
  second, looser set of filters).
- Icons: `apps/tauri/icons-src/` (`render.js`, `splash-vector.py`, then
  `npx tauri icon icons-src/manifest.json`).

### The page interface (window.JezoNative)

Exists only in the main frame of https://jezodrive.duckdns.org pages, before page
scripts run. Not in the sandbox origin, not on other sites.

```js
window.JezoNative = {
  platform: 'windows' | 'android',
  version: '1.0.0',
  takeFile(),              // Promise<null | {name, type, data /* base64 */}>, next waiting file
  saveFile({name, type, data /* base64 */}), // Promise<{ok, path?}>, saves into Downloads
  openExternal(url),       // opens in the system browser
  print()                  // Android: system print dialog ("Save as PDF"); Windows: window.print()
};
// files arrived while a page is open:
window.addEventListener('jezo-native-file', () => JezoNative.takeFile());
```

Waiting files stay in the app until taken (for example while the user logs in).

What the website does with it (JezoDrive commits, `git grep -n JezoNative -- www customize`):

- `www/drive/main.js`: once the drive is ready and someone is logged in, takes
  every waiting file (and again on `jezo-native-file`) and hands them to the
  drive frame. `www/common/drive-ui.js` uploads them to the open folder without
  the upload dialog. One file opens right away: Office in its editor, PDF in the
  PDF editor, .md/.txt in Code; several files stay in the drive.
- `www/common/sframe-common-outer.js`: tells every app the platform
  (`jdNativePlatform`); on Android, opening a document stays in the one window
  and downloads (`saveAs`) and printing (`window.print`) from the editor frames
  go through `saveFile` and `print`, which the sandbox frame cannot do itself
  (`www/common/sframe-boot2.js`, `sframe-common.js`).
- `customize/pre-loading.js`: `<meta name="theme-color">` for the system bars.
- Settings > General > Apps hides the download for the platform it runs in;
  the links are `/download/windows` and `/download/android` (nginx redirects to
  the newest release).

Tested in Chromium with a stand-in `window.JezoNative` (both platforms): .txt to
Code, .pdf to the file page, .docx to the Document editor, two files staying in
the drive, a download and a print from a pad. Not tested on a real phone.
When a file arrives on a JezoDrive page other than the drive, the app opens the drive.
On Android the status and navigation bars take the page's
`<meta name="theme-color" content="#...">` when it has one, otherwise the app colours.

### Build locally

```
cd apps/tauri
npm ci
npx tauri build --bundles nsis                          # Windows
npx tauri android build --apk --target aarch64          # Android (ANDROID_HOME, NDK_HOME set)
cd src-tauri && cargo test --lib                        # unit tests (any OS)
cd gen/android && ./gradlew :app:testUniversalDebugUnitTest  # Android unit tests, after a build
```

On Linux, a debug build can prove the bridge against the live site:
`JEZODRIVE_SELFTEST=1 target/debug/jezodrive "some file.md"` prints
`JEZODRIVE_SELFTEST {...}` with what `JezoNative.takeFile()` returned, then quits.

## Future work

- Code-signing certificate for Windows, so SmartScreen stops warning.
- Microsoft Store / Google Play listings, if wanted (Play needs an .aab build).
