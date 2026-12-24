// Feathers and scales: thousands of small overlapping plates laid over a part of a puppet, each fixed to the bones under it.
// Plain numbers, no Three.js. Fur is made of strands (fur.js); this is the same idea for things with a surface of their own.
const hash = (i, k) => { let n = Math.imul(i + 1, 374761393) ^ Math.imul(k + 7, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); n = Math.imul(n ^ (n >>> 15), 1911520717); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Places on a part, packed as close as gap allows: gap(p, n) = how far apart there, 0 = nothing grows. -> [{ p, n, gap, tri, w }] */
export function spread(part, gap, { salt = 1, tries = 9, most = 26000 } = {}) {
  const { v: V, f: F, n: N } = part, nt = F.length / 3, sum = new Float64Array(nt + 1); let need = 0, big = 0; const g = new Float32Array(nt);
  for (let t = 0; t < nt; t++) { const [a, b, c] = [F[t * 3] * 3, F[t * 3 + 1] * 3, F[t * 3 + 2] * 3], x = cross([V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]]), area = Math.hypot(...x) / 2; g[t] = Math.max(0, gap([V[a], V[a + 1], V[a + 2]], [N[a], N[a + 1], N[a + 2]])); const k = g[t] > 0 ? area / (g[t] * g[t]) : 0; need += k; big = Math.max(big, g[t]); sum[t + 1] = sum[t] + k; }
  if (!(need > 0)) return []; const count = Math.min(most * tries, Math.ceil(need * tries)), cells = new Map(), out = [], key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
  for (let i = 0; i < count && out.length < most; i++) {
    const at = hash(i, salt) * sum[nt]; let lo = 0, hi = nt; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sum[m] <= at) lo = m; else hi = m; } let u = hash(i, salt + 1), w = hash(i, salt + 2); if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const k = 1 - u - w, [a, b, c] = [F[lo * 3] * 3, F[lo * 3 + 1] * 3, F[lo * 3 + 2] * 3], mixed = (M) => [0, 1, 2].map((j) => M[a + j] * k + M[b + j] * u + M[c + j] * w), p = mixed(V), n = unit(mixed(N)), r = gap(p, n); if (!(r > 0)) continue;
    const X = p.map((q) => Math.floor(q / big)); let ok = true; for (let x = -1; x <= 1 && ok; x++) for (let y = -1; y <= 1 && ok; y++) for (let z = -1; z <= 1 && ok; z++) for (const q of cells.get(key(X[0] + x, X[1] + y, X[2] + z)) || []) { const d = (r + q.gap) / 2; if ((q.p[0] - p[0]) ** 2 + (q.p[1] - p[1]) ** 2 + (q.p[2] - p[2]) ** 2 < d * d && q.n[0] * n[0] + q.n[1] * n[1] + q.n[2] * n[2] > 0) { ok = false; break; } }
    if (!ok) continue; const e = { p, n, gap: r, tri: lo, w: [k, u, w] }, id = key(...X); out.push(e); if (cells.has(id)) cells.get(id).push(e); else cells.set(id, [e]);
  } return out;
}

/**
 * Places in tidy rows round a tube (a body or an arm), every second row shifted by half, the way a snake's or a lizard's scales sit.
 * part: a closed sheet of cols x rows corners; wide: the width of a scale where the tube is widest; step: rows this many widths apart.
 */
