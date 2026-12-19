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
4. **15 GB for everyone together.** Kept as you asked. Why not more: MEGA's
   free 20 GB holds one copy of all data, plus 14 days of older versions of
   edited documents, plus 14 nightly state archives. With 15 GB of data that
   is about 16-18 GB; the site check warns at 80 % of MEGA (16 GB). If many
   people edit big documents every day, 12 GB would be the safe number.
   Default: 15 GB, warning at 16 GB on MEGA.
5. **Who gets how much.** Your account 5 GB (set once by the deploy), every
   new account 1 GB. So 10 more people fit before you need to lower a limit.
   Change both in Administration > Overview. Default: 5 GB and 1 GB.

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
9. **Deleting an account** in Administration > Overview also deletes the
   documents that account owns (shared documents it only opened stay with
   their owners). It can be restored for 14 days. Default: this.
   Your answer "revamp the admin settings": done 2026-12-19. Three pages
   (Overview, Messages to everyone, Advanced) instead of 14; the pages
   that repeated Overview are gone (see HANDOUT section 5).
10. **"10 GB bar".** The first server setup (16 Dec) gave every account a
   10 GB limit; 18 Dec removed limits; your screenshot was from before that.
   Now every account has its own limit and bar (5 GB for you). Default:
   done.
11. **Claude reading Office-editor documents.** Built and tested (Sheet,
   Document, Presentation read in about 8 seconds), but it runs the real
   editor on the server and needs about 700 MB of free memory. The 1 GB
   server has about 300 MB free, so it stays off there; Claude asks you to
   export and upload instead. It switches on by itself on a server with
   2 GB or more (the A1). Default: off on the small server.
12. **Claude stays signed in.** Sign-in pages and codes survive restarts;
   after Claude renews its key, the old key still works for 2 minutes so a
   lost answer cannot sign you out. Default: 2 minutes.
13. **Two watch chains.** "Keep server running" (every 15 minutes) and
   "Watch the site check" (hourly) restart each other, so the site check
   keeps going after the A1 job stops. Default: both on.
14. **Links in the Android app.** All JezoDrive links open in the app except
   /claude/ (Claude's sign-in must stay in the browser). Windows cannot do
   this with a normal installer. Default: this.
15. **Test traces on the live site.** The share-link test left one small
   document "Share link test (throwaway)" on the server (in nobody's drive,
   a few hundred bytes; it has no owner, so nobody can delete it), and the
   sign-in test registered one test client in the connector (removed
   automatically after 50 newer ones). Default: leave them, harmless.
16. **Readable copy on MEGA instead of the encrypted backup.** Built the
   readable copy (MEGA `jezodrive-backups/readable/`, see docs/STORAGE.md).
   Kept the encrypted backup next to it, against your idea of replacing it:
   (1) encryption cannot be switched off in CryptPad, it is how every
   document is stored; (2) it does not double the size, the server's data is
   large because it keeps every change, the readable copy has only the
   latest version; (3) the readable copy cannot be restored into JezoDrive,
   so without the encrypted backup a dead server would lose every account,
   link and share. No new MEGA account is needed. Default: keep both.
