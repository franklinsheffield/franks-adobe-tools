"use strict";
// Pixel Scape plants: grass, flowers, reeds, ferns, bushes, trees and palms grown from a few settings and a seed.
// The same settings always grow the same plants. A field of them is one ordinary coloured model, so every renderer and exporter takes it.
//   object.plant = settings (below) + { half }                 replaced, never changed in place
//   mesh.skin, mesh.pu = its leaf and bark picture (plantskin.js) and two bytes for every triangle corner: where it lies in it
//   mesh.sw      = two bytes for every point: how far the wind bends it (255 = 1 scene unit in full wind) and its own beat
// build(settings, ground) -> { model, half, low, mid, n, settings }     sizes in scene units (about metres), standing at 0, 0
//   ground(x, z) -> height there, or null where nothing should grow
// swayed(o, scene, t) -> the model's points in the wind at that time, or null when nothing moves
const M = require("./models.js"), SK = require("./plantskin.js");
const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const DEFAULTS = { kind: "Grass", count: 1, area: 0, size: 1, vary: 35, lush: 60, season: "Summer", leafCol: "", steep: 45, sway: 50, seed: 1, quality: "Normal" };
const BUDGET = { Draft: 24000, Normal: 110000, High: 300000 };   // triangles for the whole field
const SEASONS = ["Summer", "Spring", "Autumn", "Dry"];
// h: height in scene units, tri: triangles of a full plant, few: the fewest it still looks right with, field: what "Fill an area" starts with
const KINDS = {
  Grass: { h: 0.4, tri: 60, few: 15, leaf: ["#55702A", "#95A24A"], field: { count: 1800, area: 6 } },
  Meadow: { h: 0.5, tri: 90, few: 40, leaf: ["#56732D", "#98A64C"], field: { count: 1200, area: 6 } },
  Reeds: { h: 1.7, tri: 110, few: 30, leaf: ["#5C7A34", "#A3A552"], field: { count: 220, area: 4 } },
  Fern: { h: 0.7, tri: 900, few: 220, leaf: ["#3C622A", "#72923F"], field: { count: 60, area: 5 } },
  Bush: { h: 1.3, tri: 5000, few: 700, leaf: ["#3A5626", "#6B8440"], field: { count: 24, area: 8 } },
  Oak: { h: 7, tri: 26000, few: 1500, leaf: ["#3D5723", "#75893E"], bark: "#8C7A66", field: { count: 18, area: 24 } },
  Birch: { h: 8, tri: 16000, few: 1200, leaf: ["#657F33", "#A0AF55"], bark: "#D9D5CB", field: { count: 24, area: 22 } },
  Pine: { h: 9, tri: 18000, few: 1200, leaf: ["#2B4326", "#546E3E"], bark: "#8F735C", field: { count: 30, area: 24 } },
  Palm: { h: 6.5, tri: 5000, few: 900, leaf: ["#476F2E", "#8B9F4A"], bark: "#A08A6C", field: { count: 14, area: 16 } }
};
const TURN = { Spring: ["#E9A9BE", "#F7DCE4"], Autumn: ["#A8391B", "#E09A2B"], Dry: ["#8F7A3C", "#C9B26A"] };
const PETALS = ["#F4F1E6", "#F2C21A", "#D8322B", "#7A53C9", "#E77FB3", "#4C7BE0"];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255);
const mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function dice(seed) { let a = (seed * 2654435761 + 1013904223) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const shade = (k) => (v) => v * k;
const side = (d) => norm(Math.abs(d[1]) > 0.98 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0]));