export function ranks(part, cols, rows, wide, { step = 0.62, skip = () => false } = {}) {
  const { v: V, n: N } = part, out = [], ring = (j) => { let l = 0; for (let i = 0; i < cols; i++) { const a = (j * cols + i) * 3, b = (j * cols + ((i + 1) % cols)) * 3; l += Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1], V[a + 2] - V[b + 2]); } return l; }, round = Array.from({ length: rows }, (_, j) => ring(j)), most = Math.max(...round), n = Math.max(6, Math.round(most / wide));
  const gapAt = (j) => { let l = 0; for (let i = 0; i < cols; i += 4) { const a = (j * cols + i) * 3, b = a + cols * 3; l = Math.max(l, Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1], V[a + 2] - V[b + 2])); } return l || 1e-6; };
  let j = 0, t = 0, row = 0; const deep = Array.from({ length: rows - 1 }, (_, k) => gapAt(k));
  while (j < rows - 1) {
    const width = (round[j] * (1 - t) + round[j + 1] * t) / n; if (width > (most / n) * 0.3) for (let q = 0; q < n; q++) { const u = (((q + (row % 2) * 0.5) / n) * cols) % cols, i = Math.floor(u), f = u - i, k = (i + 1) % cols, [a, b, c, d] = [j * cols + i, j * cols + k, (j + 1) * cols + i, (j + 1) * cols + k], first = f + t < 1, mixed = (M) => [0, 1, 2].map((e) => (M[a * 3 + e] * (1 - f) + M[b * 3 + e] * f) * (1 - t) + (M[c * 3 + e] * (1 - f) + M[d * 3 + e] * f) * t), p = mixed(V); if (!skip(p)) out.push({ p, n: unit(mixed(N)), gap: width, tri: (j * cols + i) * 2 + (first ? 0 : 1), w: first ? [1 - f - t, f, t] : [1 - t, f + t - 1, 1 - f], row, q }); }
    let go = Math.max(0.004, width * step); row++; while (go > 0 && j < rows - 1) { const left = (1 - t) * deep[j]; if (go < left) { t += go / deep[j]; go = 0; } else { go -= left; j++; t = 0; } }
  } return out;
}

/** The forms: at(x -1..1 across, y 0..1 along) -> [across, along, height], in plate lengths. */
export const FORMS = {
  scale: { cols: 5, rows: 5, at: (x, y) => { const w = 0.6 * Math.sin(Math.PI * Math.min(1, 0.22 + y * 0.78)) ** 0.45 * (y > 0.97 ? 0.28 : 1); return [x * w, y - 0.28, 0.02 + 0.15 * y + 0.13 * (1 - x * x) * Math.sin(Math.PI * (0.12 + y * 0.8))]; } },
  keel: { cols: 5, rows: 5, at: (x, y) => { const w = 0.66 * (1 - Math.max(0, y) ** 2.6) ** 0.6 + 0.02; return [x * w, y * 1.12 - 0.28, 0.02 + 0.2 * y + 0.24 * (1 - Math.abs(x)) * Math.sin(Math.PI * (0.1 + y * 0.75))]; } },
  snake: { cols: 5, rows: 5, at: (x, y) => { const k = Math.min(1, Math.max(0, y)), w = 0.36 * Math.min(1, 0.72 + k) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.35) / 0.65) ** 2.4)) + 0.004; return [x * w, y - 0.36, 0.012 + 0.075 * k + 0.05 * (1 - x * x) * Math.sin(Math.PI * (0.1 + 0.8 * k))]; } },
  pebble: { cols: 5, rows: 5, at: (x, y) => { const k = Math.min(1, Math.max(0, y)), w = 0.5 * Math.sqrt(Math.max(0, 1 - Math.abs(2 * k - 1) ** 2.6)) + 0.004; return [x * w, k - 0.5, -0.02 + 0.17 * (1 - 0.8 * x * x) * Math.sqrt(Math.max(0, 1 - Math.abs(2 * k - 1) ** 2.2))]; } },
  feather: { cols: 3, rows: 6, at: (x, y) => [x * 0.33, y - 0.08, 0.02 + 0.22 * y - 0.13 * y * y - 0.09 * x * x] },
  plume: { cols: 3, rows: 9, at: (x, y) => [x * 0.17, y * (1 - 0.12 * y), 0.03 + 0.95 * y - 0.6 * y * y - 0.03 * x * x] },
};
/**
 * Lay plates. o: form, size(p) in plate lengths of gap (default 1.7), flow(p, n) -> the way they point, colour(place, x, y, i) -> [r, g, b],
 * lift: how far they stand out (1 = as the form says), vary 0..1. even: shaded like the part under them. Returns arrays ready for a skinned geometry; sway = 0 at the root, 1 at the tip.
 */
