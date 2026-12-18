# Open questions for the owner

Written down during the long session of 2026-12-18/19 instead of stopping.
Each has the default I went with; change it by answering.

1. **Outside monitor.** GitHub's schedule sometimes skips runs for an hour or
   more, so the site check can be late. A free outside monitor (UptimeRobot
   or Better Stack, 5-minute checks, email on down) needs your sign-up, about
   2 minutes. Default: GitHub check only.

2. **App signing keys.** The apps need signing keys, made once by the
   "App keys" workflow. It needs a temporary GitHub token as the secret
   `SECRETS_TOKEN` (steps in `apps/README.md`), deleted afterwards. Then
   push a tag `app-v1.0.0` for the first release. Default: the Download
   buttons in Settings point at the release, which does not exist until then.
3. **"Based on CryptPad" credit.** Kept in the About page and footer
   (AGPL: the source link must stay). Default: keep.
4. **MEGA space.** Backups now fit up to about 15 GB of data on free MEGA.
   Beyond that: a second free account or a paid plan (docs/STORAGE.md).
   Default: wait for the automatic warning.
5. **Deleted documents are kept forever** (CryptPad's clean-up is off, so
   nobody loses data by not logging in for 90 days). Default: keep; a
   one-line command removes old ones (docs/STORAGE.md).
