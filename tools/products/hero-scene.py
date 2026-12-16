#!/usr/bin/env python3
"""Owned preview photo for product listings: a small numpy ray tracer.
Chrome sphere, matte spheres, neon tubes and a checker floor under a dusk sky.
Everything is made here, so listing previews carry no third-party rights.
  python3 tools/products/hero-scene.py out.png [width height]"""
import sys, numpy as np
from PIL import Image

W = int(sys.argv[2]) if len(sys.argv) > 2 else 1600
H = int(sys.argv[3]) if len(sys.argv) > 3 else 1000
DAY = len(sys.argv) > 4 and sys.argv[4] == "day"   # bright daylight variant (print looks read better)

def norm(v): return v / np.linalg.norm(v, axis=-1, keepdims=True)

def sky(d):
    t = np.clip(d[..., 1] * 1.6 + 0.15, 0, 1)[..., None]
    if DAY: top = np.array([0.25, 0.5, 0.95]); mid = np.array([0.6, 0.78, 1.0]); low = np.array([1.0, 0.93, 0.85])
    else: top = np.array([0.01, 0.015, 0.06]); mid = np.array([0.18, 0.06, 0.22]); low = np.array([0.85, 0.32, 0.20])
    c = np.where(t < 0.35, low + (mid - low) * (t / 0.35), mid + (top - mid) * ((t - 0.35) / 0.65))
    sun = np.array([0.0, 0.05, 1.0]); sun = sun / np.linalg.norm(sun)
    s = np.clip((d * sun).sum(-1), 0, 1)
    c = c + (np.power(s, 900) * 3.0)[..., None] * np.array([1.0, 0.85, 0.6]) + (np.power(s, 30) * 0.35)[..., None] * np.array([1.0, 0.5, 0.3])
    return c

SPHERES = [  # centre, radius, kind, colour
    (np.array([0.0, 1.0, 6.0]), 1.0, "chrome", np.array([0.95, 0.95, 1.0])),
    (np.array([-2.3, 0.7, 7.2]), 0.7, "matte", np.array([0.95, 0.25, 0.45])),
    (np.array([2.2, 0.55, 5.4]), 0.55, "matte", np.array([0.20, 0.75, 1.0])),
    (np.array([1.2, 0.35, 4.0]), 0.35, "gold", np.array([1.0, 0.75, 0.35])),
    (np.array([-1.0, 0.3, 4.3]), 0.3, "matte", np.array([0.95, 0.9, 0.8])),
]
TUBES = [  # neon capsules: a, b, radius, colour
    (np.array([-3.6, 0.15, 9.0]), np.array([-3.6, 2.6, 9.0]), 0.07, np.array([1.0, 0.2, 0.8])),
    (np.array([3.4, 0.15, 8.6]), np.array([3.4, 2.2, 8.6]), 0.07, np.array([0.2, 0.9, 1.0])),
    (np.array([-1.8, 2.9, 10.0]), np.array([1.8, 2.9, 10.0]), 0.06, np.array([1.0, 0.6, 0.1])),
]
LIGHT = norm(np.array([0.4, 0.9, -0.5]))

def hit_sphere(o, d, c, r):
    oc = o - c; b = (oc * d).sum(-1); cc = (oc * oc).sum(-1) - r * r; disc = b * b - cc
    t = -b - np.sqrt(np.maximum(disc, 0)); return np.where((disc > 0) & (t > 1e-3), t, np.inf)

def seg_ray(o, d, a, b):
    """closest approach between rays (o, d) and segment a-b: (distance, ray t)"""
    u = b - a; w0 = o - a
    A = (d * d).sum(-1); B = (d * u).sum(-1); C = (u * u).sum(); D = (d * w0).sum(-1); E = (w0 * u).sum(-1)
    den = np.maximum(A * C - B * B, 1e-9)
    s = np.clip((B * E - C * D) / den, 0, None)           # ray parameter
    q = np.clip((E + s * B) / C, 0, 1)                    # segment parameter
    s = np.clip(((a + u * q[..., None] - o) * d).sum(-1), 0, None)
    dist = np.linalg.norm(o + d * s[..., None] - (a + u * q[..., None]), axis=-1)
    return dist, s

