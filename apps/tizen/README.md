# JezoDrive for Samsung TVs

A view-only app for the remote control: arrows, OK and Back. Nothing can be changed from the TV.

- `app/` is the small app on the TV. It only opens `/tv/` of the site, and says so when there is no connection.
- Everything else is on the site in `www/tv/`. A change there is on the TV after the next deploy, without installing again.

| Folder | What it does |
|---|---|
| `www/tv/` | The list: starred, recent, folders, older documents |
| `www/tv/view/` | Opens one document with the site's own reader. `remote.js` hides the bars and turns keys into scrolling, zoom and pages |
| `www/tv/login/` | Sign-in for the remote control |

Install: put the TV in developer mode, pack `app/` as a `.wgt`, sign it with your own certificate and install it with the Tizen tools. Never commit certificates or addresses of a TV.

Good to know:

- Raise `?ver=` of `remote.js` and the css files with every change, the TV keeps them for a year.
- Test on a real TV and look at the screenshots. See "TV pages" in `docs/LESSONS.md`.
