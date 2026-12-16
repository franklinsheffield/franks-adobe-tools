#!/usr/bin/env python3
"""Lab Texture Kit Vol. 1, extra sets: seamless paper tiles, dither pattern tiles, light leaks,
dust and scratch overlays, film-look LUTs. All generated here from maths and noise (no photos).
  python3 tools/products/texture-extras.py <texture-kit dir>"""
import sys, os
import numpy as np
from PIL import Image

OUT = sys.argv[1]
def mk(d):
    p = os.path.join(OUT, d); os.makedirs(p, exist_ok=True); return p
def save(img, d, name):
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(os.path.join(mk(d), name + ".png"), optimize=True)

def tnoise(n, period, seed):
    """Seamless value noise on an n x n tile with `period` cells per side."""
    r = np.random.default_rng(seed).random((period, period))
    c = np.arange(n) * period / n; i0 = np.floor(c).astype(int); f = c - i0; u = f * f * (3 - 2 * f)
    i1 = (i0 + 1) % period
    a = r[i0][:, i0]; b = r[i0][:, i1]; cc = r[i1][:, i0]; d = r[i1][:, i1]
    ux = u[None, :]; uy = u[:, None]
    return (a * (1 - ux) + b * ux) * (1 - uy) + (cc * (1 - ux) + d * ux) * uy
def fbm(n, base, octs, seed, gain=0.5):
    v = 0; a = 1; tot = 0
    for o in range(octs):
        v = v + a * tnoise(n, base * 2 ** o, seed + o); tot += a; a *= gain
    return v / tot
