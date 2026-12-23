# JezoDrive: your handout

Site: https://jezodrive.duckdns.org. Code: github.com/JozkoAndroid/jezodrive.
Every change pushed to `main` is live about 2 minutes later.

## 1. What JezoDrive does, compared with CryptPad

JezoDrive is CryptPad 2026.10.2 with the changes below. Everything is still
end-to-end encrypted: the server only stores scrambled data.
Details of every button: [FEATURES.md](FEATURES.md).

| Area | CryptPad | JezoDrive | Example |
| --- | --- | --- | --- |
| Look | CryptPad design and logo | Own design ("Studio"), own logo, light and dark | Drive with search in the top bar, "+ New" and "Upload" side by side, your last documents as covers |
| Loading | Crashed on about 9 of 10 loads with some browser extensions | Fixed | Pages open every time |
| Accounts | Anyone can sign up | Invitation link only | You create a link, a friend uses it once |
| Space | 50 MB per user | 15 GB for all accounts together; you set each account's limit (new accounts 1 GB) | Drive shows "120 MB of 1 GB" with a bar |
| Deleting | Kept until an admin cleans up | Deleted documents and accounts can be restored for 14 days, then they are gone everywhere (server and MEGA). Nothing is deleted for not being used | Empty the trash by mistake: ask the admin within 14 days |
| Word, Excel, PowerPoint | Uploaded files stay files; turning one into a document is a separate step | Uploaded .docx/.xlsx/.pptx (also .odt/.ods/.odp, .xls, .ppt) open in the same editor as New > Document/Sheet/Presentation | Double-click `Talk.pptx`: the Presentation editor opens |
| PDF | View only | PDF editor: text, drawing, highlight, images, signature, form fields, pages; Save keeps the new version | Sign a form, Save |
| PDF export | Some apps can print | Every app: File > Save as PDF | Kanban board as a PDF |
| Markdown slides | Plain slides | Text shrinks to fit, layouts and themes, interactive blocks (quizzes, charts, any small web page), filmstrip, phone mode with Edit and Present | A quiz with buttons inside a slide |
| Share and Access | Two buttons | One Share button, Access inside it | Share > Access > Password |
| Settings | Long list of categories, 20+ languages | Five pages like a phone's settings; English, German, Slovak | Settings > General > Language |
| Claude | Nothing | Claude can read and write your "Claude" folder (part 2) | "Make me 5 slides about photosynthesis" |
| Apps | Website only | Windows and Android apps that open your files (part 3) | Android: Open with > JezoDrive on a PDF |
| Backups and alerts | Your own job | Nightly to MEGA with a test restore; GitHub opens an issue (and emails you) when the site is down, the disk is 85 % or MEGA 80 % full, no backup ran for 2 days, or the test restore failed | Issue "JezoDrive needs attention" |
| Cost | You pay for hosting | Free: Oracle Always Free server, DuckDNS name, free MEGA | |

## 2. Claude connector

**How it works.** Claude talks to a small program on your server, the
connector. You sign it in once with its own password; it then holds a key
that opens only your "Claude" folder. It reads and writes documents there
exactly like a browser does, so they stay encrypted on the server.

What Claude can do with it:

- Read, edit, rewrite and create slides, Markdown, code, rich text,
  kanban boards, diagrams (mind maps, flowcharts) and Word, Excel and
  PowerPoint documents in the folder
  "Claude" (and its sub-folders). Office documents take 1 to 3 seconds a
  call, and if you have one open you see Claude's change right away.
- Read uploaded PDF, Word, PowerPoint, Excel, OpenDocument, text and image
  files there.
- Check a slide deck and look at pictures of its slides (bigger server too).
- Find a document by its title: say "change my Sticker table" and Claude
  opens it directly. It opens only documents you name or link, and creates
  new ones only when you ask.
- Open any other document whose link you paste into the chat.
- It cannot delete anything, and it sees nothing else in your drive.

**Why a separate password.** Your JezoDrive password never leaves your
browser: that is what stops the server from reading your files, and it
also means the server cannot check it. The connector needs a password it
can check. Being separate also limits the risk: it opens only the Claude
folder, and you can change or cancel it without touching your account.

**No questions each time.** Claude asks once per tool (five tools) before
it uses JezoDrive. In Claude: Settings > Connectors > JezoDrive, set the
tools to "Always allow" and it never asks again.

