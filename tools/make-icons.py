#!/usr/bin/env python3
"""Draws the suite icons: black tile, thin white stroke, white glyph with a
glow in the plugin's own neon (read from plugins/<tool>/styles.css --glow),
and plain glyphs for the panel tabs (neon on dark UI, grey on light UI).
Run: python3 tools/make-icons.py   (needs Pillow)"""
import math, os, re
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLOW = (143, 216, 255)  # fallback if a styles.css has no --glow

def partner(tool):
    """The second colour of a two-colour tool (Glass Rack), or None."""
    m = re.search(r"--glow2:\s*#([0-9a-fA-F]{6})", open(os.path.join(ROOT, "plugins", tool, "styles.css")).read())
    return tuple(int(m.group(1)[i:i + 2], 16) for i in (0, 2, 4)) if m else None

def neon(tool):
    css = open(os.path.join(ROOT, "plugins", tool, "styles.css")).read()
    m = re.search(r"--glow:\s*#([0-9a-fA-F]{6})", css)
    return tuple(int(m.group(1)[i:i + 2], 16) for i in (0, 2, 4)) if m else GLOW
SS = 8  # supersampling

def glyph_dithers(d, s, c):
    n = 6
    for j in range(n):
        for i in range(n):
            t = (i + j) / (2 * (n - 1))
            r = s * 0.06 * (1.15 - t)
            if r < s * 0.012: continue
            x, y = s * (0.2 + 0.6 * i / (n - 1)), s * (0.2 + 0.6 * j / (n - 1))
            d.ellipse([x - r, y - r, x + r, y + r], fill=c)

def glyph_chrome(d, s, c):
    # liquid drop with reflective bands
    w = s * 0.045
    pts = []
    for k in range(200):
        a = 2 * math.pi * k / 200
        r = s * 0.27
        x = s * 0.5 + r * math.sin(a) * (1 - 0.25 * max(0, -math.cos(a)) ** 3)
        y = s * 0.6 - r * math.cos(a) * (1.0 + 0.55 * max(0, math.cos(a)) ** 2)
        pts.append((x, y))
    d.line(pts + [pts[0]], fill=c, width=int(w), joint="curve")
    for k, yy in enumerate([0.52, 0.62, 0.72]):
        wave = [(s * (0.33 + 0.34 * i / 40), s * yy + s * 0.025 * math.sin(i / 40 * math.pi * 2 + k)) for i in range(41)]
        d.line(wave, fill=c, width=int(w * 0.8), joint="curve")

def glyph_depth(d, s, c):
    w = int(s * 0.04)
    for k in range(4):
        rx, ry = s * (0.34 - k * 0.075), s * (0.27 - k * 0.06)
        cx, cy = s * (0.5 + k * 0.02), s * (0.52 - k * 0.025)
        pts = [(cx + rx * math.cos(a) * (1 + 0.08 * math.sin(3 * a + k)), cy + ry * math.sin(a) * (1 + 0.08 * math.cos(2 * a))) for a in [2 * math.pi * i / 120 for i in range(121)]]
        d.line(pts, fill=c, width=w, joint="curve")

def glyph_glow(d, s, c):
    w = int(s * 0.05)
    r = s * 0.2
    d.ellipse([s / 2 - r, s / 2 - r, s / 2 + r, s / 2 + r], outline=c, width=w)
    for k in range(8):
        a = math.pi * k / 4
        r1, r2 = s * 0.29, s * (0.37 if k % 2 == 0 else 0.33)
        d.line([(s / 2 + r1 * math.cos(a), s / 2 + r1 * math.sin(a)), (s / 2 + r2 * math.cos(a), s / 2 + r2 * math.sin(a))], fill=c, width=w)

def glyph_decomp(d, s, c):
    b = s * 0.1
    rows = [(0.2, 0), (0.32, 0.06), (0.44, -0.04), (0.56, 0.09), (0.68, 0.02)]
    for j, (y, off) in enumerate(rows):
        for i in range(5):
            if (i * 7 + j * 3) % 5 == 0: continue
            x = s * (0.2 + off) + i * b * 1.15
            if x + b > s * 0.86: continue
            d.rectangle([x, s * y, x + b, s * y + b], fill=c)

