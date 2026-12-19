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
| Space | 50 MB per user | 15 GB for all accounts together; you set each account's limit (new accounts 1 GB) | Drive shows "120 MB of 1 GB" with a bar |
| Deleting | Kept until an admin cleans up | Deleted documents and accounts can be restored for 14 days, then they are gone everywhere (server and MEGA). Nothing is deleted for not being used | Empty the trash by mistake: ask the admin within 14 days |
| Word, Excel, PowerPoint | Uploaded files stay files; turning one into a document is a separate step | Uploaded .docx/.xlsx/.pptx (also .odt/.ods/.odp, .xls, .ppt) open in the same editor as New > Document/Sheet/Presentation | Double-click `Talk.pptx`: the Presentation editor opens |
| PDF | View only | PDF editor: text, drawing, highlight, images, signature, form fields, pages; Save keeps the new version | Sign a form, Save |
| PDF export | Some apps can print | Every app: File > Save as PDF | Kanban board as a PDF |
| Markdown slides | Plain slides | Text shrinks to fit, layouts and themes, interactive blocks (quizzes, charts, any small web page), filmstrip, phone mode with Edit and Present | A quiz with buttons inside a slide |
| Share and Access | Two buttons | One Share button, Access inside it | Share > Access > Password |
| Settings | Long list of categories, 20+ languages | Five pages like a phone's settings; English, German, Slovak; Contacts under Advanced | Settings > General > Language |
| Claude | Nothing | Claude can read and write your "Claude" folder (part 2) | "Make me 5 slides about photosynthesis" |
| Apps | Website only | Windows and Android apps that open your files (part 3) | Android: Open with > JezoDrive on a PDF |
| Backups and alerts | Your own job | Nightly to MEGA with a test restore; GitHub opens an issue (and emails you) when the site is down, the disk is 85 % or MEGA 80 % full, no backup ran for 2 days, or the test restore failed | Issue "JezoDrive needs attention" |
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

## 4. Your admin page

User menu > Administration > **Overview** (it opens first):

- **Space:** limits given out and space used, both of 15 GB; server disk
  free of 45 GB; MEGA used of 20 GB; last backup and last test restore,
  each with "worked" or "failed"; last clean-up of deleted documents.
- **Accounts:** every account with its usage and limit. Type a new limit
  in GB, Save. Delete removes the account and its documents; Restore
  brings it back within 14 days.
- **Limit for new accounts:** 1 GB unless you change it.
- **Invite someone:** type their name, Make link, Copy, send it yourself.
  One link makes one account.
- **Restore a deleted document:** paste its link in Database > Document
  information, Restore (within 14 days).

The limits together can never pass 15 GB: the page says so and saves
nothing. People cannot see each other's files: only what someone shares
with them by link.

## 5. Storage and deleting, in plain words

- Everybody together has 15 GB. Each person sees their own bar ("120 MB
  of 1 GB"). When it is full, they cannot upload or create more until
  they delete something or you raise their limit.
- Nothing is ever deleted because nobody opened it for a long time.
- When someone empties a document from the trash, or uses "Delete for
  everyone", it is kept on the server for 14 days. Within those 14 days
  you can bring it back (part 4). After 14 days it is removed from the
  server, and the next night from the MEGA backup too: gone for good.
- Deleted accounts work the same way: 14 days, then gone.
- Every night at 03:30 a copy goes to MEGA, and the backup proves it can
  be read back (test restore). A lost server comes back in about 30
  minutes: `deploy/README.md`, "Rebuild fast".
- At 85 % of the disk or 80 % of MEGA, GitHub opens a "needs attention"
  issue and emails you. What to do then: [STORAGE.md](STORAGE.md), "When
  space runs low".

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