**Stable.** It stays signed in through updates and restarts (the sign-in
is saved on the server, and an update restarts the connector only when its
own code changed). If Claude ever says it is not connected: Settings >
Connectors > JezoDrive > Connect, type the connector password.

**Few tokens.** The tool list Claude loads is about 1,600 tokens; small
changes send only the changed part (edit_document); the slide guide is
loaded once, only for slides; answers are short ("Saved").

Set up (once). The commands run on the server terminal (Oracle Cloud Shell
or SSH, see `deploy/README.md`):

1. `sudo jezodrive-connector set-password`: choose a password just for
   Claude (not your JezoDrive password).
2. In JezoDrive: New > Shared folder, name it `Claude`.
3. Right-click the folder > Share > Edit > Copy link.
4. `sudo jezodrive-connector set-folder`: paste the link (it stays hidden).
5. `sudo jezodrive-connector status`: should say ready.

Add to Claude (claude.ai, desktop or phone app):

1. Settings > Connectors > Add custom connector.
2. Name `JezoDrive`, URL `https://jezodrive.duckdns.org/claude/mcp`.
3. Connect, type the connector password on the JezoDrive page.
4. In a chat, switch the connector on in the tools menu if it is off.

Stop it: `sudo jezodrive-connector sign-out` (all Claude apps lose access).
Never paste the password or the folder link into a chat.

**Why there were several sign-in pages.** Log in, sign up with an invite,
the first admin setup and Claude's sign-in used to look different: CryptPad
builds each of the first three pages separately with its own layout, and
Claude's sign-in comes from the connector, a separate program that cannot
load the drive's styles. Now all four use the same card, fonts, colours,
language and light or dark mode.

## 3. Windows and Android apps

The apps show the website, so website changes reach them at once. The app
itself updates from GitHub Releases.

**App keys and releases, in 3 sentences.** GitHub keeps two secret keys
that sign every app build, so phones and PCs accept each update as coming
from you; they never change and never leave GitHub. Changing the number in
`apps/release-version` makes GitHub build both apps, sign them and publish
them as a new release. The apps check that release: Windows installs the
update itself after asking, Android offers Download.

- **Windows:** Settings > General > Download for Windows, open the file.
  Windows may warn "Windows protected your PC" (no paid signing
  certificate): More info > Run anyway. To make it the default for a type:
  right-click a file > Open with > Choose another app > JezoDrive > Always.
- **Android:** on the phone, Settings > General > Download for Android, open
  the file, allow "Install unknown apps" once. To open files: tap a file in
  Files, mail or chat > JezoDrive > Always.
- Opening a file uploads it to your drive and opens the editor
  (.pdf .docx .xlsx .pptx .odt .ods .odp .xls .ppt .md .txt).
- **Android widget:** long-press the home screen > Widgets > JezoDrive.
  "+ Document" and "+ Slides" open a new document; the logo opens the drive.
- **Links open in the Android app** (from 1.1.0): a JezoDrive link tapped
  in mail or chat opens in the app. If it still opens in the browser:
  Settings > Apps > JezoDrive > Open by default > Open supported links.
  On Windows links open in the browser: only a Microsoft Store package can
  take over web links, a normal installer cannot.
- **Windows windows** (from 1.1.1): documents, Settings and Administration
  open in their own window, like browser tabs. There is one drive: the logo
  in any window brings the drive window to the front. Changing the language
  or colour theme updates every open window (no restart).

## 4. Share links

- The link is the key. The part after `#` never reaches the server, so
  anyone with the link can open the document: no account, any browser,
  phone or computer. Edit link = can change it; view link = can only read.
- Tested on the live site: 10 people (5 phones, 5 computers; English,
  German, Slovak) opened one link at the same moment and typed at once.
  All 10 copies were identical, nothing was lost; after a reload, and for
  a new visitor, everything was still there.
- Links do not expire (unless the owner chose an expiry date when
  creating the document) and documents are not deleted for not being used.
  Only the owner can delete a document, and then it can still be restored
  for 14 days.

## 5. Your admin page

User menu > Administration. Three pages, laid out like Settings (on a
phone: the list first, then one page with a back arrow).

**Overview** (opens first) is all you normally need:

- **Space:** limits given out and space used, both of 15 GB; server disk
  free of 45 GB; MEGA used of 20 GB; last backup and last test restore,
  each with "worked" or "failed"; last clean-up of deleted documents.
