// What makes a creature look alive: a skin with a brow, sockets, nostrils, folds and warts, and the shapes of teeth, spines and tentacles.
// Plain numbers, no Three.js, so the tests can read them.
import { B, tube, smooth, normals } from "./shape.js";
const mix = (a, b, t) => a + (b - a) * t, hash = (a, b, c) => { let n = Math.imul(a + 91, 374761393) ^ Math.imul(b + 17, 668265263) ^ Math.imul(c + 5, 1440662683); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = [x - X, y - Y, z - Z].map((t) => t * t * (3 - 2 * t)), q = (i, j, k) => hash(X + i, Y + j, Z + k); return mix(mix(mix(q(0, 0, 0), q(1, 0, 0), f[0]), mix(q(0, 1, 0), q(1, 1, 0), f[0]), f[1]), mix(mix(q(0, 0, 1), q(1, 0, 1), f[0]), mix(q(0, 1, 1), q(1, 1, 1), f[0]), f[1]), f[2]) * 2 - 1; }
const fold = (x, y, z) => { const n = noise(x, y, z); return (1 - Math.min(1, Math.abs(n) * 2.6)) ** 2; }; // sharp creases
/** The lumps: how far the skin stands out near a point, in head units. */
function warts(p, size) { const q = p.map((v) => v * size), i = q.map(Math.floor); let best = 0; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const a = i[0] + x, b = i[1] + y, c = i[2] + z, r = hash(a, b, c); if (r < 0.55) continue; const d = Math.hypot(a + hash(a, b, c + 50) - q[0], b + hash(a, b + 50, c) - q[1], c + hash(a + 50, b, c) - q[2]) / (0.22 + 0.3 * hash(a, c, b)); if (d < 1) best = Math.max(best, Math.sqrt(1 - d * d) * (0.4 + r * 0.6)); } return best; }

/**
 * Carve a head. eyes: [{ p, r }], nose: { p, n } (where the nostrils go) or null, rough 0..1. Moves the corners and returns
 * { shade, red } per corner: how deep in a crease it is, and how close to a wet or thin place.
 */
