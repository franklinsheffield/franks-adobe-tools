#!/usr/bin/env bash
# Store covers (1280x720) and thumbnails (600x600) for every product. Usage: covers.sh <work dir>
set -euo pipefail
W="$1"; T="$(dirname "$0")"; C="$W/covers"; L="$W/looks"; mkdir -p "$C"
c(){ python3 "$T/cover.py" "$C/$1" "$2" "$3" "$4" "$5" "${@:6}" >/dev/null; }
c texture-kit "LAB TEXTURE KIT\nVOL. 1" "halftones / paper / leaks / dust / CRT / LUTs" "140 FILES" "#ff9f1c" "$W/kitprev/tiles/halftone/dithers-lab_round_radial.jpg" "$W/kitprev/tiles/lut/chroma-lab_oil-slick.jpg" "$W/kitprev/tiles/crt/scanline-lab_green-phosphor.jpg" "$W/kitprev/tiles/lut/dithers-tone_riso-pink-blue.jpg"
c 3d-kit "LAB LOW-POLY\n3D KIT VOL. 1" "30 original models / glb + obj" "30 MODELS" "#5effc8" "$W"/3d/previews/lab-{floating-island,crystal-cluster,crt-tv,stone-arch}.png
c look-bundle "LAB LOOK PACKS\nBUNDLE" "Dithers / Glow / ASCII / Chroma" "84 LOOKS" "#bc71fe" "$L"/dithers-lab/renders/04.png "$L"/glow/renders/06.png "$L"/ascii-lab/renders/12.png "$L"/chroma-lab/renders/04.png
c stream-pack "LAB STREAM\nPACK" "live OBS effects / screens / frames" "OBS 30+" "#bc71fe" "$W"/stream/screens/{starting-soon_crt,be-right-back_glow,just-chatting_dither,stream-ending_crt}.png
echo "covers in $C"
