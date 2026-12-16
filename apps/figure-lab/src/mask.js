// Figure Lab: bitmap masks. Part outlines -> filled masks, distance fields, and parts found in a scanned / photographed drawing.
// A mask is { w, h, data: Uint8Array(w*h) } with 1 = inside.

export function makeMask(w, h) { return { w, h, data: new Uint8Array(w * h) }; }

// Chaikin corner cutting: hand-drawn outlines become smooth closed curves
export function smoothClosed(pts, passes = 2) {
  let p = pts.slice();
  for (let k = 0; k < passes && p.length > 2; k++) {
    const o = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = o;
  }
  return p;
}

// drop points closer than `min` px so strokes stay light
export function thin(pts, min = 2) {
  const o = [];
  for (const p of pts) { const q = o[o.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= min) o.push(p); }
  return o;
}

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

// even-odd scanline fill at pixel centres
export function fillPolygon(pts, w, h) {
  const m = makeMask(w, h);
  if (pts.length < 3) return m;
  for (let y = 0; y < h; y++) {
    const cy = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= cy && b[1] > cy) || (b[1] <= cy && a[1] > cy)) xs.push(a[0] + ((cy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k] - 0.5)), x1 = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = x0; x <= x1; x++) m.data[y * w + x] = 1;
    }
  }
  return m;
}

export function bbox(m) {
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

export function count(m) { let n = 0; for (let i = 0; i < m.data.length; i++) n += m.data[i]; return n; }

// 1D squared distance transform (Felzenszwalb & Huttenlocher)
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    while (true) {
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break;
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}

// Euclidean distance (px) from each inside pixel to the nearest outside pixel; outside = 0.
// The border of the image counts as outside.
export function distanceField(m, borderIsOutside = true) {
  const { w, h } = m, W = w + 2, H = h + 2, INF = 1e20;
  const g = new Float64Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ix = x - 1, iy = y - 1;
    const inImg = ix >= 0 && iy >= 0 && ix < w && iy < h;
    g[y * W + x] = (inImg ? m.data[iy * w + ix] : !borderIsOutside) ? INF : 0;
  }
  const n = Math.max(W, H), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = g[y * W + x]; edt1(f, H, d, v, z); for (let y = 0; y < H; y++) g[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = g[y * W + x]; edt1(f, W, d, v, z); for (let x = 0; x < W; x++) g[y * W + x] = d[x]; }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = m.data[y * w + x] ? Math.sqrt(g[(y + 1) * W + x + 1]) : 0;
  return out;
}

export function dilate(m, r) {
  if (r <= 0) return { w: m.w, h: m.h, data: m.data.slice() };
  const inv = makeMask(m.w, m.h);
  for (let i = 0; i < inv.data.length; i++) inv.data[i] = m.data[i] ? 0 : 1;
  const d = distanceField(inv, false), o = makeMask(m.w, m.h);
  for (let i = 0; i < o.data.length; i++) o.data[i] = m.data[i] || d[i] <= r ? 1 : 0;
  return o;
}

// connected components (4-neighbour) of pixels where pick(i) is true
export function components(w, h, pick) {
  const lab = new Int32Array(w * h).fill(-1), comps = [], stack = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] !== -1 || !pick(s)) continue;
    const id = comps.length, px = [];
    let edge = false; lab[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0; px.push(i);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) if (j >= 0 && lab[j] === -1 && pick(j)) { lab[j] = id; stack.push(j); }
    }
    comps.push({ id, px, edge });
  }
  return { lab, comps };
}

// grey level 0..255 of RGBA pixels, white paper = 255
export function luminance(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    g[i] = Math.round((0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) * a + 255 * (1 - a));
  }
  return g;
}

// Otsu threshold for ink vs paper
export function otsu(gray) {
  const hist = new Float64Array(256);
  for (const v of gray) hist[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wB = 0, sumB = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue; const wF = gray.length - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; t = i; }
  }
  return t;
}

