# Storage, users and backups

## Users: invite only

Nobody can sign up on their own. The deploy closes registration once the
admin account exists (`deploy/deploy-steps.sh`, step "Registration").

To invite someone: user menu, **Administration**, **Overview**, "Invite
someone": type their name, **Make link**, copy it and send it yourself
(chat, mail). One link makes one account. JezoDrive sends no email.

Reopening sign-up is possible: Administration, User directory, untick
**Close registration**. The deploy never changes it back.

## Limits: 15 GB for everyone together

- All accounts together get **15 GB** (`AppConfig.jdTotalStorage` in
  `customize/application_config.js`). Why 15 and not 20: MEGA's free 20 GB
  holds one copy of everything plus 14 days of older versions and the
  nightly state archives (see below).
- Every account has its own limit and sees its own bar in the drive
  ("X of Y"). New accounts start with **1 GB** (`defaultStorageLimit` in
  `deploy/config/config.js`). The first deploy with limits gave the admin
  account **5 GB**.
- Change them in **Administration > Overview**: each account's usage and
  limit, "Limit for new accounts", invite, delete, restore. The page
  refuses a limit when all limits together would pass 15 GB.
- The 10 GB bar seen before 18 Dec 2026: the first server setup used a
  10 GB default limit for every account. 18 Dec made it 1 TB ("no quotas",
  no bar); 19 Dec replaced that with the limits above.

## Deleting: 14 days to change your mind

- Nothing is ever deleted because nobody used it. A document stays as long
  as someone keeps it.
- A document is deleted when its owner empties it from the trash or uses
  **Delete for everyone**. An account is deleted in Administration >
  Overview. Either way it goes to the server's archive first.
- For **14 days** the admin can bring it back: a document in Administration
  > Database > Document information (paste its link, **Restore**), an
  account in Administration > Overview (**Restore**).
- After 14 days `jezodrive-purge-deleted.timer` (daily, 04:40) removes it
  from the server. The next night's backup removes it from MEGA too. Older
  versions in `changes/` and the nightly state archives on MEGA age out
  after 14 days as well. After about 15 days it is gone everywhere.

## Where everything lives

| What | Where | In the backup |
| --- | --- | --- |
| Documents (encrypted) | server `/var/lib/jezodrive/datastore` | mirror |
| Uploaded files (encrypted) | server `/var/lib/jezodrive/blob` | mirror |
| Deleted documents and accounts | server `/var/lib/jezodrive/data/archive` (14 days) | mirror (no older versions) |
| Logins (encrypted) | server `/var/lib/jezodrive/block` | state |
| Pins, admin settings, invitations | server `/var/lib/jezodrive/data` | state |
| Claude connector login | server `/var/lib/jezodrive-connector` | state |
| Readable copy of the owner's drive | server `/var/lib/jezodrive-connector/readable` | readable (newest only) |
| Server settings | server `/etc/jezodrive`, `/opt/jezodrive/config` | state (no secrets) |
| DuckDNS token, MEGA login, deploy key | server, root only | no: typed again on rebuild |
| Code | GitHub `main`, copied to `/opt/jezodrive` | GitHub |
| Windows and Android apps | GitHub Releases | GitHub |
| Open documents | each browser's cache (works offline for a while) | no |

CryptPad encrypts in the browser, so the server and `mirror/` on MEGA hold
only ciphertext. This is not an extra layer the backup adds: it is how
CryptPad stores every document, and removing it would mean rewriting
CryptPad itself. The one exception is the owner's **readable copy** (below),
which the owner's own browser decrypts and sends on purpose.

## What goes to MEGA

Nightly at 03:30 (`deploy/bin/jezodrive-backup`), two top folders:

- `JezoDrive files`: the owner's drive as normal files (rich text .html,
  slides and Markdown .md, sheets and documents in their Office format,
  uploads as they are, folders as in the drive). This is the folder to open.
  It can live in a second MEGA account of its own: run
  `sudo jezodrive-files-account` on the server and type that account's login
  there (no two-factor login). The backup then uploads it there and removes it
  from the first account; if the second account fails, the backup still
  succeeds and the copy tries again the next night.
- `jezodrive-backups`: the server backup, encrypted, with technical names.
  Only for restoring; its `READ ME.txt` says so in plain words.

Inside `jezodrive-backups`:

| Folder | Holds | Size |
| --- | --- | --- |
| `mirror/` | one copy of documents, uploaded files, deleted documents | about all your data |
| `changes/<date>/` | older versions that night replaced in `mirror/` (documents, files) | that day's edits; 14 days kept |
| `state/` | small archive per night: logins, pins, settings, connector | a few MB; 14 days kept |

### The readable copy

