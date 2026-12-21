"use strict";
// Mosh Lab (MO-15) engine. Pure JS, no DOM: the same code runs in the app, the export and the tests.
//
// How the mosh works (codec-style, but in our own engine):
//   1. analyse: luma at a small size, block motion between the previous and current REAL frame (like codec macroblocks)
//   2. predict: push the previous OUTPUT frame by that motion (motion compensation on the wrong reference)
//   3. residual: add a share of (real frame - real frame predicted from real previous) so new shapes ghost through
// Outside a mosh range the real frame passes through, so every range starts from clean pixels.
//
// Frames are { w, h, data: Uint8Array RGBA }. Everything random comes from mulberry32(seed + frame index), so a render
// is the same on every machine and every run.

const ANALYSE_MAX = 320;           // longest side of the motion-analysis image
const SEARCH = 6;                  // motion search radius in analysis pixels (three-step search covers +/-7)

// ---------- helpers ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function blank(w, h) { return { w, h, data: new Uint8Array(w * h * 4) }; }
function copy(f) { return { w: f.w, h: f.h, data: new Uint8Array(f.data) }; }

// luma at analysis size (box filter); returns { w, h, s (scale full->analysis), y: Float32Array }
function analyse(f) {
  const s = Math.min(1, ANALYSE_MAX / Math.max(f.w, f.h)), w = Math.max(8, Math.round(f.w * s)), h = Math.max(8, Math.round(f.h * s));
  const y = new Float32Array(w * h), d = f.data;
  for (let j = 0; j < h; j++) {
    const y0 = Math.floor(j * f.h / h), y1 = Math.max(y0 + 1, Math.floor((j + 1) * f.h / h));
    for (let i = 0; i < w; i++) {
      const x0 = Math.floor(i * f.w / w), x1 = Math.max(x0 + 1, Math.floor((i + 1) * f.w / w));
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1; yy += 1 + ((y1 - y0) >> 2)) for (let xx = x0; xx < x1; xx += 1 + ((x1 - x0) >> 2)) {
        const k = (yy * f.w + xx) * 4; sum += d[k] * 0.299 + d[k + 1] * 0.587 + d[k + 2] * 0.114; n++;
      }
      y[j * w + i] = sum / n;
    }
  }
  return { w, h, s: w / f.w, y };
}

// block SAD between cur block at (bx,by) and ref shifted by (dx,dy)
function sad(cur, ref, w, h, bx, by, bs, dx, dy, best) {
  let s = 0;
  for (let j = 0; j < bs; j++) {
    const y = by + j; if (y >= h) break;
    const ry = clamp(y + dy, 0, h - 1);
    for (let i = 0; i < bs; i++) {
      const x = bx + i; if (x >= w) break;
      const v = cur[y * w + x] - ref[ry * w + clamp(x + dx, 0, w - 1)];
      s += v < 0 ? -v : v;
    }
    if (s >= best) return s;
  }
  return s;
}

