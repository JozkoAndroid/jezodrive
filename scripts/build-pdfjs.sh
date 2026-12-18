#!/usr/bin/env bash
# JezoDrive: build the pdf.js viewer used by the PDF editor into www/lib/pdfjs/modern.
# Usage: scripts/build-pdfjs.sh [version]   (needs git, node, npm)
# The legacy folder stays on the upstream CryptPad copy (thumbnails, old browsers).
set -euo pipefail

VERSION="${1:-6.5.438}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$REPO/www/lib/pdfjs/modern"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git clone -q --depth 1 --branch "v$VERSION" https://github.com/mozilla/pdf.js "$WORK/src"
cd "$WORK/src"
PUPPETEER_SKIP_DOWNLOAD=1 npm ci --no-audit --no-fund --ignore-scripts
npx gulp generic

B="$WORK/src/build/generic"
# Drop source maps, the debugger, the sample file and all but the app's languages.
find "$B" -name '*.map' -delete
rm -f "$B/web/debugger.mjs" "$B/web/debugger.css" "$B/web/compressed.tracemonkey-pldi-09.pdf"
KEEP='en-US de sk'
for d in "$B"/web/locale/*/; do
    l="$(basename "$d")"
    case " $KEEP " in *" $l "*) ;; *) rm -rf "$d" ;; esac
done
node -e '
const fs = require("fs"), f = process.argv[1], keep = process.argv[2].split(" ");
const all = JSON.parse(fs.readFileSync(f, "utf8")), out = {};
for (const k of keep) { if (all[k]) { out[k] = all[k]; } }
fs.writeFileSync(f, JSON.stringify(out));
' "$B/web/locale/locale.json" "$KEEP"

# Load JezoDrive's settings before the viewer starts.
sed -i 's#<script src="viewer.mjs" type="module"></script>#<script src="jd-viewer.js"></script>\n  &#' "$B/web/viewer.html"
grep -q 'jd-viewer.js' "$B/web/viewer.html"

cp "$OUT/web/jd-viewer.js" "$OUT/web/jd-viewer.css" "$WORK/"
rm -rf "$OUT"
cp -r "$B" "$OUT"
cp "$WORK/jd-viewer.js" "$WORK/jd-viewer.css" "$OUT/web/"
echo "pdf.js $VERSION is in $OUT"
