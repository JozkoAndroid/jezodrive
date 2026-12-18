# Storage, users and backups

## Users: invite only

Nobody can sign up on their own. The deploy closes registration once the
admin account exists (`deploy/deploy-steps.sh`, step "Registration").

To invite someone:

1. Log in as admin, open the user menu, then **Administration**.
2. **User directory**, then **Invitation links**: type a name (only for you), then
   **Create invitation link**.
3. Copy the link and send it yourself (chat, mail). One link makes one
   account. JezoDrive sends no email.

Reopening sign-up is possible: Administration, User directory, untick
**Close registration**. The deploy never changes it back.

No quotas: every account may use as much space as the server has (the
limit is set to 1 TB, more than the disk). The drive shows "X used" only.

## Where everything lives

| What | Where | In the backup |
| --- | --- | --- |
| Documents (encrypted) | server `/var/lib/jezodrive/datastore` | mirror |
| Uploaded files (encrypted) | server `/var/lib/jezodrive/blob` | mirror |
| Deleted documents | server `/var/lib/jezodrive/data/archive` (kept, never purged) | mirror |
| Logins (encrypted) | server `/var/lib/jezodrive/block` | state |
| Pins, admin settings, invitations | server `/var/lib/jezodrive/data` | state |
| Claude connector login | server `/var/lib/jezodrive-connector` | state |
| Server settings | server `/etc/jezodrive`, `/opt/jezodrive/config` | state (no secrets) |
| DuckDNS token, MEGA login, deploy key | server, root only | no: typed again on rebuild |
| Code | GitHub `main`, copied to `/opt/jezodrive` | GitHub |
| Windows and Android apps | GitHub Releases | GitHub |
| Open documents | each browser's cache (works offline for a while) | no |

The server never sees plain text: CryptPad encrypts in the browser.
MEGA therefore also holds only ciphertext.

## What goes to MEGA

Nightly at 03:30 (`deploy/bin/jezodrive-backup`), folder `jezodrive-backups`:

| Folder | Holds | Size |
| --- | --- | --- |
| `mirror/` | one copy of documents, uploaded files, deleted documents | about all your data |
| `changes/<date>/` | what that night replaced or deleted in `mirror/` | that day's edits; 14 days kept |
| `state/` | small archive per night: logins, pins, settings, connector | a few MB; 14 days kept |

So a document deleted by mistake can come back for 14 days. Restore:
`sudo jezodrive-restore` (`--list` first to see the nights).

Before December 2026 the backup was a full archive every night, 14 kept.
At 20 GB (free MEGA) that would have stopped working at about 1.4 GB of
data. Those old archives age out by themselves.

## Space: what happens near 10 GB

Disk: the small Oracle server has a 45 GB disk. System, app and office
editors take about 8 GB. On 18 Dec 2026: 1.3 MB of data, 37 GB free.
Every deploy log shows the current numbers ("data size", "disk").

| Your data | Server disk | MEGA (20 GB free) | What to do |
| --- | --- | --- | --- |
| up to 10 GB | fine (about 40%) | about 11-12 GB used | nothing |
| about 15 GB | fine | about 17 GB: warning | see below |
| about 30 GB | about 85%: warning | full: backups fail | see below |

Warnings come by themselves: the site check (every 15 minutes) reads
`/jd-status.json` and opens a GitHub issue "JezoDrive needs attention"
(GitHub emails you) when:

- the disk is 85% full or more,
- MEGA is 85% full or more,
- the last good backup is older than 2 days.

The issue closes itself when all is fine again.

### When space runs low

1. See what is big: `sudo du -sh /var/lib/jezodrive/*`.
2. Deleted documents are kept forever (`data/archive`). If that folder is
   large and you do not need old deleted documents:
   `cd /opt/jezodrive && sudo -u cryptpad node scripts/evict-archived.js`.
   It removes documents deleted more than 90 days ago.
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
