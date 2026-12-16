#!/usr/bin/env bash
# Store covers (1280x720) and thumbnails (600x600) for every product. Usage: covers.sh <work dir>
set -euo pipefail
W="$1"; T="$(dirname "$0")"; C="$W/covers"; L="$W/looks"; mkdir -p "$C"
c(){ python3 "$T/cover.py" "$C/$1" "$2" "$3" "$4" "$5" "${@:6}" >/dev/null; }
c texture-kit "LAB TEXTURE KIT\nVOL. 1" "halftones / CRT overlays / grain / LUTs" "70 FILES" "#ff9f1c" "$W/kitprev/tiles/halftone/dithers-lab_round_radial.jpg" "$W/kitprev/tiles/lut/chroma-lab_oil-slick.jpg" "$W/kitprev/tiles/crt/scanline-lab_green-phosphor.jpg" "$W/kitprev/tiles/lut/dithers-tone_riso-pink-blue.jpg"
c 3d-kit "LAB LOW-POLY\n3D KIT VOL. 1" "10 original models / glb + obj" "10 MODELS" "#5effc8" "$W"/3d/previews/lab-{floating-island,crystal-cluster,crt-tv,stone-arch}.png
c dithers-print-shop "DITHERS LAB\nPRINT SHOP" "riso / poster / press / engraving" "24 LOOKS" "#ff9f1c" "$L"/dithers-lab/renders/{04,05,12,16}.png
c glow-night-lights "GLOW\nNIGHT LIGHTS" "bloom / neon / shine / glitch" "20 LOOKS" "#ff2fd6" "$L"/glow/renders/{06,13,16,18}.png
c ascii-terminal-colours "ASCII LAB\nTERMINAL COLOURS" "terminal / gradient / photo / depth" "20 LOOKS" "#c8ff2e" "$L"/ascii-lab/renders/{10,12,08,17}.png
c chroma-metal-shop "CHROMA LAB\nMETAL SHOP" "metals / neon metal / photo chrome" "20 LOOKS" "#00e5ff" "$L"/chroma-lab/renders/{04,11,08,06}.png
c look-bundle "LAB LOOK PACKS\nBUNDLE" "Dithers / Glow / ASCII / Chroma" "84 LOOKS" "#bc71fe" "$L"/dithers-lab/renders/04.png "$L"/glow/renders/06.png "$L"/ascii-lab/renders/12.png "$L"/chroma-lab/renders/04.png
c stream-pack "LAB STREAM\nPACK" "live OBS effects / screens / frames" "OBS 30+" "#bc71fe" "$W"/stream/screens/{starting-soon_crt,be-right-back_glow,just-chatting_dither,stream-ending_crt}.png
echo "covers in $C"