- **Accounts:** every account with its usage and limit. Type a new limit
  in GB, Save. Delete removes the account and its documents; Restore
  brings it back within 14 days.
- **Limit for new accounts:** 1 GB unless you change it.
- **Invite someone:** type their name, Make link, Copy, send it yourself.
  One link makes one account. JezoDrive sends no e-mail.
- **Restore a deleted document:** paste its link, Generate report,
  Restore (within 14 days).

**Messages to everyone:** home page notice, planned maintenance, and a
notification to all accounts (Preview first, then Send).

**Advanced:** administrators, security switches, which apps are on,
server statistics, and troubleshooting reports. Rarely needed.

Removed, because Overview does the same more simply: User storage, User
directory, Invitations (its e-mail field never sent mail; CryptPad keeps
it only as a note), Customize, Support, Performance, Network and Survey.

The limits together can never pass 15 GB: the page says so and saves
nothing. People cannot see each other's files: only what someone shares
with them by link.

## 6. Storage and deleting, in plain words

- Everybody together has 15 GB. Each person sees their own bar ("120 MB
  of 1 GB"). When it is full, they cannot upload or create more until
  they delete something or you raise their limit.
- Nothing is ever deleted because nobody opened it for a long time.
- When someone empties a document from the trash, or uses "Delete for
  everyone", it is kept on the server for 14 days. Within those 14 days
  you can bring it back (part 5). After 14 days it is removed from the
  server, and the next night from the MEGA backup too: gone for good.
- Deleted accounts work the same way: 14 days, then gone.
- Every night at 03:30 a copy goes to MEGA, and the backup proves it can
  be read back (test restore). A lost server comes back in about 30
  minutes: `deploy/README.md`, "Rebuild fast".
- MEGA also has a **readable copy** of your own drive in
  the MEGA folder `JezoDrive files`: every document as a normal file you can
  open there (Word, Excel, Markdown, HTML, your uploads). Your computer
  makes it every hour while JezoDrive is open on it, and it reaches MEGA a
  few minutes later; Settings > Advanced > Readable copy shows when, and
  makes one on request. It is for reading
  only; restoring uses the encrypted copy.
  To keep it in a second MEGA account: on the server run
  `sudo jezodrive-files-account` and type that account's email and password.
- At 85 % of the disk or 80 % of MEGA, GitHub opens a "needs attention"
  issue and emails you. What to do then: [STORAGE.md](STORAGE.md), "When
  space runs low".

## 7. Done, not done, your decisions

Done (18-19 December), each checked on the live site:

- Home page: signed-in people go straight to their drive; every app has its
  own name in English, German and Slovak; nothing covers a button; the
  quality check now fails on duplicate names, leftover "CryptPad" words and
  any overlap of a button.
- Storage: everyone has their own bar and limit; all limits together stay
  within 15 GB; Administration > Overview shows usage, limits, disk, MEGA,
  the last backup and the last test restore.
- Backup: every night at 03:30 to MEGA, followed by a real test restore of
  a document (last one: worked).
- Deleting: nothing goes for not being used; deleted documents and accounts
  can be restored for 14 days, then they are gone everywhere, MEGA included.
- Accounts: one sign-in design everywhere; admin page to invite, list,
  limit, delete and restore accounts; people cannot see each other's files
  (tested with a second account).
- Claude: stays connected through updates; reads and writes Word, Excel
  and PowerPoint documents in 1 to 3 seconds, also on the 1 GB server.
- Reliability: site check every 15 minutes, a second chain that restarts
  it, the keep-alive commit, the A1 retries, alerts as GitHub issues with
  email.
- Share links: 10 people at once on one link, nothing lost; links open in
  the Android app; Android home-screen widget.
- Apps 1.1.0 published for Windows and Android.

Not done, needs you:

- Install the 1.1.0 apps on your phone and PC once and try them: I can
  check the builds, not a real device.
- Windows signing certificate (paid), to stop the "Windows protected your
  PC" warning. Optional.
- Outside uptime monitor (free sign-up, 2 minutes). Optional.

Waiting on Oracle, nothing to do: the bigger A1 server. The job keeps
trying; when it gets one, it opens an issue with the next steps.

Your decisions: [QUESTIONS.md](QUESTIONS.md), 15 points, each with the
default already in place.
