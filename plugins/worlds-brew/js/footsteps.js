"use strict";
// Pixel Scape footprints: where a moving character's feet come down, the marks they press into the ground, and the dust they kick up.
// Everything follows from the moves on the timeline, so any moment of the film can be drawn on its own.
//   o.steps = { shape, depth, dust, size, col }       settings on a character, replaced, never changed
//   steps(o, body, motion) -> [{ t, x, y, z, turn, long, wide, side, hit }]   every footfall of the film, in the scene's units
//   drape(prints, surfaces) -> one patch for each print, laid over the ground below it
//   trod(patches, shape, cover) -> the marks as real relief in settled snow: walls, a trodden floor and the snow that was pushed aside
const PT = require("./particles.js"), MO = require("./motion.js");
const SHAPES = ["Auto", "Boot", "Claw", "Point", "Round"], LIMIT = { depth: [0, 3, 1], dust: [0, 3, 1], size: [0.4, 3, 1] }, SOIL = "#4A4038";
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, D2R = Math.PI / 180;

function clean(e) {
  if (!e || typeof e !== "object") return null; const o = { shape: SHAPES.includes(e.shape) ? e.shape : "Auto" };
  for (const k in LIMIT) o[k] = Number.isFinite(e[k]) ? clamp(e[k], LIMIT[k][0], LIMIT[k][1]) : LIMIT[k][2];
  o.col = /^#[0-9a-f]{6}$/i.test(e.col || "") ? e.col.toUpperCase() : SOIL; if (e.on === false) o.on = false; return o;
}
const make = (extra) => clean(Object.assign({}, extra));

// an object's own place at a time: its keys on the timeline, or where it stands
function placeOf(o, motion) {
  const keyed = {}; for (const p of ["x", "y", "z", "s", "ry"]) { const k = MO.track(motion, o.id, p); if (k && !k.off && k.keys && k.keys.length) keyed[p] = k; }
  return (t) => { const g = (p) => (keyed[p] ? MO.valueAt(keyed[p], t) : o[p] || 0); return { x: g("x"), y: g("y"), z: g("z"), s: keyed.s ? g("s") : o.s, ry: g("ry") * D2R }; };
}
const RATE = 48;
const memo = new Map();
function steps(o, body, motion) {
  const S = MO.strips(motion, o.id); if (!S.length || !body || !body.feetAt) return [];
  const key = JSON.stringify([S, motion.dur, o.x, o.y, o.z, o.s, o.sx, o.sy, o.sz, o.ry, !!o.stay, motion.tracks.filter((k) => k.on === o.id && k.keys)]), old = memo.get(o.id); if (old && old.key === key && old.body === body) return old.list;
  const place = placeOf(o, motion), n = Math.ceil(motion.dur * RATE) + 1, list = [], feet = [];
  for (let i = 0; i < n; i++) {
    const t = i / RATE, q = place(t), r = body.feetAt(S, t), sx = q.s * (o.sx || 1), sy = q.s * (o.sy || 1), sz = q.s * (o.sz || 1), c = Math.cos(q.ry), s = Math.sin(q.ry), go = o.stay ? { x: 0, z: 0 } : r.travel;
    r.feet.forEach((f, k) => { const x = (f.at[0] + (go.x || 0)) * sx, z = (f.at[2] + go.z) * sz, dx = f.dir[0] * c + f.dir[2] * s, dz = -f.dir[0] * s + f.dir[2] * c; (feet[k] || (feet[k] = [])).push({ t, x: q.x + x * c + z * s, y: q.y + f.at[1] * sy, z: q.z - x * s + z * c, turn: Math.atan2(dx, dz), long: f.long * q.s, wide: f.wide * q.s, paw: f.paw }); });
  }
  feet.forEach((F, side) => {
    const L = Math.max(F[0].long, 0.06 * o.s), low = F.map((p) => p.y).sort((a, b) => a - b)[Math.floor(F.length * 0.08)]; let since = -1, top = 0, last = null;
    for (let i = 0; i <= F.length; i++) {
      const p = F[i], a = F[Math.max(0, i - 1)], b = F[Math.min(F.length - 1, i + 1)], down = p && p.y - low < L * 0.22 && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / Math.max(1e-6, b.t - a.t) < L * 2.2;
      if (down) { if (since < 0) since = i; continue; } if (p) top = Math.max(top, p.y - low); if (since < 0) continue;
      if (i - since >= 3 || !p) { const q = F[Math.min(i - 1, since + Math.floor((i - since) * 0.4))], first = F[since]; if (!last || Math.hypot(q.x - last.x, q.z - last.z) > L * 0.3) { last = { t: since ? first.t : -1, x: q.x, y: q.y, z: q.z, turn: q.turn, long: q.long, wide: q.wide, side: side % 2, foot: side, paw: q.paw, hit: since ? clamp(top / L, 0.5, 2.5) : 0 }; list.push(last); } }
      since = -1; top = 0;
    }
  });
  list.sort((a, b) => a.t - b.t); memo.set(o.id, { key, body, list }); if (memo.size > 60) memo.delete(memo.keys().next().value); return list;
}
const shapeOf = (o, p) => (o.steps.shape !== "Auto" ? o.steps.shape : p.paw ? "Claw" : o.rig && o.rig.creature ? "Point" : "Boot");