// Motion field: for each block of cur, where its pixels came from in ref (cur(x) ~ ref(x + mv)).
// Three-step search seeded with zero and the left/top neighbours' vectors. Vectors in FULL-frame pixels.
function motion(refA, curA, blockFull) {
  const { w, h, y: cur } = curA, ref = refA.y, bs = Math.max(2, Math.round(blockFull * curA.s));
  const bw = Math.ceil(w / bs), bh = Math.ceil(h / bs), mx = new Float32Array(bw * bh), my = new Float32Array(bw * bh);
  let total = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const px = bx * bs, py = by * bs, b = by * bw + bx;
    let bdx = 0, bdy = 0, best = sad(cur, ref, w, h, px, py, bs, 0, 0, Infinity);
    const seeds = [];
    if (bx > 0) seeds.push([Math.round(mx[b - 1] * curA.s), Math.round(my[b - 1] * curA.s)]);
    if (by > 0) seeds.push([Math.round(mx[b - bw] * curA.s), Math.round(my[b - bw] * curA.s)]);
    for (const [sx, sy] of seeds) { const c = sad(cur, ref, w, h, px, py, bs, sx, sy, best); if (c < best) { best = c; bdx = sx; bdy = sy; } }
    for (let step = 4; step >= 1; step >>= 1) {
      let cx = bdx, cy = bdy;
      for (let oy = -step; oy <= step; oy += step) for (let ox = -step; ox <= step; ox += step) {
        if (!ox && !oy) continue;
        const dx = cx + ox, dy = cy + oy;
        if (Math.abs(dx) > SEARCH + 1 || Math.abs(dy) > SEARCH + 1) continue;
        const c = sad(cur, ref, w, h, px, py, bs, dx, dy, best);
        if (c < best) { best = c; bdx = dx; bdy = dy; }
      }
    }
    mx[b] = bdx / curA.s; my[b] = bdy / curA.s;
    total += best;
  }
  return { bw, bh, block: bs / curA.s, mx, my, err: total / (w * h) };
}
function zeroField(f, block) {
  const bw = Math.ceil(f.w / block), bh = Math.ceil(f.h / block);
  return { bw, bh, block, mx: new Float32Array(bw * bh), my: new Float32Array(bw * bh), err: 0 };
}
function scaleField(fd, k) { return { ...fd, mx: fd.mx.map((v) => v * k), my: fd.my.map((v) => v * k) }; }
function addField(a, b, decay) {
  // accumulated motion (Drift): a*decay + b; fields must share a grid
  const mx = new Float32Array(b.mx.length), my = new Float32Array(b.my.length);
  for (let i = 0; i < mx.length; i++) { mx[i] = (a ? a.mx[i] * decay : 0) + b.mx[i]; my[i] = (a ? a.my[i] * decay : 0) + b.my[i]; }
  return { ...b, mx, my };
}

// Motion compensation: out(x) = ref(x + mv(block of x)). smooth: bilinear between block vectors (liquid), else blocky.
function compensate(ref, fd, smooth) {
  const { w, h, data: s } = ref, out = new Uint8Array(s.length), B = fd.block, bw = fd.bw, bh = fd.bh;
  for (let y = 0; y < h; y++) {
    const fy = y / B - 0.5, by0 = clamp(Math.floor(fy), 0, bh - 1), by1 = clamp(by0 + 1, 0, bh - 1), ty = clamp(fy - by0, 0, 1);
    const byN = Math.min(bh - 1, Math.floor(y / B));
    for (let x = 0; x < w; x++) {
      let vx, vy;
      if (smooth) {
        const fx = x / B - 0.5, bx0 = clamp(Math.floor(fx), 0, bw - 1), bx1 = clamp(bx0 + 1, 0, bw - 1), tx = clamp(fx - bx0, 0, 1);
        const a = by0 * bw + bx0, b = by0 * bw + bx1, c = by1 * bw + bx0, d = by1 * bw + bx1;
        vx = (fd.mx[a] * (1 - tx) + fd.mx[b] * tx) * (1 - ty) + (fd.mx[c] * (1 - tx) + fd.mx[d] * tx) * ty;
        vy = (fd.my[a] * (1 - tx) + fd.my[b] * tx) * (1 - ty) + (fd.my[c] * (1 - tx) + fd.my[d] * tx) * ty;
      } else {
        const k = byN * bw + Math.min(bw - 1, Math.floor(x / B)); vx = fd.mx[k]; vy = fd.my[k];
      }
      const sx = clamp(Math.round(x + vx), 0, w - 1), sy = clamp(Math.round(y + vy), 0, h - 1), i = (y * w + x) * 4, j = (sy * w + sx) * 4;
      out[i] = s[j]; out[i + 1] = s[j + 1]; out[i + 2] = s[j + 2]; out[i + 3] = 255;
    }
  }
  return { w, h, data: out };
}

