"use strict";
// Finds the target of an effect (the object it works on) and how deep every part of the picture is. No DOM, no Electron:
// run(model id, inputs) -> outputs is given by the caller, so the tests can use a pretend model.
//   IS-Net cuts out the main subject; SlimSAM finds the object under a click, and takes over where IS-Net picks something else.
// On a clip the target is followed: each frame starts from the neighbouring frame's cut-out, so it stays on the same object,
// and small flicker between frames is averaged away. Results are kept per frame, so dials, preview and export share them.
const Raster = require("./raster.js"), Tone = require("./tone.js");
const SIDE = 1024, KEEP = 1024, STRIDE = 4;
const keyOf = (point) => (point ? point.x + "," + point.y + "," + (point.at || 0) : "auto");
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// bilinear resize of a one-channel picture
function scale(f, w, h, W, H) {
  if (w === W && h === H) return Float32Array.from(f);
  const out = new Float32Array(W * H), bx = Math.max(1, Math.floor(w / W)), by = Math.max(1, Math.floor(h / H));
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + 0.5) * h / H - 0.5, 0, h - 1);
    for (let x = 0; x < W; x++) {
      const fx = clamp((x + 0.5) * w / W - 0.5, 0, w - 1); let sum = 0;
      for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {   // a few samples when shrinking a lot
        const px = clamp(fx + i - (bx - 1) / 2, 0, w - 1), py = clamp(fy + j - (by - 1) / 2, 0, h - 1), x0 = px | 0, y0 = py | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = px - x0, ty = py - y0;
        sum += (f[y0 * w + x0] * (1 - tx) + f[y0 * w + x1] * tx) * (1 - ty) + (f[y1 * w + x0] * (1 - tx) + f[y1 * w + x1] * tx) * ty;
      }
      out[y * W + x] = sum / (bx * by);
    }
  }
  return out;
}
function crop(img, b) {
  const w = b.r - b.l, h = b.b - b.t, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(img.data.subarray(((b.t + y) * img.w + b.l) * 4, ((b.t + y) * img.w + b.r) * 4), y * w * 4);
  return { w, h, c: 4, data };
}
function planes(img, mean, std, W, H) {
  const d = new Float32Array(W * H * 3), n = W * H;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const i = (y * img.w + x) * 4, o = y * W + x; for (let c = 0; c < 3; c++) d[c * n + o] = (img.data[i + c] / 255 - mean[c]) / std[c]; }
  return { dims: [1, 3, H, W], data: d };
}
function box(m, w, h, pad) {
  let l = w, t = h, r = -1, b = -1, area = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 0.5) { area++; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  if (r < 0) return null;
  const p = Math.round(Math.max(r - l, b - t) * (pad || 0)) + (pad ? 8 : 0);
  return { l: Math.max(0, l - p), t: Math.max(0, t - p), r: Math.min(w, r + 1 + p), b: Math.min(h, b + 1 + p), area };
}
function overlap(a, b) { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { const x = a[k] > 0.5, y = b[k] > 0.5; if (x && y) i++; if (x || y) u++; } return u ? i / u : 0; }
// the point deepest inside a cut-out: a safe place to "click" on the next frame
function heart(m, w, h) {
  const d = new Float32Array(w * h); let best = -1, at = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; d[i] = m[i] > 0.5 ? Math.min(x ? d[i - 1] : 0, y ? d[i - w] : 0, x && y ? d[i - w - 1] : 0) + 1 : 0; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!d[i]) continue; d[i] = Math.min(d[i], (x < w - 1 ? d[i + 1] : 0) + 1, (y < h - 1 ? d[i + w] : 0) + 1); if (d[i] > best) { best = d[i]; at = i; } }
  return { x: at % w, y: (at / w) | 0 };
}
// keeps only the parts that touch the earlier cut-out, whole: a second person or object elsewhere never joins in, and nothing is cut off square
function near(m, ref, w, h) {
  const g = new Uint8Array(w * h), stack = []; for (let i = 0; i < g.length; i++) if (ref[i] > 0.5 && m[i] > 0.3) { g[i] = 1; stack.push(i); }
  while (stack.length) { const i = stack.pop(), x = i % w; for (const k of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (k >= 0 && k < g.length && !g[k] && m[k] > 0.3) { g[k] = 1; stack.push(k); } }
  const r = Math.max(3, Math.round(Math.max(w, h) / 80)), run = new Int32Array(Math.max(w, h));   // soft edges and hair around those parts stay
  const grow = (n, at) => { let last = -1e9; for (let i = 0; i < n; i++) { if (g[at(i)]) last = i; run[i] = last; } last = 1e9; for (let i = n - 1; i >= 0; i--) { if (g[at(i)] === 1) last = i; if (last - i <= r || i - run[i] <= r) g[at(i)] = g[at(i)] || 2; } for (let i = 0; i < n; i++) if (g[at(i)]) g[at(i)] = 1; };
  for (let y = 0; y < h; y++) grow(w, (i) => y * w + i);
  for (let x = 0; x < w; x++) grow(h, (i) => i * w + x);
  for (let i = 0; i < m.length; i++) if (!g[i]) m[i] = 0;
  return m;
}
// how the picture moved from a to b: blocks of a small grey copy are looked up in the earlier frame.
// Gives { carry(map): a map of frame a moved to where things are in frame b, same: 0..1 per pixel, how well the picture itself was found again }
function motion(a, b) {
  const { w, h } = b, k = Math.min(1, 256 / Math.max(w, h)), W = Math.max(16, Math.round(w * k)), H = Math.max(16, Math.round(h * k)), B = 8, R = 12, E = 3;
  const grey = (q) => { const o = Raster.resize(q, W, H).data, g = new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = (o[i * 4] * 2 + o[i * 4 + 1] * 5 + o[i * 4 + 2]) / 8; return g; }, A = grey(a), N = grey(b);
  const bw = Math.ceil(W / B), bh = Math.ceil(H / B), vx = new Float32Array(bw * bh), vy = new Float32Array(bw * bh);
  for (let q = 0; q < bh; q++) for (let p = 0; p < bw; p++) {
    const x0 = Math.max(0, p * B - E), x1 = Math.min(W, p * B + B + E), y0 = Math.max(0, q * B - E), y1 = Math.min(H, q * B + B + E); let best = Infinity;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (x0 + dx < 0 || y0 + dy < 0 || x1 + dx > W || y1 + dy > H) continue; let sum = (Math.abs(dx) + Math.abs(dy)) * 6;   // when in doubt, it stood still
      for (let y = y0; y < y1 && sum < best; y += 1) for (let x = x0, i = y * W + x, j = (y + dy) * W + x + dx; x < x1; x++, i++, j++) sum += Math.abs(N[i] - A[j]);
      if (sum < best) { best = sum; vx[q * bw + p] = dx; vy[q * bw + p] = dy; }
    }
  }
  const mid = (v) => v.map((_, i) => { const p = i % bw, q = (i / bw) | 0, l = []; for (let y = Math.max(0, q - 1); y <= Math.min(bh - 1, q + 1); y++) for (let x = Math.max(0, p - 1); x <= Math.min(bw - 1, p + 1); x++) l.push(v[y * bw + x]); l.sort((c, d) => c - d); return l[l.length >> 1]; });
  // one vector per pixel of the full frame, smooth between the blocks
  const field = (v) => { const o = new Float32Array(w * h), f = mid(v); for (let y = 0; y < h; y++) { const fy = clamp(((y + 0.5) * H / h) / B - 0.5, 0, bh - 1), y0 = fy | 0, y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0; for (let x = 0; x < w; x++) { const fx = clamp(((x + 0.5) * W / w) / B - 0.5, 0, bw - 1), x0 = fx | 0, x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0; o[y * w + x] = ((f[y0 * bw + x0] * (1 - tx) + f[y0 * bw + x1] * tx) * (1 - ty) + (f[y1 * bw + x0] * (1 - tx) + f[y1 * bw + x1] * tx) * ty) * w / W; } } return o; };
  const X = field(vx), Y = field(vy);
  const carry = (m) => { const o = new Float32Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const fx = clamp(x + X[i], 0, w - 1), fy = clamp(y + Y[i], 0, h - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0; o[i] = (m[y0 * w + x0] * (1 - tx) + m[y0 * w + x1] * tx) * (1 - ty) + (m[y1 * w + x0] * (1 - tx) + m[y1 * w + x1] * tx) * ty; } return o; };
  const light = (q) => { const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (q.data[i * 4] * 2 + q.data[i * 4 + 1] * 5 + q.data[i * 4 + 2]) / 8; return Tone.boxBlur(g, w, h, Math.max(1, Math.round(Math.max(w, h) / 400))); };
  const was = carry(light(a)), now = light(b), d = Tone.boxBlur(now.map((v, i) => Math.abs(v - was[i])), w, h, Math.max(2, Math.round(Math.max(w, h) / 150)));
  return { carry, same: d.map((v) => Math.exp(-(v / 12) * (v / 12))) };
}

