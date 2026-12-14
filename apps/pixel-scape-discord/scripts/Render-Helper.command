#!/bin/bash
# Double-click on the Mac to start the Pixel Scape Render helper. Keys live in ~/.pixel-scape-helper (chmod 600):
#   HELPER_KEY=...   DISCORD_APP_ID=...   (optional HELPER_URL=..., HELPER_NAME=...)
cd "$(dirname "$0")/.." || exit 1
set -a; [ -f "$HOME/.pixel-scape-helper" ] && . "$HOME/.pixel-scape-helper"; set +a
[ -d node_modules ] || npm ci --omit=dev --no-audit --no-fund
exec node scripts/render-helper.js
