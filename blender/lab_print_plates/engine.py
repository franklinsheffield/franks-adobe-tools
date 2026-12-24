# SPDX-License-Identifier: GPL-3.0-or-later
"""Plates from pictures: tones, overprint colour solving, screens, trapping, proof and files. numpy only, no Blender."""
import struct
import zlib

import numpy as np

from .inks import GLYPHS

ANGLES = {1: (45,), 2: (15, 75), 3: (15, 75, 45), 4: (0, 15, 75, 45), 5: (0, 15, 75, 45, 30), 6: (0, 15, 75, 45, 30, 60)}
SCREENS = ("ROUND", "LINE", "DIAMOND", "ELLIPSE")


# ---- colour ----

def rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


def to_lin(v):
    v = np.asarray(v, np.float32)
    return np.where(v <= 0.04045, v / 12.92, ((np.maximum(v, 0) + 0.055) / 1.055) ** 2.4)


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def absorb(inks, paper):
    """How much light each ink stops per channel, compared with bare paper (0 none, 1 all)."""
    p = np.maximum(to_lin(rgb(paper)), 1e-4)
    return np.stack([np.clip(1 - to_lin(rgb(i)) / p, 0, 1) for i in inks])


def lightness(h):
    return float(rgb(h) @ np.array([0.299, 0.587, 0.114], np.float32))


def solve(targets, inks, paper):
    """The ink amounts (0..1) that, printed over each other, come nearest each colour. targets: (n, 3) sRGB 0..1."""
    A, P = absorb(inks, paper), to_lin(rgb(paper))
    goal, n = np.sqrt(np.clip(to_lin(targets), 0, 1)), len(inks)
    k = np.zeros((len(targets), n), np.float32)
    for sweep in range(5):
        for i in range(n):
            rest = np.tile(P, (len(k), 1))
            for j in range(n):
                if j != i:
                    rest = rest * (1 - k[:, j:j + 1] * A[j])
            if sweep < 2:
                steps = np.tile(np.linspace(0, 1, 17, dtype=np.float32), (len(k), 1))
            else:
                steps = np.clip(k[:, i:i + 1] + np.linspace(-1, 1, 17, dtype=np.float32) / 16, 0, 1)
            made = rest[:, None, :] * (1 - steps[:, :, None] * A[i])
            err = ((np.sqrt(np.maximum(made, 0)) - goal[:, None, :]) ** 2).sum(2) + 1e-5 * steps
            k[:, i] = np.take_along_axis(steps, err.argmin(1)[:, None], 1)[:, 0]
    return k


def split_colours(img, alpha, inks, paper, size=25):
    """One 0..1 plane per ink that rebuilds the picture. Clear pixels stay bare paper."""
    ax = np.linspace(0, 1, size, dtype=np.float32)
    grid = np.stack(np.meshgrid(ax, ax, ax, indexing="ij"), -1).reshape(-1, 3)
    table = solve(grid, inks, paper).reshape(size, size, size, len(inks))
    flat = np.clip(img * alpha[..., None] + rgb(paper) * (1 - alpha[..., None]), 0, 1).reshape(-1, 3) * (size - 1)
    out = np.zeros((len(flat), len(inks)), np.float32)
    for s in range(0, len(flat), 1 << 20):
        f = flat[s:s + (1 << 20)]
        lo = np.minimum(f.astype(np.int32), size - 2)
        t = f - lo
        for c in range(8):
            d = np.array([c >> 2 & 1, c >> 1 & 1, c & 1])
            w = np.where(d, t, 1 - t).prod(1)
            q = lo + d
            out[s:s + (1 << 20)] += table[q[:, 0], q[:, 1], q[:, 2]] * w[:, None]
    return [out[:, i].reshape(alpha.shape) for i in range(len(inks))]