export function carveHead(part, { cols, rows, eyes, nose, nostril = 0.11, rough = 0.5, w, h }) {
  const { v, n } = part, N = v.length / 3, shade = new Float32Array(N), red = new Float32Array(N), out = v.slice();
  for (let i = 0; i < N; i++) {
    const p = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]], t = Math.floor(i / cols) / (rows - 1), lip = Math.min(t, 1 - t), free = smooth(0.004, 0.05, lip), pole = smooth(0.985, 0.9, Math.abs(p[0]) / w), front = smooth(-0.3, 0.5, p[2]); let d = 0, dark = 0, r = 0;
    // folds: long ones across the brow and beside the mouth, fine ones everywhere
    const a = fold(p[0] * 0.9 + 3, p[1] * 3.4 + 0.5 * noise(p[0] * 2, 1, p[2]), p[2] * 0.9), b = fold(p[0] * 2.6, p[1] * 6.5, p[2] * 2.6 + 9); d -= rough * (0.075 * a + 0.028 * b); dark += rough * (a * 0.75 + b * 0.35);
    d += rough * 0.07 * noise(p[0] * 1.6, p[1] * 1.6, p[2] * 1.6); const lump = warts(p, 3.2) * smooth(0.25, 0.9, rough) * mix(1, 0.4, front); d += lump * 0.085;
    for (const e of eyes) { const q = Math.hypot(p[0] - e.p[0], p[1] - e.p[1], p[2] - e.p[2]) / e.r; d += e.r * (0.34 * Math.exp(-(((q - 1.42) / 0.26) ** 2)) - 0.12 * Math.exp(-(((q - 1.95) / 0.16) ** 2)) - 0.05 * rough * Math.exp(-(((q - 1.72) / 0.07) ** 2))); dark += 0.5 * Math.exp(-(((q - 1.95) / 0.2) ** 2)) + 0.8 * smooth(1.15, 0.85, q); r = Math.max(r, smooth(1.7, 1.05, q)); }
    if (nose) for (const s of [-1, 1]) { const c = [nose.p[0] + s * nostril * 1.15, nose.p[1], nose.p[2]], X = (p[0] - c[0]) * s, Y = p[1] - c[1], q = Math.hypot(X * 0.8 + Y * 0.45, Y * 1.25, (p[2] - c[2]) * 0.5) / nostril; d += nostril * (0.55 * Math.exp(-(((q - 1.25) / 0.4) ** 2)) - 1.5 * smooth(0.85, 0.15, q)); dark += 1.6 * smooth(0.95, 0.4, q); r = Math.max(r, 0.6 * smooth(1.6, 0.9, q) * smooth(0.5, 0.9, q)); }
    d += 0.05 * Math.exp(-(((lip - 0.022) / 0.012) ** 2)) * smooth(0.02, 0.12, lip + 0.1); r = Math.max(r, smooth(0.03, 0.006, lip) * 0.9); // lips
    const k = free * pole; for (let j = 0; j < 3; j++) out[i * 3 + j] = p[j] + n[i * 3 + j] * d * k; shade[i] = Math.min(1, dark * mix(0.5, 1, k)); red[i] = r;
  }
  part.v = out; part.n = normals(out, part.f); void h; return { shade, red };
}
/** Muscles, ribs and folds on the body or an arm. */
export function carveBody(part, { rough = 0.5, neck = 0 }) {
  const { v, n } = part, N = v.length / 3, shade = new Float32Array(N), out = v.slice();
  for (let i = 0; i < N; i++) { const p = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]], a = fold(p[0] * 0.8, p[1] * 2.4, p[2] * 0.8 + 4), b = fold(p[0] * 2.4 + 7, p[1] * 5, p[2] * 2.4), ring = neck ? Math.exp(-(((p[1] - neck + 0.55) / 0.5) ** 2)) * (0.5 + 0.5 * Math.sin(p[1] * 24)) : 0, d = rough * (0.09 * noise(p[0] * 1.3, p[1] * 1.3, p[2] * 1.3 + 6) - 0.07 * a - 0.025 * b - 0.05 * ring + 0.08 * warts(p, 2.6) * smooth(0.25, 0.9, rough)); for (let j = 0; j < 3; j++) out[i * 3 + j] = p[j] + n[i * 3 + j] * d; shade[i] = Math.min(1, rough * (a * 0.7 + b * 0.3 + ring * 0.8)); }
  part.v = out; part.n = normals(out, part.f); return { shade };
}
/** Where the eyes go: [x, y] steps (times the "apart" and "high" of the design) and a size, biggest first. */
export const EYES = { one: [[0, 0, 1.55]], two: [[-1, 0, 1], [1, 0, 1]], three: [[-1, 0, 0.95], [1, 0, 0.95], [0, 0.62, 0.72]], many: [[-0.72, 0, 1], [0.72, 0, 1], [-1.75, 0.18, 0.55], [1.75, 0.18, 0.55], [-1.05, 0.72, 0.5], [1.05, 0.72, 0.5], [-0.33, 0.8, 0.36], [0.33, 0.8, 0.36]] };
/** Rows of teeth along the lips: { p, d, l, r, top }. kind: small, fangs, needles or flat. */
export function teeth(S, kind) {
  const out = [], put = (s, top, l, r, over = 0) => { const u = 0.5 + s * 0.5, q = S.skin(u, top ? 0.997 : 0.003).p, h = S.hinge; out.push({ p: [q[0] * (0.965 + over * 0.05), q[1] + (top ? 0.03 : -0.03), mix(h[2], q[2], 0.955 + over * 0.055)], d: [0, top ? -1 : 1, over === 1 ? 0.05 : over ? 0.2 : -0.12], l, r, top, seed: out.length }); };
  if (kind === "small") for (const top of [true, false]) for (let i = 0; i < 21; i++) { const s = ((i + (top ? 0 : 0.5)) / 20 - 0.5) * 1.3; put(s, top, 0.13 * (1 + 0.35 * hash(i, 3, +top)), 0.042); }
  if (kind === "fangs") { for (const top of [true, false]) for (let i = 0; i < 17; i++) { const s = ((i + (top ? 0 : 0.5)) / 16 - 0.5) * 1.3, big = top ? Math.abs(Math.abs(s) - 0.33) < 0.05 : Math.abs(Math.abs(s) - 0.26) < 0.05; put(s, top, big ? (top ? 0.36 : 0.27) : 0.12 + 0.05 * hash(i, 1, +top), big ? 0.072 : 0.05, big && top ? 0.2 : 0); } } // the upper fangs hang over the lip, the lower ones slide in behind it, so a shut mouth looks shut
  if (kind === "needles") for (const top of [true, false]) for (let i = 0; i < 23; i++) { const s = ((i + (top ? 0 : 0.5)) / 22 - 0.5) * 1.42; put(s, top, (top ? 0.24 : 0.36) * (0.55 + 0.75 * hash(i, 8, +top)), 0.026, top ? 0 : 1); }
  if (kind === "flat") for (const top of [true, false]) for (let i = 0; i < 12; i++) { const s = ((i + 0.5) / 12 - 0.5) * 1.02; put(s, top, 0.15 - 0.03 * Math.abs(s), 0.075); }
  return out;
}
/** One tooth, claw or spine: a cone that bends, thick at p. */
export function cone(p, d, l, r, bone, { bend = [0, 0, 0], cols = 14, rows = 18, blunt = 0.1 } = {}) { const at = (k) => p.map((x, i) => x + d[i] * l * k + bend[i] * l * k * k); return tube([at(-0.15), at(0.3), at(0.65), at(1)], [r, r * 0.86, r * 0.5, r * blunt], () => [bone, 1, bone, 0], { cols, rows }); }
/** A tentacle from p, and how far along each corner is (for the way it moves). */
export function tentacle(p, dir, l, r, bone, seed, { curl = 0.4, cols = 14, rows = 40 } = {}) {
  const pts = []; let q = [...p], d = [...dir]; const a = hash(seed, 1, 1) * 6.28; for (let i = 0; i <= 8; i++) { pts.push([...q]); const k = i / 8; d = [d[0] + Math.cos(a + k * 4) * curl * 0.35, d[1] - 0.22, d[2] + Math.sin(a + k * 4) * curl * 0.3 + 0.05]; const n = Math.hypot(...d); d = d.map((x) => x / n); q = q.map((x, j) => x + (d[j] * l) / 8); }
  const part = tube(pts, pts.map((_, i) => r * (1 - i / 8) ** 0.8 + r * 0.1), () => [bone, 1, bone, 0], { cols, rows }), sway = new Float32Array((part.v.length / 3) * 2); for (let i = 0; i < sway.length / 2; i++) { sway[i * 2] = Math.floor(i / cols) / (rows - 1); sway[i * 2 + 1] = hash(seed, 2, 2); } part.sway = sway; return part;
}