`mirror/` can rebuild the whole server (accounts, links, history), but nobody
can read it without the accounts' keys. `JezoDrive files` is the opposite: every
file opens on MEGA (web or app), but it cannot be put back into JezoDrive.
Both are kept: one is for restoring, the other for reading.

- Made by the owner's browser, where the keys are, while the drive is open
  on a computer (first check two minutes after it loads, then every 20
  minutes, in the background; never on phones): again when the last copy is
  an hour old, or a day old once a copy is over 100 MB. Or with Settings >
  Advanced > Readable copy > Make a copy now. It is a snapshot: what changes
  later (a new document, a deleted one) shows up with the next copy.
- The browser signs it with the owner's account key; the connector
  (`connector/lib/readable.js`) accepts it only with a signature from a key
  in the site's admin list, and unpacks it to
  `/var/lib/jezodrive-connector/readable`. About a minute after a copy is
  saved, `jezodrive-files.path` runs `jezodrive-backup --files-only`, which
  uploads it to `JezoDrive files` on MEGA (the nightly backup does it too);
  files that disappeared from the drive disappear there too.
- Only the owner's drive (My files and shared folders in it), not other
  accounts. Limit 1 GB per copy.
- Space: encryption is not what makes the data large. The server keeps every
  change of every document; the readable copy has only the current version,
  so documents take far less space there. Uploaded files (PDF, images) are
  stored twice on MEGA (encrypted in `mirror/`, readable in `JezoDrive files`).

A deleted document comes back from the server's archive (above). A whole
night comes back with `sudo jezodrive-restore` (`--list` first to see the
nights).

Every backup ends with a **test restore** (`jezodrive-restore --test`): it
downloads one random document, one uploaded file and the newest state
archive into a temporary folder and compares them with the server (a
document must match byte for byte; documents only grow). Nothing on the
server or MEGA changes. The result shows in Administration > Overview and
in every deploy log ("restore test"). First live run, 19 Dec 2026: ok.

Before December 2026 the backup was a full archive every night, 14 kept.
At 20 GB (free MEGA) that would have stopped working at about 1.4 GB of
data. Those old archives age out by themselves.

## Space: what happens near 15 GB

Disk: the small Oracle server has a 45 GB disk. System, app and office
editors take about 8 GB. On 18 Dec 2026: 1.3 MB of data, 37 GB free.
Every deploy log shows the current numbers ("data size", "disk").

| Your data | Server disk | MEGA (20 GB free) | What to do |
| --- | --- | --- | --- |
| up to 10 GB | fine (about 40%) | about 11-12 GB used | nothing |
| 15 GB (all limits full) | fine (about 55%) | about 16-18 GB: warning at 16 GB | see below |
| more | not possible: the limits stop uploads at 15 GB | | |

Warnings come by themselves: the site check (every 15 minutes) reads
`/jd-status.json` and opens a GitHub issue "JezoDrive needs attention"
(GitHub emails you) when:

- the disk is 85% full or more,
- MEGA is 80% full or more (16 GB),
- the last good backup is older than 2 days,
- the nightly test restore failed,
- removing documents deleted over 14 days ago failed.

The issue closes itself when all is fine again.

### When space runs low

1. See what is big: `sudo du -sh /var/lib/jezodrive/*`.
2. Lower limits in Administration > Overview, or ask people to empty
   their trash. Deleted documents leave the server after 14 days by
   themselves.
3. MEGA full: a second free MEGA account for the backups
   (`sudo bash /opt/jezodrive/deploy/install.sh --reconfigure-backup`),
   or MEGA's paid plan. Ask Claude before choosing.
4. Disk full: the A1 server (Always Free) has up to 200 GB. Its creation
   job keeps retrying on GitHub; moving there is in `deploy/README.md`.

## Upload limits

One file up to 100 MB (`maxUploadSize` in `deploy/config/config.js`;
nginx allows 150 MB per request).

## First visit: compression

Measured on the live site with an empty browser cache (18 Dec 2026):

| Page | Before | After |
| --- | --- | --- |
| `/` (home) | 65 requests, 751 KB | 63 requests, 599 KB (-20%) |
| `/login/` | | 101 requests, 844 KB |
| `/drive/` (not logged in) | | 109 requests, 780 KB |

Unpacked, the home page is about 1.8 MB: compression saves about 60%.

- HTML, JS, CSS, JSON and SVG are gzip-compressed by nginx (about 59% less).
- `.less` files were sent uncompressed: now gzipped too.
- The loading screen downloaded two fonts the app never shows (IBM Plex
  Mono and Open Sans, 97 KB): removed. Only our own three font files load.
- Every file is `Cache-Control: no-cache`: the second visit asks again but
  gets "not modified" (no download) for unchanged files.
