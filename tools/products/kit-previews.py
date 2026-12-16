#!/usr/bin/env python3
"""Preview tiles for the Texture Kit (halftones on paper, CRT overlays and LUTs applied to the owned
preview photo, grain swatches). Writes <out>/tiles/<group>/*.jpg for sheet.py.
  python3 tools/products/kit-previews.py <texture-kit dir> <hero-night.png> <hero-day.png> <out>"""
import sys, os, glob
import numpy as np
from PIL import Image
kit, night, day, out = sys.argv[1:5]
def mk(g): p = os.path.join(out, "tiles", g); os.makedirs(p, exist_ok=True); return p
TW, TH = 640, 400
N = np.asarray(Image.open(night).convert("RGB").resize((1920, 1200), Image.LANCZOS).crop((0, 60, 1920, 1140)), dtype=np.float32) / 255
Dy = np.asarray(Image.open(day).convert("RGB").resize((TW, TH), Image.LANCZOS), dtype=np.float32) / 255
# halftones: ink on cream paper, centre crop
p = mk("halftone")
for f in sorted(glob.glob(kit + "/halftone-textures/*.png")):
    a = np.asarray(Image.open(f).getchannel("A").crop((512, 704, 512 + 1024, 704 + 640)).resize((TW, TH), Image.LANCZOS), dtype=np.float32)[..., None] / 255
    im = np.array([0.96, 0.93, 0.86]) * (1 - a) + np.array([0.1, 0.1, 0.12]) * a
    Image.fromarray((im * 255).astype(np.uint8)).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# CRT overlays: overlay blend on the night photo
p = mk("crt")
def overlay(b, o): return np.where(b < 0.5, 2 * b * o, 1 - 2 * (1 - b) * (1 - o))
for f in sorted(glob.glob(kit + "/crt-overlays/*.png")):
    o = np.asarray(Image.open(f).convert("RGB"), dtype=np.float32) / 255
    im = overlay(N, o)[300:780, 560:1328]
    Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).resize((TW, TH), Image.LANCZOS).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# grain: 2x zoom crop on mid grey
p = mk("grain")
for f in sorted(glob.glob(kit + "/grain-tiles/*.png")):
    Image.open(f).convert("RGB").crop((0, 0, 320, 200)).resize((TW, TH), Image.NEAREST).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# paper: centre crop at 1:1
p = mk("paper")
for f in sorted(glob.glob(kit + "/paper-textures/*.png")):
    Image.open(f).convert("RGB").crop((704, 824, 704 + TW, 824 + TH)).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# dither patterns: 4x zoom so the cells read
p = mk("dither")
for f in sorted(glob.glob(kit + "/dither-patterns/*.png")):
    Image.open(f).convert("RGB").crop((0, 0, TW // 4, TH // 4)).resize((TW, TH), Image.NEAREST).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# light leaks: Screen blend on the night photo
p = mk("leak")
Nb = np.asarray(Image.fromarray((N * 255).astype(np.uint8)).resize((TW, TH), Image.LANCZOS), dtype=np.float32) / 255
for f in sorted(glob.glob(kit + "/light-leaks/*.png")):
    o = np.asarray(Image.open(f).convert("RGB").resize((TW, TH), Image.LANCZOS), dtype=np.float32) / 255
    Image.fromarray((np.clip(1 - (1 - Nb) * (1 - o), 0, 1) * 255).astype(np.uint8)).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# dust: normal blend on the night photo, cropped at 1:1 so specks show
p = mk("dust")
for f in sorted(glob.glob(kit + "/dust-scratches/*.png")):
    o = np.asarray(Image.open(f).crop((640, 340, 640 + TW, 340 + TH)), dtype=np.float32) / 255
    bg = N[340:340 + TH, 640:640 + TW] * 0.6
    im = bg * (1 - o[..., 3:4]) + o[..., :3] * o[..., 3:4]
    Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(os.path.join(p, os.path.basename(f)[:-4] + ".jpg"), quality=90)
# LUTs on the day photo (trilinear)
p = mk("lut")
for f in sorted(glob.glob(kit + "/luts/*.cube")):
    rows = [l.split() for l in open(f) if l[:1].isdigit() or l[:1] == "-" or (l[:1] == "0")]
    rows = [r for r in rows if len(r) == 3]
    n = round(len(rows) ** (1 / 3)); L = np.array(rows, dtype=np.float32).reshape(n, n, n, 3)  # [b][g][r]
    x = Dy * (n - 1); i0 = np.floor(x).astype(int).clip(0, n - 2); t = x - i0
    r0, g0, b0 = i0[..., 0], i0[..., 1], i0[..., 2]; tr, tg, tb = t[..., 0:1], t[..., 1:2], t[..., 2:3]
    c = 0
    for db in (0, 1):
        for dg in (0, 1):
            for dr in (0, 1):
                w = (tr if dr else 1 - tr) * (tg if dg else 1 - tg) * (tb if db else 1 - tb)
                c = c + w * L[b0 + db, g0 + dg, r0 + dr]
    Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(os.path.join(p, os.path.basename(f)[:-5] + ".jpg"), quality=90)
print("ok")