// out = pred + k * (real - realPred)   (the codec residual landing on the wrong picture)
function addResidual(pred, real, realPred, k) {
  if (k <= 0) return pred;
  const o = pred.data, a = real.data, b = realPred.data;
  for (let i = 0; i < o.length; i += 4) for (let c = 0; c < 3; c++) o[i + c] = clamp(o[i + c] + k * (a[i + c] - b[i + c]), 0, 255);
  return pred;
}
function mixInto(dst, src, t) {
  if (t >= 1) { dst.data.set(src.data); return dst; }
  const o = dst.data, s = src.data;
  for (let i = 0; i < o.length; i += 4) for (let c = 0; c < 3; c++) o[i + c] = o[i + c] + (s[i + c] - o[i + c]) * t;
  return dst;
}

// ---------- glitch passes (work on the current output, in place) ----------
// Block rot: macroblock errors. p = share of blocks hit per frame.
function blockRot(f, prev, P, r) {
  const B = Math.max(2, P.block | 0), bw = Math.ceil(f.w / B), bh = Math.ceil(f.h / B), d = f.data, pd = prev ? prev.data : null;
  const p = P.amount * 0.25;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    if (r() >= p) continue;
    const kind = r(), x0 = bx * B, y0 = by * B, x1 = Math.min(f.w, x0 + B), y1 = Math.min(f.h, y0 + B);
    if (kind < 0.3 && pd) {                                      // stuck: block from last output frame
      for (let y = y0; y < y1; y++) { const i = (y * f.w + x0) * 4; d.set(pd.subarray(i, i + (x1 - x0) * 4), i); }
    } else if (kind < 0.55) {                                    // wrong vector: block copied from a random nearby spot
      const dx = Math.round((r() - 0.5) * B * 6), dy = Math.round((r() - 0.5) * B * 6), src = pd || d;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const j = (clamp(y + dy, 0, f.h - 1) * f.w + clamp(x + dx, 0, f.w - 1)) * 4, i = (y * f.w + x) * 4;
        d[i] = src[j]; d[i + 1] = src[j + 1]; d[i + 2] = src[j + 2];
      }
    } else if (kind < 0.8) {                                     // quantise crunch: 4x4 cells averaged + posterised
      const q = 24 + Math.floor(r() * 40);
      for (let cy = y0; cy < y1; cy += 4) for (let cx = x0; cx < x1; cx += 4) {
        let sr = 0, sg = 0, sb = 0, n = 0;
        for (let y = cy; y < Math.min(y1, cy + 4); y++) for (let x = cx; x < Math.min(x1, cx + 4); x++) { const i = (y * f.w + x) * 4; sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++; }
        const R = Math.round(sr / n / q) * q, G = Math.round(sg / n / q) * q, Bc = Math.round(sb / n / q) * q;
        for (let y = cy; y < Math.min(y1, cy + 4); y++) for (let x = cx; x < Math.min(x1, cx + 4); x++) { const i = (y * f.w + x) * 4; d[i] = clamp(R, 0, 255); d[i + 1] = clamp(G, 0, 255); d[i + 2] = clamp(Bc, 0, 255); }
      }
    } else {                                                     // colour bleed: chroma smeared from the block's first column
      for (let y = y0; y < y1; y++) {
        const k = (y * f.w + x0) * 4, cr = d[k], cg = d[k + 1], cb = d[k + 2], cl = cr * 0.299 + cg * 0.587 + cb * 0.114;
        for (let x = x0; x < x1; x++) {
          const i = (y * f.w + x) * 4, l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
          d[i] = clamp(l + (cr - cl), 0, 255); d[i + 1] = clamp(l + (cg - cl), 0, 255); d[i + 2] = clamp(l + (cb - cl), 0, 255);
        }
      }
    }
  }
  return f;
}
// Tear: horizontal band slips + RGB split.
function tear(f, P, r) {
  const d = f.data, src = new Uint8Array(d), w = f.w, h = f.h;
  const split = Math.round(P.amount * w * 0.012), bands = 1 + Math.floor(P.amount * 6);
  const shift = new Int32Array(h);
  for (let b = 0; b < bands; b++) {
    if (r() > 0.4 + P.amount * 0.5) continue;
    const y0 = Math.floor(r() * h), bh = 2 + Math.floor(r() * h * 0.08 * (0.5 + P.amount)), s = Math.round((r() - 0.5) * w * 0.25 * P.amount);
    for (let y = y0; y < Math.min(h, y0 + bh); y++) shift[y] += s;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x - shift[y], i = (y * w + x) * 4;
    d[i] = src[(y * w + clamp(sx - split, 0, w - 1)) * 4];
    d[i + 1] = src[(y * w + clamp(sx, 0, w - 1)) * 4 + 1];
    d[i + 2] = src[(y * w + clamp(sx + split, 0, w - 1)) * 4 + 2];
  }
  return f;
}
// Pixel sort: runs of pixels inside a brightness window are sorted (rows or columns).
function pixelSort(f, P, field) {
  const w = f.w, h = f.h, d = f.data, lo = (P.lo == null ? 0.25 : P.lo) * 255, hi = (P.hi == null ? 0.85 : P.hi) * 255;
  const vertical = P.dir === "down", minMove = P.motionOnly ? 0.75 : -1;
  const lines = vertical ? w : h, len = vertical ? h : w;
  const lum = (i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  const moved = (x, y) => {
    if (minMove < 0 || !field) return true;
    const k = Math.min(field.bh - 1, Math.floor(y / field.block)) * field.bw + Math.min(field.bw - 1, Math.floor(x / field.block));
    return Math.abs(field.mx[k]) + Math.abs(field.my[k]) > minMove;
  };
  const run = [];
  for (let l = 0; l < lines; l++) {
    let start = -1;
    for (let p = 0; p <= len; p++) {
      const x = vertical ? l : p, y = vertical ? p : l, i = (y * w + x) * 4;
      const inside = p < len && moved(x, y) && (() => { const v = lum(i); return v >= lo && v <= hi; })();
      if (inside && start < 0) start = p;
      if (!inside && start >= 0) {
        const n = Math.min(p - start, Math.max(2, Math.round(len * (0.08 + 0.9 * P.amount))));
        run.length = 0;
        for (let q = start; q < start + n; q++) { const k = vertical ? (q * w + l) * 4 : (l * w + q) * 4; run.push([lum(k), d[k], d[k + 1], d[k + 2]]); }
        run.sort((a, b) => a[0] - b[0]);
        for (let q = 0; q < n; q++) { const k = vertical ? ((start + q) * w + l) * 4 : (l * w + start + q) * 4; d[k] = run[q][1]; d[k + 1] = run[q][2]; d[k + 2] = run[q][3]; }
        start = -1;
      }
    }
  }
  return f;
}

// ---------- cut detection ----------
function histogram(a) {
  const hst = new Float32Array(32);
  for (let i = 0; i < a.y.length; i++) hst[Math.min(31, a.y[i] >> 3)]++;
  for (let i = 0; i < 32; i++) hst[i] /= a.y.length;
  return hst;
}
// returns 0..1 change score between two analysed frames (histogram distance + mean pixel difference)
function cutScore(a, b) {
  const ha = histogram(a), hb = histogram(b);
  let dh = 0; for (let i = 0; i < 32; i++) dh += Math.abs(ha[i] - hb[i]);
  let dp = 0; for (let i = 0; i < a.y.length; i++) dp += Math.abs(a.y[i] - b.y[i]);
  return Math.min(1, dh * 0.5 * 0.6 + (dp / a.y.length / 255) * 1.6);
}
// cut frame indices (the first frame of each new shot) from a list of analysed frames
function findCuts(analysed, threshold) {
  const t = threshold == null ? 0.35 : threshold, cuts = [];
  for (let i = 1; i < analysed.length; i++) if (cutScore(analysed[i - 1], analysed[i]) > t && (!cuts.length || i - cuts[cuts.length - 1] > 2)) cuts.push(i);
  return cuts;
}

// ---------- effects ----------
// Each effect: defaults + a frame step. Params are 0..1 unless noted. Ranges are [in, out) in frame indices.
const EFFECTS = {
  melt:  { name: "Melt",        help: "Keyframe drop: the old picture keeps its pixels and is dragged by the new motion.", defaults: { amount: 1, residual: 0.15, block: 16, smooth: false } },
  bloom: { name: "Bloom",       help: "Repeats one frame's motion so pixels pour out in one direction.", defaults: { amount: 1, repeat: 1, block: 16, smooth: true, residual: 0 } },
  drift: { name: "Drift",       help: "Motion builds up and fades slowly, for a liquid trail.", defaults: { amount: 0.8, decay: 0.85, block: 16, smooth: true, residual: 0.1 } },
  swap:  { name: "Vector swap", help: "Motion from a second clip drives this clip's pixels.", defaults: { amount: 1, block: 16, smooth: true, residual: 0 } },
  rot:   { name: "Block rot",   help: "Macroblock errors: stuck blocks, wrong vectors, colour bleed, crunch.", defaults: { amount: 0.35, block: 16 } },
  tear:  { name: "Tear",        help: "Row slips and RGB split.", defaults: { amount: 0.4 } },
  sort:  { name: "Pixel sort",  help: "Sorts runs of pixels by brightness.", defaults: { amount: 0.4, lo: 0.25, hi: 0.85, dir: "right", motionOnly: false } }
};
const MOTION_FX = new Set(["melt", "bloom", "drift", "swap"]);

// ---------- 2.0: keyframes and mosh masks ----------
// keys: [[frame, value 0..1], ...] (any order). Linear between keys, flat before the first / after the last.
// No keys = 1 (full strength). Multiplies the layer's Amount.
function envelope(keys, i) {
  if (!keys || !keys.length) return 1;
  const k = keys.slice().sort((a, b) => a[0] - b[0]);
  if (i <= k[0][0]) return clamp(k[0][1], 0, 1);
  for (let j = 1; j < k.length; j++) if (i <= k[j][0]) { const a = k[j - 1], b = k[j], t = (i - a[0]) / Math.max(1e-9, b[0] - a[0]); return clamp(a[1] + (b[1] - a[1]) * t, 0, 1); }
  return clamp(k[k.length - 1][1], 0, 1);
}
// Mosh mask (like Datamosh "Mosh Maps"): where the layer acts, 0..1 per pixel, from the REAL frame.
//   bright / dark: by brightness (from..to);  centre: an oval in the middle (size, soft);  moving: where motion is;
//   map: a greyscale picture the user loads ({ w, h, data: Float32Array 0..1 }), stretched to the frame.
// invert flips it. Returns null when the layer has no mask.
const MASKS = {
  none:   { name: "Everywhere" },
  bright: { name: "Bright areas" },
  dark:   { name: "Dark areas" },
  centre: { name: "Centre (keep edges clean)" },
  edges:  { name: "Edges (keep centre clean)" },
  moving: { name: "Moving areas" },
  map:    { name: "Mosh map picture" },
};
function smooth01(a, b, v) { if (b <= a) return v >= a ? 1 : 0; const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function maskFor(mk, f, field) {
  if (!mk || !mk.kind || mk.kind === "none") return null;
  const { w, h, data: d } = f, m = new Float32Array(w * h);
  const lo = mk.lo == null ? 0.45 : mk.lo, hi = mk.hi == null ? 0.75 : mk.hi;
  if (mk.kind === "bright" || mk.kind === "dark") {
    for (let i = 0, j = 0; i < m.length; i++, j += 4) { const l = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) / 255, v = smooth01(lo, Math.max(lo + 0.02, hi), l); m[i] = mk.kind === "bright" ? v : 1 - v; }
  } else if (mk.kind === "centre" || mk.kind === "edges") {
    const r = mk.size == null ? 0.35 : mk.size, soft = Math.max(0.02, mk.soft == null ? 0.15 : mk.soft);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x / w - 0.5) / 0.5, dy = (y / h - 0.5) / 0.5, dd = Math.sqrt(dx * dx + dy * dy), v = 1 - smooth01(r * 2, r * 2 + soft * 2, dd);
      m[y * w + x] = mk.kind === "centre" ? v : 1 - v;
    }
  } else if (mk.kind === "moving") {
    if (!field) return null;
    const t = mk.lo == null ? 0.5 : mk.lo * 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = Math.min(field.bh - 1, Math.floor(y / field.block)) * field.bw + Math.min(field.bw - 1, Math.floor(x / field.block));
      m[y * w + x] = smooth01(t, t + 1.5, Math.abs(field.mx[k]) + Math.abs(field.my[k]));
    }
  } else if (mk.kind === "map") {
    const p = mk.picture; if (!p || !p.data) return null;
    for (let y = 0; y < h; y++) { const sy = Math.min(p.h - 1, Math.floor(y * p.h / h)); for (let x = 0; x < w; x++) m[y * w + x] = p.data[sy * p.w + Math.min(p.w - 1, Math.floor(x * p.w / w))]; }
  } else return null;
  if (mk.invert) for (let i = 0; i < m.length; i++) m[i] = 1 - m[i];
  return m;
}
// dst = base + (dst - base) * m * k   (per pixel, in place)
function blendMasked(dst, base, m, k) {
  const o = dst.data, b = base.data;
  for (let i = 0, p = 0; p < o.length; i++, p += 4) { const t = (m ? m[i] : 1) * k; if (t >= 1) continue; for (let c = 0; c < 3; c++) o[p + c] = b[p + c] + (o[p + c] - b[p + c]) * t; }
  return dst;
}