// Parts from a drawing on paper: every area enclosed by ink lines becomes a part.
// Areas touching the image edge are background. Small specks are dropped.
// mode "parts": one part per enclosed area; "silhouette": one part for the whole character.
export function partsFromDrawing(rgba, w, h, opts = {}) {
  const gray = luminance(rgba, w, h);
  const t = opts.threshold ?? otsu(gray);
  const ink = makeMask(w, h);
  for (let i = 0; i < w * h; i++) ink.data[i] = gray[i] <= t ? 1 : 0; // Otsu: class 0 is 0..t inclusive
  const closed = dilate(ink, opts.gap ?? 1.5); // closes small gaps in pencil lines
  const { comps } = components(w, h, (i) => !closed.data[i]);
  const minArea = opts.minArea ?? Math.max(60, w * h * 0.0015);
  const areas = comps.filter((c) => !c.edge && c.px.length >= minArea);
  const lineR = (opts.gap ?? 1.5) + (opts.lineWidth ?? 2.5);
  const toMask = (pxs) => { const m = makeMask(w, h); for (const i of pxs) m.data[i] = 1; return dilate(m, lineR); };
  if (opts.mode === "silhouette" || !areas.length) {
    // everything that is not edge-connected background
    const bg = comps.filter((c) => c.edge);
    const outside = makeMask(w, h); for (const c of bg) for (const i of c.px) outside.data[i] = 1;
    const m = makeMask(w, h); for (let i = 0; i < w * h; i++) m.data[i] = outside.data[i] ? 0 : 1;
    return { threshold: t, ink, parts: count(m) ? [m] : [] };
  }
  return { threshold: t, ink, parts: areas.sort((a, b) => b.px.length - a.px.length).map((c) => toMask(c.px)) };
}

// run-length encoding for saving masks in project files
export function toRLE(m) {
  const runs = []; let cur = 0, n = 0;
  for (let i = 0; i < m.data.length; i++) { if (m.data[i] === cur) n++; else { runs.push(n); cur = m.data[i]; n = 1; } }
  runs.push(n);
  return { w: m.w, h: m.h, runs };
}
export function fromRLE(r) {
  const m = makeMask(r.w, r.h); let i = 0, v = 0;
  for (const n of r.runs) { if (v) m.data.fill(1, i, i + n); i += n; v ^= 1; }
  return m;
}

// fill the holes of a mask (areas not connected to the image edge), e.g. eyes drawn inside a face
export function fillHoles(m) {
  const { comps } = components(m.w, m.h, (i) => !m.data[i]), out = makeMask(m.w, m.h); out.data.set(m.data);
  for (const c of comps) if (!c.edge) for (const i of c.px) out.data[i] = 1;
  return out;
}

// Parts from a flat-colour drawing (Draw for 3D): every connected area of one flat colour becomes a part.
// Dark ink lines separate areas and are shared out to the parts beside them. The page colour is read from
// the image border. mode "silhouette": one part for the whole figure.
export function partsFromColours(rgba, w, h, opts = {}) {
  const n = w * h, C = (i) => [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]], d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const border = []; for (let x = 0; x < w; x += 4) border.push(C(x), C((h - 1) * w + x)); for (let y = 0; y < h; y += 4) border.push(C(y * w), C(y * w + w - 1));
  const bg = [0, 1, 2].map((k) => border.map((c) => c[k]).sort((a, b) => a - b)[border.length >> 1]);
  const fg = makeMask(w, h), inkT = opts.ink ?? 40, tol = opts.tolerance ?? 40;
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  for (let i = 0; i < n; i++) if (rgba[i * 4 + 3] > 40 && d2(C(i), bg) > 48 * 48) fg.data[i] = 1;
  const minArea = opts.minArea ?? Math.max(60, n * 0.0015);
  if (opts.mode === "silhouette") { const m = fillHoles(fg); return { parts: count(m) >= minArea ? [m] : [], colors: [], bg }; }
  // palette: greedy clusters of the non-ink figure colours
  const pal = [];
  for (let i = 0; i < n; i += 3) {
    if (!fg.data[i]) continue; const c = C(i); if (lum(c) < inkT) continue;
    let best = -1, bd = tol * tol; pal.forEach((p, k) => { const d = d2(c, p.c); if (d < bd) { bd = d; best = k; } });
    if (best < 0) pal.push({ c, s: c.slice(), n: 1 }); else { const p = pal[best]; p.n++; for (let k = 0; k < 3; k++) p.s[k] += c[k]; }
  }
  const total = pal.reduce((a, p) => a + p.n, 0), keep = pal.filter((p) => p.n >= total * 0.003).map((p) => p.s.map((v) => v / p.n));
  const lab = new Int16Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (!fg.data[i]) continue; const c = C(i); if (lum(c) < inkT) continue;
    let best = -1, bd = (tol * 1.6) ** 2; keep.forEach((p, k) => { const d = d2(c, p); if (d < bd) { bd = d; best = k; } });
    lab[i] = best;
  }
  const parts = [], colors = [];
  keep.forEach((p, k) => {
    const { comps } = components(w, h, (i) => lab[i] === k);
    for (const c of comps) {
      if (c.px.length < minArea) continue;
      const m = makeMask(w, h); for (const i of c.px) m.data[i] = 1;
      parts.push(fillHoles(dilate(m, opts.lineWidth ?? 2.5))); colors.push("#" + p.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""));
    }
  });
  const order = parts.map((_, i) => i).sort((a, b) => count(parts[b]) - count(parts[a]));
  return { parts: order.map((i) => parts[i]), colors: order.map((i) => colors[i]), bg };
}
