#!/usr/bin/env bash
# Contact sheets for every pack. Usage: tools/products/sheets.sh <work dir made by build-all.sh>
set -euo pipefail
W="$1"; S="$W/sheets"; T="$(dirname "$0")"; mkdir -p "$S"
lab(){ b=$(basename "$1"); b=${b%.*}; b=${b#*_}; echo "$b" | sed 's/-/ /g; s/\b\(.\)/\u\1/g; s/Vhs/VHS/; s/Tv$/TV/; s/Y2k/Y2K/'; }
mk(){ g=$1; title=$2; sub=$3; cols=$4; tw=$5; shift 5; args=(); for f in "$@"; do args+=("$f|$(lab "$f")"); done; python3 "$T/sheet.py" "$title" "$sub" "$S/$g.jpg" "$cols" "$tw" "${args[@]}" >/dev/null; }
mk tex-halftone "Lab Texture Kit Vol. 1" "40 halftone textures · 2048 px · ink on transparent · Dithers Lab screens" 8 300 "$W"/kitprev/tiles/halftone/*.jpg
mk tex-crt "Lab Texture Kit Vol. 1" "8 CRT overlays · 1920x1080 · Scanline Lab · Overlay or Soft Light blend" 4 420 "$W"/kitprev/tiles/crt/*.jpg
mk tex-grain "Lab Texture Kit Vol. 1" "6 seamless grain tiles · 1024 px · mono + colour" 3 420 "$W"/kitprev/tiles/grain/*.jpg
mk tex-paper "Lab Texture Kit Vol. 1" "14 seamless paper tiles · 2048 px · newsprint, kraft, riso, watercolour, blueprint" 5 340 "$W"/kitprev/tiles/paper/*.jpg
mk tex-dither "Lab Texture Kit Vol. 1" "8 dither pattern tiles · 1024 px · Bayer, blue noise, line, dot · threshold maps" 4 420 "$W"/kitprev/tiles/dither/*.jpg
mk tex-leaks "Lab Texture Kit Vol. 1" "12 light leaks · 1920x1080 · Screen blend" 4 420 "$W"/kitprev/tiles/leak/*.jpg
mk tex-dust "Lab Texture Kit Vol. 1" "8 dust + scratch overlays · 1920x1080 · transparent PNG" 4 420 "$W"/kitprev/tiles/dust/*.jpg
mk tex-luts "Lab Texture Kit Vol. 1" "44 .cube LUTs · 33 point · Premiere, Resolve, Photoshop, Affinity, CapCut, OBS" 6 300 "$W"/kitprev/tiles/lut/*.jpg
mk 3d-kit "Lab Low-Poly 3D Kit Vol. 1" "30 original models · .glb + .obj · vertex colour · Blender, Unity, Godot, Unreal, three.js" 6 300 "$W"/3d/previews/*.png
mk stream-screens "Lab Stream Pack" "12 stream screens · 1920x1080 · CRT, dither and glow styles" 3 420 "$W"/stream/screens/*.png
for p in "dithers-lab:Dithers Lab - Print Shop:24 looks for Dithers Lab 3.0 · riso, poster, press, engraving, pixel" \
         "glow:Glow - Night Lights:20 looks for Glow 4.0 · bloom, neon, shine, glitch, chromatic, haze" \
         "ascii-lab:ASCII Lab - Terminal Colours:20 looks for ASCII Lab 1.0 · terminal, gradient, photo, print, depth" \
         "chroma-lab:Chroma Lab - Metal Shop:20 looks for Chroma Lab 3.0 · metals, neon metal, photo chrome"; do
  id=${p%%:*}; rest=${p#*:}; t=${rest%%:*}; sub=${rest#*:}; args=()
  while IFS=$'\t' read -r n c name; do args+=("$W/looks/$id/renders/$n.png|$name"); done < "$W/looks/$id/looks.txt"
  python3 "$T/sheet.py" "$t" "$sub" "$S/looks-$id.jpg" 4 400 "${args[@]}" >/dev/null
done
echo "sheets in $S"