def tube_glow(o, d, tmax):
    g = np.zeros(o.shape); hitc = np.zeros(o.shape); hitt = np.full(o.shape[:-1], np.inf)
    for a, b, r, col in TUBES:
        best, bt = seg_ray(o, d, a, b)
        vis = bt < tmax
        g += (vis * 0.0005 / (best ** 2 + 0.0008))[..., None] * col
        core = vis & (best < r) & (bt < hitt)
        hitc = np.where(core[..., None], col * 1.4 + 0.25, hitc); hitt = np.where(core, bt, hitt)
    return g, hitc, hitt

def trace(o, d, depth=0):
    """o, d: (N, 3) flat rays. Recursion only on the rays that need it."""
    n_ = o.shape[0]
    tmin = np.full(n_, np.inf); idx = np.full(n_, -1)
    for i, (c, r, k, col) in enumerate(SPHERES):
        t = hit_sphere(o, d, c, r); m = t < tmin; tmin = np.where(m, t, tmin); idx = np.where(m, i, idx)
    tf = np.where(d[:, 1] < -1e-4, -o[:, 1] / np.minimum(d[:, 1], -1e-4), np.inf)
    floor = (tf < tmin) & (tf < 60); tmin = np.where(floor, tf, tmin); idx = np.where(floor, 99, idx)
    col = sky(d)
    p = o + d * np.where(np.isfinite(tmin), tmin, 0)[:, None]
    fm = idx == 99
    if fm.any():
        pf = p[fm]; df = d[fm]; tf_ = tmin[fm]
        chk = ((np.floor(pf[:, 0]) + np.floor(pf[:, 2])) % 2 == 0)
        base = np.where(chk[:, None], np.array([0.85, 0.82, 0.78]) if DAY else np.array([0.10, 0.09, 0.13]), np.array([0.30, 0.32, 0.38]) if DAY else np.array([0.025, 0.02, 0.04]))
        sh = np.ones(len(pf))
        L = np.broadcast_to(LIGHT, pf.shape)
        for c, r, k, _ in SPHERES:
            sh = np.where(np.isfinite(hit_sphere(pf + L * 1e-3, L, c, r)), 0.35, sh)
        fl = base * (0.4 + 0.8 * sh[:, None])
        if depth < 2:
            rd = df * np.array([1, -1, 1]); fl = fl + 0.25 * trace(pf + rd * 1e-3, rd, depth + 1)
        fog = np.exp(-np.maximum(tf_ - 4, 0) * 0.06)[:, None]
        fl = fl * fog + sky(df * np.array([1, 0.02, 1])) * (1 - fog)
        col[fm] = fl
    for i, (c, r, k, sc) in enumerate(SPHERES):
        m = idx == i
        if not m.any(): continue
        pm = p[m]; dm = d[m]; n = norm(pm - c)
        if k in ("chrome", "gold") and depth < 3:
            rd = dm - 2 * (dm * n).sum(-1, keepdims=True) * n
            col[m] = trace(pm + n * 1e-3, rd, depth + 1) * sc
        else:
            diff = np.clip((n * LIGHT).sum(-1), 0, 1)[:, None]
            rim = np.power(1 - np.clip(-(n * dm).sum(-1), 0, 1), 3)[:, None]
            spec = np.power(np.clip((norm(LIGHT - dm) * n).sum(-1), 0, 1), 60)[:, None]
            col[m] = sc * ((0.35 if DAY else 0.15) + 0.9 * diff) + rim * np.array([1.0, 0.5, 0.6]) * 0.6 + spec
    g, tc, tt = tube_glow(o, d, tmin)
    col = np.where((tt < tmin)[:, None], tc, col)
    return col + g

ys, xs = np.mgrid[0:H, 0:W]
SS = 2; acc = np.zeros((H, W, 3))
for sy in range(SS):
    for sx in range(SS):
        u = (xs + (sx + 0.5) / SS - W / 2) / H; v = -(ys + (sy + 0.5) / SS - H / 2) / H
        d = norm(np.stack([u, v - 0.12, np.full_like(u, 1.25)], -1))
        o = np.broadcast_to(np.array([0.0, 1.6, -0.5]), d.shape).reshape(-1, 3).copy()
        acc += trace(o, d.reshape(-1, 3)).reshape(H, W, 3)
img = acc / (SS * SS)
img = img / (1 + img * 0.6)  # soft tone map
img = np.power(np.clip(img, 0, 1), 1 / 1.25)
Image.fromarray((img * 255).astype(np.uint8)).save(sys.argv[1])
print("wrote", sys.argv[1], W, H)
