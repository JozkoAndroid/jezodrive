# JezoDrive: notes for Claude

Start of every session:
1. Read `docs/LESSONS.md` (errors, causes, fixes) and `PLAN.md`.
2. Add every new error to `docs/LESSONS.md` the day it happens.

Facts:
- Fork of CryptPad 2026.10.2 (AGPL-3.0). Push to `main` deploys to
  https://jezodrive.duckdns.org (Deploy workflow, about 2 minutes).
- Our files: `customize/` (overrides `customize.dist/`), `connector/`,
  `deploy/`, `apps/`, `docs/`. Changes inside upstream files carry a
  `JezoDrive` comment: `git grep -n JezoDrive -- www customize.dist lib`.
- Strings: `customize/translations/messages(.de|.sk).js`. English, German and
  Slovak only.
- Styles: `customize/src/less2/include/studio.less` (tokens `@jd_*`).
- Lint: `node_modules/.bin/eslint <files>` (`--no-ignore` for customize/).
- `src/worker` edits: run `npm run api` and commit
  `www/common/worker.bundle.min.js` (deploy does not build it).
- Test locally with Playwright against a local server (port 8080 main, 8081
  sandbox) before pushing; check phone and desktop, light and dark.
- Never put secrets in chat, the repo or Actions logs. No model names in
  commits or code.
