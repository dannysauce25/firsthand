#!/bin/sh
# Builds the Chrome Web Store upload: manifest.json at the zip's root,
# only the files the extension runs (no tests, store art or icon sources).
set -e
cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
out="dist/firsthand-$version.zip"
mkdir -p dist
rm -f "$out"
zip -qr -X "$out" manifest.json privacy.html src popup options report shared \
  icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png \
  -x '*.DS_Store'
echo "$out"
if grep -q 'FEEDBACK_URL = ""' src/store.js; then
  echo "Note: no feedback form yet, so the popup hides that link (FEEDBACK_URL in src/store.js)." >&2
fi