def fibres(n, count, seed, length=60):
    """Seamless short fibre strokes (paper pulp)."""
    rng = np.random.default_rng(seed); m = np.zeros((n, n))
    for _ in range(count):
        x, y = rng.random(2) * n; ang = rng.random() * np.pi; L = rng.integers(length // 3, length)
        t = np.arange(L); xs = (x + np.cos(ang) * t + np.sin(t / 7 + ang) * 2).astype(int) % n
        ys = (y + np.sin(ang) * t).astype(int) % n
        m[ys, xs] += rng.uniform(0.3, 1)
    return m

# 1. Paper tiles (2048 seamless RGB)
P = 2048
papers = [
    ("newsprint", (226, 220, 204), 0.10, 900, 0.00),
    ("kraft", (178, 140, 98), 0.14, 2500, 0.00),
    ("cotton-rag", (243, 239, 230), 0.06, 4000, 0.00),
    ("watercolour-cold-press", (244, 241, 234), 0.16, 600, 0.00),
    ("riso-cream", (240, 232, 212), 0.07, 1500, 0.00),
    ("rice-paper", (236, 233, 224), 0.05, 9000, 0.00),
    ("cardboard", (160, 124, 86), 0.12, 1800, 0.35),
    ("old-ledger", (222, 204, 162), 0.15, 1200, 0.00),
    ("charcoal-black", (34, 33, 36), 0.30, 1500, 0.00),
    ("blueprint", (28, 64, 128), 0.12, 700, 0.00),
    ("pink-sugar", (240, 196, 204), 0.08, 1500, 0.00),
    ("mint-sugar", (196, 230, 210), 0.08, 1500, 0.00),
    ("grey-board", (132, 132, 128), 0.12, 2000, 0.00),
    ("photocopy", (236, 236, 236), 0.09, 400, 0.00),
]
for k, (name, base, tex, nfib, ribs) in enumerate(papers):
    g = fbm(P, 8, 6, 100 + k * 11) - 0.5
    grit = np.random.default_rng(300 + k).random((P, P)) - 0.5
    f = fibres(P, nfib, 500 + k)
    v = g * tex * 1.6 + grit * tex * 0.35 - np.clip(f, 0, 2) * tex * 0.25
    if name.startswith("watercolour"):
        v += (fbm(P, 64, 2, 700) - 0.5) * 0.25
    if ribs:
        v += np.sin(np.arange(P)[None, :] * 2 * np.pi * 64 / P) * 0.04 * ribs
    if name == "old-ledger":
        v += (fbm(P, 4, 3, 77) - 0.5) * 0.35   # foxing blotches
    if name == "photocopy":
        dots = (np.random.default_rng(9).random((P, P)) > 0.9993) * -2.5
        v += dots
    img = np.array(base)[None, None, :] * (1 + v[..., None])
    if name == "blueprint":
        lines = ((np.arange(P) % 128) < 2)
        grid = lines[None, :] | lines[:, None]
        img = np.where(grid[..., None], img * 0.6 + np.array([200, 220, 255]) * 0.4, img)
    save(img, "paper-textures", "paper_" + name)

# 2. Dither pattern tiles (1024 seamless greyscale): threshold maps and screen patterns
D = 1024
def bayer(n):
    m = np.array([[0]])
    while m.shape[0] < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return m / m.size
def tile_up(m, px):
    m = np.kron(m, np.ones((px, px))); reps = D // m.shape[0] + 1
    return np.tile(m, (reps, reps))[:D, :D]
pats = {
    "bayer-2x2": tile_up(bayer(2), 8) * 255,
    "bayer-4x4": tile_up(bayer(4), 4) * 255,
    "bayer-8x8": tile_up(bayer(8), 2) * 255,
}
# blue-ish noise: high-pass white noise, rank-normalised to a flat histogram (seamless via FFT)
w = np.random.default_rng(42).random((D, D))
F = np.fft.fft2(w); fy = np.fft.fftfreq(D)[:, None]; fx = np.fft.fftfreq(D)[None, :]
hp = np.real(np.fft.ifft2(F * np.clip(np.hypot(fx, fy) * 6, 0, 1)))
pats["blue-noise"] = (np.argsort(np.argsort(hp.ravel())).reshape(D, D) / (D * D)) * 255
y, x = np.mgrid[0:D, 0:D]
pats["lines-45"] = (0.5 + 0.5 * np.sin((x + y) * 2 * np.pi / 16)) * 255
pats["crosshatch"] = (0.5 + 0.25 * np.sin((x + y) * 2 * np.pi / 16) + 0.25 * np.sin((x - y) * 2 * np.pi / 16)) * 255
pats["dot-screen"] = (0.5 + 0.25 * np.cos(x * 2 * np.pi / 16) + 0.25 * np.cos(y * 2 * np.pi / 16)) * 255
pats["halftone-binary-50"] = ((0.5 + 0.25 * np.cos(x * 2 * np.pi / 16) + 0.25 * np.cos(y * 2 * np.pi / 16)) > 0.5) * 255
for name, v in pats.items():
    save(np.repeat(v[..., None], 3, 2), "dither-patterns", "dither_" + name)

# 3. Light leaks (1920x1080 on black, use Screen or Add)
LW, LH = 1920, 1080
yy, xx = np.mgrid[0:LH, 0:LW] / LH
leaks = [
    ("amber-edge", [(1.0, 0.55, 0.15)], "left"), ("magenta-flare", [(1.0, 0.2, 0.6), (1, 0.6, 0.2)], "right"),
    ("cyan-wash", [(0.2, 0.8, 1.0)], "top"), ("sunset-burn", [(1, 0.35, 0.1), (1, 0.75, 0.3)], "corner"),
    ("violet-haze", [(0.55, 0.3, 1.0)], "bottom"), ("red-streak", [(1, 0.12, 0.08)], "streak"),
    ("gold-dust", [(1, 0.8, 0.4)], "spots"), ("rainbow-prism", [(1, 0.2, 0.2), (1, 0.9, 0.2), (0.2, 1, 0.5), (0.2, 0.5, 1)], "prism"),
    ("teal-orange", [(0.1, 0.8, 0.8), (1, 0.5, 0.1)], "split"), ("pink-mist", [(1, 0.6, 0.8)], "centre"),
    ("green-fog", [(0.4, 1, 0.5)], "left"), ("blue-hour", [(0.2, 0.35, 1)], "corner"),
]
def shape(kind, seed):
    n = fbm(512, 3, 4, seed); n = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((LW, LH), Image.BICUBIC)) / 255
    X = xx / (LW / LH)
    if kind == "left": m = np.clip(1 - X * 2.2, 0, 1)
    elif kind == "right": m = np.clip(X * 2.2 - 1.2, 0, 1)
    elif kind == "top": m = np.clip(1 - yy * 2, 0, 1)
    elif kind == "bottom": m = np.clip(yy * 2 - 1, 0, 1)
    elif kind == "corner": m = np.clip(1 - np.hypot(X - 1, yy) * 1.3, 0, 1)
    elif kind == "streak": m = np.exp(-((X - 0.35 - yy * 0.25) * 8) ** 2)
    elif kind == "centre": m = np.clip(1 - np.hypot(X - 0.5, yy - 0.5) * 1.8, 0, 1)
    elif kind == "split": m = np.ones_like(X)
    else: m = np.clip(1 - np.hypot(X - 0.6, yy - 0.4) * 1.4, 0, 1)
    return m ** 1.5 * (0.55 + 0.9 * n)