// A render plan: layers = [{ fx, in, out, params, seed, keys?, mask? }]. Motion effects (one active at a time, last wins) rebuild the
// frame from the previous output; glitch effects run after, in order.
function createMosher(plan) {
  // plan.scale: render size / full size (preview proxies), so block sizes look the same at any size
  const sc = plan.scale || 1;
  const layers = (plan.layers || []).map((l) => {
    const params = { ...EFFECTS[l.fx].defaults, ...(l.params || {}) };
    if (params.block) params.block = Math.max(2, Math.round(params.block * sc));
    return { ...l, params };
  });
  const seed = plan.seed >>> 0 || 1;
  let prevReal = null, prevA = null, prevOut = null, frozen = null, acc = null, prevIndex = -2;

  function reset() { prevReal = prevA = prevOut = frozen = acc = null; prevIndex = -2; }

  // frame: real frame i. swapFrame/swapPrev (optional): frames of the second clip for Vector swap.
  function step(frame, i, extra) {
    if (i !== prevIndex + 1) reset();                         // seek: start clean
    const a = analyse(frame), r = rng(seed * 7919 + i * 104729);
    const active = layers.filter((l) => i >= l.in && i < l.out);
    const mo = active.filter((l) => MOTION_FX.has(l.fx)).pop();
    let out;
    let field = null;
    if (mo && prevOut) {
      const P = mo.params, k = P.amount * envelope(mo.keys, i);
      if (mo.fx === "swap" && extra && extra.swapA && extra.swapPrevA) field = motion(extra.swapPrevA, extra.swapA, P.block);
      else if (i === mo.in && mo.fx === "melt") field = zeroField(frame, P.block);   // dropped keyframe: hold the old picture
      else field = motion(prevA, a, P.block);
      if (mo.fx === "bloom") {
        if (!frozen || frozen.layer !== mo) frozen = { layer: mo, field: scaleField(field, P.repeat || 1) };
        field = frozen.field;
      } else frozen = null;
      if (mo.fx === "drift") { acc = acc && acc.bw === field.bw && acc.bh === field.bh ? addField(acc, field, P.decay) : field; field = acc; } else acc = null;
      const pred = compensate(prevOut, field, P.smooth);
      if (P.residual > 0 && mo.fx !== "swap") addResidual(pred, frame, compensate(prevReal, field, P.smooth), P.residual);
      const m = maskFor(mo.mask, frame, field);
      out = m ? blendMasked(pred, frame, m, k) : k >= 1 ? pred : mixInto(copy(frame), pred, k);
    } else {
      frozen = null; acc = null;
      out = copy(frame);
    }
    for (const l of active) {
      if (MOTION_FX.has(l.fx)) continue;
      const env = envelope(l.keys, i);
      if (env <= 0) continue;
      const lr = rng((l.seed || 0) * 31 + seed * 7919 + i * 104729);
      const P = env < 1 ? { ...l.params, amount: l.params.amount * env } : l.params;
      const m = l.mask && l.mask.kind && l.mask.kind !== "none" ? maskFor(l.mask, frame, field || (prevA ? motion(prevA, a, 16) : null)) : null;
      const before = m ? copy(out) : null;
      if (l.fx === "rot") blockRot(out, prevOut, P, lr);
      else if (l.fx === "tear") tear(out, P, lr);
      else if (l.fx === "sort") pixelSort(out, P, field || (prevA ? motion(prevA, a, 16) : null));
      if (m) blendMasked(out, before, m, 1);
    }
    prevReal = frame; prevA = a; prevOut = out; prevIndex = i;
    return out;
  }
  return { step, reset, layers };
}