// takes away small loose bits the model is not sure of (b = its running opinion), and faint smudges that touch nothing
function tidy(m, b, w, h) {
  const seen = new Uint8Array(m.length), parts = []; let most = 0;
  for (let s = 0; s < m.length; s++) {
    if (seen[s] || m[s] <= 0.5) continue; const part = [s]; seen[s] = 1; let mind = 0;
    for (let q = 0; q < part.length; q++) { const i = part[q], x = i % w; mind += b[i]; for (const k of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (k >= 0 && k < m.length && !seen[k] && m[k] > 0.5) { seen[k] = 1; part.push(k); } }
    parts.push({ part, mind: mind / part.length }); most = Math.max(most, part.length);
  }
  if (!most) return m;
  const keep = new Float32Array(m.length); for (const p of parts) if (p.part.length >= most * 0.05 || p.mind > 0.8) for (const i of p.part) keep[i] = 1;
  return near(m, keep, w, h);
}

function create({ run, limit = 1200 }) {
  async function cutout(img, b) {
    const part = b ? crop(img, b) : img, t = planes(Raster.resize(part, SIDE, SIDE), [0.5, 0.5, 0.5], [1, 1, 1], SIDE, SIDE);
    const o = Object.values(await run("cutout", { "*": t }, 1))[0], got = scale(o.data.map((v) => clamp((v - 0.12) / 0.76, 0, 1)), SIDE, SIDE, part.w, part.h);
    if (!b) return got;
    const out = new Float32Array(img.w * img.h); for (let y = 0; y < part.h; y++) out.set(got.subarray(y * part.w, (y + 1) * part.w), (b.t + y) * img.w + b.l);
    return out;
  }
  // the object at some points, or inside a box; points in pixels of img
  async function pick(img, points, b, like) {
    const k = SIDE / Math.max(img.w, img.h), w = Math.round(img.w * k), h = Math.round(img.h * k);
    const e = await run("pickEncoder", { "*": planes(Raster.resize(img, w, h), [0.485, 0.456, 0.406], [0.229, 0.224, 0.225], SIDE, SIDE) });
    const pts = points.map((p) => [(p.x + 0.5) * k, (p.y + 0.5) * k]), labels = points.map(() => 1);
    if (b) { pts.push([b.l * k, b.t * k], [b.r * k, b.b * k]); labels.push(2, 3); }
    const o = await run("pickDecoder", { input_points: { dims: [1, 1, pts.length, 2], data: Float32Array.from(pts.flat()) }, input_labels: { type: "int64", dims: [1, 1, pts.length], data: BigInt64Array.from(labels, BigInt) },
      image_embeddings: e.image_embeddings, image_positional_embeddings: e.image_positional_embeddings });
    const d = o.pred_masks.dims, W = d[d.length - 1], H = d[d.length - 2], n = W * H, scores = Array.from(o.iou_scores.data);
    const uw = Math.round(W * w / SIDE), uh = Math.round(H * h / SIDE);
    const grab = (q) => { const u = new Float32Array(uw * uh); for (let y = 0; y < uh; y++) for (let x = 0; x < uw; x++) u[y * uw + x] = o.pred_masks.data[q * n + y * W + x]; return scale(u, uw, uh, img.w, img.h).map((v) => 1 / (1 + Math.exp(-v * 1.5))); };
    if (like) return scores.map((_, q) => grab(q)).map((m) => ({ m, v: overlap(m, like) })).sort((x, y) => y.v - x.v)[0].m;
    // a click on a button means the coat, not the button: a whole object wins when it is nearly as sure as the surest part
    const top = Math.max(...scores), size = (q) => { let a = 0; for (let i = 0; i < n; i++) if (o.pred_masks.data[q * n + i] > 0) a++; return a; }, most = 0.75 * (w / SIDE) * (h / SIDE) * n;
    const order = scores.map((v, q) => ({ v, q, a: size(q) })).filter((x) => x.v > top - 0.12 && (x.a < most || scores.length === 1)).sort((x, y) => y.a - x.a);
    return grab((order[0] || { q: scores.indexOf(top) }).q);
  }
  async function depthOf(img) {
    const r = img.w / img.h, snap = (v) => clamp(Math.round(v / 14) * 14, 518, 1036), w = snap(r >= 1 ? 518 * r : 518), h = snap(r >= 1 ? 518 : 518 / r);
    const o = Object.values(await run("depth", { "*": planes(Raster.resize(img, w, h), [0.485, 0.456, 0.406], [0.229, 0.224, 0.225], w, h) }))[0];
    return { w: o.dims[o.dims.length - 1], h: o.dims[o.dims.length - 2], raw: o.data };
  }
  // what is near to the camera: the split between near and far that separates the two best (Otsu)
  function foreground(d, w, h) {
    const H = new Uint32Array(256); let lo = Infinity, hi = -Infinity; for (const v of d.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const q = d.data.map((v) => (v - lo) / (hi - lo || 1)); for (const v of q) H[Math.round(v * 255)]++;
    let sum = 0, wb = 0, sb = 0, best = -1, cut = 0.5; for (let i = 0; i < 256; i++) sum += i * H[i];
    for (let i = 0; i < 256; i++) { wb += H[i]; if (!wb || wb === q.length) continue; sb += i * H[i]; const v = wb * (q.length - wb) * (sb / wb - (sum - sb) / (q.length - wb)) ** 2; if (v > best) { best = v; cut = (i + 0.5) / 255; } }
    return scale(q, d.w, d.h, w, h).map((v) => clamp((v - cut) * 14 + 0.5, 0, 1));
  }
  // ref = a neighbouring frame's cut-out of the same target; depth() = this frame's depth, only measured when it is needed
  async function find(img, point, ref, depth, auto) {
    const { w, h } = img, n = w * h;
    if (ref) {
      const b = box(ref, w, h, 0.18); if (!b) return Float32Array.from(ref);
      let best = null, v = 0;
      // the main subject is looked for afresh in every frame, so a small mistake is never carried along; a clicked object is looked for around where it was
      const more = [...(auto ? [async () => cutout(img)] : []), async () => cutout(img, b), async () => pick(img, [heart(ref, w, h)], box(ref, w, h, 0.03), ref), async () => foreground(await depth(), w, h)];
      for (const f of more) { const c = near(await f(), ref, w, h), k = overlap(c, ref); if (k > v) { best = c; v = k; } if (v > 0.72) break; }
      return v > 0.4 ? best : Float32Array.from(ref);   // nothing looks like the target any more: hold the last good cut-out
    }
    if (point) {
      const s = await pick(img, [{ x: point.x / 100 * (w - 1), y: point.y / 100 * (h - 1) }]), b = box(s, w, h, 0.18); if (!b) return s;
      const m = near(await cutout(img, b), s, w, h); return overlap(m, s) > 0.8 ? m : s;    // same object: IS-Net has the finer edge
    }
    const m = await cutout(img), b = box(m, w, h); if (b && b.area > n * 0.003) return m;
    return foreground(await depth(), w, h);   // nothing stands out by itself (a figure against black, for example)
  }

  const clips = new Map(); let count = 0;   // clip key -> { masks: target key -> frame -> { w, h, m }, depth: frame -> {...}, lo, hi }
  const store = (key) => { let c = clips.get(key); if (!c) { if (clips.size > 2 || count > limit) { clips.clear(); count = 0; } clips.set(key, (c = { masks: new Map(), depth: new Map() })); } return c; };
  const closest = (map, i) => { let k = null; for (const j of map.keys()) if (k === null || Math.abs(j - i) < Math.abs(k - i)) k = j; return k; };
  // small differences between neighbouring frames are flicker and get averaged; big ones are real movement and stay sharp
  function steady(now, was, band) { const o = new Float32Array(now.length); for (let i = 0; i < o.length; i++) { const d = Math.abs(now[i] - was[i]), k = d >= band ? 0 : 0.5 * (1 - d / band); o[i] = now[i] + (was[i] - now[i]) * k; } return o; }
  // now = this frame's cut-out, ref = the last frame's { m, b }, already carried along with the movement (b = the model's running opinion).
  // Thin differences along the outline are the object moving: the model is right. A thick part that comes or goes in one piece while the
  // picture there was found again is the model changing its mind: the part stays as it was until the model has meant it for a while.
  function hold(now, ref, same, w, h) {
    const n = now.length, m = steady(now, ref.m, 0.35), b = now.map((v, i) => v + (ref.b[i] - v) * 0.9), t = Math.max(3, Math.max(w, h) / 110);
    for (const sign of [1, -1]) {
      const d = new Float32Array(n), diff = (i) => (now[i] - ref.m[i]) * sign >= 0.35;   // d = how deep inside the difference
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (diff(i)) d[i] = Math.min(x ? d[i - 1] : n, y ? d[i - w] : n, x && y ? d[i - w - 1] : n, x < w - 1 && y ? d[i - w + 1] : n) + 1; }
      for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], (x < w - 1 ? d[i + 1] : n) + 1, (y < h - 1 ? d[i + w] : n) + 1, (x < w - 1 && y < h - 1 ? d[i + w + 1] : n) + 1, (x && y < h - 1 ? d[i + w - 1] : n) + 1); }
      const core = d.map((v) => (v > t ? 1 : 0)); if (!core.some((v) => v)) continue;
      const thick = Tone.boxBlur(core, w, h, Math.ceil(t) + 2), seen = new Uint8Array(n);
      for (let s = 0; s < n; s++) {
        if (seen[s] || !core[s]) continue;
        const part = [s]; seen[s] = 1; let found = 0, mind = 0, solid = 0;
        for (let q = 0; q < part.length; q++) { const i = part[q], x = i % w; found += same[i]; mind += b[i]; if (thick[i] >= 1e-4) solid++; for (const k of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (k >= 0 && k < n && !seen[k] && d[k]) { seen[k] = 1; part.push(k); } }
        if (found / part.length < 0.55) continue;   // the picture changed there too: it really moved
        const whole = solid > part.length * 0.4;     // the thin rest of a mostly thick part goes with it
        const means = sign > 0 ? mind / part.length > 0.75 : mind / part.length < 0.25; for (const i of part) if (whole || thick[i] >= 1e-4) m[i] = ref.m[i] + ((means ? now[i] : ref.m[i] > 0.5 ? 1 : 0) - ref.m[i]) * 0.25;
      }
    }
    return { m: tidy(m, b, w, h), b };
  }

  async function maskAt(o) {
    const c = store(o.key), all = c.masks, key = keyOf(o.point); let map = all.get(key); if (!map) all.set(key, (map = new Map()));
    const small = async (i) => Raster.fit(await o.frame(i), KEEP), put = (i, img, m, b, rough) => { const r = { w: img.w, h: img.h, m, b: b || m, rough: !!rough }; map.set(i, r); count++; return r; };
    // a frame reached by jumping through the clip is redone when the frame before it is exact, so an export never pops
    const kept = map.get(o.index), before = map.get(o.index - 1); if (kept && !(kept.rough && before && !before.rough)) return kept; if (kept) map.delete(o.index);
    if (!map.size) { const i = o.point ? Math.min(o.point.at || 0, (o.frames || 1) - 1) : o.index; if (o.onWork) o.onWork("Finding the target..."); const img = await small(i); const m = await find(img, o.point, null, () => depthAt(Object.assign({}, o, { index: i }))); put(i, img, tidy(m, m, img.w, img.h)); }
    for (let k = kept ? o.index - 1 : closest(map, o.index); k !== o.index;) {   // walk from the nearest known frame, so it stays on the same object
      const i = k + clamp(o.index - k, -STRIDE, STRIDE); if (o.onWork) o.onWork("Following the target, frame " + (i + 1) + "...");
      const img = await small(i), old = map.get(k), next = Math.abs(i - k) === 1, go = motion(c.last && c.last.at === k ? c.last.img : await small(k), img), ref = { m: go.carry(old.m), b: go.carry(old.b) };
      const m = await find(img, null, ref.m, () => depthAt(Object.assign({}, o, { index: i })), !o.point), r = next ? hold(m, ref, go.same, img.w, img.h) : { m };
      put(i, img, r.m, r.b, !next || old.rough); c.last = { at: i, img }; k = i;
    }
    return map.get(o.index);
  }
  async function depthAt(o) {
    const c = store(o.key); if (c.depth.has(o.index)) return c.depth.get(o.index);
    if (o.onWork) o.onWork("Measuring depth...");
    const d = await depthOf(Raster.fit(await o.frame(o.index), KEEP));
    if (c.lo === undefined) { let lo = Infinity, hi = -Infinity; for (const v of d.raw) { if (v < lo) lo = v; if (v > hi) hi = v; } c.lo = lo; c.hi = Math.max(hi, lo + 1e-3); }   // one black and white point for the whole clip
    let data = d.raw.map((v) => (v - c.lo) / (c.hi - c.lo)); const was = c.depth.get(o.index - 1) || c.depth.get(o.index + 1); if (was && was.data.length === data.length) data = steady(data, was.data, 0.06);
    const r = { w: d.w, h: d.h, data }; c.depth.set(o.index, r); count++; return r;
  }
  // how far the target reaches in depth, eased along the clip so the shape doesn't pump
  function span(o, mk, d) {
    const c = store(o.key), key = keyOf(o.point), s = (c.spans = c.spans || new Map()); let map = s.get(key); if (!map) s.set(key, (map = new Map())); if (map.has(o.index)) return map.get(o.index);
    const z = scale(d.data, d.w, d.h, mk.w, mk.h), v = []; for (let i = 0; i < z.length; i += 3) if (mk.m[i] > 0.6) v.push(z[i]); v.sort((a, b) => a - b);
    let r = v.length ? [v[Math.floor(v.length * 0.02)], v[Math.floor((v.length - 1) * 0.98)]] : [0, 1]; const k = closest(map, o.index);
    if (k !== null) { const was = map.get(k), e = Math.min(1, Math.abs(k - o.index) * 0.12); r = [was[0] + (r[0] - was[0]) * e, was[1] + (r[1] - was[1]) * e]; }
    map.set(o.index, r); return r;
  }
  // adds the cut-outs (and depth) the steps need to img: img.targets[key], img.depth, img.depthRange
  async function attach(img, points, o) {
    if (!points.length) return img;
    const out = Object.assign({}, img, { targets: {} });
    for (const p of points) { const mk = await maskAt(Object.assign({ point: p.point }, o)); out.targets[keyOf(p.point)] = scale(mk.m, mk.w, mk.h, img.w, img.h);
      if (p.depth) { const d = await depthAt(o); out.depth = scale(d.data, d.w, d.h, img.w, img.h); (out.ranges = out.ranges || {})[keyOf(p.point)] = span(Object.assign({ point: p.point }, o), mk, d); } }
    return out;
  }
  return { attach, maskAt, depthAt, keyOf, clear: () => { clips.clear(); count = 0; } };
}
// the target a step works on, or null: its own target mask, or the main subject when a Chroma look asks for one
function aim(s) { const m = s.mask; if (m && m.kind === "target") return m.invert ? null : keyOf(m.point); return s.tool === "chrometone" && s.P.surface && s.P.surface.from === "subject" ? "auto" : null; }
// what the steps need: [{ point, depth, asked }]. asked = chosen by hand, so it is worth downloading the models for
function needs(steps) {
  const got = new Map();
  for (const s of steps) {
    if (!s.on) continue; const m = s.mask && s.mask.kind === "target" ? s.mask : null, key = m ? keyOf(m.point) : aim(s); if (!key) continue;
    const n = got.get(key) || { point: m ? m.point || null : null, depth: false, asked: false }; if (m) n.asked = true;
    if (s.tool === "chrometone" && aim(s) && s.P.surface.body !== 0) n.depth = true; got.set(key, n);
  }
  return [...got.values()];
}
module.exports = { create, keyOf, aim, needs, scale, near, motion, heart, overlap, box };
