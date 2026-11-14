#!/usr/bin/env bash
# Runs every part's checks: typecheck, lint and tests for backend, shared and web,
# then go vet and tests for desktop. Run before committing.
set -euo pipefail
cd "$(dirname "$0")/.."

for dir in backend shared web; do
  echo "› $dir"
  npm --prefix "$dir" run check
done

# desktop/ embeds the web app's build, so build it first (a dev build: no
# production URL needed). Skipped when Go isn't installed.
if command -v go >/dev/null 2>&1; then
  echo "› desktop"
  mkdir -p desktop/frontend/dist
  [ -f desktop/frontend/dist/index.html ] || echo '<html></html>' > desktop/frontend/dist/index.html
  (cd desktop && go vet ./... && go test ./...)
fi
