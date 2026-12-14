#!/usr/bin/env bash
# Builds the files/ tree for the dl hub from the project's own outputs, ready to rsync to sn-main.
# Usage: OUT=/path/to/files bash stage-files.sh   (needs gh, zip)
set -euo pipefail
OUT=${OUT:?set OUT}
PF=${PF:-/mnt/project-files}
mkdir -p "$OUT/lab" "$OUT/apps" "$OUT/assets"
# Lab 3.0 release (private GitHub release)
R=repos/franklinsheffield/franks-adobe-tools
gh api "$R/releases/tags/lab-v3.0" --jq '.assets[] | "\(.id) \(.name)"' | while read -r id name; do
  gh api -H 'Accept: application/octet-stream' "$R/releases/assets/$id" > "$OUT/lab/$name"
done
cp "$PF/obs-lab-console/lab-console-obs-1.3.0.zip" "$OUT/lab/"
# Asset packs (own work, CC0-style, brand-free)
P1="$PF/asset-packs/prototype-01"; P2="$PF/asset-packs/prototype-02"
(cd "$P1/luts" && zip -qj -X "$OUT/assets/chroma-lab-luts-01.zip" *.cube "$P1/README.md")
(cd "$P1/crt-overlays" && zip -qj -X "$OUT/assets/scanline-lab-overlays-01.zip" *.png "$P1/README.md")
(zip -qj -X "$OUT/assets/dithers-lab-textures-01.zip" "$P1"/halftone-textures/*.png "$P1"/grain-tiles/*.png "$P1/README.md")
(cd "$P2" && zip -qr -X "$OUT/assets/lab-models-02.zip" models previews README.md)
# apps/Lab-Studio-Mac.zip and apps/Pixel-Scape-Mac.zip are built on Frank's Mac and copied there.
T=$(mktemp); (cd "$OUT" && find . -type f ! -name SHA256SUMS -exec sha256sum {} + | sort -k2 > "$T") && mv "$T" "$OUT/SHA256SUMS"
ls -la "$OUT"/*