/* ---------- one plant: points, faces, a colour for each face, bend and beat for each point ---------- */
const AT = { leaf: [0, 0.5, 1].map((u) => SK.across("leaf", u)), plain: SK.across("plain", 0), blade: [0, 0.5, 1].map((u) => SK.across("bark", u)) }, FOLD = Math.round(SK.FOLD * 255);
class Grow {
  constructor(r) { this.r = r; this.P = []; this.I = []; this.C = []; this.W = []; this.B = []; this.U = []; }
  pt(p, w, b) { this.P.push(p[0], p[1], p[2]); this.W.push(w); this.B.push(b); return this.W.length - 1; }
  // uv = where the three corners lie in the skin; without: its unchanged strip
  tri(a, b, c, col, uv) { this.I.push(a, b, c); this.C.push(col); if (uv) this.U.push(...uv); else this.U.push(AT.plain, 60, AT.plain, 128, AT.plain, 200); }
  // a round stem through points [{ p, r, w }]. bark = how much of the skin one step takes: a number, or true to fit it to the size
  tube(L, sides, col, beat, bark) {
    let old = null, n = side(norm(add(L[1].p, L[0].p, -1))), take = 0;
    if (bark) { let len = 0, rad = 0; L.forEach((q, i) => { rad += q.r / L.length; if (i) len += Math.hypot(q.p[0] - L[i - 1].p[0], q.p[1] - L[i - 1].p[1], q.p[2] - L[i - 1].p[2]) / (L.length - 1); }); const k = len / (rad * TAU); take = bark === true ? (k > 0.7 ? 1 : k > 0.35 ? 0.5 : 0.25) : bark; }
    const from = take ? Math.floor(this.r() * 4) * take % 1 : 0;
    L.forEach((q, i) => {
      const d = norm(add(L[Math.min(L.length - 1, i + 1)].p, L[Math.max(0, i - 1)].p, -1)); n = norm(add(n, d, -(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]))); const m = cross(d, n), ring = [];
      for (let k = 0; k < sides; k++) { const a = k / sides * TAU, c = Math.cos(a) * q.r, s = Math.sin(a) * q.r; ring.push(this.pt([q.p[0] + n[0] * c + m[0] * s, q.p[1] + n[1] * c + m[1] * s, q.p[2] + n[2] * c + m[2] * s], q.w, beat || 0)); }
      if (old) for (let k = 0; k < sides; k++) {
        const j = (k + 1) % sides, cc = typeof col === "function" ? col(i) : col; let A, B; if (take) { const v = (from + (i - 1) * take) % 1, y0 = Math.round(v * 255), y1 = Math.round((v + take) * 255), x0 = SK.across("bark", k / sides), x1 = SK.across("bark", (k + 1) / sides); A = [x0, y0, x1, y0, x1, y1]; B = [x0, y0, x1, y1, x0, y1]; }
        this.tri(old[k], old[j], ring[j], cc, A); this.tri(old[k], ring[j], ring[k], cc, B);
      }
      old = ring;
    });
  }
  // a leaf: two halves folded along the middle. d = where it points, u = roughly which way it faces
  leaf(p, d, u, len, wide, col, w, beat) {
    const s = norm(cross(d, u)), up = norm(cross(s, d)), mid = add(p, d, len * SK.FOLD), a = this.pt(p, w, beat), t = this.pt(add(add(p, d, len), up, -len * 0.12), w * 1.05, beat), [x0, xm, x1] = AT.leaf;
    const l = this.pt(add(add(mid, s, wide / 2), up, wide * 0.18), w, beat), r = this.pt(add(add(mid, s, -wide / 2), up, wide * 0.18), w, beat); this.tri(a, l, t, col, [xm, 1, x0, FOLD, xm, 254]); this.tri(a, t, r, col, [xm, 1, xm, 254, x1, FOLD]);
  }
  // a blade of grass: a narrow strip that bends over
  blade(p, az, len, wide, lean, col, tipCol, steps, bend, beat) {
    const dx = Math.cos(az), dz = Math.sin(az), sx = -dz, sz = dx; let l0 = -1, r0 = -1; const [x0, xm, x1] = AT.blade;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps, h = len * k * (1 - lean * 0.35 * k), out = len * lean * k * k, half = wide / 2 * (1 - k * 0.85), q = [p[0] + dx * out, p[1] + h, p[2] + dz * out], c = mixc(col, tipCol, k), w = bend * k * k, y1 = Math.round(k * 255), y0 = Math.round((i - 1) / steps * 255);
      if (i === steps) { const t = this.pt(q, w, beat); this.tri(l0, r0, t, c, [x0, y0, x1, y0, xm, y1]); break; }
      const l = this.pt([q[0] + sx * half, q[1], q[2] + sz * half], w, beat), r = this.pt([q[0] - sx * half, q[1], q[2] - sz * half], w, beat); if (i) { this.tri(l0, r0, r, c, [x0, y0, x1, y0, x1, y1]); this.tri(l0, r, l, c, [x0, y0, x1, y1, x0, y1]); } l0 = l; r0 = r;
    }
  }
}
// leaf colours: two ends to mix between, by season
function paint(s, kind) {
  const base = KINDS[kind].leaf.map(rgb), ever = kind === "Pine" || kind === "Palm" || kind === "Fern"; if (/^#[0-9a-f]{6}$/i.test(s.leafCol)) { const c = rgb(s.leafCol); return [c.map((v) => v * 0.72), c.map((v) => Math.min(1, v * 1.15 + 0.03))]; }
  const t = TURN[s.season]; if (!t || (s.season !== "Dry" && (ever || KINDS[kind].h < 1))) return base; return t.map(rgb);
}
const GROWERS = {
  Grass(g, s, tri, two) {
    const r = g.r, steps = tri >= 40 ? 3 : 2, n = Math.max(4, Math.round(tri / (steps * 2 - 1)));
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.11, len = 0.4 * (0.45 + r() * 0.7), c = mixc(two[0], two[1], r()); g.blade([Math.cos(a) * d, 0, Math.sin(a) * d], a + (r() - 0.5) * 1.6, len, 0.012 + r() * 0.01, 0.25 + r() * 0.7, c.map((v) => v * 0.5), c, steps, len * 0.55, r()); }
  },
  Meadow(g, s, tri, two) {
    const r = g.r, n = Math.floor(r() * (tri > 60 ? 3 : 2)), mix = s.seed % PETALS.length, col = rgb(PETALS[(mix + [0, 0, 0, 1, 1, 3][Math.floor(r() * 6)]) % PETALS.length]); GROWERS.Grass(g, s, tri - n * 20, two);   // some tufts have no flower; a field has one main colour
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = r() * 0.1, h = 0.3 + r() * 0.25, b = r(), top = [Math.cos(a) * d + (r() - 0.5) * 0.1, h, Math.sin(a) * d + (r() - 0.5) * 0.1], w = h * 0.45, petals = 6, R = 0.016 + r() * 0.01;
      g.blade([Math.cos(a) * d, 0, Math.sin(a) * d], Math.atan2(top[2] - Math.sin(a) * d, top[0] - Math.cos(a) * d), h * 1.02, 0.008, Math.hypot(top[0] - Math.cos(a) * d, top[2] - Math.sin(a) * d) / h, two[0], two[1], 2, w, b);
      for (let k = 0; k < petals; k++) { const q = k / petals * TAU + b * 6, d1 = norm([Math.cos(q), 0.5, Math.sin(q)]); g.leaf(top, d1, [0, 1, 0], R * 1.7, R * 0.95, col.map(shade(0.7 + r() * 0.15)), w, b); }
      const e = [0, 1, 2].map((k) => g.pt([top[0] + Math.cos(k * 2.1) * R * 0.4, h + R * 0.3, top[2] + Math.sin(k * 2.1) * R * 0.4], w, b)); g.tri(e[0], e[2], e[1], rgb("#E8B21C"));
    }
  },
  Reeds(g, s, tri, two) {
    const r = g.r, n = Math.max(4, Math.round(tri * 0.7 / 7));
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.22, len = 1.7 * (0.55 + r() * 0.45), c = mixc(two[0], two[1], r()); g.blade([Math.cos(a) * d, 0, Math.sin(a) * d], a, len, 0.028, 0.1 + r() * 0.35, c.map((v) => v * 0.55), c, 4, len * 0.3, r()); }
    for (let i = 0; i < Math.max(1, Math.round(tri / 45)); i++) { const a = r() * TAU, d = r() * 0.15, h = 1.25 + r() * 0.4, x = Math.cos(a) * d, z = Math.sin(a) * d, b = r(), w = h * 0.22; g.tube([{ p: [x, 0, z], r: 0.007, w: 0 }, { p: [x, h, z], r: 0.006, w }], 3, two[1], b); g.tube([{ p: [x, h - 0.02, z], r: 0.012, w }, { p: [x, h + 0.02, z], r: 0.024, w }, { p: [x, h + 0.2, z], r: 0.022, w: w * 1.1 }, { p: [x, h + 0.24, z], r: 0.004, w: w * 1.1 }], 5, rgb("#5B3A1E"), b); }
  },
  Fern(g, s, tri, two) {
    const r = g.r, fronds = tri > 500 ? 11 : 7, pairs = Math.max(6, Math.round(tri / fronds / 4.6));
    for (let f = 0; f < fronds; f++) {
      const az = f / fronds * TAU + (r() - 0.5) * 0.5, len = 0.75 * (0.7 + r() * 0.4), b = r(), c0 = mixc(two[0], two[1], r()), dx = Math.cos(az), dz = Math.sin(az), at = (k) => [dx * len * k * 0.95, len * (1.25 * k - 1.05 * k * k) + 0.03, dz * len * k * 0.95];
      g.tube([0, 0.25, 0.5, 0.75, 1].map((k) => ({ p: at(k), r: 0.006 * (1.1 - k), w: k * k * len * 0.4 })), 3, c0.map((v) => v * 0.6), b);
      for (let i = 1; i <= pairs; i++) { const k = 0.08 + i / pairs * 0.9, p = at(k), d = norm(add(at(Math.min(1, k + 0.03)), p, -1)), L = len * 0.3 * Math.sin(Math.min(1, (1.06 - k) * 1.35) * 1.57) * Math.min(1, k * 4); for (const e of [-1, 1]) { const o = norm([-dz * e + d[0] * 0.5, d[1] * 0.3 - 0.08, dx * e + d[2] * 0.5]); g.leaf(p, o, [0, 1, 0], L, Math.max(0.02, len * 0.95 / pairs * 1.25), c0.map(shade(0.8 + r() * 0.35)), k * k * len * 0.42, b); } }
    }
  },
  Bush(g, s, tri, two) { crown(g, s, tri, two, { h: 1.3, stems: 6, trunk: 0.02, spread: 0.95, levels: 2, leaf: [0.09, 0.062], bark: rgb("#77634C") }); },
  Oak(g, s, tri, two) { crown(g, s, tri, two, { h: 7, stems: 1, trunk: 0.26, spread: 1.0, levels: 4, first: 0.3, leaf: [0.24, 0.14], bark: rgb(KINDS.Oak.bark) }); },
  Birch(g, s, tri, two) { crown(g, s, tri, two, { h: 8, stems: 1, trunk: 0.13, spread: 0.55, levels: 3, first: 0.3, droop: 0.5, leaf: [0.17, 0.13], bark: rgb(KINDS.Birch.bark), marks: true }); },
  Pine(g, s, tri, two) {
    const r = g.r, H = 9 * (0.85 + r() * 0.25), bark = rgb(KINDS.Pine.bark), rings = clamp(Math.round(13 + tri / 1200), 14, 28), arms = tri > 5000 ? 8 : 6, per = Math.max(3, Math.round((tri - 200) / (rings * arms) / 4)), tilt = [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3], up = (k) => [tilt[0] * k * k, H * k, tilt[1] * k * k], sway = (k) => k * k * H * 0.045;
    g.tube([0, 0.02, 0.09, 0.18, 0.27, 0.36, 0.45, 0.54, 0.63, 0.72, 0.81, 0.9, 1].map((k) => ({ p: up(k), r: 0.17 * (1 - k * 0.97) + (k ? 0 : 0.06), w: sway(k) })), tri > 5000 ? 14 : 8, bark, 0, true);
    for (let i = 0; i < rings; i++) {
      const k = 0.13 + 0.85 * Math.pow(i / (rings - 1), 0.92), R = H * 0.25 * Math.pow(1 - k, 0.8) * (0.8 + r() * 0.35) + 0.12;
      for (let a = 0; a < arms; a++) {
        const az = a / arms * TAU + i * 1.1 + (r() - 0.5) * 0.5, L = R * (0.7 + r() * 0.5), o = up(clamp(k + (r() - 0.5) * 0.045, 0.08, 0.99)), dx = Math.cos(az), dz = Math.sin(az), b = r(), w = sway(k), at = (q) => [o[0] + dx * L * q, o[1] - L * (0.42 * q - 0.24 * q * q), o[2] + dz * L * q]; if (tri > 3000) g.tube((tri > 5000 ? [0, 0.32, 0.64, 0.92] : [0, 0.92]).map((q) => ({ p: at(q), r: 0.02 * (1.2 - k) * (1 - q * 0.85), w: w + q * L * 0.05 })), 3, bark.map((v) => v * 0.7), b, 1);
        for (let j = 0; j < per; j++) { const q = 0.12 + 0.88 * Math.pow((j + 0.5) / per, 0.8), p = at(q), c = mixc(two[0], two[1], clamp(q * 0.7 + r() * 0.4, 0, 1)).map((v) => v * (0.45 + 0.55 * q)), len = (0.2 + 0.35 * L * (1.1 - q)) * (0.7 + r() * 0.5); for (const e of [-1, 1]) { const f = 0.35 + r() * 0.8; g.leaf(p, norm([dx * f - dz * e, -0.18 - r() * 0.35, dz * f + dx * e]), [0, 1, 0], len, 0.09 + len * 0.16 + 0.42 / per, c, w + q * L * 0.06, b); } }
      }
    }
    for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; g.leaf(up(0.97), norm([Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35]), [Math.cos(a), 0, Math.sin(a)], 0.4, 0.09, two[1], sway(1), 0.5); }
  },
  Palm(g, s, tri, two) {
    const r = g.r, H = 6 * (0.85 + r() * 0.3), az0 = r() * TAU, lean = 0.6 + r() * 1.2, bark = rgb(KINDS.Palm.bark), rings = 12, at = (k) => [Math.cos(az0) * lean * k * k, H * k, Math.sin(az0) * lean * k * k], sway = (k) => k * k * H * 0.06, top = at(1);
    g.tube(Array.from({ length: rings * 2 + 1 }, (_, i) => { const k = i / (rings * 2); return { p: at(k), r: (0.15 - 0.055 * k + (k < 0.06 ? 0.06 : 0)) * (i % 2 ? 1.07 : 0.95), w: sway(k) }; }), 14, bark, 0, 0.5);
    const fronds = tri > 2500 ? 22 : 14, pairs = Math.max(9, Math.round((tri - 450) / fronds / 4.6));
    for (let f = 0; f < fronds; f++) {
      const az = f * 2.39996 + r() * 0.3, q = f / fronds, L = 2.4 * (0.8 + r() * 0.3), rise = 1.05 - q * 1.25, b = r(), dx = Math.cos(az), dz = Math.sin(az), c0 = mixc(two[1], two[0], q * 0.8 + r() * 0.2), rib = (k) => [top[0] + dx * L * k * (1 - 0.12 * k), top[1] + L * (rise * k - (0.75 + q * 0.25) * k * k), top[2] + dz * L * k * (1 - 0.12 * k)], w = (k) => sway(1) + k * k * 0.32;
      g.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => ({ p: rib(k), r: 0.022 * (1.05 - k), w: w(k) })), 3, mixc(two[1], bark, 0.4), b);
      for (let i = 1; i <= pairs; i++) { const k = 0.1 + 0.9 * i / pairs, p = rib(k), d = norm(add(rib(Math.min(1, k + 0.02)), rib(k - 0.02), -1)), len = L * 0.33 * Math.sin(clamp(1.12 - k, 0, 1) * 1.57 + 0.12) * Math.min(1, 0.4 + k * 2); for (const e of [-1, 1]) g.leaf(p, norm([-dz * e + d[0] * 0.75, d[1] * 0.5 - 0.32, dx * e + d[2] * 0.75]), [0, 1, 0], len, 0.035 + 0.6 * L / pairs / 3, c0.map(shade(0.78 + r() * 0.35)), w(k), b); }
    }
    for (let i = 0; i < 4; i++) { const a = r() * TAU, p = [top[0] + Math.cos(a) * 0.16, top[1] - 0.16, top[2] + Math.sin(a) * 0.16], R = 0.1; g.tube([-1, -0.5, 0.5, 1].map((k) => ({ p: [p[0], p[1] + k * R, p[2]], r: Math.sqrt(1.02 - k * k) * R, w: sway(1) })), 6, rgb("#5B4326"), 0); }
  }
};
// stems that fork a few times, with leaves around the last twigs
function crown(g, s, tri, two, o) {
  const r = g.r, H = o.h, tips = [], wood = tri * (o.levels > 2 ? 0.3 : 0.2), full = o.levels > 2; let used = 0;
  const bend = (y) => { const k = clamp(y / H, 0, 1.1); return k * k * H * (full ? 0.035 : 0.12); };
  const grow = (p, d, len, rad, lv) => {
    const steps = lv === 0 ? (full && tri > 5000 ? 10 : 6) : 3, L = [{ p, r: rad, w: bend(p[1]) }], kids = []; let q = p, e = d;
    for (let i = 1; i <= steps; i++) { const k = i / steps, wob = lv === 0 ? 0.13 : 0.32; e = norm([e[0] + (r() - 0.5) * wob, e[1] + (r() - 0.5) * wob * 0.6 + (lv ? (o.droop ? -o.droop * 0.12 * lv : 0.07) : 0.05), e[2] + (r() - 0.5) * wob]); q = add(q, e, len / steps); L.push({ p: q, r: rad * (1 - k * (lv === 0 && full ? 0.72 : 0.6)), w: bend(q[1]) }); kids.push([q, e, k]); }
    if (lv === 0 && full) L[0].r *= 1.55; const sides = lv === 0 ? (full && tri > 5000 ? 14 : 9) : lv === 1 ? (tri > 5000 ? 8 : 6) : 3, cost = sides * 2 * steps;
    if (used + cost < wood || lv === 0) { used += cost; const dim = o.marks ? 0.92 + r() * 0.08 : 0.85 + r() * 0.2; g.tube(L, sides, o.bark.map(shade(dim)), r(), lv < 2 ? true : 1); }
    if (lv >= o.levels - 1) { for (const [a, b, k] of kids) tips.push([a, b, len * 0.42, k]); return; }
    const n = lv === 0 && full ? 9 : full ? 5 : 4, from = lv === 0 && full ? o.first : 0.3;
    for (let i = 0; i < n; i++) {
      const k = from + (1 - from) * (i + 0.5 + (r() - 0.5) * 0.4) / n, j = clamp(k * steps, 0, steps - 0.001), a = L[Math.floor(j)], c = L[Math.floor(j) + 1], f = j % 1, at = add(a.p, add(c.p, a.p, -1), f), az = i * 2.39996 + r() * 0.8, sd = side(e), up = cross(sd, e), open = (0.75 + r() * 0.45) * (o.spread > 0.8 ? 1 : 0.75) * (lv === 0 && full ? 1.15 - k * 0.55 : 0.85);
      const out = add([sd[0] * Math.cos(az) + up[0] * Math.sin(az), sd[1] * Math.cos(az) + up[1] * Math.sin(az), sd[2] * Math.cos(az) + up[2] * Math.sin(az)], e, 0), dir = norm([out[0] * Math.sin(open) + e[0] * Math.cos(open), out[1] * Math.sin(open) + e[1] * Math.cos(open), out[2] * Math.sin(open) + e[2] * Math.cos(open)]);
      grow(at, dir, len * (lv === 0 && full ? (0.62 - 0.3 * Math.abs(k - 0.5)) * o.spread : 0.55) * (0.8 + r() * 0.35), (a.r + (c.r - a.r) * f) * (lv === 0 ? 0.48 : 0.6), lv + 1);
    }
  };
  for (let i = 0; i < o.stems; i++) { const a = i / o.stems * TAU + r(), t = o.stems > 1 ? 0.45 + r() * 0.5 : 0.04; grow([Math.cos(a) * 0.05 * (o.stems - 1) / 5, 0, Math.sin(a) * 0.05 * (o.stems - 1) / 5], norm([Math.cos(a) * t, 1, Math.sin(a) * t]), H * (full ? 0.82 : 0.6) * (0.9 + r() * 0.2), o.trunk, 0); }
  const n = Math.max(60, Math.round((tri - used) / 2.2 * (0.25 + s.lush / 100 * 0.95))), cover = Math.sqrt(clamp((full ? 9000 : 2000) / n, 0.6, 9)); let mid = [0, 0, 0]; tips.forEach((t) => { mid = add(mid, t[0], 1 / tips.length); }); let R = 0.01; tips.forEach((t) => { R = Math.max(R, Math.hypot(t[0][0] - mid[0], t[0][1] - mid[1], t[0][2] - mid[2])); });
  const hue = tips.map(() => r()), sprigs = clamp(Math.round(n / tips.length / 3), 0, 6), twigs = [];   // leaves sit along short sprigs, so none hangs in the air
  if (sprigs) tips.forEach((t, ti) => { const b = r(); for (let j = 0; j < sprigs; j++) {
    const a = r() * TAU, y = r() * 1.7 - 0.7 - (o.droop || 0) * 0.5, q = Math.sqrt(Math.max(0.05, 1 - y * y)), v = norm(add([Math.cos(a) * q, y, Math.sin(a) * q], t[1], 0.5)), end = add(t[0], v, t[2] * (0.6 + 0.45 * r())), sd = side(v), w = bend(t[0][1]), k = full ? 0.012 : 0.004;
    const x = g.pt(add(t[0], sd, k), w, b), z = g.pt(add(t[0], sd, -k), w, b), e = g.pt(end, bend(end[1]) + (full ? 0.04 : 0.02), b); g.tri(x, z, e, o.bark.map((c) => c * 0.55)); twigs.push({ ti, from: t[0], v, end, b, n: 0 });
  } });
  for (let i = 0; i < n; i++) {
    const tw = twigs.length ? twigs[i % twigs.length] : null, ti = tw ? tw.ti : Math.floor(r() * tips.length), t = tips[ti], a = r() * TAU, y = r() * 2 - 1, q = Math.sqrt(1 - y * y), rr = t[2] * Math.cbrt(r()), v = [Math.cos(a) * q, y, Math.sin(a) * q], at = tw ? 1 - 0.8 * Math.pow(r(), 1.3) * (tw.n++ ? 1 : 0) : 0, p = tw ? add(tw.from, add(tw.end, tw.from, -1), at) : add(t[0], v, rr); if (tw) { const s1 = side(tw.v), s2 = cross(s1, tw.v), q1 = tw.n * 2.4 + tw.b * 6; for (let c = 0; c < 3; c++) v[c] = tw.v[c] * (0.5 + at * 0.6) + (s1[c] * Math.cos(q1) + s2[c] * Math.sin(q1)) * 0.9 * (1.15 - at); } if (p[1] < H * 0.04) continue;
    const out = norm(add(p, mid, -1)), deep = clamp(Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) / R, 0, 1), d = norm([v[0] + out[0] * 0.5 + (r() - 0.5), v[1] * 0.4 - 0.25 - (o.droop || 0) * 0.6, v[2] + out[2] * 0.5 + (r() - 0.5)]), k = clamp(hue[ti] * 0.55 + r() * 0.45, 0, 1), c = mixc(two[0], two[1], k).map((x) => x * (0.42 + 0.58 * deep) * (0.85 + 0.15 * clamp(p[1] / H, 0, 1))), z = (0.75 + r() * 0.5) * cover;
    g.leaf(p, d, norm([out[0] + (r() - 0.5) * 0.9, out[1] + 0.8, out[2] + (r() - 0.5) * 0.9]), o.leaf[0] * z * 1.18, o.leaf[1] * z * 1.18, c, tw ? bend(tw.from[1]) * (1 - at) + (bend(tw.end[1]) + (full ? 0.04 : 0.02)) * at : bend(p[1]) + (full ? 0.05 : 0.03), tw ? tw.b : r());
  }
}