def glyph_ascii(d, s, c):
    # a pixel-font "A" beside a blinking cursor bar: ASCII Lab
    A = [".#.", "#.#", "#.#", "###", "#.#"]
    b = s * 0.11
    for y, r in enumerate(A):
        for x, ch in enumerate(r):
            if ch == "#":
                d.rectangle([s * 0.16 + x * b, s * 0.22 + y * b, s * 0.16 + x * b + b * 0.86, s * 0.22 + y * b + b * 0.86], fill=c)
    d.rectangle([s * 0.6, s * 0.22 + 4 * b, s * 0.84, s * 0.22 + 4 * b + b * 0.86], fill=c)

def glyph_crt(d, s, c):
    w = int(s * 0.045)
    d.rounded_rectangle([s * 0.16, s * 0.2, s * 0.84, s * 0.72], radius=s * 0.1, outline=c, width=w)
    for k in range(4):
        y = s * (0.31 + k * 0.095)
        d.line([(s * 0.27, y), (s * 0.73, y)], fill=c, width=int(w * 0.7))
    d.line([(s * 0.38, s * 0.84), (s * 0.62, s * 0.84)], fill=c, width=w)
    d.line([(s * 0.5, s * 0.72), (s * 0.5, s * 0.84)], fill=c, width=w)

def glass_crt(d, s, c, bead):
    # same drawing as the "scanline" icon in tools/make-glass-assets.js: rounded open lines + one bead
    u, w = s / 24, max(1, int(s * 0.07))
    d.rounded_rectangle([3 * u, 4 * u, 21 * u, 17.5 * u], radius=4.5 * u, outline=c, width=w)
    def line(x0, x1, y):
        r = w / 2
        d.line([(x0 * u, y * u), (x1 * u, y * u)], fill=c, width=w)
        for x in (x0, x1): d.ellipse([x * u - r, y * u - r, x * u + r, y * u + r], fill=c)
    line(7.5, 16.5, 8.2); line(11.5, 16.5, 10.9); line(7.5, 16.5, 13.6); line(9, 15, 20.7)
    d.ellipse([7.6 * u - 1.5 * u, 10.9 * u - 1.5 * u, 7.6 * u + 1.5 * u, 10.9 * u + 1.5 * u], fill=bead)

def glyph_mock(d, s, c):
    # a stack of mockup cards, a tee on the front one
    w = int(s * 0.04)
    d.rounded_rectangle([s * 0.30, s * 0.18, s * 0.82, s * 0.70], radius=int(s * 0.05), outline=c, width=w)
    d.rounded_rectangle([s * 0.18, s * 0.30, s * 0.70, s * 0.82], radius=int(s * 0.05), outline=c, width=w, fill=(0, 0, 0, 255))
    cx, top = s * 0.44, s * 0.42
    tee = [(cx - s * 0.06, top), (cx - s * 0.17, top + s * 0.05), (cx - s * 0.21, top + s * 0.13), (cx - s * 0.13, top + s * 0.16),
           (cx - s * 0.11, top + s * 0.14), (cx - s * 0.11, top + s * 0.32), (cx + s * 0.11, top + s * 0.32), (cx + s * 0.11, top + s * 0.14),
           (cx + s * 0.13, top + s * 0.16), (cx + s * 0.21, top + s * 0.13), (cx + s * 0.17, top + s * 0.05), (cx + s * 0.06, top),
           (cx, top + s * 0.035)]
    d.polygon(tee, fill=c)

