"use strict";
// Pixel Scape: particle effects. Embers, sparks, ash, dust, fireflies, magic, fire and smoke that come off any object or lamp.
// No Three.js and no window here: the live view, the GPU engine, Cinema and the tests share it.
//
//   o.emit = { kind, count, life, size, grow, speed, push, spread, lift, drag, swirl, wind, area, col, col2, glow, from, limb, start, stop, burst }
//     look     (from the kind) "glow" soft dots, "streak" sparks drawn out along their way, "flake" turning scraps, "chunk" tumbling stones, "puff" lit clouds, "fire"
//     count    how many are in the air at once        life   seconds each one lasts          size   across, in scene units; grow = how much larger it ends
//     speed    units a second, push = "Up" "Ahead" "Out" "Down", spread = degrees round it    lift   pulls up (or down, below 0)
//     drag     slows it down, swirl = eddies, wind = how much of the weather's wind it takes  area   how far from the middle it starts, sideways
//     col      colour when new, col2 when old, glow = brightness                              from   "Middle", "Surface", or "Limb" with limb = a number of its creature rig
//     start, stop  seconds on the timeline (stop 0 = never). A stream that starts at 0 is already in full flow. burst = all at once, one time
//
// HOW IT WORKS: nothing is simulated or stored. Each particle's whole life follows from its number, so any moment of the film can be
// drawn on its own and always looks the same. It keeps the place where its source WAS when it left, so moving things leave trails.
const { skyAt, camBasis } = require("./scene.js"), WX = require("./weather.js"), MO = require("./motion.js");
const TAU = Math.PI * 2, RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a + (b - a) * f, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const PUSH = ["Up", "Ahead", "Out", "Down"], FROM = ["Middle", "Surface", "Limb"], MAX = 6000;
const base = { count: 200, life: 3, size: 0.05, grow: 1, speed: 1, push: "Up", spread: 30, lift: 0, drag: 0.5, swirl: 0.3, wind: 0.5, area: 0.5, col: "#FFB45A", col2: "#FF3A0A", glow: 1, from: "Middle", limb: 0, start: 0, stop: 0, burst: false };
const K = (look, o) => Object.assign({}, base, o, { look });
const KINDS = {
  Embers: K("glow", { count: 260, life: 4.5, size: 0.035, grow: 0.4, speed: 0.7, spread: 35, lift: 0.25, swirl: 0.7, wind: 1, area: 2.5, col: "#FFC46B", col2: "#FF3C08", glow: 1.3 }),
  Sparks: K("streak", { count: 220, life: 0.9, size: 0.02, grow: 0.5, speed: 5, spread: 70, lift: -6, drag: 0.8, swirl: 0.05, wind: 0.1, area: 0.05, col: "#FFF0C0", col2: "#FF6A10", glow: 1.5 }),
  Ash: K("flake", { count: 500, life: 9, size: 0.045, speed: 0.25, push: "Down", spread: 80, lift: 0, swirl: 0.8, wind: 1, area: 9, col: "#8A8480", col2: "#5A5552", glow: 1 }),
  Dust: K("puff", { count: 50, life: 3.2, size: 0.35, grow: 4, speed: 0.7, push: "Out", spread: 20, lift: 0.02, drag: 1.4, swirl: 0.3, wind: 0.6, area: 0.8, col: "#C4AE94", col2: "#A8957F", glow: 0.16 }),
  Fireflies: K("glow", { count: 70, life: 6, size: 0.05, speed: 0.15, push: "Out", spread: 90, swirl: 1.4, wind: 0.1, area: 5, col: "#D8FF6A", col2: "#8CFF3A", glow: 1.4 }),
  Magic: K("glow", { count: 420, life: 2.2, size: 0.045, grow: 0.2, speed: 0.6, spread: 60, lift: 0.5, swirl: 1.1, wind: 0, area: 0.2, col: "#9BE8FF", col2: "#B03CFF", glow: 1.4, from: "Surface" }),
  Campfire: K("fire", { count: 90, life: 1.0, size: 0.55, grow: 0.7, speed: 1.3, spread: 12, lift: 1.4, drag: 0.6, swirl: 0.25, wind: 0.4, area: 0.28, col: "#FFD98A", col2: "#FF3A06", glow: 1.1 }),
  "Fire breath": K("fire", { count: 240, life: 0.75, size: 0.1, grow: 9, speed: 8, push: "Ahead", spread: 9, lift: 1.2, drag: 1.5, swirl: 0.5, wind: 0.2, area: 0.03, col: "#FFDC96", col2: "#FF3A06", glow: 0.85, from: "Limb" }),
  Smoke: K("puff", { count: 90, life: 6, size: 0.6, grow: 4.5, speed: 1.1, spread: 10, lift: 0.25, drag: 0.35, swirl: 0.6, wind: 1, area: 0.3, col: "#3A3634", col2: "#6E6A68", glow: 0.34 }),
  Shockwave: K("puff", { count: 130, life: 2.4, size: 0.6, grow: 3.4, speed: 7, push: "Out", spread: 14, lift: 0.1, drag: 2.6, swirl: 0.25, wind: 0.3, area: 0.4, col: "#A58F78", col2: "#7E6E60", glow: 0.3, burst: true }),
  "Lava fountain": K("streak", { count: 700, life: 2.8, size: 0.06, grow: 0.7, speed: 13, spread: 15, lift: -9.8, drag: 0.12, swirl: 0.1, wind: 0.15, area: 0.35, col: "#FFD27A", col2: "#FF3204", glow: 1.7 }),
  Rubble: K("chunk", { count: 160, life: 2.4, size: 0.1, grow: 1, speed: 6.5, spread: 55, lift: -11, drag: 0.15, swirl: 0, wind: 0, area: 0.5, col: "#4A4038", col2: "#3A322C", glow: 1, burst: true })
};
const HEX = /^#[0-9a-f]{6}$/i, LIMIT = { count: [1, MAX], life: [0.05, 60], size: [0.002, 20], grow: [0, 20], speed: [0, 60], spread: [0, 180], lift: [-30, 30], drag: [0, 10], swirl: [0, 10], wind: [0, 3], area: [0, 200], glow: [0, 4], limb: [0, 60], start: [0, 600], stop: [0, 600] };
function clean(e) {   // sound settings from a file or a dial; null when there is nothing to use
  if (!e || typeof e !== "object" || !KINDS[e.kind]) return null; const d = KINDS[e.kind], o = { kind: e.kind };
  for (const k in LIMIT) o[k] = Number.isFinite(e[k]) ? clamp(e[k], ...LIMIT[k]) : d[k]; o.count = Math.round(o.count); o.limb = Math.round(o.limb);
  o.push = PUSH.includes(e.push) ? e.push : d.push; o.from = FROM.includes(e.from) ? e.from : d.from; for (const k of ["col", "col2"]) o[k] = HEX.test(e[k] || "") ? e[k].toUpperCase() : d[k]; o.burst = e.burst == null ? d.burst : !!e.burst; if (e.on === false) o.on = false; return o;
}
const make = (kind, extra) => clean(Object.assign({ kind }, KINDS[kind], extra)), look = (e) => KINDS[e.kind].look;
const more = [];   // f(scene) -> further emitters that are not objects of the scene, such as the dust of footsteps
const emitters = (sc) => sc.objs.filter((o) => o.emit && o.emit.on !== false && !o.hide && KINDS[o.emit.kind]).concat(...more.map((f) => f(sc)));