/* ---------- a field ---------- */
function settings(s) {
  const o = Object.assign({}, DEFAULTS); for (const k in DEFAULTS) if (s && s[k] !== undefined && s[k] !== null) o[k] = s[k]; if (!KINDS[o.kind]) o.kind = DEFAULTS.kind; if (!SEASONS.includes(o.season)) o.season = "Summer"; if (!BUDGET[o.quality]) o.quality = "Normal";
  const num = (k, a, b) => { const v = Number(o[k]); o[k] = clamp(Number.isFinite(v) ? v : DEFAULTS[k], a, b); }; num("count", 1, 6000); o.count = Math.round(o.count); num("area", 0, 80); num("size", 0.1, 6); num("vary", 0, 100); num("lush", 0, 100); num("steep", 5, 90); num("sway", 0, 100); num("seed", 1, 9999); return o;
}
// where they stand: spread evenly, never on a grid. More plants add to the ones already there
function places(s, ground) {
  const r = dice(s.seed * 7 + 3), out = [], n = s.count, R = n === 1 ? 0 : s.area; let tries = 0; const gap = R * Math.sqrt(1 / Math.max(1, n)) * 0.9, cells = new Map(), key = (x, z) => Math.floor(x / gap) + "," + Math.floor(z / gap);
  for (let i = 0; out.length < n && tries < n * 6; tries++) {
    const a = r() * TAU, d = R * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, turn = r() * TAU, k = 1 + (r() - 0.5) * 2 * s.vary / 100 * 0.8, v = r();
    if (R > 0 && tries < n * 4) { let near = false; const cx = Math.floor(x / gap), cz = Math.floor(z / gap); for (let u = -1; u < 2 && !near; u++) for (let w = -1; w < 2 && !near; w++) for (const q of cells.get((cx + u) + "," + (cz + w)) || []) if (Math.hypot(q.x - x, q.z - z) < gap) { near = true; break; } if (near) continue; }
    const y = ground ? ground(x, z) : 0; if (y == null) continue;
    if (ground && s.steep < 90) { const e = 0.25, a1 = ground(x + e, z), b1 = ground(x, z + e); if (a1 != null && b1 != null && Math.hypot(a1 - y, b1 - y) / e > Math.tan(s.steep * Math.PI / 180)) continue; }
    const q = { x, y, z, turn, k: k * s.size, v, i: i++ }; out.push(q); if (R > 0) { const id = key(x, z); if (cells.has(id)) cells.get(id).push(q); else cells.set(id, [q]); }
  }
  return out;
}
function build(set, ground) {
  const s = settings(set), K = KINDS[s.kind], spots = places(s, ground), notes = []; if (!spots.length) throw new Error("Nothing can grow here. Move it, or raise Steepest slope.");
  const budget = BUDGET[s.quality], each = Math.max(K.few, Math.min(K.tri, Math.floor(budget / spots.length))), room = Math.max(1, Math.floor(budget * 1.15 / each)); if (spots.length > room) { spots.length = room; notes.push("Showing " + room + " plants, the most at this quality."); } else if (spots.length < s.count) notes.push(spots.length + " of " + s.count + " found a place to grow.");
  const two = paint(s, s.kind), forms = Array.from({ length: Math.min(spots.length, K.h > 1 ? 7 : 12) }, (_, i) => { const g = new Grow(dice(s.seed * 131 + i * 17)); GROWERS[s.kind](g, s, each, two); return g; });
  let np = 0, nt = 0; for (const q of spots) { q.f = forms[q.i % forms.length]; np += q.f.W.length; nt += q.f.C.length; }
  const P = new Float32Array(np * 3), I = new Uint32Array(nt * 3), tc = new Uint8Array(nt * 3), pu = new Uint8Array(nt * 6), sw = new Uint8Array(np * 2); let a = 0, b = 0, lo = Infinity, hi = -Infinity, wide = 0;
  for (const q of spots) {
    const f = q.f, c = Math.cos(q.turn), d = Math.sin(q.turn), base = a, tint = 0.86 + q.v * 0.28, warm = (q.v * 7 % 1 - 0.5) * 0.1;
    for (let i = 0; i < f.W.length; i++, a++) {
      const x = f.P[i * 3] * q.k, y = f.P[i * 3 + 1] * q.k, z = f.P[i * 3 + 2] * q.k, X = q.x + x * c - z * d, Y = q.y + y, Z = q.z + x * d + z * c; P[a * 3] = X; P[a * 3 + 1] = Y; P[a * 3 + 2] = Z; if (Y < lo) lo = Y; if (Y > hi) hi = Y; wide = Math.max(wide, Math.abs(X), Math.abs(Z));
      sw[a * 2] = clamp(Math.round(f.W[i] * q.k * 255), 0, 255); sw[a * 2 + 1] = Math.floor(((f.B[i] + q.v) % 1) * 255.99);
    }
    pu.set(f.U, b * 6); for (let i = 0; i < f.C.length; i++, b++) { const col = f.C[i]; for (let k = 0; k < 3; k++) { I[b * 3 + k] = base + f.I[i * 3 + k]; tc[b * 3 + k] = clamp(Math.round((col[k] * tint + (k === 0 ? warm * col[1] : 0)) * 255), 0, 255); } }
  }
  // the middle stays over 0, 0, so growing it again never moves the field
  const mid = (lo + hi) / 2, half = Math.max(wide, (hi - lo) / 2), model = M.finishMesh(s.count > 1 ? s.kind + " field" : s.kind, P, I, tc);
  for (let i = 0; i < np; i++) { model.v[i * 3] = P[i * 3] / half; model.v[i * 3 + 1] = (P[i * 3 + 1] - mid) / half; model.v[i * 3 + 2] = P[i * 3 + 2] / half; }
  model.hy = (hi - lo) / 2 / half; model.sw = sw; model.pu = pu; model.skin = s.kind; return { model, half, low: lo, mid, n: spots.length, settings: s, notes };
}