def glyph_paint(d, s, c):
    # a fat round brush laid diagonally, its tip finishing a filled paint swoosh
    top = [(s * (0.22 + 0.64 * t), s * (0.79 - 0.10 * math.sin(t * math.pi) - 0.04 * t)) for t in [i / 40 for i in range(41)]]
    bot = [(x, y + s * (0.012 + 0.075 * math.sin(i / 40 * math.pi) ** 0.7)) for i, (x, y) in enumerate(top)]
    d.polygon(top + bot[::-1], fill=c)
    d.line([(s * 0.86, s * 0.12), (s * 0.60, s * 0.38)], fill=c, width=int(s * 0.085))
    d.line([(s * 0.61, s * 0.37), (s * 0.50, s * 0.48)], fill=c, width=int(s * 0.13))
    ux, uy, nx, ny = -0.7071, 0.7071, 0.7071, 0.7071
    cx, cy, L = s * 0.52, s * 0.46, s * 0.30
    left, right = [], []
    for k in range(60):
        t = k / 59
        r = s * 0.078 * (math.sin(math.pi * min(1.0, 0.5 + t * 0.62)) ** 0.9 if t > 0.0 else 1)
        x, y = cx + ux * t * L, cy + uy * t * L
        left.append((x + nx * r, y - ny * r * -1)); right.append((x - nx * r, y + ny * r * -1))
    d.polygon(left + right[::-1], fill=c)

