#!/usr/bin/env bash
# Blocks push to main when CI gates would fail (.cursor/rules).
set -euo pipefail
cd "$(dirname "$0")/.."
branch="${1:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")}"
if [[ "$branch" == "main" ]]; then
  echo "pre-push: running full gates on main …"
  npm run typecheck
  npm run typecheck:app
  npm run typecheck:tests
  npm test
  npm run build
  npm run check:tracked-data
  echo "pre-push: all gates green"
else
  npm run typecheck
  npm run typecheck:app
  npm run typecheck:tests
  npm test
  npm run build
fi