def nearest_inks(colour, inks, paper):
    """The one ink, or two printed over each other, nearest a colour. Compares hue first, then strength."""
    P, A = to_lin(rgb(paper)), absorb(inks, paper)
    goal = np.asarray(colour, np.float32)

    def score(made):
        made = to_srgb(made)
        a, b = goal - goal.mean(), made - made.mean()
        return float(((a - b) ** 2).sum() * 2 + (goal.mean() - made.mean()) ** 2)

    best = [(score(P * (1 - A[i])), (i,)) for i in range(len(inks))]
    # a second ink has to be clearly better to be worth the extra layer
    best += [(score(P * (1 - A[i]) * (1 - A[j])) + 0.04, (i, j)) for i in range(len(inks)) for j in range(i + 1, len(inks))]
    return min(best)[1]


# ---- tones ----

def luma(img):
    return img @ np.array([0.299, 0.587, 0.114], np.float32)


def shade(lum, matte, lightest):
    """Ink strength across one material: solid in its shadows, down to `lightest` in its highlights."""
    inside = lum[matte > 0.9]
    if inside.size < 16:
        inside = lum[matte > 0]
    if not inside.size:
        return np.ones_like(lum)
    lo, hi = np.percentile(inside, (3, 97))
    t = np.clip((lum - lo) / max(hi - lo, 0.25), 0, 1)
    return 1 - (1 - lightest) * t


def grow(a, r):
    """Every pixel takes the largest value within r pixels (a rounded square)."""
    r = int(round(r))
    for step in range(r):
        b = a.copy()
        np.maximum(b[1:], a[:-1], out=b[1:])
        np.maximum(b[:-1], a[1:], out=b[:-1])
        c = b if step % 2 == 0 else a  # alternate squares and crosses: an octagon
        d = b.copy()
        np.maximum(d[:, 1:], c[:, :-1], out=d[:, 1:])
        np.maximum(d[:, :-1], c[:, 1:], out=d[:, :-1])
        a = d
    return a


def bleed(tone, matte, r=3):
    """Carry a material's tone a little past its edge, so enlarging doesn't fade the edge."""
    known = matte > 0.5
    if not known.any():
        return tone
    tone = np.where(known, tone, 0)
    for _ in range(r):
        total, count = np.zeros_like(tone), np.zeros_like(tone)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.where(k, np.roll(tone, (dy, dx), (0, 1)), 0)
            count += k
        fresh = ~known & (count > 0)
        tone[fresh] = total[fresh] / count[fresh]
        known = known | fresh
    return tone


def enlarge(a, w, h):
    """Smoothly resize a plane to w x h."""
    H, W = a.shape
    if (W, H) == (w, h):
        return a.astype(np.float32)
    x = np.clip((np.arange(w, dtype=np.float32) + 0.5) * W / w - 0.5, 0, W - 1)
    y = np.clip((np.arange(h, dtype=np.float32) + 0.5) * H / h - 0.5, 0, H - 1)
    x0, y0 = x.astype(np.int32), y.astype(np.int32)
    x1, y1 = np.minimum(x0 + 1, W - 1), np.minimum(y0 + 1, H - 1)
    tx, ty = x - x0, (y - y0)[:, None]
    wide = a[:, x0] * (1 - tx) + a[:, x1] * tx
    return (wide[y0] * (1 - ty) + wide[y1] * ty).astype(np.float32)


# ---- screens ----

_spots = {}


def _spot(kind, u, v):
    a, b = np.cos(2 * np.pi * u), np.cos(2 * np.pi * v)
    if kind == "LINE":
        return a
    if kind == "DIAMOND":
        return np.abs((u % 1) - 0.5) + np.abs((v % 1) - 0.5)
    if kind == "ELLIPSE":
        return a * 0.62 + b * 0.38
    return a + b


def _levels(kind):
    """Turns a dot shape's height into the share of paper it covers, so 40% ink really prints 40%."""
    if kind not in _spots:
        g = (np.arange(512) + 0.5) / 512
        s = np.sort(_spot(kind, *np.meshgrid(g, g)).ravel())[::64]
        _spots[kind] = (s, 1 - np.linspace(0, 1, len(s)))
    return _spots[kind]


