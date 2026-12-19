# Open questions for the owner

Written down during the long session of 2026-12-18/19 instead of stopping.
Each has the default I went with; change it by answering.

1. **Outside monitor.** GitHub's schedule sometimes skips runs for an hour or
   more, so the site check can be late. A free outside monitor (UptimeRobot
   or Better Stack, 5-minute checks, email on down) needs your sign-up, about
   2 minutes. Default: GitHub check only.

2. **App signing keys.** Done (2026-12-19): keys made, release 1.0.0 is out.
   Only delete the temporary `SECRETS_TOKEN` secret and its GitHub token if
   you have not yet.
3. **"Based on CryptPad" credit.** Kept in the About page and footer
   (AGPL: the source link must stay). Default: keep.
4. **MEGA space.** Backups now fit up to about 15 GB of data on free MEGA.
   Beyond that: a second free account or a paid plan (docs/STORAGE.md).
   Default: wait for the automatic warning.
5. **Deleted documents are kept forever** (CryptPad's clean-up is off, so
   nobody loses data by not logging in for 90 days). Default: keep; a
   one-line command removes old ones (docs/STORAGE.md).

6. **Your home page screenshot did not reach me** (only the text of the
   message arrived). I fixed what matched your words and what I could
   reproduce: the faint logo (it followed the computer's dark mode, not the
   theme chosen in JezoDrive), the lopsided two-column layout with an empty
   left side, the footer, and the QA check now fails on anything over a
   button by more than 1 px at any screen width. Default: done; send the
   screenshot again if something still looks wrong.
7. **Name of Markdown slides.** EN "Markdown slides", DE "Markdown-Folien",
   SK "Markdown snímky"; PowerPoint stays "Presentation / Präsentation /
   Prezentácia". Default: these.
8. **Contact page.** CryptPad's page sent people to CryptPad's own chat, forum
   and email. Now: "ask the person who invited you", plus a bug report link to
   this project's GitHub issues (public). Default: this.