const floorOf = (sc) => (sc.water ? sc.waterLvl || 0 : sc.ground ? 0 : -1e9);   // nothing sinks below the ground or the water
// four even numbers in 0..1 for particle i in its k-th life
function rnd(i, k, s) { let a = (Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(k + 7, 0x85EBCA6B) ^ Math.imul(s, 0xC2B2AE35)) >>> 0; a = Math.imul(a ^ (a >>> 15), 0x2C1B3C6D); a = Math.imul(a ^ (a >>> 12), 0x297A2D39); return ((a ^ (a >>> 15)) >>> 0) / 4294967296; }
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// where an object is at any time of the film, from its keyframes
function placeAt(sc, o, t) {
  const p = { x: o.x, y: o.y, z: o.z, rx: o.rx || 0, ry: o.ry || 0, rz: o.rz || 0, s: o.s || 1, sx: o.sx || 1, sy: o.sy || 1, sz: o.sz || 1 };
  if (sc.motion) for (const tr of sc.motion.tracks) if (tr.on === o.id && !tr.off && !tr.strips && t !== null) { const v = MO.valueAt(tr, t); if (tr.p === "quat") { const [x, y, z, w] = v; p.m = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]; } else if (tr.p in p) p[tr.p] = v; }
  p.m = p.m || MO.rotMat(p); return p;
}
const out3 = (p, v, move) => { const a = [v[0] * p.s * p.sx, v[1] * p.s * p.sy, v[2] * p.s * p.sz], m = p.m, q = [m[0] * a[0] + m[1] * a[1] + m[2] * a[2], m[3] * a[0] + m[4] * a[1] + m[5] * a[2], m[6] * a[0] + m[7] * a[1] + m[8] * a[2]]; return move ? [q[0] + p.x, q[1] + p.y, q[2] + p.z] : q; };
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/* Every particle of one object's effect at the time t:
     { n, look, pos (3), vel (3), size, spin, col (3, 0..1), alpha, seed, age (0..1) }
   body(o, t) -> { travel: { x, z }, positions, limb(i) -> { at, dir } } in the object's own space, for characters and creatures; null for the rest
   A game has no scene to ask: there sc.air = { wind, light } and o.where(t) = the place at a moment, like placeAt (renderer/play/player.js) */