def glyph_font(d, s, c):
    # a capital A whose crossbar carries a Bezier handle (anchor square + handle dots)
    w = int(s * 0.055)
    top, l, r, b = (s * 0.5, s * 0.17), (s * 0.2, s * 0.8), (s * 0.8, s * 0.8), s * 0.8
    d.line([l, top, r], fill=c, width=w, joint="curve")
    y = s * 0.6
    d.line([(s * 0.33, y), (s * 0.67, y)], fill=c, width=w)
    a = s * 0.045
    d.rectangle([s * 0.5 - a, y - a, s * 0.5 + a, y + a], fill=(0, 0, 0, 255), outline=c, width=max(1, w // 2))
    d.line([(s * 0.36, y - s * 0.09), (s * 0.64, y + s * 0.09)], fill=c, width=max(1, w // 2))
    for (x, yy) in [(s * 0.36, y - s * 0.09), (s * 0.64, y + s * 0.09)]:
        rr = s * 0.035
        d.ellipse([x - rr, yy - rr, x + rr, yy + rr], fill=c)

def glyph_proof(d, s, c):
    # fingerprint whorl inside a console screen (Proof Lab)
    w = max(1, int(s * 0.04))
    d.rounded_rectangle([s * 0.14, s * 0.14, s * 0.86, s * 0.86], radius=s * 0.08, outline=c, width=w)
    cx, cy = s * 0.5, s * 0.54
    for k in range(4):
        r = s * (0.07 + 0.065 * k)
        gap = 40 + 25 * (k % 2)
        d.arc([cx - r, cy - r * 1.15, cx + r, cy + r * 1.15], start=90 + gap / 2 + 30 * k, end=450 - gap / 2 + 30 * k, fill=c, width=w)

def glyph_worlds(d, s, c):
    # a ringed sun over two peaks on a horizon line (Worlds Brew)
    w = int(s * 0.05)
    r = s * 0.12; cx, cy = s * 0.66, s * 0.3
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=c)
    d.arc([cx - r * 1.9, cy - r * 0.55, cx + r * 1.9, cy + r * 0.55], 200, 340, fill=c, width=max(1, w // 2))
    d.line([(s * 0.12, s * 0.74), (s * 0.36, s * 0.42), (s * 0.5, s * 0.58), (s * 0.62, s * 0.48), (s * 0.88, s * 0.74)], fill=c, width=w, joint="curve")
    d.line([(s * 0.1, s * 0.8), (s * 0.9, s * 0.8)], fill=c, width=max(1, w // 2))

TOOLS = {
    "dithers-brew": (glyph_dithers, "icon_D", "icon_N"),
    "chrometone": (glyph_chrome, "icon_C", "icon_CL"),
    "depthtone": (glyph_depth, "icon_C", "icon_CL"),
    "mobglow": (glyph_glow, "icon_C", "icon_CL"),
    "decompressor": (glyph_decomp, "icon_C", "icon_CL"),
    "crt-phaser": (glyph_crt, "icon_C", "icon_CL"),
    "batch-mock-brew": (glyph_mock, "icon_C", "icon_CL"),
    "paint-brew": (glyph_paint, "icon_C", "icon_CL"),
    "worlds-brew": (glyph_worlds, "icon_C", "icon_CL"),
    "ascii-lab": (glyph_ascii, "icon_C", "icon_CL"),
    "proof-lab": (glyph_proof, "icon_C", "icon_CL"),
}

def draw(glyph, size, color, tile, glow=GLOW):
    S = size * SS
    g = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    glyph(ImageDraw.Draw(g), S, color)
    if not tile:
        return g.resize((size, size), Image.LANCZOS)
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([0, 0, S - 1, S - 1], radius=S // 5, fill=(0, 0, 0, 255))
    halo = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gb = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    glyph(ImageDraw.Draw(gb), S, glow + (255,))
    halo = gb.filter(ImageFilter.GaussianBlur(S * 0.035))
    im = Image.alpha_composite(im, halo)
    im = Image.alpha_composite(im, halo)
    im = Image.alpha_composite(im, g)
    ImageDraw.Draw(im).rounded_rectangle([S * 0.02, S * 0.02, S * 0.98 - 1, S * 0.98 - 1], radius=S // 5, outline=(255, 255, 255, 220), width=max(SS, int(S * 0.018)))
    return im.resize((size, size), Image.LANCZOS)

GLASS = {"crt-phaser": glass_crt}   # tools with a --glow2: two-colour icons

def draw_glass(glyph, size, line, bead, sphere=None):
    S = size * SS
    g = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    if not sphere:
        glyph(ImageDraw.Draw(g), S, line + (255,), bead + (255,))
        return g.resize((size, size), Image.LANCZOS)
    # plugin list icon: the glyph inside the hollow sphere, lead colour on top, partner below
    lead, second = sphere
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ramp = Image.new("RGBA", (S, S))
    rd = ImageDraw.Draw(ramp)
    for y in range(S):
        t = y / (S - 1)
        rd.line([(0, y), (S, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(lead, second)) + (255,))
    box = [S * 0.03, S * 0.03, S * 0.97, S * 0.97]
    ImageDraw.Draw(im).ellipse(box, fill=(6, 7, 12, 255))
    rim = Image.new("L", (S, S), 0); ImageDraw.Draw(rim).ellipse(box, outline=255, width=int(S * 0.05))
    disc = Image.new("L", (S, S), 0); ImageDraw.Draw(disc).ellipse(box, fill=255)
    soft = Image.composite(rim.filter(ImageFilter.GaussianBlur(S * 0.07)), Image.new("L", (S, S), 0), disc)
    for m in (soft, soft, rim): im.paste(ramp, (0, 0), m)
    q = int(S * 0.6)
    s = Image.new("RGBA", (q, q), (0, 0, 0, 0)); glyph(ImageDraw.Draw(s), q, line + (255,), bead + (255,))
    im.alpha_composite(s, ((S - q) // 2, (S - q) // 2))
    return im.resize((size, size), Image.LANCZOS)

import sys
ONLY = sys.argv[1:]  # optional: tool names to redraw
for tool, (glyph, dark, light) in TOOLS.items():
    if ONLY and tool not in ONLY: continue
    out = os.path.join(ROOT, "plugins", tool, "icons")
    n, two = neon(tool), partner(tool)
    if two and tool in GLASS:
        for size, suf in [(23, ""), (46, "@2x")]:
            draw_glass(GLASS[tool], size, n, two).save(os.path.join(out, dark + suf + ".png"))
            draw_glass(GLASS[tool], size, (50, 50, 50), (50, 50, 50)).save(os.path.join(out, light + suf + ".png"))
        for size, suf in [(48, ""), (96, "@2x")]:
            draw_glass(GLASS[tool], size, (255, 255, 255), n, (n, two)).save(os.path.join(out, "plugin" + suf + ".png"))
        print("icons:", tool, "(two colours)")
        continue
    for size, suf in [(23, ""), (46, "@2x")]:
        draw(glyph, size, n + (255,), False).save(os.path.join(out, dark + suf + ".png"))
        draw(glyph, size, (50, 50, 50, 255), False).save(os.path.join(out, light + suf + ".png"))
    for size, suf in [(48, ""), (96, "@2x")]:
        draw(glyph, size, (255, 255, 255, 255), True, n).save(os.path.join(out, "plugin" + suf + ".png"))
    print("icons:", tool)