// how the ground is pushed, u and v from -1 to 1 over the patch (toes at +v): below 0 pressed in, above 0 the rim. EDGE = the sole's share of the patch
const EDGE = 0.7;
function inside(shape, u, v) {   // about how far inside the outline, 1 = the middle
  if (shape === "Boot") { const e = (x, y, a, b, k) => (1 - Math.hypot((u - x) / a, (v - y) / b)) * k; return Math.max(e(0.06, 0.36, 0.84, 0.64, 0.75), e(0, -0.58, 0.7, 0.42, 0.55), e(0.03, -0.15, 0.6, 0.62, 0.5)); }   // ball, heel and the waist between them
  if (shape === "Claw") { const e = (x, y, a, b) => 1 - Math.hypot((u - x) / a, (v - y) / b); let m = e(0, -0.35, 0.55, 0.48) * 0.5; for (const k of [-1, 0, 1]) { const x = k * 0.5, y = 0.42 - Math.abs(k) * 0.16, c = Math.cos(k * 0.35), s = Math.sin(k * 0.35), a = (u - x) * c - (v - y) * s, b = (u - x) * s + (v - y) * c; m = Math.max(m, (1 - Math.hypot(a / 0.2, b / 0.52)) * 0.24); } return m; }
  if (shape === "Point") return (1 - Math.hypot(u / 0.8, v)) * 0.8; return (1 - Math.hypot(u, v)) * 0.7;
}
const rag = (u, v) => PT.noise()[((Math.floor((v + 1) * 40) % PT.NS + PT.NS) % PT.NS) * PT.NS + ((Math.floor((u + 1) * 40) % PT.NS + PT.NS) % PT.NS)] - 0.5;
function press(shape, u, v) {
  const d = inside(shape, u / EDGE, v / EDGE) + rag(u, v) * 0.1, deep = smooth(-0.02, 0.16, d), rim = Math.exp(-(((d + 0.13) / 0.13) ** 2)) * 0.5; let h = -deep + rim * (1 - deep);
  if (shape === "Boot" && deep > 0.3) { const y = v / EDGE, bar = smooth(0.25, 0.6, Math.abs(((y * 5.5 + 40) % 1) * 2 - 1)); h += deep * 0.42 * bar * smooth(0.1, 0.24, d) * smooth(0.08, 0.16, Math.abs(y + 0.16)); }
  return h + rag(v, u) * 0.12 * deep;
}
// the marks as pictures: colour and cover (RGBA) and relief as directions, w x h, toes at the top row's end
const pics = new Map(), PW = 96, PH = 144;
function picture(shape) {
  if (pics.has(shape)) return pics.get(shape); const H = new Float32Array(PW * PH), rgba = new Uint8Array(PW * PH * 4), nrm = new Uint8Array(PW * PH * 4), U = (i) => (i + 0.5) / PW * 2 - 1, V = (j) => (j + 0.5) / PH * 2 - 1;
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) H[j * PW + i] = press(shape, U(i), V(j));
  const at = (i, j) => H[clamp(j, 0, PH - 1) * PW + clamp(i, 0, PW - 1)];
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
    const k = (j * PW + i) * 4, h = at(i, j), nx = (at(i - 1, j) - at(i + 1, j)) * 3.2, ny = (at(i, j - 1) - at(i, j + 1)) * 3.2, l = Math.hypot(nx, ny, 1), out = Math.min(1 - Math.abs(U(i)), 1 - Math.abs(V(j))), near = smooth(-0.62, -0.08, inside(shape, U(i) / EDGE, V(j) / EDGE)), g = clamp(0.92 + h * 0.62, 0.2, 1.25) * 200;
    rgba[k] = rgba[k + 1] = rgba[k + 2] = Math.min(255, g); rgba[k + 3] = Math.round(255 * near * smooth(0, 0.12, out) * clamp(0.18 + Math.abs(h) * 1.2, 0, 0.94));
    nrm[k] = Math.round((nx / l * 0.5 + 0.5) * 255); nrm[k + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); nrm[k + 2] = Math.round((1 / l * 0.5 + 0.5) * 255); nrm[k + 3] = 255;
  }
  const p = { w: PW, h: PH, rgba, nrm }; pics.set(shape, p); return p;
}

