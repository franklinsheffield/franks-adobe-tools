"use strict";
// Depth AI: one picture -> how near every point is, worked out on this computer. Used by every Lab app that needs depth.
// Canonical copy: shared/depth-ai/. Copies are made by tools/sync-depth-ai.js. How it was scored: shared/depth-ai/README.md.
// Model: Depth Anything V2 Small. Code and weights are Apache-2.0, so a paid app may use them; its Base, Large and Giant sizes may NOT be used.
// Plain Node, no Electron and no runtime in here: read() gets a run({ w, h, data }) function (depth-host.js has the real one).
//   read(img, run, { quality }) -> { w, h, data }   near = high, no fixed range. quality: "fine" (two readings) or "fast" (one)
//   range(d) / fit(d, range, w, h)                  -> Float32Array w x h, 0 far .. 1 near, with edges as sharp as the picture
//   new Steady(range).next(reading, img)            -> the same for clips: one range for the whole clip, and no flicker
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const MODEL = {
  name: "Depth Anything V2 Small", licence: "Apache-2.0", file: "depth-anything-v2-small-fp16.onnx",
  url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_fp16.onnx",
  bytes: 49642442, sha256: "2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04"
};
const STEP = 14, COARSE = 0.357e6, FINE = 0.787e6;   // points per reading. By area, not by side: a very wide picture would otherwise run out of memory
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- sizes and pixels ----------
function sizeFor(w, h, area) {
  const r = clamp(w / h, 1 / 6, 6), side = (v) => Math.max(STEP, Math.round(v / STEP) * STEP);
  return { w: side(Math.sqrt(area * r)), h: side(Math.sqrt(area / r)) };
}
// which source points make up each target point, and how much: an average when shrinking, a blend when enlarging
function taps(n, N) {
  const k = N / n, r = Math.max(1, k), out = [];
  for (let x = 0; x < n; x++) {
    const X = (x + 0.5) * k - 0.5, at = [], wt = []; let t = 0;
    for (let u = Math.ceil(X - r); u <= X + r; u++) { const g = 1 - Math.abs(u - X) / r; if (g > 0) { at.push(clamp(u, 0, N - 1)); wt.push(g); t += g; } }
    out.push({ at, wt: wt.map((g) => g / t) });
  }
  return out;
}
function resize(f, w, h, W, H, ch) {
  ch = ch || 1; if (w === W && h === H) return Float32Array.from(f);
  const X = taps(W, w), Y = taps(H, h), T = new Float32Array(W * h * ch), out = new Float32Array(W * H * ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { const { at, wt } = X[x], o = (y * W + x) * ch; for (let i = 0; i < at.length; i++) { const s = (y * w + at[i]) * ch; for (let c = 0; c < ch; c++) T[o + c] += f[s + c] * wt[i]; } }
  for (let y = 0; y < H; y++) { const { at, wt } = Y[y], o = y * W * ch; for (let i = 0; i < at.length; i++) { const s = at[i] * W * ch, g = wt[i]; for (let x = 0; x < W * ch; x++) out[o + x] += T[s + x] * g; } }
  return out;
}
// img { w, h, data: RGBA } -> 0..1 colours. See-through parts count as light grey
function colours(img) {
  const d = img.data || img.d, n = img.w * img.h, c = Math.round(d.length / n), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = c > 3 ? d[i * c + 3] / 255 : 1; for (let k = 0; k < 3; k++) out[i * 3 + k] = d[i * c + (c > 2 ? k : 0)] / 255 * a + 0.9 * (1 - a); }
  return out;
}
function tensor(rgb, W, H, w, h) {
  const p = resize(rgb, W, H, w, h, 3), n = w * h, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) data[c * n + i] = (p[i * 3 + c] - MEAN[c]) / STD[c];
  return { w, h, data };
}

