#!/usr/bin/env bash
# Builds every Lab digital product pack, its previews, store covers and zips.
#   tools/products/build-all.sh <work dir> <release dir>
# Needs: node, python3 with numpy + Pillow + trimesh. Takes about 3 minutes.
# 3D models come from asset pack prototype 02 (made by make-3d-assets.py); pass its folder as PROTO2=...
set -euo pipefail
W="$1"; OUT="$2"; T="$(cd "$(dirname "$0")" && pwd)"; R="$(cd "$T/../.." && pwd)"; P="$R/products/packs"
PROTO2="${PROTO2:-/mnt/project-files/asset-packs/prototype-02}"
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
node "$T/texture-kit.js" "$W/texture-kit"; python3 "$T/recompress.py" "$W/texture-kit"
python3 "$T/kit-previews.py" "$W/texture-kit" "$W/hero.png" "$W/hero-day.png" "$W/kitprev"
echo "4/8 3D kit"
mkdir -p "$W/3d/glb" "$W/3d/previews"; cp "$PROTO2"/models/*.glb "$W/3d/glb/"; cp "$PROTO2"/previews/*.png "$W/3d/previews/"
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
A="$W/assembled"; rm -rf "${A:?}"; mkdir -p "$A"
K="$A/Lab-Texture-Kit-Vol1"; mkdir -p "$K"; cp -r "$W/texture-kit/"* "$K/"; cp "$P/texture-kit-README.txt" "$K/README.txt"; cp "$P/LICENSE.txt" "$K/"
mkdir -p "$K/previews"; cp "$W"/sheets/tex-*.jpg "$K/previews/"
D="$A/Lab-LowPoly-3D-Kit-Vol1"; mkdir -p "$D"; cp -r "$W/3d/glb" "$W/3d/obj" "$W/3d/previews" "$D/"; cp "$W/sheets/3d-kit.jpg" "$D/previews/contact-sheet.jpg"; cp "$P/3d-kit-README.txt" "$D/README.txt"; cp "$P/LICENSE.txt" "$D/"
for spec in "dithers-lab:Lab-Looks-Dithers-Print-Shop" "glow:Lab-Looks-Glow-Night-Lights" "ascii-lab:Lab-Looks-ASCII-Terminal-Colours" "chroma-lab:Lab-Looks-Chroma-Metal-Shop"; do
  id=${spec%%:*}; dir="$A/${spec#*:}"; mkdir -p "$dir"; cp "$W/looks/$id/"*.json "$dir/"; cp "$W/sheets/looks-$id.jpg" "$dir/preview.jpg"
  cp "$P/look-packs-README.txt" "$dir/README.txt"; cp "$P/LICENSE.txt" "$dir/"
done
B="$A/Lab-Looks-Bundle"; mkdir -p "$B/previews"; cp "$W"/looks/*/*.json "$B/"; cp "$W"/sheets/looks-*.jpg "$B/previews/"; cp "$P/look-packs-README.txt" "$B/README.txt"; cp "$P/LICENSE.txt" "$B/"
S="$A/Lab-Stream-Pack"; mkdir -p "$S/stream-screens" "$S/crt-overlays"
(cd "$S" && unzip -q "$R"/dist/lab-console-obs-*.zip)   # adds "Lab Console OBS/"
cp "$W/stream/screens/"*.png "$S/stream-screens/"; cp -r "$W/stream/webcam-frames" "$S/"; cp "$W/texture-kit/crt-overlays/"*.png "$S/crt-overlays/"
cp "$P/stream-pack-README.txt" "$S/README.txt"; cp "$P/LICENSE.txt" "$S/"
echo "8/8 zips"
mkdir -p "$OUT/zips" "$OUT/store-images"
for d in "$A"/*/; do n=$(basename "$d"); rm -f "$OUT/zips/$n.zip"; (cd "$A" && zip -qr -X "$OUT/zips/$n.zip" "$n"); done
cp "$W"/covers/*.jpg "$W"/sheets/*.jpg "$OUT/store-images/"
ls -la "$OUT/zips"