const NU = 8, NV = 12, PLAIN = { nu: NU, nv: NV, edge: EDGE };
// surfaces = [{ p, index, m }]: points (3 numbers each), corner numbers or null, and a 4x4 matrix by columns; floor = the height of the flat ground, or null
function drape(prints, surfaces, floor, grid) {   // grid = { nu, nv, edge } for finer patches
  const { nu: NU, nv: NV, edge: EDGE } = grid || PLAIN, R = prints.map((q) => { const hw = q.wide / 2 / EDGE, hl = q.long / 2 / EDGE, r = Math.hypot(hw, hl); return { q, hw, hl, r, c: Math.cos(q.turn), s: Math.sin(q.turn), tris: [], most: q.y + q.long * 0.9 }; });
  if (!R.length) return []; const x0 = Math.min(...R.map((r) => r.q.x - r.r)), x1 = Math.max(...R.map((r) => r.q.x + r.r)), z0 = Math.min(...R.map((r) => r.q.z - r.r)), z1 = Math.max(...R.map((r) => r.q.z + r.r));
  for (const { p, index, m } of surfaces) {
    const n = p.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n); for (let i = 0; i < n; i++) { const a = p[i * 3], b = p[i * 3 + 1], c = p[i * 3 + 2]; X[i] = m[0] * a + m[4] * b + m[8] * c + m[12]; Y[i] = m[1] * a + m[5] * b + m[9] * c + m[13]; Z[i] = m[2] * a + m[6] * b + m[10] * c + m[14]; }
    const count = index ? index.length : n; for (let t = 0; t < count; t += 3) {
      const a = index ? index[t] : t, b = index ? index[t + 1] : t + 1, c = index ? index[t + 2] : t + 2, ax = Math.min(X[a], X[b], X[c]); if (ax > x1) continue; const bx = Math.max(X[a], X[b], X[c]); if (bx < x0) continue; const az = Math.min(Z[a], Z[b], Z[c]); if (az > z1) continue; const bz = Math.max(Z[a], Z[b], Z[c]); if (bz < z0) continue;
      for (const r of R) if (bx > r.q.x - r.r && ax < r.q.x + r.r && bz > r.q.z - r.r && az < r.q.z + r.r) r.tris.push(X[a], Y[a], Z[a], X[b], Y[b], Z[b], X[c], Y[c], Z[c]);
    }
  }
  const height = (r, x, z) => { let h = floor != null && floor <= r.most ? floor : -Infinity; const T = r.tris; for (let i = 0; i < T.length; i += 9) { const ux = T[i + 3] - T[i], uz = T[i + 5] - T[i + 2], vx = T[i + 6] - T[i], vz = T[i + 8] - T[i + 2], d = ux * vz - uz * vx; if (Math.abs(d) < 1e-12) continue; const px = x - T[i], pz = z - T[i + 2], a = (px * vz - pz * vx) / d, b = (ux * pz - uz * px) / d; if (a < -1e-4 || b < -1e-4 || a + b > 1.0002) continue; const y = T[i + 1] + a * (T[i + 4] - T[i + 1]) + b * (T[i + 7] - T[i + 1]); if (y > h && y <= r.most) h = y; } return h; };
  return R.map((r) => { const pos = new Float32Array((NU + 1) * (NV + 1) * 3), mid = height(r, r.q.x, r.q.z); if (mid === -Infinity || r.q.y - mid > r.q.long * 1.2) return null;   // no ground under this foot
    for (let j = 0, k = 0; j <= NV; j++) for (let i = 0; i <= NU; i++, k += 3) { const a = (i / NU * 2 - 1) * r.hw, b = (j / NV * 2 - 1) * r.hl, x = r.q.x + a * r.c + b * r.s, z = r.q.z - a * r.s + b * r.c, y = height(r, x, z); pos[k] = x; pos[k + 1] = y === -Infinity ? mid : y; pos[k + 2] = z; } return { step: r.q, pos, y: mid }; });
}