/* ---------- wind ---------- */
const force = (o, scene) => (o && o.type === "mesh" && o.plant && o.mesh && o.mesh.sw && o.mesh.sw.length * 3 === o.mesh.v.length * 2 ? (o.plant.sway == null ? 50 : o.plant.sway) / 50 * (0.25 + (scene.wxWind == null ? 30 : scene.wxWind) / 100 * 1.5) : 0);
const moves = (o, scene) => force(o, scene) > 0 && (o.plant.sway == null || o.plant.sway > 0);
// gusts roll over the field along the wind; each leaf trembles on its own beat
function swayed(o, scene, t, out) {
  if (!moves(o, scene)) return null; const F = force(o, scene), m = o.mesh, v = m.v, sw = m.sw, n = v.length / 3, P = out && out.length === v.length ? out : new Float32Array(v.length), wa = (scene.wind == null ? 30 : scene.wind) * Math.PI / 180, ry = (o.ry || 0) * Math.PI / 180;
  const sx = o.s * (o.sx || 1), sy = o.s * (o.sy || 1), sz = o.s * (o.sz || 1), cr = Math.cos(ry), sr = Math.sin(ry), X = Math.cos(wa), Z = Math.sin(wa), lx = X * cr - Z * sr, lz = X * sr + Z * cr, size = o.plant.half ? o.s / o.plant.half : 1, big = KINDS[o.plant.kind] && KINDS[o.plant.kind].h > 3, slow = big ? 0.55 : 1;
  for (let i = 0; i < n; i++) {
    const w = sw[i * 2] / 255 * size, j = i * 3, x = v[j], y = v[j + 1], z = v[j + 2]; if (!w) { P[j] = x; P[j + 1] = y; P[j + 2] = z; continue; }
    const b = sw[i * 2 + 1] / 255 * TAU, along = (x * sx * lx + z * sz * lz) * 0.45, over = (z * sz * lx - x * sx * lz) * 0.3, q = t * slow;
    const gust = 0.55 + 0.45 * Math.sin(q * 1.15 - along + Math.sin(over + q * 0.31) * 0.8) , beat = Math.sin(q * 2.7 - along * 1.6 + b * 0.35) * 0.22, d = w * F * (gust * (0.7 + 0.3 * Math.sin(q * 0.37)) + beat), f = Math.min(w, 0.06) * 0.35 * F * Math.sin(t * 9 + b * 3), g = Math.min(w, 0.06) * 0.3 * F * Math.sin(t * 7.3 + b * 5);
    P[j] = x + (lx * d - lz * f) / sx; P[j + 1] = y + (g - Math.abs(d) * Math.min(1, d * d / (w * w * 3 + 1e-6)) * 0.35) / sy; P[j + 2] = z + (lz * d + lx * f) / sz;
  }
  return P;
}
// the ground under a plant or field `o`, in its own directions and size (k = scene units for one of its own). Nothing grows under
// water, except reeds near the shore
function groundOf(sc, o, s, k) {
  const CT = require("./controls.js"), base = require("./editor.js").groundY(sc), a = (o.ry || 0) * Math.PI / 180, c = Math.cos(a), d = Math.sin(a), hills = sc.objs.filter((q) => q.type === "terrain"), low = s.kind === "Reeds" ? 0.5 : 0;
  return (x, z) => { const wx = o.x + (x * c + z * d) * k * (o.sx || 1), wz = o.z + (z * c - x * d) * k * (o.sz || 1); let y = null; for (const q of hills) { const t = CT.terrainY(q, wx, wz); if (t != null && (y == null || t > y)) y = t; } if (y == null) { if (sc.water && !sc.ground) return s.kind === "Reeds" ? base / k : null; y = 0; } return sc.water && y < base - low ? null : y / k; };
}
// where it stands, to tell later whether it was moved off the ground it grew on
const spotOf = (o) => [o.x, o.z, o.ry || 0, +(o.s).toFixed(4)].join();
module.exports = { groundOf, spotOf, DEFAULTS, KINDS, SEASONS, BUDGET, settings, places, build, moves, swayed };
