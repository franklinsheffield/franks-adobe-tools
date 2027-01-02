#!/usr/bin/env bash
# Builds every Lab digital product pack, its previews, store covers and zips.
#   tools/products/build-all.sh <work dir> <release dir>
# Needs: node, python3 with numpy + Pillow + trimesh. Takes about 3 minutes.
# Look packs ship as one bundle (single-pack zips were dropped 2026-12-16).
set -euo pipefail
W="$1"; OUT="$2"; T="$(cd "$(dirname "$0")" && pwd)"; R="$(cd "$T/../.." && pwd)"; P="$R/products/packs"
mkdir -p "$W" "$OUT"
echo "1/8 preview photos (own ray-traced scene)"
python3 "$T/hero-scene.py" "$W/hero.png" 1600 1000; python3 "$T/hero-scene.py" "$W/hero-day.png" 1600 1000 day
python3 - "$W" <<'PY'
import sys; from PIL import Image
w = sys.argv[1]
for n, o in (("hero", "hero800"), ("hero-day", "heroday800")):
    open(f"{w}/{o}.rgba", "wb").write(Image.open(f"{w}/{n}.png").convert("RGBA").resize((800, 500), Image.LANCZOS).tobytes())
PY
echo "2/8 look packs"
node "$T/render-looks.js" "$T/looks/dithers-lab.js" "$W/heroday800.rgba" 800 500 "$W/looks/dithers-lab"
node "$T/render-looks.js" "$T/looks/chroma-lab.js" "$W/heroday800.rgba" 800 500 "$W/looks/chroma-lab"
node "$T/render-looks.js" "$T/looks/glow.js" "$W/hero800.rgba" 800 500 "$W/looks/glow"
node "$T/render-looks.js" "$T/looks/ascii-lab.js" "$W/hero800.rgba" 800 500 "$W/looks/ascii-lab"
echo "3/8 texture kit"
node "$T/texture-kit.js" "$W/texture-kit"; python3 "$T/texture-extras.py" "$W/texture-kit"; python3 "$T/recompress.py" "$W/texture-kit"
python3 "$T/kit-previews.py" "$W/texture-kit" "$W/hero.png" "$W/hero-day.png" "$W/kitprev"
echo "4/8 3D kit"
rm -rf "$W/3d"; python3 "$T/make-3d-assets.py" "$W/3d/src" >/dev/null; mkdir -p "$W/3d/glb" "$W/3d/previews"; cp "$W"/3d/src/models/*.glb "$W/3d/glb/"; cp "$W"/3d/src/previews/*.png "$W/3d/previews/"
python3 - "$W/3d" <<'PY'
import sys, glob, os, trimesh
d = sys.argv[1]
for p in sorted(glob.glob(d + "/glb/*.glb")):
    n = os.path.basename(p)[:-4]; os.makedirs(f"{d}/obj/{n}", exist_ok=True)
    trimesh.load(p, force="scene").to_geometry().export(f"{d}/obj/{n}/{n}.obj")
PY
echo "5/8 stream pack"
python3 "$T/stream-screens.py" "$W/hero.png" "$W/stream"
python3 - "$W/stream/base" <<'PY'
import sys, glob; from PIL import Image
for p in glob.glob(sys.argv[1] + "/*.png"): open(p[:-4] + ".rgba", "wb").write(Image.open(p).convert("RGBA").tobytes())
PY
node "$T/stream-fx.js" "$W/stream/base" "$W/stream/screens"; python3 "$T/recompress.py" "$W/stream/screens"
node "$R/tools/build-obs.js"
echo "6/8 sheets and covers"
"$T/sheets.sh" "$W"; "$T/covers.sh" "$W"
echo "7/8 assemble folders"
A="$W/assembled"; rm -rf "${A:?}"; mkdir -p "$A"; rm -f "$OUT"/zips/Lab-Looks-{Dithers-Print-Shop,Glow-Night-Lights,ASCII-Terminal-Colours,Chroma-Metal-Shop}.zip "$OUT"/store-images/{dithers-print-shop,glow-night-lights,ascii-terminal-colours,chroma-metal-shop}*.jpg
K="$A/Lab-Texture-Kit-Vol1"; mkdir -p "$K"; cp -r "$W/texture-kit/"* "$K/"; cp "$P/texture-kit-README.txt" "$K/README.txt"; cp "$P/LICENSE.txt" "$K/"
mkdir -p "$K/previews"; cp "$W"/sheets/tex-*.jpg "$K/previews/"
D="$A/Lab-LowPoly-3D-Kit-Vol1"; mkdir -p "$D"; cp -r "$W/3d/glb" "$W/3d/obj" "$W/3d/previews" "$D/"; cp "$W/sheets/3d-kit.jpg" "$D/previews/contact-sheet.jpg"; cp "$P/3d-kit-README.txt" "$D/README.txt"; cp "$P/LICENSE.txt" "$D/"
B="$A/Lab-Looks-Bundle"; mkdir -p "$B/previews"; cp "$W"/looks/*/*.json "$B/"; cp "$W"/sheets/looks-*.jpg "$B/previews/"; cp "$P/look-packs-README.txt" "$B/README.txt"; cp "$P/LICENSE.txt" "$B/"
S="$A/Lab-Stream-Pack"; mkdir -p "$S/stream-screens" "$S/crt-overlays"
(cd "$S" && unzip -q "$R"/dist/lab-console-obs-*.zip)   # adds "Lab Console OBS/"
cp "$W/stream/screens/"*.png "$S/stream-screens/"; cp -r "$W/stream/webcam-frames" "$S/"; cp "$W/texture-kit/crt-overlays/"*.png "$S/crt-overlays/"
cp "$P/stream-pack-README.txt" "$S/README.txt"; cp "$P/LICENSE.txt" "$S/"
node "$R/tools/build-store.js" --words "$A"   # no other company's product names in what is sold
echo "8/8 zips"
mkdir -p "$OUT/zips" "$OUT/store-images"
for d in "$A"/*/; do n=$(basename "$d"); rm -f "$OUT/zips/$n.zip"; (cd "$A" && zip -qr -X "$OUT/zips/$n.zip" "$n"); done
cp "$W"/covers/*.jpg "$W"/sheets/*.jpg "$OUT/store-images/"
ls -la "$OUT/zips"