// In settled snow. The ground stays where it is, so the snow around a foot is built up instead: a soft bank that rises towards the sole,
// a steep wall, and a floor with the tread in it. heap() is that height, 0..1 of the snow's depth. u, v from -1 to 1 over the patch
const DEEP = { nu: 26, nv: 40, edge: 0.46 };
const down = (shape, u, v) => smooth(-0.05, 0.09, inside(shape, u / DEEP.edge, v / DEEP.edge) + rag(u, v) * 0.05);
function heap(shape, u, v) {
  const y = v / DEEP.edge, d = inside(shape, u / DEEP.edge, y), deep = down(shape, u, v), out = smooth(0, 0.35, 1 - Math.max(Math.abs(u), Math.abs(v))), bank = 0.7 * smooth(-0.95, -0.12, d) + 0.3 * smooth(-0.4, -0.04, d), lumps = PT.noise()[((Math.floor((v + 1) * 11) % PT.NS + PT.NS) % PT.NS) * PT.NS + Math.floor((u + 1) * 7) % PT.NS] - 0.5;
  let floor = 0.07; if (shape === "Boot") floor += 0.11 * smooth(0.25, 0.6, Math.abs(((y * 5.5 + 40) % 1) * 2 - 1)) * smooth(0.12, 0.24, d) * smooth(0.08, 0.16, Math.abs(y + 0.16));
  return out * (bank * (0.92 + 0.16 * lumps + 0.1 * v) * (1 - deep) + floor * deep);
}
/* patches from drape(prints, surfaces, floor, DEEP). shape(step) = its mark, cover(x, y, z, up) = how much snow lies there, 0..1, k = how much
   lies in the scene, tall = the Print depth. Returns { pos, shade, clear, index, ends }: points, how open to the sky each one is, how solid the snow is there, and where each print's triangles end */
