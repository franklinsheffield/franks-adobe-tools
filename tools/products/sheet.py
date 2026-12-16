#!/usr/bin/env python3
"""Branded contact sheet: black, thin white strokes, Orbitron labels (Lab console style).
  python3 tools/products/sheet.py <title> <subtitle> <out.jpg> <cols> <tile_w> img1|label1 img2|label2 ..."""
import sys, os
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def font(sz):
    for f in ("fonts/Orbitron-Bold.ttf", "fonts/Orbitron-VariableFont_wght.ttf", "fonts/Orbitron.ttf"):
        p = os.path.join(ROOT, f)
        if os.path.exists(p): return ImageFont.truetype(p, sz)
    import glob
    g = glob.glob(os.path.join(ROOT, "fonts", "Orbitron*.ttf"))
    return ImageFont.truetype(g[0], sz) if g else ImageFont.load_default()
title, sub, out, cols, tw = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
sub = sub.replace("·", "/")  # Orbitron has no middle dot
items = [a.split("|", 1) for a in sys.argv[6:]]
ims = [Image.open(p).convert("RGB") for p, _ in items]
th = round(tw * ims[0].height / ims[0].width)
pad, lab, head = 18, 34, 120
rows = (len(ims) + cols - 1) // cols
W = pad + cols * (tw + pad); H = head + rows * (th + lab + pad) + 40
sheet = Image.new("RGB", (W, H), (0, 0, 0)); d = ImageDraw.Draw(sheet)
d.text((pad, 26), title.upper(), font=font(40), fill=(255, 255, 255))
d.text((pad + 2, 80), sub, font=font(18), fill=(150, 200, 255))
d.line([(pad, head - 12), (W - pad, head - 12)], fill=(255, 255, 255), width=1)
f = font(15)
for i, (im, (_, label)) in enumerate(zip(ims, items)):
    x = pad + (i % cols) * (tw + pad); y = head + (i // cols) * (th + lab + pad)
    sheet.paste(im.resize((tw, th), Image.LANCZOS), (x, y))
    d.rectangle([x - 1, y - 1, x + tw, y + th], outline=(255, 255, 255), width=1)
    d.text((x + 2, y + th + 9), label, font=f, fill=(230, 230, 230))
sheet.save(out, quality=88)
print("wrote", out, W, H)