export function lay(part, places, { form = "scale", size = () => 1.7, flow, colour, lift = 1, vary = 0.15, even = false }) {
  const { cols: C, rows: R, at } = FORMS[form] || form, VS = C * R, n = places.length * VS, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), sway = new Float32Array(n * 2), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), idx = new Uint32Array(places.length * (C - 1) * (R - 1) * 6);
  const T = [], h = 0.004; for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const x = (i / (C - 1)) * 2 - 1, y = j / (R - 1), p = at(x, y), a = at(Math.min(1, x + h), y), b = at(Math.max(-1, x - h), y), c = at(x, Math.min(0.96, y + h)), d = at(x, Math.min(0.96, y) - 2 * h), s = (q) => [q[0], q[1], q[2] * lift], S = (q, r) => { const [k, m] = [s(q), s(r)]; return [k[0] - m[0], k[1] - m[1], k[2] - m[2]]; }; T.push({ x, y, p: s(p), n: unit(cross(S(a, b), S(c, d))) }); }
  let vi = 0, ii = 0; places.forEach((e, q) => {
    let f = flow(e.p, e.n); const dn = f[0] * e.n[0] + f[1] * e.n[1] + f[2] * e.n[2]; f = [f[0] - e.n[0] * dn, f[1] - e.n[1] * dn, f[2] - e.n[2] * dn]; if (Math.hypot(...f) < 1e-3) f = cross(e.n, [1, 0.2, 0]); f = unit(f); let s = cross(f, e.n); const a = (hash(q, 40) - 0.5) * vary * 1.6, ca = Math.cos(a), sa = Math.sin(a); [f, s] = [f.map((k, i) => k * ca + s[i] * sa), s.map((k, i) => k * ca - f[i] * sa)];
    const L = e.gap * size(e.p, e.n) * (1 - vary * hash(q, 41)), up = 1 + (hash(q, 42) - 0.5) * vary * 2, bones = {}; for (let k = 0; k < 3; k++) { const c = part.f[e.tri * 3 + k] * 4; for (const m of [0, 2]) bones[part.w[c + m]] = (bones[part.w[c + m]] || 0) + part.w[c + m + 1] * e.w[k]; } const B = Object.entries(bones).sort((x, y) => y[1] - x[1]), total = B[0][1] + (B[1]?.[1] || 0), beat = hash(q, 43), first = vi;
    for (const t of T) {
      for (let k = 0; k < 3; k++) { pos[vi * 3 + k] = e.p[k] + L * (s[k] * t.p[0] + f[k] * t.p[1] + e.n[k] * t.p[2] * up); nor[vi * 3 + k] = even ? e.n[k] : s[k] * t.n[0] + f[k] * t.n[1] + e.n[k] * t.n[2]; }
      const c = colour(e, t.x, t.y, q); col.set(c, vi * 3); uv[vi * 2] = t.x * 0.5 + 0.5; uv[vi * 2 + 1] = t.y; sway[vi * 2] = t.y; sway[vi * 2 + 1] = beat; si[vi * 4] = +B[0][0]; sw[vi * 4] = B[0][1] / total; si[vi * 4 + 1] = +(B[1] || B[0])[0]; sw[vi * 4 + 1] = B[1] ? B[1][1] / total : 0; vi++;
    }
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) { const k = first + j * C + i; for (const x of [k, k + 1, k + C, k + 1, k + C + 1, k + C]) idx[ii++] = x; }
  });
  return { pos, nor, col, uv, sway, si, sw, idx, count: places.length };
}
