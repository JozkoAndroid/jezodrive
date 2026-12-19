# JezoDrive: your handout

Site: https://jezodrive.duckdns.org. Code: github.com/JozkoAndroid/jezodrive.
Every change pushed to `main` is live about 2 minutes later.

## 1. What JezoDrive does, compared with CryptPad

JezoDrive is CryptPad 2026.10.2 with the changes below. Everything is still
end-to-end encrypted: the server only stores scrambled data.
Details of every button: [FEATURES.md](FEATURES.md).

| Area | CryptPad | JezoDrive | Example |
| --- | --- | --- | --- |
| Look | CryptPad design and logo | Own design ("Studio"), own logo, light and dark | Drive with a "+ New" and an "Upload" button side by side |
| Loading | Crashed on about 9 of 10 loads with some browser extensions | Fixed | Pages open every time |
| Accounts | Anyone can sign up | Invitation link only | You create a link, a friend uses it once |
| Space | 50 MB per user | No limit per user (the server's disk is the limit) | Drive shows "120 MB used", no bar |
| Word, Excel, PowerPoint | Uploaded files stay files; turning one into a document is a separate step | Uploaded .docx/.xlsx/.pptx (also .odt/.ods/.odp, .xls, .ppt) open in the same editor as New > Document/Sheet/Presentation | Double-click `Talk.pptx`: the Presentation editor opens |
| PDF | View only | PDF editor: text, drawing, highlight, images, signature, form fields, pages; Save keeps the new version | Sign a form, Save |
| PDF export | Some apps can print | Every app: File > Save as PDF | Kanban board as a PDF |
| Markdown slides | Plain slides | Text shrinks to fit, layouts and themes, interactive blocks (quizzes, charts, any small web page), filmstrip, phone mode with Edit and Present | A quiz with buttons inside a slide |
| Share and Access | Two buttons | One Share button, Access inside it | Share > Access > Password |
| Settings | Long list of categories, 20+ languages | Five pages like a phone's settings; English, German, Slovak; Contacts under Advanced | Settings > General > Language |
| Claude | Nothing | Claude can read and write your "Claude" folder (part 2) | "Make me 5 slides about photosynthesis" |
| Apps | Website only | Windows and Android apps that open your files (part 3) | Android: Open with > JezoDrive on a PDF |
| Backups and alerts | Your own job | Nightly to MEGA; GitHub opens an issue when the site is down, the disk or MEGA is 85 % full, or no backup ran for 2 days | Issue "JezoDrive needs attention" |
| Cost | You pay for hosting | Free: Oracle Always Free server, DuckDNS name, free MEGA | |

## 2. Claude connector

What Claude can do with it:

- Read, edit, rewrite and create slides, Markdown, code, rich text and
  kanban boards in your shared folder "Claude" (and its sub-folders).
- Read uploaded PDF, Word, PowerPoint, Excel, OpenDocument, text and image
  files there.
- Check a slide deck and look at pictures of its slides.
- Open any other document whose link you paste into the chat.
- It cannot delete anything, and it sees nothing else in your drive.
- Not yet: Word/Excel/PowerPoint documents made inside JezoDrive.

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

## 3. Windows and Android apps

The apps show the website, so website changes reach them at once. The app
itself updates from GitHub Releases.

**Before the first install (once, you):** the apps need signing keys and a
first release. Steps in `apps/README.md`, "Owner setup":

1. Make a temporary GitHub token, save it as the secret `SECRETS_TOKEN`.
2. Actions > App keys > Run workflow.
3. Delete the token and the secret again.
4. Ask me (or run the command in `apps/README.md`) to tag `app-v1.0.0`; the
   Apps workflow builds and publishes both apps in about 10 minutes.

Then:

- **Windows:** Settings > General > Download for Windows, open the file.
  Windows may warn "Windows protected your PC" (no paid signing
  certificate): More info > Run anyway. To make it the default for a type:
  right-click a file > Open with > Choose another app > JezoDrive > Always.
- **Android:** on the phone, Settings > General > Download for Android, open
  the file, allow "Install unknown apps" once. To open files: tap a file in
  Files, mail or chat > JezoDrive > Always.
- Opening a file uploads it to your drive and opens the editor
  (.pdf .docx .xlsx .pptx .odt .ods .odp .xls .ppt .md .txt).

## 4. Inviting people

1. Log in, user menu > Administration.
2. User directory > Invitation links: type a name (only you see it) >
   Create invitation link.
3. Send the link yourself. One link makes one account.

## 5. Storage

- Everything is on the Oracle server's 45 GB disk; about 37 GB are free.
- Every night at 03:30 a copy goes to MEGA (folder `jezodrive-backups`).
  Deleted or changed documents can be brought back for 14 days:
  `sudo jezodrive-restore --list`, then `sudo jezodrive-restore`.
- Free MEGA (20 GB) is enough for about 15 GB of documents and files.
- Near 10 GB of data nothing changes for users. At 85 % of the disk or of
  MEGA, GitHub opens a "needs attention" issue and emails you. What to do
  then: [STORAGE.md](STORAGE.md), "When space runs low".
- Server lost: rebuild steps in `deploy/README.md`, "Rebuild fast" (about
  30 minutes, data comes back from MEGA).

## 6. Done, not done, your decisions

Done (this session): feature audit and fixes, Access inside Share, new
Settings, invite only and no quotas, backups that fit free MEGA with alerts,
the Windows and Android apps (built by GitHub, website side tested
locally), the quality check on every page (phone, tablet, desktop; English,
German, Slovak; light and dark: 396 page views, no errors left; PDF in every
File menu; uploaded Word, Excel and PowerPoint open the same editors as New),
the site check every 15 minutes, the bug log `docs/LESSONS.md`.

Not done:

- The bigger Oracle server (A1): the job keeps trying every 8 minutes; no
  free server yet.
- No app release yet: waits for part 3, "Before the first install".
- Apps not tried on a real phone or PC (only GitHub's build checks).
- Android "+ New document" widget and Windows signing certificate: later.
- Claude cannot read Word/Excel/PowerPoint documents made in JezoDrive yet.

Your decisions: [QUESTIONS.md](QUESTIONS.md) (outside uptime monitor, app
keys, the "Based on CryptPad" credit, MEGA beyond 15 GB, deleted documents
kept forever). Each has a default that is already in place.
