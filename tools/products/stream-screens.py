#!/usr/bin/env python3
"""Base art for the Lab Stream Pack: scene screens with titles (1920x1080) and neon webcam frames
(transparent PNG). The Lab effects are applied afterwards by stream-fx.js.
  python3 tools/products/stream-screens.py <hero-night.png> <outdir>"""
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
F = lambda s, b=True: ImageFont.truetype(os.path.join(ROOT, "fonts", "Orbitron-Bold.ttf" if b else "Orbitron-Regular.ttf"), s)
hero, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(out, "base"), exist_ok=True); os.makedirs(os.path.join(out, "webcam-frames"), exist_ok=True)
bg = Image.open(hero).convert("RGB").resize((1920, 1200), Image.LANCZOS).crop((0, 60, 1920, 1140))
SCREENS = [("starting-soon", "STARTING SOON", "grab a drink, we go live in a minute"), ("be-right-back", "BE RIGHT BACK", "don't go anywhere"),
           ("stream-ending", "THANKS FOR WATCHING", "see you next stream"), ("just-chatting", "JUST CHATTING", "say hi in the chat")]
for slug, title, sub in SCREENS:
    im = bg.copy(); ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    d.rectangle([0, 0, 1920, 1080], fill=(0, 0, 0, 90))
    f1, f2 = F(108), F(34, False)
    w1 = d.textlength(title, font=f1); w2 = d.textlength(sub.upper(), font=f2)
    glow = Image.new("RGBA", im.size, (0, 0, 0, 0)); gd = ImageDraw.Draw(glow)
    gd.text(((1920 - w1) / 2, 360), title, font=f1, fill=(255, 80, 220, 255))
    glow = glow.filter(ImageFilter.GaussianBlur(18))
    d.text(((1920 - w1) / 2, 360), title, font=f1, fill=(255, 255, 255, 255))
    d.line([(1920 / 2 - 260, 520), (1920 / 2 + 260, 520)], fill=(255, 255, 255, 200), width=2)
    d.text(((1920 - w2) / 2, 548), sub.upper(), font=f2, fill=(150, 220, 255, 255))
    im = Image.alpha_composite(Image.alpha_composite(im.convert("RGBA"), glow), glow)
    im = Image.alpha_composite(im, ov).convert("RGB"); im.save(os.path.join(out, "base", slug + ".png"))
# webcam frames: 16:9 cutout 640x360 inside a 720x440 canvas, neon stroke + glow, centre transparent
FRAMES = [("neon-pink", (255, 47, 214)), ("arcade-cyan", (43, 231, 255)), ("acid-lime", (182, 255, 46)), ("sunset-amber", (255, 159, 28)), ("pure-white", (255, 255, 255))]
for slug, c in FRAMES:
    W, H, P = 720, 440, 40
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); g = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(g).rounded_rectangle([P, P, W - P, H - P], radius=18, outline=c + (255,), width=10)
    g = g.filter(ImageFilter.GaussianBlur(12))
    im = Image.alpha_composite(im, g); im = Image.alpha_composite(im, g)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([P, P, W - P, H - P], radius=18, outline=c + (255,), width=5)
    d.rounded_rectangle([P + 2, P + 2, W - P - 2, H - P - 2], radius=16, outline=(255, 255, 255, 230), width=1)
    # corner ticks (console style)
    for x, y, sx, sy in [(P - 14, P - 14, 1, 1), (W - P + 14, P - 14, -1, 1), (P - 14, H - P + 14, 1, -1), (W - P + 14, H - P + 14, -1, -1)]:
        d.line([(x, y), (x + 34 * sx, y)], fill=c + (255,), width=3); d.line([(x, y), (x, y + 34 * sy)], fill=c + (255,), width=3)
    # clear the camera hole fully
    hole = Image.new("L", (W, H), 0); ImageDraw.Draw(hole).rounded_rectangle([P + 6, P + 6, W - P - 6, H - P - 6], radius=12, fill=255)
    a = im.getchannel("A"); a.paste(0, mask=hole); im.putalpha(a)
    im.save(os.path.join(out, "webcam-frames", "webcam-frame_" + slug + ".png"), optimize=True)
print("ok")
