# Upstream: CryptPad

JezoDrive is a fork of [CryptPad](https://github.com/cryptpad/cryptpad)
(AGPL-3.0-or-later). Current base: **CryptPad 2026.10.2**
(upstream commit `f48b74b81d5b43aa396c6a0d6bee008e0985fb2a`).

## How the code is organised

- Branch `upstream` holds exact copies of CryptPad releases, one commit per
  release ("CryptPad <tag> (upstream snapshot)"), without CryptPad's history.
  That keeps the repository small, and GitHub refuses pushes of shallow
  history anyway. Nothing else is ever committed to `upstream`.
- `main` merges `upstream`, so git knows which changes are ours.
- Our changes live, as far as possible, outside CryptPad's own files:
  `customize/` (theme and client settings), `deploy/`, `.github/workflows/deploy.yml`,
  `PLAN.md`, this file, and a few lines at the end of `.gitignore`.

## Updating to a new CryptPad release

Pick the newest stable tag (`YYYY.M.P`, no `rc`) from
<https://github.com/cryptpad/cryptpad/releases> and read its release notes.

```bash
TAG=2027.1.0                       # the new release
tmp=$(mktemp -d)
git clone --quiet --depth 1 --branch "$TAG" https://github.com/cryptpad/cryptpad.git "$tmp/src"
git fetch origin upstream:upstream
git worktree add "$tmp/wt" upstream
git -C "$tmp/wt" rm -rq .
git -C "$tmp/src" archive HEAD | tar -x -C "$tmp/wt"
git -C "$tmp/wt" add -f -A          # -f: upstream tracks a few files its .gitignore matches
# These two hashes must be equal (exact copy of the release):
git -C "$tmp/wt" write-tree
git -C "$tmp/src" rev-parse 'HEAD^{tree}'
git -C "$tmp/wt" commit -m "CryptPad $TAG (upstream snapshot)"
git worktree remove "$tmp/wt"
git push origin upstream
git switch main
git merge upstream -m "Merge CryptPad $TAG (upstream snapshot) into main"
```

Then regenerate the Studio color themes from the new CryptPad ones, and commit
the result:

```bash
node scripts/jezodrive-colortheme.js
```

Compare upstream's examples with our adapted copies and carry over
anything new:

| Upstream file | Our copy |
| --- | --- |
| `config/config.example.js` | `deploy/config/config.js` |
| `config/infra.example.js` | `deploy/config/infra.js.template` |
| `docs/example.nginx.conf` | `deploy/nginx/jezodrive.conf.template` |
| `docs/cryptpad.service` | `deploy/systemd/cryptpad.service` |
| `customize.dist/application_config.js` | `customize/application_config.js` |
| `customize.dist/loading.js` | `customize/loading.js` (logo) |
| `customize.dist/pre-loading.js` | `customize/pre-loading.js` (logo, tab icon) |
| `customize.dist/messages.js` | `customize/messages.js` (Slovak, name) |
| `customize.dist/four-oh-four.js` | `customize/four-oh-four.js` (404/500 page) |
| `customize.dist/src/less2/include/font.less` | `customize/src/less2/include/font.less` (fonts) |
| `customize.dist/src/less2/pages/page-404.less` | `customize/src/less2/pages/page-404.less` |
| `customize.dist/src/pre-loading.css` | `customize/src/pre-loading.css` (no web fonts) |
| `customize.dist/src/less2/include/loading.less` | `customize/src/less2/include/loading.less` (no Open Sans) |
| `customize.dist/fonts/open-sans.less` | `customize/fonts/open-sans.less` (Public Sans) |
| `customize.dist/pages/index.js` | `customize/pages/index.js` (home page, own design) |
| `customize.dist/src/less2/pages/page-index.less` | `customize/src/less2/pages/page-index.less` |
| `customize.dist/pages/contact.js` | `customize/pages/contact.js` (no CryptPad channels) |
| `customize.dist/src/less2/pages/page-contact.less` | `customize/src/less2/pages/page-contact.less` |
| `customize.dist/pages/install.js` | `customize/pages/install.js` (labels above the fields, like the other sign-in pages) |

`git diff <old-upstream-commit> upstream -- config/ docs/ customize.dist/application_config.js customize.dist/loading.js customize.dist/pre-loading.js customize.dist/messages.js customize.dist/four-oh-four.js customize.dist/src/less2/include/font.less customize.dist/src/less2/pages/page-404.less customize.dist/src/pre-loading.css customize.dist/src/less2/include/loading.less customize.dist/fonts/open-sans.less`
shows what changed. Push `main` to deploy.

Small edits inside CryptPad's own files (`www/`, `customize.dist/pages.js`,
`scripts/build.js`)
carry a `JezoDrive` comment; `git merge upstream` reports conflicts there.
`git grep -n JezoDrive -- www customize.dist scripts` lists them.

`www/lib/pdfjs/modern` is not CryptPad's copy: it is pdf.js 6.5.438 (the PDF
editor), built by `scripts/build-pdfjs.sh`, plus `web/jd-viewer.js`. Rebuild
it after an upstream merge that touches that folder. `legacy` stays upstream's.

After a merge, put our name back into the static page titles (the tab shows
them until the page script has run):

```bash
files=$(grep -rl "<title[^<]*CryptPad" www customize.dist --include=*.html)
sed -i -E 's#<title data-localization="main_title">CryptPad:[^<]*</title>#<title data-localization="main_title">JezoDrive</title>#; s#<title>CryptPad</title>#<title>JezoDrive</title>#' $files
```