for k, (name, cols, kind) in enumerate(leaks):
    m = shape(kind, 900 + k)
    X = xx / (LW / LH)
    if kind == "spots":
        rng = np.random.default_rng(k); m = np.zeros_like(X)
        for _ in range(40):
            cx, cy, r = rng.random(), rng.random(), rng.uniform(0.01, 0.08)
            m += np.exp(-((X - cx) ** 2 + (yy - cy) ** 2) / r ** 2) * rng.uniform(0.2, 0.8)
    if len(cols) == 1:
        img = m[..., None] * np.array(cols[0])
    else:
        t = np.clip(X if kind != "prism" else (X + yy) / 2, 0, 1) * (len(cols) - 1)
        i = np.clip(np.floor(t).astype(int), 0, len(cols) - 2); f = (t - i)[..., None]
        C = np.array(cols); img = m[..., None] * (C[i] * (1 - f) + C[i + 1] * f)
        if kind == "split": img = img * (np.abs(X - 0.5) * 1.6)[..., None] ** 1.3
    save(img * 255, "light-leaks", "light-leak_" + name)

# 4. Dust and scratches (1920x1080 RGBA, white on transparent; invert for dark dust)
for k, (name, dust, hairs, scr) in enumerate([("light-dust", 400, 4, 0), ("heavy-dust", 1600, 14, 2), ("hairs", 80, 30, 0),
                                             ("vertical-scratches", 120, 2, 18), ("old-film", 900, 10, 9), ("specks", 3000, 0, 0),
                                             ("scuffed", 300, 6, 40), ("clean-scratch", 0, 0, 4)]):
    rng = np.random.default_rng(1200 + k); a = np.zeros((LH, LW))
    for _ in range(dust):
        cx, cy = rng.integers(0, LW), rng.integers(0, LH); r = rng.choice([1, 1, 1, 2, 2, 3, 4]); val = rng.uniform(0.4, 1)
        a[max(0, cy - r):cy + r, max(0, cx - r):cx + r] = np.maximum(a[max(0, cy - r):cy + r, max(0, cx - r):cx + r], val)
    for _ in range(hairs):
        x, y = rng.random() * LW, rng.random() * LH; ang = rng.random() * 6.28; L = rng.integers(30, 160)
        for t in range(L):
            ang += rng.normal(0, 0.08); x += np.cos(ang); y += np.sin(ang)
            if 0 <= x < LW and 0 <= y < LH: a[int(y), int(x)] = 0.9
    for _ in range(scr):
        x = rng.random() * LW; y0 = rng.integers(0, LH // 2); y1 = rng.integers(LH // 2, LH)
        if name == "scuffed":
            ang = rng.uniform(-0.6, 0.6); L = rng.integers(40, 300); y = rng.random() * LH
            for t in range(L):
                xi, yi = int(x + t * np.cos(ang)), int(y + t * np.sin(ang))
                if 0 <= xi < LW and 0 <= yi < LH: a[yi, xi] = 0.6
        else:
            for yy_ in range(y0, y1):
                x += rng.normal(0, 0.15); a[yy_, int(x) % LW] = 0.8
    img = np.zeros((LH, LW, 4)); img[..., :3] = 255; img[..., 3] = a * 255
    save(img, "dust-scratches", "dust_" + name)

# 5. Film-look LUTs (.cube, 33 point): colour maths only
N = 33
g = np.linspace(0, 1, N); B, G, R = np.meshgrid(g, g, g, indexing="ij"); RGB = np.stack([R, G, B], -1)
def lum(c): return (c[..., 0:1] * 0.299 + c[..., 1:2] * 0.587 + c[..., 2:3] * 0.114)
def s_curve(c, k): return c + k * c * (1 - c) * (2 * c - 1) * -1 if k < 0 else np.clip(0.5 + (c - 0.5) * (1 + k) - k * (c - 0.5) ** 3 * 4 * 0, 0, 1)
def contrast(c, k): x = c - 0.5; return np.clip(0.5 + x * (1 + k) - 4 * k * x ** 3, 0, 1)
def mix(a, b, t): return a * (1 - t) + b * t
def split(c, sh, hi, amt):
    L = lum(c); return np.clip(c + (np.array(sh) - 0.5) * amt * (1 - L) + (np.array(hi) - 0.5) * amt * L, 0, 1)
def lift(c, black, white=1.0): return black + c * (white - black)
films = {
    "teal-orange": lambda c: split(contrast(c, 0.25), (0.25, 0.55, 0.6), (0.75, 0.5, 0.3), 0.5),
    "bleach-bypass": lambda c: contrast(mix(c, lum(c).repeat(3, -1), 0.6), 0.45),
    "cross-process": lambda c: np.clip(np.stack([contrast(c[..., 0], 0.4), c[..., 1] ** 0.85, lift(c[..., 2], 0.18, 0.82)], -1), 0, 1),
    "faded-film": lambda c: lift(split(c, (0.45, 0.5, 0.58), (0.56, 0.52, 0.45), 0.25), 0.08, 0.94),
    "warm-print": lambda c: split(contrast(c, 0.15), (0.55, 0.45, 0.4), (0.62, 0.55, 0.42), 0.35),
    "cool-night": lambda c: split(contrast(c * 0.85, 0.2), (0.35, 0.45, 0.7), (0.45, 0.55, 0.65), 0.45),
    "sepia-film": lambda c: np.clip(lum(c) * np.array([1.07, 0.88, 0.66]) + np.array([0.04, 0.02, 0]), 0, 1),
    "cyan-print": lambda c: np.clip(mix(np.array([0.03, 0.12, 0.3]), np.array([0.85, 0.93, 1.0]), lum(c) ** 0.9), 0, 1),
    "infrared-pink": lambda c: np.clip(np.stack([mix(c[..., 1], 1, 0.25), c[..., 0] * 0.8, c[..., 2] * 0.9 + 0.1], -1), 0, 1),
    "matte-pastel": lambda c: lift(mix(c, lum(c).repeat(3, -1), -0.1).clip(0, 1) * 0.85 + 0.12, 0.0, 1.0),
    "hard-mono": lambda c: contrast(lum(c).repeat(3, -1), 0.7),
    "golden-hour": lambda c: split(np.clip(c * np.array([1.08, 1.0, 0.85]), 0, 1), (0.5, 0.42, 0.38), (0.7, 0.58, 0.35), 0.4),
}
for name, fn in films.items():
    out = np.clip(fn(RGB.copy()), 0, 1)
    with open(os.path.join(mk("luts"), f"film_{name}.cube"), "w") as fh:
        fh.write(f'TITLE "Lab film - {name.replace("-", " ")}"\nLUT_3D_SIZE {N}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n')
        fh.write("\n".join(f"{r:.6f} {gg:.6f} {b:.6f}" for r, gg, b in out.reshape(-1, 3)) + "\n")
print("extras ok")