// ---------- reading ----------
// Every how many points to look at, for about `want` of them. Never in step with the width w, or only a few columns would be seen
function stride(n, want, w) { const gcd = (a, b) => (b ? gcd(b, a % b) : a); let s = Math.max(1, Math.floor(n / want)); while (s > 1 && gcd(s, w) > 1) s++; return s; }
// a and b for which a * x + b comes closest to y, hardly bothered by points that disagree. wt: how much each point counts, w: the width
function match(x, y, wt, w) {
  const n = x.length, step = stride(n, 40000, w || 1); let a = 1, b = 0, soft = null;
  for (let pass = 0; pass < 4; pass++) {
    let s = 0, sx = 0, sy = 0, xx = 0, xy = 0;
    for (let i = 0, j = 0; i < n; i += step, j++) { const g = (wt ? wt[i] : 1) * (soft ? soft[j] : 1); s += g; sx += g * x[i]; sy += g * y[i]; xx += g * x[i] * x[i]; xy += g * x[i] * y[i]; }
    const det = s * xx - sx * sx; if (!(Math.abs(det) > 1e-12)) return { a: 1, b: s > 0 ? (sy - sx) / s : 0 };
    a = (s * xy - sx * sy) / det; b = (sy - a * sx) / s;
    const e = []; for (let i = 0; i < n; i += step) e.push(Math.abs(a * x[i] + b - y[i]));
    const mid = Float32Array.from(e).sort()[e.length >> 1] + 1e-6; soft = e.map((v) => 1 / Math.max(v, mid));
  }
  return { a, b };
}
// The coarse reading gets the whole scene right, the fine one sees thin and small things. Their average beats both.
async function read(img, run, o) {
  const rgb = colours(img), one = (area) => { const s = sizeFor(img.w, img.h, area); return run(tensor(rgb, img.w, img.h, s.w, s.h)); };
  const c = await one(COARSE); if (o && o.quality === "fast") return { w: c.w, h: c.h, data: Float32Array.from(c.data) };
  const f = await one(FINE), L = resize(c.data, c.w, c.h, f.w, f.h), { a, b } = match(f.data, L, null, f.w), data = new Float32Array(L.length);
  if (!(a > 0)) return { w: c.w, h: c.h, data: Float32Array.from(c.data) };   // the two disagree on which way is near: keep the safer one
  for (let i = 0; i < data.length; i++) data[i] = (L[i] + a * f.data[i] + b) / 2;
  return { w: f.w, h: f.h, data };
}

// ---------- 0 far .. 1 near ----------
// the values that become 0 and 1: all but the last 1% at each end. Give several readings of a clip to get one range for all of it
function range(list) {
  const all = []; for (const d of [].concat(list)) for (let i = 0, s = stride(d.data.length, 20000, d.w); i < d.data.length; i += s) all.push(d.data[i]);
  const v = Float32Array.from(all).sort(), lo = v[Math.floor(v.length * 0.01)], hi = v[Math.min(v.length - 1, Math.floor(v.length * 0.99))];
  return { lo, hi: hi - lo > 1e-6 ? hi : lo + 1 };
}
function slide(src, dst, n, stride, off, r, max) {   // lowest or highest value within r points, along one line
  for (let i = 0; i < n; i++) { let v = src[off + i * stride]; for (let j = Math.max(0, i - r), e = Math.min(n - 1, i + r); j <= e; j++) { const q = src[off + j * stride]; if (max ? q > v : q < v) v = q; } dst[off + i * stride] = v; }
}
function extreme(D, w, h, r, max) {
  const T = new Float32Array(D.length), o = new Float32Array(D.length);
  for (let y = 0; y < h; y++) slide(D, T, w, 1, y * w, r, max);
  for (let x = 0; x < w; x++) slide(T, o, h, w, x, r, max);
  return o;
}
// The model's edges are a soft ramp a few points wide. Where there is a real step, every point of the ramp joins the nearer side of it.
// Slopes (a floor, a wall seen at an angle) are far flatter than a step and stay smooth.
function snap(D, w, h, r, passes) {
  const slope = 2.5 * (2 * r + 1) / Math.min(w, h);
  for (let p = 0; p < passes; p++) {
    const lo = extreme(D, w, h, r, false), hi = extreme(D, w, h, r, true);
    for (let i = 0; i < D.length; i++) {
      const gap = hi[i] - lo[i]; if (gap <= slope) continue;
      const mid = (hi[i] + lo[i]) / 2, s = clamp((gap / (mid + 0.05) - 0.04) / 0.08, 0, 1) * clamp(gap / slope - 1, 0, 1);
      D[i] += s * ((D[i] > mid ? hi[i] : lo[i]) - D[i]);
    }
  }
  return D;
}
function fit(d, rg, w, h) {
  const g = rg || range(d), D = resize(d.data, d.w, d.h, w, h), k = 1 / (g.hi - g.lo);
  for (let i = 0; i < D.length; i++) D[i] = clamp((D[i] - g.lo) * k, 0, 1);
  return snap(D, w, h, clamp(Math.round(w / d.w), 1, 6), 3);
}