// ---------- looks ----------
// A look builds layers from the clip's length and its cuts. "cut" looks mosh N frames after every cut (or from 1/3 in
// when the clip has no cut); "whole" looks run over the whole clip.
const LOOKS = [
  { id: "classic-melt",  name: "Classic Melt",   at: "cut",   len: 45, layers: [{ fx: "melt" }] },
  { id: "liquid-cut",    name: "Liquid Cut",     at: "cut",   len: 60, layers: [{ fx: "melt", params: { smooth: true, residual: 0.08 } }] },
  { id: "hard-melt",     name: "Hard Melt",      at: "cut",   len: 90, layers: [{ fx: "melt", params: { amount: 1, residual: 0.3, block: 8 } }] },
  { id: "bloom-pour",    name: "Bloom Pour",     at: "cut",   len: 40, layers: [{ fx: "bloom" }] },
  { id: "bloom-storm",   name: "Bloom Storm",    at: "cut",   len: 30, layers: [{ fx: "bloom", params: { repeat: 2 } }, { fx: "rot", params: { amount: 0.2 } }] },
  { id: "drift-ghost",   name: "Drift Ghost",    at: "whole",          layers: [{ fx: "drift", params: { amount: 0.6, decay: 0.7 } }] },
  { id: "oil-slick",     name: "Oil Slick",      at: "whole",          layers: [{ fx: "drift", params: { amount: 0.9, decay: 0.92, residual: 0.05 } }] },
  { id: "broken-stream", name: "Broken Stream",  at: "whole",          layers: [{ fx: "rot", params: { amount: 0.25 } }, { fx: "tear", params: { amount: 0.25 } }] },
  { id: "vhs-rot",       name: "VHS Rot",        at: "whole",          layers: [{ fx: "rot", params: { amount: 0.15, block: 8 } }, { fx: "tear", params: { amount: 0.55 } }] },
  { id: "crunch",        name: "Crunch",         at: "whole",          layers: [{ fx: "rot", params: { amount: 1, block: 32 } }] },
  { id: "sorted-ghost",  name: "Sorted Ghost",   at: "whole",          layers: [{ fx: "drift", params: { amount: 0.5, decay: 0.6 } }, { fx: "sort", params: { amount: 0.3, motionOnly: true } }] },
  { id: "rain-sort",     name: "Rain Sort",      at: "whole",          layers: [{ fx: "sort", params: { amount: 0.5, dir: "down", lo: 0.35, hi: 1 } }] },
  { id: "melt-tear",     name: "Melt + Tear",    at: "cut",   len: 50, layers: [{ fx: "melt" }, { fx: "tear", params: { amount: 0.35 } }] },
  { id: "datastorm",     name: "Datastorm",      at: "cut",   len: 60, layers: [{ fx: "melt", params: { residual: 0.2 } }, { fx: "rot", params: { amount: 0.18 } }, { fx: "tear", params: { amount: 0.25 } }] },
  { id: "swap-dream",    name: "Vector Dream",   at: "whole",          layers: [{ fx: "swap" }], needsSwap: true },
  { id: "clean",         name: "Clean (no mosh)", at: "whole",         layers: [] }
];
function lookLayers(look, frames, cuts, opts) {
  const o = opts || {}, scale = o.length || 1, out = [];
  const starts = look.at === "cut" ? (cuts && cuts.length ? cuts : [Math.floor(frames / 3)]) : [0];
  for (const s of starts) {
    const end = look.at === "cut" ? Math.min(frames, s + Math.round(look.len * scale)) : frames;
    look.layers.forEach((l, k) => out.push({ fx: l.fx, in: s, out: end, params: { ...(l.params || {}), ...(o.params || {}) }, seed: k + 1 }));
  }
  return out;
}