function trod(patches, shape, cover, k, tall) {
  const { nu: U, nv: V, edge: E } = DEEP, per = (U + 1) * (V + 1), pos = new Float32Array(patches.length * per * 3), shade = new Float32Array(patches.length * per), clear = new Float32Array(patches.length * per), index = [], ends = [];
  patches.forEach((q, n) => {
    const s = q.step, kind = shape(s), way = s.side ? -1 : 1, base = n * per, H = s.long * 0.145 * (kind === "Boot" ? 1 : 0.5) * (0.45 + 0.55 * k) * Math.min(2, tall), at = (i, j) => (Math.max(0, Math.min(V, j)) * (U + 1) + Math.max(0, Math.min(U, i))) * 3, P = q.pos, on = new Uint8Array(per);
    // where other feet came down close by, the bank of this one is trodden flat too
    const near = patches.filter((r) => r !== q && Math.hypot(r.step.x - s.x, r.step.z - s.z) < (s.long + r.step.long) / 2 / E && Math.abs(r.step.y - s.y) < s.long).map((r) => ({ s: r.step, kind: shape(r.step), way: r.step.side ? -1 : 1, c: Math.cos(r.step.turn), n: Math.sin(r.step.turn) }));
    for (let j = 0, m = 0; j <= V; j++) for (let i = 0; i <= U; i++, m++) {
      const u = (i / U * 2 - 1) * way, v = j / V * 2 - 1, a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2], up = Math.abs(uz * vx - ux * vz) / (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) || 1);
      const x = P[m * 3], y = P[m * 3 + 1], z = P[m * 3 + 2]; let h = heap(kind, u, v), deep = down(kind, u, v);
      for (const r of near) { const dx = x - r.s.x, dz = z - r.s.z, ru = (dx * r.c - dz * r.n) / (r.s.wide / 2 / E) * r.way, rv = (dx * r.n + dz * r.c) / (r.s.long / 2 / E); if (Math.abs(ru) < 1 && Math.abs(rv) < 1) { const f = down(r.kind, ru, rv); h += (Math.min(h, 0.05) - h) * f; deep = Math.max(deep, f); } }
      const lie = cover(x, y, z, up); h *= lie; clear[base + m] = lie * Math.max(smooth(0.004, 0.09, h), smooth(0, 0.3, deep)); on[m] = clear[base + m] > 0.004 ? 1 : 0; pos[(base + m) * 3] = x; pos[(base + m) * 3 + 1] = y + 0.002 + h * H; pos[(base + m) * 3 + 2] = z; shade[base + m] = 1 - deep * lie * clamp(tall, 0, 1);
    }
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; if (on[a] + on[b] + on[c] + on[d]) index.push(base + a, base + c, base + b, base + b, base + c, base + d); }
    ends.push(index.length);
  });
  return { pos, shade, clear, index, ends };
}

// loose dust is paler than the soil it comes from
const dusty = (h) => "#" + [1, 3, 5].map((i, k) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.45 + [212, 162, 124][k] * 0.55).toString(16).padStart(2, "0")).join("").toUpperCase();
// the dust of the steps around a moment, as bursts for the particles engine. ground(step) = the height it landed on
const POWDER = ["#F4F7FB", "#CFD9E6"];   // where snow lies
function dust(o, list, t, ground, snowy) {
  const e = o.steps; if (!(e.dust > 0)) return []; const out = [], life = 1.1; list.forEach((p, i) => { if (!p.hit || t < p.t || t > p.t + life * 1.6) return; const y = ground(p); if (y == null) return; const L = p.long * e.size, k = e.dust * Math.min(1.6, p.hit), white = !!(snowy && snowy(p));
    out.push({ id: 1e6 + o.id * 100 + i % 24, type: "light", x: p.x, y: y + L * 0.12, z: p.z, s: 1, emit: PT.make("Shockwave", { burst: true, start: p.t, count: Math.round(16 + 12 * k), speed: L * 3.2 * Math.sqrt(k), life, size: L * 0.42, area: L * 0.35, grow: 3.4, glow: 0.42 * Math.min(1.6, k), lift: 0.25, col: white ? POWDER[0] : dusty(e.col), col2: white ? POWDER[1] : e.col }) }); }); return out;
}
module.exports = { SHAPES, LIMIT, SOIL, NU, NV, EDGE, clean, make, steps, shapeOf, press, picture, drape, DEEP, heap, trod, dust };