// ---------- clips ----------
// Frame after frame in order. The model judges every frame afresh, so its scale wanders and still things shimmer. Each reading is matched
// to the one before it on the parts of the picture that did not change, and those parts also keep 60% of the value they had.
class Steady {
  constructor(rg) { this.rg = rg; this.old = null; this.rgb = null; }
  next(d, img) {
    const { lo, hi } = this.rg, k = 1 / (hi - lo), n = d.data.length, D = new Float32Array(n), rgb = resize(colours(img), img.w, img.h, d.w, d.h, 3);
    for (let i = 0; i < n; i++) D[i] = (d.data[i] - lo) * k;
    if (this.old && this.old.length === n) {
      const still = new Float32Array(n); let sum = 0;
      for (let i = 0; i < n; i++) { const j = i * 3, e = (Math.abs(rgb[j] - this.rgb[j]) + Math.abs(rgb[j + 1] - this.rgb[j + 1]) + Math.abs(rgb[j + 2] - this.rgb[j + 2])) / 0.08; still[i] = Math.exp(-e * e); sum += still[i]; }
      if (sum / n > 0.05) {   // less than that is a cut to another shot: start again
        const m = match(D, this.old, still, d.w), a = 1 + (clamp(m.a, 0.7, 1.4) - 1) * 0.9, b = m.b * 0.9;   // 90%: small errors fade instead of piling up
        for (let i = 0; i < n; i++) { const v = D[i] * a + b, g = 0.6 * still[i]; D[i] = v * (1 - g) + this.old[i] * g; }
      }
    }
    this.old = D; this.rgb = rgb;
    return { w: d.w, h: d.h, data: D };   // already 0..1: use fit(it, UNIT, w, h)
  }
}
const UNIT = { lo: 0, hi: 1 };

// ---------- the model file ----------
const modelPath = (dir) => path.join(dir, MODEL.file);
const hasModel = (dir) => { try { return fs.statSync(modelPath(dir)).size === MODEL.bytes; } catch (e) { return false; } };
// Downloads the weights once, checks them, and only then puts them in place: a broken download never counts as installed
async function ensureModel(dir, onProgress, fetchImpl, stallMs) {
  const file = modelPath(dir); if (hasModel(dir)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const part = file + ".part", fd = fs.openSync(part, "w"), hash = crypto.createHash("sha256"), ctl = new AbortController(); let got = 0, timer = null, giveUp;
  const stalled = new Promise((_, no) => { giveUp = no; }); stalled.catch(() => {});
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { giveUp(new Error("no answer from the download server")); ctl.abort(); }, stallMs || 20000); };   // never hang on a dead connection
  try {
    alive(); const res = await Promise.race([(fetchImpl || fetch)(MODEL.url, { signal: ctl.signal }), stalled]);
    if (!res.ok) throw new Error("the download server answered " + res.status);
    const it = res.body[Symbol.asyncIterator]();
    for (;;) { alive(); const { done, value } = await Promise.race([it.next(), stalled]); if (done) break; fs.writeSync(fd, value); hash.update(value); got += value.length; if (onProgress) onProgress(got / MODEL.bytes); }
  } catch (e) { fs.closeSync(fd); fs.rmSync(part, { force: true }); throw new Error("Could not download the AI depth model (" + e.message + "). It needs the internet once."); } finally { clearTimeout(timer); }
  fs.closeSync(fd);
  if (got !== MODEL.bytes || hash.digest("hex") !== MODEL.sha256) { fs.rmSync(part, { force: true }); throw new Error("The AI depth model download was incomplete or changed. Try again."); }
  fs.renameSync(part, file); return file;
}

module.exports = { MODEL, COARSE, FINE, UNIT, sizeFor, resize, match, read, range, snap, fit, Steady, ensureModel, hasModel, modelPath };