def _grain(size=256):
    """A tile of evenly spread random thresholds: a soft, photo-like grain."""
    if "GRAIN" not in _spots:
        rng = np.random.default_rng(12)
        f = np.fft.fftfreq(size)
        r = np.hypot(*np.meshgrid(f, f))
        a = rng.random((size, size))
        for _ in range(12):  # keep only the fine detail, then even out the levels again
            a = np.fft.ifft2(np.fft.fft2(a) * np.clip(r / 0.32, 0, 1) ** 2).real
            order = np.empty(size * size, np.float32)
            order[a.ravel().argsort()] = (np.arange(size * size) + 0.5) / (size * size)
            a = order.reshape(size, size)
        _spots["GRAIN"] = a.astype(np.float32)
    return _spots["GRAIN"]


def screen(plane, kind, lpi, angle, dpi, rows=256):
    """A 0..1 plane as solid ink or bare paper (True = ink)."""
    h, w = plane.shape
    out = np.empty((h, w), bool)
    if kind == "GRAIN":
        g = _grain()
        step = max(1, round(dpi / 300))  # grains no finer than 300 to the inch, or they don't hold ink
        shift = int(angle) * 7
        cols = g[:, (np.arange(w) // step + shift) % 256]
        for y in range(0, h, rows):
            ys = np.arange(y, min(h, y + rows))
            out[ys] = plane[ys] > cols[(ys // step + shift * 3) % 256]
        return out
    s, cover = _levels(kind)
    c, n, f = np.cos(np.radians(angle)), np.sin(np.radians(angle)), lpi / dpi
    x = np.arange(w, dtype=np.float32)
    for y in range(0, h, rows):
        ys = np.arange(y, min(h, y + rows), dtype=np.float32)[:, None]
        t = np.interp(_spot(kind, (x * c + ys * n) * f, (ys * c - x * n) * f), s, cover)
        p = plane[y:y + rows]
        out[y:y + rows] = (p > t) & (p > 0.004)
    return out


# ---- proof ----

def proof(plates, inks, paper, longest=2000, wobble=0, seed=1):
    """The plates printed over each other on the paper, as uint8 RGB. wobble: how far each ink may slip, in plate pixels."""
    A, P = absorb(inks, paper), to_lin(rgb(paper))
    h, w = plates[0].shape
    f = max(1, int(np.ceil(max(h, w) / longest)))
    H, W = h // f, w // f
    rng = np.random.default_rng(seed)
    slip = [(0, 0)] + [tuple(int(v) for v in np.round(rng.uniform(-wobble, wobble, 2))) for _ in plates[1:]]
    out = np.empty((H, W, 3), np.float32)
    for y in range(0, H, 64):
        n = min(64, H - y)
        lay = np.tile(P, (n * f, W * f, 1))
        for pl, a, (dy, dx) in zip(plates, A, slip):
            rows = np.clip(np.arange(y * f, (y + n) * f) + dy, 0, h - 1)
            part = pl[rows][:, np.clip(np.arange(W * f) + dx, 0, w - 1)].astype(np.float32)
            lay *= 1 - part[..., None] * a
        out[y:y + n] = lay.reshape(n, f, W, f, 3).mean((1, 3))
    return (to_srgb(out) * 255 + 0.5).astype(np.uint8)


# ---- sheets and files ----

def words(text, scale):
    text = "".join(c if c in GLYPHS or c == " " else "-" for c in text.upper())
    out = np.zeros((7, max(1, len(text) * 6)), bool)
    for i, c in enumerate(text):
        if c != " ":
            out[:, i * 6:i * 6 + 5] = [[p == "#" for p in r] for r in GLYPHS[c].split("/")]
    return out.repeat(scale, 0).repeat(scale, 1)


def sheet(plate, size, dpi, label):
    """A plate centred on its sheet, with registration marks and its name. uint8 greys (0 = ink)."""
    W, H = size
    h, w = plate.shape
    page = np.full((H, W), 255, np.uint8)
    oy, ox = (H - h) // 2, (W - w) // 2
    page[oy:oy + h, ox:ox + w] = (255 - np.round(np.clip(plate, 0, 1) * 255)).astype(np.uint8) if plate.dtype != bool else np.where(plate, 0, 255)
    gap = min(ox, oy)
    r = min(int(dpi * 0.09), int(gap * 0.32))
    if r >= 4:
        t = max(1, dpi // 300)
        yy, xx = np.mgrid[-r * 2:r * 2 + 1, -r * 2:r * 2 + 1]
        d = np.hypot(yy, xx)
        mark = ((np.abs(xx) <= t // 2) | (np.abs(yy) <= t // 2)) & (np.maximum(abs(xx), abs(yy)) <= r * 1.5) | (np.abs(d - r) <= t / 2 + 0.3)
        for cy in (oy // 2 if oy < H // 6 else oy - gap // 2, H - 1 - (oy // 2 if oy < H // 6 else oy - gap // 2)):
            for cx in (ox - gap // 2, W - 1 - (ox - gap // 2)):
                y0, x0 = max(0, cy - r * 2), max(0, cx - r * 2)
                m = mark[y0 - cy + r * 2:, x0 - cx + r * 2:][:H - y0, :W - x0]
                page[y0:y0 + m.shape[0], x0:x0 + m.shape[1]][m] = 0
        tag = words(label, max(1, int(gap * 0.3) // 7))
        y0, x0 = oy + h + (gap - tag.shape[0]) // 2, ox + gap // 2
        tag = tag[:, :max(0, W - x0 - gap)]
        page[y0:y0 + tag.shape[0], x0:x0 + tag.shape[1]][tag] = 0
    return page


def png(a, dpi=0):
    """uint8 greys (h, w) or colour (h, w, 3) as PNG bytes that open at the right printed size."""
    h, w = a.shape[:2]
    depth = 1 if a.ndim == 2 else a.shape[2]

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    raw = np.zeros((h, 1 + w * depth), np.uint8)
    raw[:, 1:] = a.reshape(h, -1)
    parts = [b"\x89PNG\r\n\x1a\n", chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0 if depth == 1 else 2, 0, 0, 0))]
    if dpi:
        parts.append(chunk(b"pHYs", struct.pack(">IIB", round(dpi / 0.0254), round(dpi / 0.0254), 1)))
    return b"".join(parts + [chunk(b"IDAT", zlib.compress(raw.tobytes(), 3)), chunk(b"IEND", b"")])


def pdf(pages, dpi):
    """Every sheet as one page of a PDF at its true size."""
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Count %d /Kids [%s] >>" % (len(pages), b" ".join(b"%d 0 R" % (3 + i * 3) for i in range(len(pages))))]
    for i, a in enumerate(pages):
        h, w = a.shape
        two = not np.any((a > 0) & (a < 255))
        data = zlib.compress((np.packbits(a > 127, axis=1) if two else a).tobytes(), 6)
        pw, ph = w * 72 / dpi, h * 72 / dpi
        draw = b"q %.3f 0 0 %.3f 0 0 cm /P Do Q" % (pw, ph)
        objs += [b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.3f %.3f] /Resources << /XObject << /P %d 0 R >> >> /Contents %d 0 R >>" % (pw, ph, 5 + i * 3, 4 + i * 3),
                 b"<< /Length %d >>\nstream\n%s\nendstream" % (len(draw), draw),
                 b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray /BitsPerComponent %d /Filter /FlateDecode /Length %d >>\nstream\n%s\nendstream"
                 % (w, h, 1 if two else 8, len(data), data)]
    out, at = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"), []
    for i, o in enumerate(objs):
        at.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (i + 1, o)
    x = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in at)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x)
    return bytes(out)


def checks(names, angles, kind, lpi, dpi):
    """Things likely to go wrong on the press, in plain words."""
    bad = []
    if kind in SCREENS:
        turn = 180 if kind in ("LINE", "ELLIPSE") else 90
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                d = abs(angles[i] - angles[j]) % turn
                d = min(d, turn - d)
                if d < 15:
                    bad.append(f"{names[i]} and {names[j]} dots are only {d:.0f} degrees apart, which can make a moire pattern. Use 15 or more, ideally 30.")
        if dpi / lpi < 5:
            bad.append(f"{lpi:.0f} dots per inch is too fine for {dpi} DPI plates: light tones will be lost.")
        if lpi > 85:
            bad.append("Dots finer than about 85 per inch often fill in on a Riso. Print a test first.")
    if len(names) > 4:
        bad.append("More than 4 inks means several passes through most Riso machines.")
    return bad