function system(sc, o, t, body) {
  const e = o.emit, N = e.count, L = look(e), out = { n: 0, look: L, glow: e.glow, pos: new Float32Array(N * 3), vel: new Float32Array(N * 3), size: new Float32Array(N), spin: new Float32Array(N), col: new Float32Array(N * 3), alpha: new Float32Array(N), seed: new Float32Array(N), age: new Float32Array(N) };
  const id = (o.id || 1) * 13 + 5, w = sc.air ? sc.air.wind : WX.wind(sc), blow = w.push * 4 * e.wind, c0 = rgb(e.col), c1 = rgb(e.col2), floor = floorOf(sc), stop = e.stop > e.start ? e.stop : Infinity, ambient = !e.burst && e.start <= 0;
  const lit = L === "puff" || L === "flake" || L === "chunk" ? (sc.air ? sc.air.light : WX.light(sc)) : null, lamps = lit ? sc.objs.filter((q) => q.type === "light" && !q.hide && q.pow > 2).map((q) => ({ x: q.x, y: q.y, z: q.z, far: q.range || 10, pow: q.pow / 30, c: rgb(q.col || "#FFFFFF") })) : [], glare = [0, 0, 0], STEP = 1 / 48, seen = new Map();   // the source is looked up on a fine time grid and mixed between
  const at = (k) => {
    if (seen.has(k)) return seen.get(k); const T = Math.max(0, k * STEP), p = o.where ? o.where(T) : placeAt(sc, o, T), b = body ? body(o, T) : null, tr = b && b.travel && !o.stay ? b.travel : null; if (tr) { const m = out3(p, [tr.x, 0, tr.z], false); p.x += m[0]; p.y += m[1]; p.z += m[2]; }
    const r = { p, b, at: [p.x, p.y, p.z], dir: unit(out3(p, [0, 0, 1], false)) }; if (e.from === "Limb" && b && b.limb) { const q = b.limb(e.limb); if (q) { r.at = out3(p, q.at, true); r.dir = unit(out3(p, q.dir, false)); } } seen.set(k, r); return r;
  };
  const now = Math.round(t / STEP), mesh = o.mesh, skin = e.from === "Surface" && mesh && !mesh.bad ? mesh : null, scale = 1;
  for (let i = 0; i < N; i++) {
    const own = e.life * (0.65 + 0.7 * rnd(i, 0, id)); let born, k = 0;
    if (e.burst) { born = e.start + 0.12 * rnd(i, 1, id) * Math.min(1, own); if (t < born) continue; }
    else { const first = e.start + own * rnd(i, 2, id); k = Math.floor((t - first) / own); if (!ambient && k < 0) continue; if (first + k * own > stop) k = Math.floor((stop - first) / own); if (!ambient && k < 0) continue; born = first + k * own; }
    const age = t - born; if (age < 0 || age >= own) continue;
    const r = (s) => rnd(i, k, id + s), u = age / own, kb = Math.max(0, born) / STEP, k0 = Math.floor(kb), f = kb - k0, A = at(Math.min(k0, now)), B = at(Math.min(k0 + 1, Math.max(k0, now))); let start = A.at.map((v, j) => mix(v, B.at[j], f)), dir = e.push === "Up" ? [0, 1, 0] : e.push === "Down" ? [0, -1, 0] : e.push === "Ahead" ? unit(A.dir.map((v, j) => mix(v, B.dir[j], f))) : null;
    const turn = r(3) * TAU;
    if (skin) { const n = skin.f.length / 3, q = Math.floor(r(4) * n) * 3, src = A.b && A.b.positions ? A.b.positions : skin.v, a = skin.f[q] * 3, b = skin.f[q + 1] * 3, c = skin.f[q + 2] * 3; let g = Math.sqrt(r(5)), h = r(6), v = [0, 1, 2].map((j) => src[a + j] * (1 - g) + src[b + j] * g * (1 - h) + src[c + j] * g * h); start = out3(A.p, v, true); if (e.push === "Out") dir = unit([start[0] - A.at[0], start[1] - A.at[1], start[2] - A.at[2]]); }
    if (!dir) dir = [Math.cos(turn), 0.12, Math.sin(turn)];
    if (e.area > 0) { const d = e.area * Math.sqrt(r(7)), a = e.push === "Out" ? turn : r(8) * TAU; start[0] += Math.cos(a) * d; start[2] += Math.sin(a) * d; if (L === "glow" || L === "flake") start[1] += (r(9) - (e.push === "Down" ? -0.1 : 0.5)) * e.area * (e.push === "Down" ? 0.9 : L === "flake" ? 0.6 : 0.3); }
    // a direction inside the cone
    const cone = e.spread * RAD * Math.sqrt(r(10)), a2 = r(11) * TAU, side = Math.abs(dir[1]) < 0.9 ? unit([dir[2], 0, -dir[0]]) : [1, 0, 0], up = [dir[1] * side[2] - dir[2] * side[1], dir[2] * side[0] - dir[0] * side[2], dir[0] * side[1] - dir[1] * side[0]], v = [0, 1, 2].map((j) => dir[j] * Math.cos(cone) + (side[j] * Math.cos(a2) + up[j] * Math.sin(a2)) * Math.sin(cone)), sp = e.speed * (0.6 + 0.8 * r(12));
    const D = Math.max(0.001, e.drag), fr = [0.7 + r(13), 0.9 + r(14), 0.8 + r(15)], ph = [r(16) * TAU, r(17) * TAU, r(18) * TAU];
    const spot = (T, q) => { const run = (1 - Math.exp(-D * T)) / D, fall = (T - run) / D, sw = e.swirl * Math.min(1, T * 1.2) * scale; for (let j = 0; j < 3; j++) q[j] = start[j] + v[j] * sp * run + sw * 0.42 * (Math.sin(T * fr[j] * 1.9 + ph[j]) - Math.sin(ph[j]) + 0.45 * Math.sin(T * fr[(j + 1) % 3] * 4.3 + ph[(j + 2) % 3])); q[1] += e.lift * fall; const W = (T - run * 0.7) * blow * 0.5; q[0] += w.x * W; q[2] += w.z * W; return q; };
    const p = spot(age, [0, 0, 0]), was = spot(Math.max(0, age - 1 / 60), [0, 0, 0]); let vis = 1;
    const size = e.size * (0.55 + 0.9 * r(19)) * mix(1, L === "puff" || L === "fire" ? e.grow : e.grow, L === "fire" ? Math.pow(u, 0.75) : L === "puff" ? Math.sqrt(u) : u);
    if (start[1] >= floor && p[1] < floor + (L === "puff" ? size * 0.22 : 0.01)) { if (L === "streak" || L === "chunk") { const b = Math.abs(p[1] - floor) * 0.3; p[1] = floor + Math.min(b, 0.15) * (1 - u); } else p[1] = floor + (L === "puff" ? size * 0.22 : 0.01); was[1] = p[1]; }
    const n = out.n; let fade;
    if (L === "fire") fade = smooth(0, 0.05, u) * (1 - smooth(0.45, 1, u)); else if (L === "puff") fade = smooth(0, 0.12, u) * Math.pow(1 - u, 1.4); else if (L === "flake" || L === "chunk") fade = smooth(0, L === "chunk" ? 0.01 : 0.08, u) * (1 - smooth(0.85, 1, u)); else if (L === "streak") fade = 1 - smooth(0.5, 1, u);
    else fade = smooth(0, 0.1, u) * (1 - smooth(0.65, 1, u)) * (e.kind === "Fireflies" ? Math.pow(0.5 + 0.5 * Math.sin(t * (1.6 + 2 * r(20)) + r(21) * TAU), 2) : 0.62 + 0.38 * Math.sin(t * (7 + 9 * r(20)) + r(21) * TAU)); vis *= fade; if (vis <= 0.002) continue;
    if (lit) { glare.fill(0); for (const q of lamps) { const d = Math.hypot(q.x - p[0], q.y - p[1], q.z - p[2]); if (d >= q.far * 1.5) continue; const k = Math.min(0.8, q.pow / (1 + d * d * 0.35)) * (1 - smooth(0.6, 1, d / q.far / 1.5)); for (let j = 0; j < 3; j++) glare[j] += q.c[j] * k; } }   // clouds and flakes take the colour of the lamps near them
    for (let j = 0; j < 3; j++) { out.pos[n * 3 + j] = p[j]; out.vel[n * 3 + j] = (p[j] - was[j]) / Math.min(1 / 60, Math.max(1e-4, age)); out.col[n * 3 + j] = mix(c0[j], c1[j], L === "fire" ? smooth(0.05, 0.75, u) : u) * (lit ? Math.min(1.9, 0.35 + 0.9 * lit[j] + glare[j]) : 1); }
    out.size[n] = size; out.spin[n] = r(22) * TAU + age * (r(23) - 0.5) * (L === "flake" || L === "chunk" ? 7 : 1.1); out.alpha[n] = vis; out.seed[n] = r(24); out.age[n] = u; out.n++;
  }
  return out;
}

