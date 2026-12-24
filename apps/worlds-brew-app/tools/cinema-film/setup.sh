#!/bin/bash
# setup.sh <Pixel Scape.app> <work folder> [scene file, e.g. scene-tall.js]: a copy of the app that renders one film in Cinema, hidden, a picture per frame (job.js).
# Then: WB_SELFTEST_DIR=<work folder> "<work folder>/Pixel Scape.app/Contents/MacOS/Pixel Scape"   (needs job.json there; start again to carry on)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; app="$1"; work="$2"; mkdir -p "$work"
[ -d "$work/Pixel Scape.app" ] || { cp -R "$app" "$work/Pixel Scape.app"; cd "$work/Pixel Scape.app/Contents/Resources"
  npx --yes @electron/asar extract app.asar app; mv app.asar app.asar.old; }
cp "$here/job.js" "$work/Pixel Scape.app/Contents/Resources/app/renderer/selftest.js"; cp "$here/${3:-scene.js}" "$work/scene.js"
sed -i.bak 's/stopped after 10 minutes"), 600000/stopped after 10 hours"), 36000000/' "$work/Pixel Scape.app/Contents/Resources/app/main.js"
grep -c 36000000 "$work/Pixel Scape.app/Contents/Resources/app/main.js"