// ---------- 2.0: follow the beat ----------
// level: loudness per video frame (0..1). Returns keys that jump up on each beat and fall back, between floor and 1.
function beatKeys(level, from, to, o) {
  o = o || {};
  const floor = o.floor == null ? 0.15 : o.floor, fall = o.fall == null ? 0.82 : o.fall, keys = [];
  let avg = 0, env = 0;
  for (let i = from; i < to && i < level.length; i++) {
    const v = level[i] || 0, rise = Math.max(0, v - avg);
    avg = avg * 0.9 + v * 0.1;
    env = Math.max(env * fall, Math.min(1, rise * (o.gain || 4)));
    keys.push([i, Math.round((floor + (1 - floor) * env) * 1000) / 1000]);
  }
  return keys;
}

// ---------- 2.2: follow one part of the song ----------
// Loudness -> keyframes, for parts that are held rather than hit: strength rises with the part and lets go gently.
function levelKeys(level, from, to, o) {
  o = o || {};
  const floor = o.floor == null ? 0.05 : o.floor, fall = o.fall == null ? 0.88 : o.fall, keys = [];
  let env = 0;
  for (let i = from; i < to && i < level.length; i++) {
    env = Math.max(env * fall, Math.min(1, Math.max(0, (level[i] || 0) - 0.06) * (o.gain || 1.5)));
    keys.push([i, Math.round((floor + (1 - floor) * env) * 1000) / 1000]);
  }
  return keys;
}
const FOLLOW = {
  all: { name: "Whole sound", keys: beatKeys }, drums: { name: "Drums", keys: beatKeys }, bass: { name: "Bass", keys: levelKeys },
  vocals: { name: "Vocals", keys: levelKeys }, other: { name: "Other instruments", keys: levelKeys }
};

module.exports = {
  envelope, maskFor, blendMasked, beatKeys, levelKeys, FOLLOW, MASKS,
  EFFECTS, LOOKS, MOTION_FX, createMosher, lookLayers, findCuts, cutScore, analyse, motion, compensate, zeroField,
  blockRot, tear, pixelSort, rng, blank, copy
};