/* ---------- painting them over a finished picture (Cinema and the ray tracer) ---------- */
let cloud = null; const NS = 128;
function noise() {   // a soft tiling cloud picture, NS x NS, 0..1
  if (cloud) return cloud; const a = new Float32Array(NS * NS); let top = 0; for (const [n, k] of [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]]) for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { const fx = x / NS * n, fy = y / NS * n, x0 = Math.floor(fx), y0 = Math.floor(fy), u = smooth(0, 1, fx - x0), v = smooth(0, 1, fy - y0), g = (p, q) => rnd((p % n) * 57 + (q % n), n, 91); a[y * NS + x] += k * mix(mix(g(x0, y0), g(x0 + 1, y0), u), mix(g(x0, y0 + 1), g(x0 + 1, y0 + 1), u), v); }
  let lo = 1; for (const v of a) { top = Math.max(top, v); lo = Math.min(lo, v); } for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (top - lo); return cloud = a;
}
// how a particle looks at the place (x, y) of its square, -1..1: [strength, brightness]. The graphics card runs the same steps in particles3d.js
function shape(L, x, y, seed, u) {
  const d = Math.hypot(x, y); if (d >= 1) return [0, 0]; if (L === "glow") return [Math.pow(1 - d, 2.6) * 0.75 + (d < 0.3 ? smooth(0.3, 0.12, d) : 0), 1 + (d < 0.25 ? 0.5 : 0)]; if (L === "streak") return [Math.pow(1 - d, 1.5), 1]; if (L === "flake") { const q = Math.abs(x) + Math.abs(y) * 1.5 + 0.25 * Math.sin(x * 9 + seed * 40); return [q < 0.8 ? 1 : 0, 0.75 + 0.35 * seed]; }
  if (L === "chunk") { const a = Math.atan2(y, x), f = Math.floor((a / TAU + seed) * 6), r = 0.74 + 0.1 * Math.sin(2 * a + seed * 40) + 0.06 * Math.sin(5 * a + seed * 90); return [d < r ? 1 : 0, 0.5 + 0.7 * rnd(f + 20, Math.floor(seed * 97), 3)]; }   // a stone with a few flat sides
  const T = noise(), pick = (a, b) => T[((Math.floor(b * NS) % NS + NS) % NS) * NS + (Math.floor(a * NS) % NS + NS) % NS], n = 0.62 * pick(x * 0.21 + seed * 7.3, y * 0.21 + seed * 3.1) + 0.38 * pick(x * 0.5 + seed * 2.7 + u * 0.12, y * 0.5 + seed * 5.9 - u * 0.2), edge = 1 - d * d;
  if (L === "fire") { const q = n * 0.95 + edge * 0.5 - 0.2, h = smooth(0.2 + u * 0.42, 0.42 + u * 0.46, q) * smooth(0, 0.35, edge), hot = smooth(0.3 + u * 0.4, 0.85 + u * 0.5, q); return [h, 0.75 + 0.55 * hot + 0.2 * n, hot]; }
  return [smooth(0.12, 0.62, n * 0.95 + edge * 0.45 - 0.3) * smooth(0, 0.5, edge), 0.72 + 0.75 * (-y * 0.35 + n - 0.45)];
}
const COOL = [1, 0.3, 0.06], CORE = [1.2, 1.05, 0.8];   // the edge and the heart of a flame, in light
function paint(rgba, W, H, sc, cam, t, depth, body) {
  const list = emitters(sc); if (!list.length) return rgba; const B = camBasis(cam, W / H), F = H / 2 / B.tan, all = [];
  for (const o of list) { const s = system(sc, o, t, body); for (let i = 0; i < s.n; i++) { const see = (x, y, z) => [x * B.rx + z * B.rz, x * B.ux + y * B.uy + z * B.uz, x * B.fx + y * B.fy + z * B.fz], p = see(s.pos[i * 3] - B.ex, s.pos[i * 3 + 1] - B.ey, s.pos[i * 3 + 2] - B.ez); if (p[2] > 0.1) all.push({ s, i, p, v: see(s.vel[i * 3], s.vel[i * 3 + 1], s.vel[i * 3 + 2]) }); } }
  all.sort((a, b) => b.p[2] - a.p[2]);
  for (const { s, i, p, v } of all) {
    const L = s.look, add = L === "puff" || L === "flake" || L === "chunk" ? 0 : L === "fire" ? 0.6 : 1, x0 = W / 2 + p[0] / p[2] * F, y0 = H / 2 - p[1] / p[2] * F, real = s.size[i] / p[2] * F * (L === "glow" ? 2.2 : 1), rad = Math.max(0.8, real), dist = Math.hypot(...p); let dim = s.alpha[i] * Math.min(1, Math.pow(real / rad, 1.2)) * (add ? Math.min(1, s.glow) : s.glow); if (dim < 0.004) continue;
    let sx = 0, sy = 0; if (L === "streak") { sx = v[0] / p[2] * F / 40; sy = -v[1] / p[2] * F / 40; } const lx = Math.hypot(sx, sy), hx = rad + Math.abs(sx) / 2, hy = rad + Math.abs(sy) / 2, c = Math.cos(s.spin[i]), q = Math.sin(s.spin[i]);
    if (x0 + hx < 0 || x0 - hx > W || y0 + hy < 0 || y0 - hy > H || hx > W * 2) continue;
    for (let y = Math.max(0, Math.floor(y0 - hy)); y <= Math.min(H - 1, Math.ceil(y0 + hy)); y++) for (let x = Math.max(0, Math.floor(x0 - hx)); x <= Math.min(W - 1, Math.ceil(x0 + hx)); x++) {
      const k = y * W + x; if (depth && depth[k] >= 0 && depth[k] < dist) continue; let dx = x + 0.5 - x0, dy = y + 0.5 - y0; if (lx > 0.01) { const a = clamp((dx * sx + dy * sy) / (lx * lx), -0.5, 0.5); dx -= a * sx; dy -= a * sy; }
      dx /= rad; dy /= rad; const [h, b, hot] = L === "streak" || L === "glow" ? shape(L, dx, dy, 0, 0) : shape(L, dx * c - dy * q, dx * q + dy * c, s.seed[i], s.age[i]), a = Math.min(1, h * dim); if (a < 0.003) continue; const over = add && s.glow > 1 ? s.glow : 1;
      for (let j = 0; j < 3; j++) { const m = k * 4 + j; rgba[m] = clamp(rgba[m] * (1 - a * (1 - add)) + 255 * s.col[i * 3 + j] * a * b * over * (add || 1) * (hot == null ? 1 : Math.pow(mix(COOL[j], CORE[j], hot), 1 / 2.2)), 0, 255); }
    }
  }
  return rgba;
}

module.exports = { KINDS, PUSH, FROM, MAX, LIMIT, clean, make, look, floorOf, more, emitters, system, placeAt, paint, noise, NS, shape };
