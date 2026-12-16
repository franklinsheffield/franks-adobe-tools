#!/usr/bin/env python3
"""Store cover (1280x720) and square thumbnail (600x600): 2x2 collage, title, tagline, count badge.
  python3 tools/products/cover.py <out-stem> <title> <tagline> <badge> <glow hex> img1 img2 img3 img4"""
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
F = lambda s, b=True: ImageFont.truetype(os.path.join(ROOT, "fonts", "Orbitron-Bold.ttf" if b else "Orbitron-Regular.ttf"), s)
stem, title, tag, badge, glow = sys.argv[1:6]; imgs = sys.argv[6:10]
gc = tuple(int(glow.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
def fit(im, w, h):
    r = max(w / im.width, h / im.height); im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2; return im.crop((x, y, x + w, y + h))
def make(W, H, path, tsize):
    can = Image.new("RGB", (W, H), (0, 0, 0)); g = 6; cw, ch = (W - g) // 2, (H - g) // 2
    for i, p in enumerate(imgs): can.paste(fit(Image.open(p).convert("RGB"), cw, ch), ((i % 2) * (cw + g), (i // 2) * (ch + g)))
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    bh = int(H * 0.42); y0 = (H - bh) // 2
    d.rectangle([0, y0, W, y0 + bh], fill=(0, 0, 0, 215))
    d.line([(0, y0), (W, y0)], fill=(255, 255, 255, 255), width=1); d.line([(0, y0 + bh), (W, y0 + bh)], fill=(255, 255, 255, 255), width=1)
    f1 = F(tsize); lines = title.split("\\n"); y = y0 + int(bh * 0.14)
    glowl = Image.new("RGBA", (W, H), (0, 0, 0, 0)); gd = ImageDraw.Draw(glowl)
    for ln in lines:
        w = d.textlength(ln, font=f1); gd.text(((W - w) / 2, y), ln, font=f1, fill=gc + (255,)); d.text(((W - w) / 2, y), ln, font=f1, fill=(255, 255, 255, 255)); y += int(tsize * 1.12)
    f2 = F(max(16, tsize // 3), False); w = d.textlength(tag, font=f2); d.text(((W - w) / 2, y + 8), tag, font=f2, fill=(160, 215, 255, 255))
    f3 = F(max(14, tsize // 4)); bw = d.textlength(badge, font=f3) + 28
    d.rounded_rectangle([W - bw - 24, 22, W - 24, 22 + tsize // 4 + 22], radius=8, fill=(0, 0, 0, 220), outline=gc + (255,), width=2)
    d.text((W - bw - 10, 32), badge, font=f3, fill=(255, 255, 255, 255))
    out = Image.alpha_composite(can.convert("RGBA"), glowl.filter(ImageFilter.GaussianBlur(14)))
    out = Image.alpha_composite(out, ov); out.convert("RGB").save(path, quality=92)
make(1280, 720, stem + "-cover.jpg", 64); make(600, 600, stem + "-thumb.jpg", 40)
print("wrote", stem)
