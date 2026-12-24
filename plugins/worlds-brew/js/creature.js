"use strict";
// Pixel Scape creature rigs: bones and moves for any model, whatever its shape. No Three.js, no window.
//
// A rig is plain data in the model's own space (-1..1), kept in o.rig = { creature: rig } and replaced, never changed:
//   { face: degrees, side: bool, tempo, step, sway, straight,   face = the way it looks (0 = +z), side = walks sideways like a crab, straight = how far a curled tail is pulled out behind
//     body: [[x, y, z], ...]                             the spine, from the tail end to the head end (2 or more joints)
//     limbs: [{ role, name, pts: [[x, y, z], ...], foot }] }   each from where it joins the body to its tip
//       role: "leg" "arm" "claw" "neck" "tail" "wing" "jaw" "tentacle" "shell" (stiff, stays with the body); a jaw, or any limb with on: <limb number>, sits on that limb's end
//       foot: the last piece stays flat on the ground (paws and hooves; leave it off for pointed legs)
// guess(mesh) finds the limbs of a closed model by walking over its skin. load(mesh, rig) works out which bone moves which
// point, and gives { poseAt(strips, seconds) -> { positions, normals, travel: { x, z } }, bonesAt(...) } like charmotion.js.
//
// Every move is a small function of time that sets the same few numbers (where the body is, where each foot is, how far each
// chain curls), so any two moves blend. Feet are placed first and the leg is solved to reach them, so nothing slides.
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a + (b - a) * f, smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, f) => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
const axis = (a, r) => { const s = Math.sin(r / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(r / 2)]; };
const between = (a, b) => { a = norm(a); b = norm(b); const d = dot(a, b); if (d < -0.99999) { const o = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; return axis(norm(cross(a, o)), Math.PI); } const c = cross(a, b), w = 1 + d, l = Math.hypot(c[0], c[1], c[2], w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; };
const ROLES = ["leg", "arm", "claw", "neck", "tail", "wing", "jaw", "tentacle", "shell"];

/* ---------- the skin as a network: near points joined where the surface joins them ---------- */
function weld(mesh) {   // points in the same place share a number (files split them at texture seams)
  const v = mesh.v, n = v.length / 3, at = new Map(), id = new Uint32Array(n); let c = 0;
  for (let i = 0; i < n; i++) { const k = Math.round(v[i * 3] * 2e4) + "," + Math.round(v[i * 3 + 1] * 2e4) + "," + Math.round(v[i * 3 + 2] * 2e4); let q = at.get(k); if (q === undefined) { q = c++; at.set(k, q); } id[i] = q; }
  return { id, n: c };
}
function network(mesh, cells) {
  const v = mesh.v, f = mesh.f, w = weld(mesh), n = w.n, P = new Float32Array(n * 3), cell = new Float64Array(n), up = new Uint32Array(n), G = 1024;
  for (let i = 0; i < w.id.length; i++) { const q = w.id[i]; for (let k = 0; k < 3; k++) P[q * 3 + k] = v[i * 3 + k]; }
  const place = (x) => clamp(Math.floor((x + 1) / 2 * cells), 0, G - 1); for (let i = 0; i < n; i++) { cell[i] = (place(P[i * 3]) * G + place(P[i * 3 + 1])) * G + place(P[i * 3 + 2]); up[i] = i; }
  const root = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  // points in one cell are one knot only where the surface joins them inside it: two legs side by side stay apart
  for (let t = 0; t < f.length; t += 3) for (let k = 0; k < 3; k++) { const a = w.id[f[t + k]], b = w.id[f[t + (k + 1) % 3]]; if (cell[a] === cell[b]) { const p = root(a), q = root(b); if (p !== q) up[p] = q; } }
  const num = new Map(), knot = new Uint32Array(n); for (let i = 0; i < n; i++) { const r = root(i); let k = num.get(r); if (k === undefined) { k = num.size; num.set(r, k); } knot[i] = k; }
  const m = num.size, C = new Float32Array(m * 3), cnt = new Uint32Array(m); for (let i = 0; i < n; i++) { const k = knot[i]; cnt[k]++; for (let j = 0; j < 3; j++) C[k * 3 + j] += P[i * 3 + j]; } for (let k = 0; k < m; k++) for (let j = 0; j < 3; j++) C[k * 3 + j] /= cnt[k];
  const seen = new Set(), next = Array.from({ length: m }, () => []);
  for (let t = 0; t < f.length; t += 3) for (let k = 0; k < 3; k++) { let a = knot[w.id[f[t + k]]], b = knot[w.id[f[t + (k + 1) % 3]]]; if (a === b) continue; if (a > b) { const c = a; a = b; b = c; } const key = a * m + b; if (!seen.has(key)) { seen.add(key); next[a].push(b); next[b].push(a); } }
  const map = new Uint32Array(w.id.length); for (let i = 0; i < map.length; i++) map[i] = knot[w.id[i]];
  // loose pieces (eyes, spikes, teeth modelled apart)
  const part = new Int32Array(m).fill(-1); let parts = 0; const size = []; for (let i = 0; i < m; i++) { if (part[i] >= 0) continue; const q = [i]; part[i] = parts; for (let h = 0; h < q.length; h++) for (const j of next[q[h]]) if (part[j] < 0) { part[j] = parts; q.push(j); } size.push(q.length); parts++; }
  return { C, m, next, map, weld: w, part, size };
}
// loose pieces that touch (a leg pushed into a body) are walked across as if they were joined
function bridge(N, gap) {
  const K = new Map(), key = (x, y, z) => x + "," + y + "," + z, g = (x) => Math.floor(x / gap); for (let i = 0; i < N.m; i++) { const k = key(g(N.C[i * 3]), g(N.C[i * 3 + 1]), g(N.C[i * 3 + 2])); (K.get(k) || K.set(k, []).get(k)).push(i); }
  const near = new Map(); for (let i = 0; i < N.m; i++) { const x = g(N.C[i * 3]), y = g(N.C[i * 3 + 1]), z = g(N.C[i * 3 + 2]); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of K.get(key(x + a, y + b, z + c)) || []) if (N.part[j] > N.part[i] && Math.hypot(N.C[i * 3] - N.C[j * 3], N.C[i * 3 + 1] - N.C[j * 3 + 1], N.C[i * 3 + 2] - N.C[j * 3 + 2]) < gap) { N.next[i].push(j); N.next[j].push(i); near.set(N.part[i] + ":" + N.part[j], 1); } }
  const up = N.size.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i]; return i; }; for (const k of near.keys()) { const [a, b] = k.split(":").map(Number), p = root(a), q = root(b); if (p !== q) up[q] = p; }
  const size = N.size.map(() => 0); for (let i = 0; i < N.m; i++) { N.part[i] = root(N.part[i]); size[N.part[i]]++; } N.size = size; return N;
}
const at3 = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
class Heap { constructor() { this.a = []; } get size() { return this.a.length; } push(c, i) { const a = this.a; a.push([c, i]); let k = a.length - 1; while (k) { const p = (k - 1) >> 1; if (a[p][0] <= a[k][0]) break; const t = a[p]; a[p] = a[k]; a[k] = t; k = p; } } pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let k = 0; for (;;) { let l = 2 * k + 1; if (l >= a.length) break; if (l + 1 < a.length && a[l + 1][0] < a[l][0]) l++; if (a[k][0] <= a[l][0]) break; const t = a[k]; a[k] = a[l]; a[l] = t; k = l; } } return top; } }
function walk(N, seeds) {   // distance over the skin from the seeds [[knot, cost], ...]
  const d = new Float64Array(N.m).fill(Infinity), from = new Int32Array(N.m).fill(-1), H = new Heap(); for (const [i, c] of seeds) if (c < d[i]) { d[i] = c; H.push(c, i); }
  while (H.size) { const [c, i] = H.pop(); if (c > d[i]) continue; for (const j of N.next[i]) { const e = c + Math.hypot(N.C[i * 3] - N.C[j * 3], N.C[i * 3 + 1] - N.C[j * 3 + 1], N.C[i * 3 + 2] - N.C[j * 3 + 2]); if (e < d[j]) { d[j] = e; from[j] = i; H.push(e, j); } } }
  return { d, from };
}
// closest place on a chain: { s: distance along it, d: how far away, before: how far behind its start }
function onChain(pts, p) {
  let best = { d: Infinity, s: 0, before: 0 }, run = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], e = sub(pts[i + 1], a), L = len(e) || 1e-9, u = dot(sub(p, a), e) / (L * L), t = clamp(u, 0, 1), q = add(a, mul(e, t)), d = len(sub(p, q)); if (d < best.d) best = { d, s: run + t * L, before: i === 0 && u < 0 ? -u * L : 0 }; run += L; }
  return best;
}
const chainLen = (pts) => { let s = 0; for (let i = 0; i + 1 < pts.length; i++) s += len(sub(pts[i + 1], pts[i])); return s; };
const median = (a) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };

/* ---------- finding the limbs ---------- */
const axes = (face) => { const a = (face || 0) * RAD, f = [Math.sin(a), 0, Math.cos(a)]; return { f, u: [0, 1, 0], r: [f[2], 0, -f[0]] }; };   // forward, up, and the creature's left (+x when it looks at +z)
function guess(mesh, o) {
  o = Object.assign({ face: 0, most: 14 }, o); const N = bridge(network(mesh, 56), 0.05), big = N.size.indexOf(Math.max(...N.size)), X = axes(o.face), knots = []; for (let i = 0; i < N.m; i++) if (N.part[i] === big) knots.push(i);
  let lo = Infinity, hi = -Infinity; const mid = [0, 0, 0]; for (const i of knots) { lo = Math.min(lo, N.C[i * 3 + 1]); hi = Math.max(hi, N.C[i * 3 + 1]); }
  // the middle of the body: the knot whose farthest reach over the skin is shortest, estimated from a few far points
  let a = knots[0]; const far = (w) => { let b = -1, m = -1; for (const i of knots) if (w.d[i] < Infinity && w.d[i] > m) { m = w.d[i]; b = i; } return b; };
  const reach = new Float32Array(N.m); for (let k = 0, s = [[far(walk(N, [[a, 0]])), 0]]; k < 8; k++) { const w = walk(N, [s[k]]), all = walk(N, s); for (const i of knots) reach[i] += w.d[i]; s.push([far(all), 0]); if (k === 7) break; }
  let c = knots[0]; for (const i of knots) if (reach[i] < reach[c]) c = i;
  const base = walk(N, [[c, 0]]), top = base.d[far(base)], tips = [], taken = [[c, 0]];
  while (tips.length < o.most) { const w = walk(N, taken), t = far(w); if (t < 0 || w.d[t] < top * 0.22) break; tips.push(t); for (let i = t; i >= 0; i = base.from[i]) taken.push([i, 0]); }
  // follow each tip back to the body: the middle of the skin at every step, until it suddenly gets thick
  const limbs = [], step = 0.045; for (const tip of tips) {
    const w = walk(N, [[tip, 0]]), max = base.d[tip], path = []; for (let i = tip; i >= 0; i = base.from[i]) path.push(i); const line = [], wide = [];
    for (let s = 0; s < max; s += step) {
      let p = path[0]; for (const i of path) if (Math.abs(w.d[i] - s - step / 2) < Math.abs(w.d[p] - s - step / 2)) p = i; const got = new Set([p]), q = [p], m = [0, 0, 0]; for (let h = 0; h < q.length; h++) for (const j of N.next[q[h]]) if (!got.has(j) && w.d[j] >= s - step * 0.3 && w.d[j] < s + step * 1.3) { got.add(j); q.push(j); }
      for (const i of q) for (let k = 0; k < 3; k++) m[k] += N.C[i * 3 + k] / q.length; let r = 0; for (const i of q) r += len(sub(at3(N.C, i), m)) / q.length;
      const usual = median(wide.slice(-6)); if (line.length > 3 && r > Math.max(usual * 2.1, 0.05)) break; line.push(m); wide.push(r);
    }
    if (line.length < 4) continue; line.reverse(); limbs.push({ line, thick: median(wide), tip: at3(N.C, tip) });
  }
  const O = at3(N.C, c); for (const i of knots) for (let k = 0; k < 3; k++) mid[k] += N.C[i * 3 + k] / knots.length;
  const tall = hi - lo || 1, out = [], sidesOf = (p) => dot(sub(p, mid), X.r), ahead = (p) => dot(sub(p, mid), X.f); let neck = null, tail = null;
  const longest = Math.max(...limbs.map((L) => (L.long = chainLen(L.line))), 0), real = limbs.filter((L) => L.long > Math.max(0.22, longest * 0.3, L.thick * 5) && sidesOf(L.line[0]) * Math.sign(sidesOf(L.tip)) > -0.12);   // bumps, horns and spikes are not limbs
  const twin = (L) => real.some((M) => M !== L && Math.abs(sidesOf(M.tip) + sidesOf(L.tip)) < 0.3 && Math.abs(ahead(M.tip) - ahead(L.tip)) < 0.25 && Math.abs(M.tip[1] - L.tip[1]) < 0.25), low = (L) => (L.tip[1] - lo) / tall, legThick = median(real.filter((L) => low(L) < 0.2).map((L) => L.thick)), many = real.filter((L) => low(L) < 0.2).length > 5;
  for (const L of real) { const e = L.tip, sd0 = Math.sign(sidesOf(e)); if (Math.abs(sidesOf(e)) > 0.12) while (L.line.length > 5 && sidesOf(L.line[0]) * sd0 < 0.14) L.line.shift();   // a side limb starts on its own side
    const s = L.line[0], sd = sidesOf(e), fw = ahead(e), off = Math.abs(sd), pair = twin(L); let role = "tentacle";
    if (many && fw > 0.3 && (L.thick > legThick * 1.45 || low(L) > 0.2)) role = "claw"; else if (low(L) < 0.2 && e[1] < s[1] - 0.02) role = "leg"; else if (!pair && off < 0.16 + Math.abs(fw) * 0.25 && fw > 0 && !neck) role = "neck"; else if (!pair && off < 0.35 + Math.abs(fw) * 0.3 && fw < 0 && !tail) role = "tail"; else if (e[1] > s[1] + 0.1 && off > 0.25) role = "wing"; else if (fw > 0) role = "claw";
    const q = { role, pts: thin(L.line, role === "leg" || role === "claw" || role === "wing" ? 4 : 6) }; if (role === "neck") neck = q; if (role === "tail") tail = q; out.push(q); }
  // the spine runs through the middle of the body between the outer roots
  let back = -0.2, front = 0.2; for (const q of out) { const a = dot(sub(q.pts[0], mid), X.f); back = Math.min(back, a); front = Math.max(front, a); } const h = out.length ? out.reduce((s, q) => s + q.pts[0][1], 0) / out.length : O[1];
  const spine = [back, (back + front) / 2, front].map((a) => { const p = add(mid, mul(X.f, a)); p[1] = h; return p; }); if (tail) spine[0] = tail.pts[0].slice(); if (neck) spine[2] = neck.pts[0].slice();
  if (many) { let wide = 0; const line = h + (hi - h) * 0.35; for (const i of knots) if (N.C[i * 3 + 1] > line) wide = Math.max(wide, Math.abs(sidesOf(at3(N.C, i)))); if (wide > 0.15) { const at = (s) => { const p = add(add(mid, mul(X.f, (back + front) / 2)), mul(X.r, s * wide * 0.68)); p[1] = line + (s ? 0 : (hi - line) * 0.4); return p; }; out.push({ role: "shell", pts: [at(-1), at(0), at(1)] }); } }   // a broad shell keeps the skin near the claws from going along with them
  return clean({ face: o.face, side: out.filter((q) => q.role === "leg").length > 5, body: spine, limbs: out });
}
function thin(line, n) {   // n joints spread evenly along a line, its ends kept
  const L = chainLen(line), out = [line[0]]; let run = 0, k = 1; for (let i = 0; i + 1 < line.length && k < n - 1; i++) { const e = len(sub(line[i + 1], line[i])); while (k < n - 1 && run + e >= L * k / (n - 1)) { out.push(lerp(line[i], line[i + 1], e ? (L * k / (n - 1) - run) / e : 0)); k++; } run += e; } out.push(line[line.length - 1]); return out;
}

// a rig from a file or a guess: sound numbers only, limbs named and ordered
function clean(r) {
  const p3 = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.map((x) => +clamp(x, -3, 3).toFixed(4)) : null, chain = (a, n) => { const out = (Array.isArray(a) ? a : []).map(p3).filter(Boolean).filter((p, i, l) => !i || len(sub(p, l[i - 1])) > 1e-4); return out.length >= n ? out.slice(0, 16) : null; }, num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);
  if (!r || typeof r !== "object") return null; const body = chain(r.body, 2); if (!body) return null;
  const face = num(r.face, -360, 360, 0), X = axes(face), src = (Array.isArray(r.limbs) ? r.limbs : []).slice(0, 40), keep = new Map(), limbs = [];
  src.forEach((q, i) => { const pts = q && ROLES.includes(q.role) && chain(q.pts, 2); if (!pts) return; keep.set(i, limbs.length); const m = { role: q.role, pts }; if (q.foot && pts.length > 2) m.foot = true; if (Number.isInteger(q.on)) m.on = q.on; limbs.push(m); });
  const c = body.reduce((s, p) => add(s, mul(p, 1 / body.length)), [0, 0, 0]);
  limbs.forEach((q, i) => { if (q.on != null) { const k = keep.get(q.on); if (k === undefined || k >= i) delete q.on; else q.on = k; } });   // a limb can only sit on one listed before it
  const count = {}; for (const q of limbs) { const e = q.pts[q.pts.length - 1], s = dot(sub(e, c), X.r), side = ["neck", "tail", "jaw", "shell"].includes(q.role) || Math.abs(s) < 0.03 ? "" : s > 0 ? "left " : "right ", k = side + q.role; count[k] = (count[k] || 0) + 1; q.name = k + " " + count[k]; }
  for (const q of limbs) if (count[q.name.replace(/ \d+$/, "")] === 1) q.name = q.name.replace(/ \d+$/, ""); for (const q of limbs) q.name = q.name[0].toUpperCase() + q.name.slice(1);
  return { face, side: !!r.side, tempo: num(r.tempo, 0.2, 4, 1), step: num(r.step, 0.2, 2.5, 1), sway: num(r.sway, 0, 3, 1), straight: num(r.straight, 0, 1, 0), body, limbs };
}
// the same limb on the other side of the creature
function mirrored(rig, i) { const X = axes(rig.face), c = rig.body.reduce((s, p) => add(s, mul(p, 1 / rig.body.length)), [0, 0, 0]), q = rig.limbs[i]; return Object.assign({}, q, { pts: q.pts.map((p) => sub(p, mul(X.r, 2 * dot(sub(p, c), X.r)))) }); }

/* ---------- moves: how long, whether they repeat, what they need, and what they do ----------
   S = the numbers of a pose: S.p body offset [side, up, forward] and S.r its turn [nod, yaw, roll], both in leg lengths / radians;
   S.feet[k] = [side, up, forward, tilt] away from where foot k stands; S.c[i] = [curl, sweep, twist] added up along limb i;
   S.w[i] = [flap, fold, twist] of a wing; S.b = [nod, yaw] along the spine; S.jaw = how far the mouth opens; S.grab = claws; go = [x, z] travel */
const need = (role) => (R) => R.limbs.some((q) => q.role === role), legs = need("leg");
const breathe = (S, C, t, k) => { const w = Math.sin(t * TAU / 3.2); S.p[1] += 0.02 * k * w; S.r[0] += 0.012 * k * Math.sin(t * TAU / 3.2 + 0.7); sway(S, C, t / 4.6, 0.5 * k); };
function sway(S, C, ph, k) {   // tails, necks and tentacles never stop completely
  C.limbs.forEach((q, i) => { const n = q.n; if (q.role === "tail") for (let j = 0; j < n; j++) { S.c[i][j][1] += k * 0.34 / n * Math.sin(ph * TAU - j * 0.75) * (1 + j / n); S.c[i][j][0] += k * 0.12 / n * Math.sin(ph * TAU * 2 - j * 0.6); }
    else if (q.role === "neck") for (let j = 0; j < n; j++) { S.c[i][j][1] += k * 0.2 / n * Math.sin(ph * TAU * 0.5 - j * 0.35); S.c[i][j][0] += k * 0.12 / n * Math.sin(ph * TAU - j * 0.4); }
    else if (q.role === "tentacle") for (let j = 0; j < n; j++) { S.c[i][j][0] += k * 0.55 / n * Math.sin(ph * TAU - j * 0.9 + i * 1.7); S.c[i][j][1] += k * 0.4 / n * Math.sin(ph * TAU * 0.8 - j * 0.8 + i * 2.3); }
    else if (q.role === "claw" || q.role === "arm") { S.c[i][0][0] += k * 0.05 * Math.sin(ph * TAU + i * 1.3); if (n > 1) S.c[i][1][0] += k * 0.05 * Math.sin(ph * TAU * 1.3 + i * 2.1); } });
}
// the order the feet are lifted in: a rolling walk for four, alternate sides for two, a wave of alternating groups for many
function phases(C, fast) {
  const L = C.legs, many = L.length > 4; return L.map((i) => { const q = C.limbs[i]; if (L.length <= 2) return q.sd > 0 ? 0 : 0.5; if (many) return ((q.row + (q.sd > 0 ? 0 : 1)) % 2) * 0.5 + q.row * 0.07; return fast ? (q.row ? 0.5 : 0) + (q.sd > 0 ? 0 : 0.1) : (q.sd > 0 ? 0 : 0.5) + (q.row ? 0 : 0.25); });
}
function steps(S, C, t, g) {   // g: { cycle, stride, duty, lift, dir [side, forward], fast }
  const D = phases(C, g.fast), T = g.cycle, reach = g.stride * C.rig.step; C.legs.forEach((i, k) => { let u = (t / T + D[k]) % 1; if (u < 0) u += 1; const F = S.feet[i]; let a, up = 0, tilt = 0;
    if (u < g.duty) a = 0.5 - u / g.duty; else { const s = (u - g.duty) / (1 - g.duty); a = -0.5 + smooth(s) + 0.06 * Math.sin(s * TAU); up = Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.02)), 0.8); tilt = Math.sin(TAU * Math.min(1, s)) * 0.5; }
    F[0] += g.dir[0] * a * reach; F[2] += g.dir[1] * a * reach; F[1] += up * g.lift; F[3] += tilt; });
  const v = reach / (g.duty * T); S.go = [g.dir[0] * v, g.dir[1] * v];
}
const gait = (g) => (S, C, t) => {
  const k = C.legs.length, w = t / g.cycle; steps(S, C, t, g); const many = k > 4, b = g.bob * (many ? 0.5 : 1);
  S.p[1] += b * (Math.cos(w * TAU * 2) - 0.6) - g.sink; S.p[0] += many ? 0 : 0.05 * Math.sin(w * TAU) * C.rig.sway; S.r[2] += (many ? 0.02 : 0.045) * Math.sin(w * TAU) * C.rig.sway; S.r[0] += g.nod * Math.sin(w * TAU * 2 + 0.6) + g.lean; S.r[1] += (many ? 0.015 : 0.05) * Math.sin(w * TAU + 0.8) * C.rig.sway;
  for (let j = 0; j < S.b.length; j++) S.b[j][1] += (many ? 0 : 0.05) * Math.sin(w * TAU - j) * C.rig.sway; sway(S, C, w, g.sway);
};
const hit = (t, a, b, c, d) => (t < a ? 0 : t < b ? smooth((t - a) / (b - a)) : t < c ? 1 : 1 - smooth((t - c) / (d - c)));   // up between a and b, down between c and d
const each = (C, role, fn) => C.limbs.forEach((q, i) => { if (q.role === role) fn(q, i, q.sd || 1); });
const curl = (S, i, k, spread) => { const L = S.c[i], n = L.length; for (let j = 0; j < n; j++) { L[j][0] += k / n; L[j][1] += (spread || 0) / n; } };
const guardUp = (S, C, k, t) => {   // claws high and wide, wings open
  each(C, "claw", (q, i, s) => { S.c[i][0][0] += -0.62 * k; S.c[i][0][1] += s * 0.42 * k; if (q.n > 1) { S.c[i][1][0] += -0.5 * k; S.c[i][1][1] += s * 0.16 * k; } if (q.n > 2) S.c[i][2][0] += -0.18 * k + 0.05 * k * Math.sin(t * 7 + i); });
  each(C, "arm", (q, i, s) => { S.c[i][0][0] += -0.8 * k; S.c[i][0][1] += s * 0.4 * k; }); each(C, "wing", (q, i) => { S.w[i][0] += 0.25 * k; S.w[i][1] -= 0.25 * k; }); };
const flap = (S, C, t, T, k, high) => { const w = t / T * TAU; each(C, "wing", (q, i) => { S.w[i][0] += (high || 0) + k * Math.cos(w); S.w[i][1] += k * (0.18 - 0.5 * Math.max(0, Math.sin(w - 0.3))) * -1; S.w[i][2] += k * 0.22 * Math.sin(w); }); S.p[1] += -0.16 * k * Math.cos(w - 0.5); S.r[0] += 0.05 * k * Math.sin(w); };
const tuck = (S, C, k) => C.legs.forEach((i) => { const q = C.limbs[i], F = S.feet[i]; F[1] += 0.42 * k; F[2] -= (q.row ? 0.55 : 0.3) * k; F[3] -= 1.1 * k; });
const G = { walk: { cycle: 1.25, stride: 0.62, duty: 0.68, lift: 0.17, dir: [0, 1], bob: 0.016, sink: 0.03, nod: 0.012, lean: 0, sway: 0.9 } };
G.sneak = Object.assign({}, G.walk, { cycle: 2.6, stride: 0.55, duty: 0.76, lift: 0.22, sink: 0.13, lean: 0.03, sway: 0.8 }); G.run = Object.assign({}, G.walk, { cycle: 0.62, stride: 0.85, duty: 0.46, lift: 0.26, bob: 0.05, nod: 0.05, lean: 0.03, sway: 1.1, fast: true });
G.sidle = Object.assign({}, G.walk, { cycle: 0.85, stride: 0.6, duty: 0.6, dir: [1, 0] }); G.scuttle = Object.assign({}, G.sidle, { cycle: 0.42, stride: 0.78, duty: 0.55, lift: 0.2, bob: 0.03 }); G.back = Object.assign({}, G.walk, { cycle: 1.6, stride: 0.42, dir: [0, -1] });
const MOVES = [
  { id: "idle", name: "Breathe", group: "Calm", length: 6.4, loop: true, fn: (S, C, t) => breathe(S, C, t, 1) },
  { id: "look", name: "Look round", group: "Calm", length: 5, fn: (S, C, t) => { breathe(S, C, t, 0.7); const a = 0.75 * (hit(t, 0.2, 1.1, 1.9, 2.6) - hit(t, 2.1, 3.1, 3.9, 4.8)); each(C, "neck", (q, i) => curl(S, i, -0.1 * Math.abs(a), a)); S.r[1] += a * (C.necks ? 0.08 : 0.35); S.b.forEach((b) => { b[1] += a * 0.08; }); } },
  { id: "walk", name: "Walk", group: "Go", need: legs, length: 1.25, loop: true, fn: gait(G.walk) }, { id: "sneak", name: "Stalk", group: "Go", need: legs, length: 2.6, loop: true, fn: gait(G.sneak) }, { id: "run", name: "Run", group: "Go", need: legs, length: 0.62, loop: true, fn: gait(G.run) },
  { id: "back", name: "Back off", group: "Go", need: legs, length: 1.6, loop: true, fn: gait(G.back) }, { id: "sidle", name: "Sidestep", group: "Go", need: legs, length: 0.85, loop: true, fn: gait(G.sidle) }, { id: "scuttle", name: "Scuttle", group: "Go", need: legs, length: 0.42, loop: true, fn: gait(G.scuttle) },
  { id: "slither", name: "Slither", group: "Go", length: 2, loop: true, fn: (S, C, t) => { const w = t / 2 * TAU, n = S.b.length; for (let j = 0; j < n; j++) S.b[j][1] += 0.5 * Math.sin(w - j * 0.9) / Math.max(1, n - 1); each(C, "tail", (q, i) => { for (let j = 0; j < q.n; j++) S.c[i][j][1] += 0.62 * Math.sin(w - 1 - j * 0.9); }); each(C, "neck", (q, i) => { for (let j = 0; j < q.n; j++) S.c[i][j][1] -= 0.3 * Math.sin(w + 1 + j * 0.7); }); S.r[1] += 0.12 * Math.sin(w + 1.5); S.go = [0, 0.6]; } },
  { id: "threat", name: "Threaten", group: "Fight", length: 3.4, fn: (S, C, t) => { const k = hit(t, 0.1, 0.7, 2.5, 3.3); breathe(S, C, t, 0.6); S.r[0] -= 0.26 * k; S.p[1] += 0.12 * k + 0.012 * k * Math.sin(t * 19); S.p[2] -= 0.1 * k; guardUp(S, C, k, t); each(C, "neck", (q, i) => curl(S, i, -0.35 * k, 0)); S.jaw += 0.5 * k; S.grab += k * (0.5 + 0.5 * Math.sin(t * 9)); } },
  { id: "strike", name: "Strike", group: "Fight", length: 1.8, fn: (S, C, t) => { const a = hit(t, 0, 0.55, 0.6, 0.8), b = hit(t, 0.6, 0.8, 0.95, 1.7); S.p[2] += -0.18 * a + 0.42 * b; S.p[1] += 0.06 * a - 0.08 * b; S.r[0] += -0.16 * a + 0.14 * b; guardUp(S, C, a * 0.8, t);
    each(C, "claw", (q, i, s) => { S.c[i][0][1] -= s * 0.4 * b; S.c[i][0][0] -= 0.12 * b; if (q.n > 1) { S.c[i][1][1] -= s * 0.3 * b; S.c[i][1][0] -= 0.2 * b; } }); each(C, "neck", (q, i) => { const n = q.n; for (let j = 0; j < n; j++) S.c[i][j][0] += (j < n / 2 ? -0.55 : 0.4) * a / n * 2 + (j < n / 2 ? 0.62 : -0.35) * b / n * 2; }); S.jaw += 0.9 * a - 0.2 * b; S.grab += a - 0.5 * b; } },
  { id: "roar", name: "Roar", group: "Fight", length: 3.6, fn: (S, C, t) => { const a = hit(t, 0, 0.75, 0.85, 1.15), b = hit(t, 0.85, 1.2, 2.7, 3.5), sh = b * Math.sin(t * 34) * 0.012; S.r[0] += -0.1 * a - 0.05 * b + sh; S.p[2] += -0.14 * a + 0.14 * b; S.p[1] += 0.05 * a - 0.05 * b; breathe(S, C, t, 0.5);
    each(C, "neck", (q, i) => { for (let j = 0; j < q.n; j++) { const u = q.n > 1 ? j / (q.n - 1) : 0; S.c[i][j][0] += ((u < 0.5 ? -1 : 0.5) * a + (u < 0.5 ? 0.85 : -0.75) * b) / q.n * 1.8 + sh; S.c[i][j][1] += b * 0.16 * Math.sin((t - 1.2) * 2.6) / q.n * 2; } }); S.jaw += 0.12 * a + 1.05 * b; guardUp(S, C, b * 0.75, t); each(C, "tail", (q, i) => curl(S, i, -0.35 * b, 0.4 * b * Math.sin(t * 3))); } },
  { id: "stomp", name: "Stomp", group: "Fight", need: legs, length: 1.7, fn: (S, C, t) => { const a = hit(t, 0, 0.6, 0.72, 0.9), d = t > 0.9 ? Math.exp(-(t - 0.9) * 5) * Math.sin((t - 0.9) * 26) : 0; S.r[0] -= 0.2 * a; S.p[1] += 0.1 * a + 0.05 * d; S.p[2] -= 0.08 * a; C.legs.forEach((i) => { if (!C.limbs[i].row) { S.feet[i][1] += 0.55 * a; S.feet[i][2] += 0.16 * a; S.feet[i][3] -= 0.4 * a; } }); guardUp(S, C, 0.4 * a, t); each(C, "neck", (q, i) => curl(S, i, -0.3 * a + 0.12 * d, 0)); } },
  { id: "clack", name: "Snap claws", group: "Fight", need: need("claw"), length: 1.6, loop: true, fn: (S, C, t) => { breathe(S, C, t, 0.5); guardUp(S, C, 0.45, t); each(C, "claw", (q, i, s) => { const w = Math.max(0, Math.sin(t / 0.8 * TAU + (s > 0 ? 0 : Math.PI))); S.c[i][q.n - 1][1] += s * 0.25 * w; if (q.n > 1) S.c[i][1][0] -= 0.2 * w; }); S.grab += 0.5 + 0.5 * Math.sin(t / 0.4 * TAU); } },
  { id: "flap", name: "Beat wings", group: "Air", need: need("wing"), length: 1.1, loop: true, fn: (S, C, t) => { flap(S, C, t, 1.1, 0.6, -0.35); S.p[1] += 0.1; sway(S, C, t / 1.1 * 0.5, 0.6); } },
  { id: "hover", name: "Hover", group: "Air", need: need("wing"), length: 1, loop: true, fn: (S, C, t) => { flap(S, C, t, 1, 0.8, -0.3); tuck(S, C, 0.8); S.p[1] += 1.5; S.r[0] -= 0.3; each(C, "neck", (q, i) => curl(S, i, 0.35, 0)); sway(S, C, t * 0.5, 0.8); } },
  { id: "fly", name: "Fly", group: "Air", need: need("wing"), length: 1.1, loop: true, fn: (S, C, t) => { flap(S, C, t, 1.1, 0.72, -0.35); tuck(S, C, 1); S.p[1] += 1.7; S.r[0] += 0.06; sway(S, C, t / 2.2, 0.6); each(C, "neck", (q, i) => curl(S, i, 0.3, 0)); each(C, "tail", (q, i) => curl(S, i, 0.15, 0)); S.go = [0, 3.4]; } },
  { id: "glide", name: "Glide", group: "Air", need: need("wing"), length: 4, loop: true, fn: (S, C, t) => { const w = t / 4 * TAU; each(C, "wing", (q, i, s) => { S.w[i][0] += -0.42 + 0.05 * Math.sin(w * 2) + s * 0.05 * Math.sin(w); S.w[i][1] -= 0.2; }); tuck(S, C, 1); S.p[1] += 1.7 + 0.05 * Math.sin(w * 2); S.r[2] += 0.1 * Math.sin(w); each(C, "neck", (q, i) => curl(S, i, 0.3, 0.12 * Math.sin(w))); sway(S, C, t / 4, 0.4); S.go = [0, 3.8]; } },
  { id: "swim", name: "Swim", group: "Air", length: 1.4, loop: true, fn: (S, C, t) => { const w = t / 1.4 * TAU, n = S.b.length; for (let j = 0; j < n; j++) S.b[j][1] -= 0.16 * Math.sin(w + j * 0.8); each(C, "tail", (q, i) => { for (let j = 0; j < q.n; j++) S.c[i][j][1] += 0.95 / q.n * Math.sin(w - 0.9 - j * 0.8); }); each(C, "wing", (q, i, s) => { S.w[i][0] += 0.18 * Math.sin(w * 0.5 + s * 0.3); }); each(C, "tentacle", (q, i) => { for (let j = 0; j < q.n; j++) S.c[i][j][0] += 0.9 / q.n * Math.sin(w * 0.5 - j * 0.5); }); S.r[1] += 0.06 * Math.sin(w + 0.6); S.p[1] += 0.03 * Math.sin(w * 0.5); S.go = [0, 1.6]; } },
  { id: "land", name: "Land", group: "Air", need: need("wing"), length: 2.4, fn: (S, C, t) => { const k = 1 - smooth(t / 1.35), d = t > 1.3 ? Math.exp(-(t - 1.3) * 4.5) * Math.sin((t - 1.3) * 9) : 0; flap(S, C, t, 0.8, 0.75 * k, -0.3 * k); tuck(S, C, 0.55 * k); S.p[1] += 1.7 * k * (1 + 0.3 * k) - 0.2 * d; S.r[0] -= 0.34 * Math.sin(Math.PI * clamp(t / 1.5, 0, 1)); each(C, "neck", (q, i) => curl(S, i, 0.25 * k + 0.25 * d, 0)); breathe(S, C, t, 1 - k); } },
  { id: "rise", name: "Rise from the ground", group: "Calm", need: legs, length: 3, fn: (S, C, t) => { const k = 1 - smooth((t - 0.2) / 2.2); S.p[1] -= (C.legs.length > 4 ? 0.3 : 0.5) * k; S.r[0] += 0.12 * Math.sin(Math.PI * clamp(t / 2.4, 0, 1)); S.r[2] += 0.05 * Math.sin(t * 5) * k; C.legs.forEach((i) => { const s = C.limbs[i].sd; S.feet[i][0] += s * 0.12 * k; }); each(C, "neck", (q, i) => curl(S, i, 0.6 * k, 0)); each(C, "claw", (q, i, s) => { S.c[i][0][0] += 0.12 * k; S.c[i][0][1] -= s * 0.2 * k; }); breathe(S, C, t, 1 - k); } }
];
const byId = new Map(MOVES.map((m) => [m.id, m])), GROUPS = ["Calm", "Go", "Fight", "Air"];
const getMove = (id) => { const m = byId.get(String(id).replace(/^creature:/, "")); if (!m) throw new Error("No creature move called " + id); return m; };
const movesFor = (rig) => MOVES.filter((m) => !m.need || m.need(rig)).map((m) => ({ id: "creature:" + m.id, name: m.name, group: m.group, length: m.length, loop: !!m.loop }));

/* ---------- the working creature ---------- */
const skins = new WeakMap();   // the slow part (which bone moves which point) is kept until the bones change, so the dials answer at once
function load(mesh, rig0) {
  const rig = clean(rig0); if (!rig) throw new Error("This creature has no spine yet."); const X = axes(rig.face), n = mesh.v.length / 3, V = mesh.v, key = JSON.stringify([rig.body, rig.limbs.map((q) => [q.role, q.pts, q.on])]), had = skins.get(mesh), kept = had && had.key === key ? had : null, N = kept ? kept.N : had ? had.N : network(mesh, 90);
  // bones: spine pieces first, then the pieces of every limb
  const bones = [], piece = (a, b, up, limb, j) => bones.push({ a, b, up, limb, j }) - 1, B = rig.body, mid = Math.floor((B.length - 1) / 2);
  for (let j = 0; j + 1 < B.length; j++) piece(B[j], B[j + 1], j === mid ? -1 : j < mid ? j + 1 : j - 1, -1, j);   // the spine hangs from its middle piece
  const nb = B.length - 1, C = { rig, limbs: [], legs: [], necks: 0 };
  rig.limbs.forEach((q, i) => {
    let up; if (q.on != null) { const h = C.limbs[q.on]; up = h.first + h.n - 1; } else { let d = Infinity; up = 0; for (let j = 0; j < nb; j++) { const e = onChain([B[j], B[j + 1]], q.pts[0]).d; if (e < d) { d = e; up = j; } } }
    const first = bones.length; for (let j = 0; j + 1 < q.pts.length; j++) piece(q.pts[j], q.pts[j + 1], j ? bones.length - 1 : up, i, j);
    const root = q.pts[0], tip = q.pts[q.pts.length - 1], bc = lerp(B[0], B[B.length - 1], 0.5), s = dot(sub(tip, bc), X.r); C.limbs.push({ role: q.role, n: q.pts.length - 1, first, up, sd: Math.abs(s) < 0.03 ? 0 : Math.sign(s), foot: !!q.foot, root, tip, along: dot(root, X.f), row: 0, long: chainLen(q.pts) }); if (q.role === "leg") C.legs.push(i); if (q.role === "neck") C.necks++;
  });
  for (const s of [1, -1]) C.legs.filter((i) => (C.limbs[i].sd || 1) === s).sort((a, b) => C.limbs[b].along - C.limbs[a].along).forEach((i, k) => { C.limbs[i].row = k; });
  if (rig.straight) C.limbs.forEach((q, i) => { if (q.role !== "tail") return; const p = rig.limbs[i].pts, yaw = (d) => Math.atan2(dot(d, X.r), dot(d, X.f)), one = (a) => a - TAU * Math.round(a / TAU); let was = Math.PI; q.bend = []; for (let j = 0; j < q.n; j++) { const a = yaw(sub(p[j + 1], p[j])); q.bend.push(one(a - was)); was = a; } });
  const LEG = C.legs.length ? C.legs.reduce((s, i) => s + C.limbs[i].long, 0) / C.legs.length : chainLen(B) * 0.6; let floor = Infinity; for (let i = 0; i < n; i++) floor = Math.min(floor, V[i * 3 + 1]);
  const ground = C.legs.length ? Math.min(...C.legs.map((i) => C.limbs[i].tip[1])) : floor;   // feet that hang in the air at rest (a raised paw) are put down here
  const W = kept ? kept.W : weights(N, rig, C, bones, nb, n), P0 = V, N0 = had ? had.N0 : normals(V, mesh.f, N.weld);
  if (!kept) skins.set(mesh, { key, N, W, N0 }); const positions = new Float32Array(n * 3), nrm = new Float32Array(n * 3);

  const blank = () => ({ p: [0, 0, 0], r: [0, 0, 0], feet: rig.limbs.map(() => [0, 0, 0, 0]), c: C.limbs.map((q) => Array.from({ length: q.n }, () => [0, 0, 0])), w: C.limbs.map(() => [0, 0, 0]), b: Array.from({ length: nb }, () => [0, 0]), jaw: 0, grab: 0, go: [0, 0] });
  const blend = (a, b, f) => { const go = (x, y) => (Array.isArray(x) ? x.map((q, i) => go(q, y[i])) : mix(x, y, f)), o = {}; for (const k in a) o[k] = go(a[k], b[k]); return o; };
  function at(s, t) { const m = getMove(s.clip), S = blank(), raw = Math.max(0, (t - s.start) * s.speed * rig.tempo + s.from), u = m.loop ? raw : Math.min(raw, m.length); m.fn(S, C, u); return S; }
  // how far a strip has carried it by the time t: the speed of a move is constant, and eases in while two moves blend
  function state(strips, t) {
    let S = blank(), x = 0, z = 0; const list = strips.filter((s) => byId.has(String(s.clip).replace(/^creature:/, ""))); if (!list.length) return { S, x, z }; let any = false;
    list.forEach((s, i) => {
      if (t < s.start && i > 0) return; const q = list[i + 1], stop = Math.min(q ? q.start + q.blend : Infinity, s.start + s.length + (getMove(s.clip).loop ? 0 : 1e9)), T = clamp(t, s.start, stop), A = at(s, Math.min(T, s.start + s.length)), k = s.speed * rig.tempo * LEG, v = [A.go[0] * k, A.go[1] * k], w = (u) => { const a = i && s.blend > 0 ? smooth((u - s.start) / s.blend) : 1, b = q && q.blend > 0 && u > q.start ? 1 - smooth((u - q.start) / q.blend) : 1; return a * b; };
      let run = 0; const a = i ? s.blend : 0, e0 = s.start + a, end = Math.min(T, s.start + s.length), e1 = q && q.blend > 0 ? Math.min(end, q.start) : end, part = (u0, u1) => { if (u1 <= u0) return 0; let r = 0; for (let j = 0; j < 16; j++) r += w(u0 + (u1 - u0) * (j + 0.5) / 16); return r * (u1 - u0) / 16; };
      run += part(s.start, Math.min(e0, end)); run += Math.max(0, e1 - e0); run += part(Math.max(e0, e1), end); x += v[0] * run; z += v[1] * run;
      if (t >= s.start || !i) { S = any ? blend(S, A, s.blend > 0 ? smooth((t - s.start) / s.blend) : 1) : A; any = true; }
    }); return { S, x, z };
  }
  const turnR = (nod, yaw, roll) => qmul(qmul(axis(X.u, yaw), axis(X.r, nod)), axis(X.f, roll)), world = (s, u, f) => add(add(mul(X.r, s), mul(X.u, u)), mul(X.f, f));   // nod > 0 tips the front down
  function pose(S) {   // -> where every bone starts (P) and how it is turned from rest (Q)
    const P = [], Q = [], heart = lerp(B[mid], B[mid + 1], 0.5), q0 = turnR(S.r[0], S.r[1], S.r[2]), shift = world(S.p[0] * LEG, S.p[1] * LEG, S.p[2] * LEG);
    const joint = (k) => { const b = bones[k], u = bones[b.up]; return add(P[b.up], qrot(Q[b.up], sub(b.a, u.a))); };
    Q[mid] = q0; P[mid] = add(add(heart, shift), qrot(q0, sub(B[mid], heart)));
    for (let j = mid + 1; j < nb; j++) { Q[j] = qmul(Q[j - 1], turnR(S.b[j][0], S.b[j][1], 0)); P[j] = joint(j); }
    for (let j = mid - 1; j >= 0; j--) { Q[j] = qmul(Q[j + 1], turnR(-S.b[j][0], -S.b[j][1], 0)); const e = add(P[j + 1], [0, 0, 0]); P[j] = add(e, qrot(Q[j], sub(B[j], B[j + 1]))); }
    C.limbs.forEach((q, i) => {
      const up = Q[q.up]; if (q.role === "leg") { reach(q, i, S, P, Q, joint); return; }
      const s = q.sd || 1; let turn = up;
      for (let j = 0; j < q.n; j++) {
        const k = q.first + j, c = S.c[i][j]; let r = turnR(c[0], c[1], c[2]); if (q.bend) r = qmul(axis(X.u, -rig.straight * q.bend[j]), r);
        if (q.role === "wing") { const w = S.w[i], u = q.n > 1 ? j / (q.n - 1) : 0; r = qmul(axis(X.f, s * (j ? w[0] * 0.28 : w[0])), qmul(axis(X.u, -s * w[1] * (j ? (j % 2 ? 0.8 : -0.5) : 0.35)), axis(X.r, w[2] * (0.4 + u)))); r = qmul(r, turnR(c[0], c[1], c[2])); }
        if (q.role === "jaw") r = qmul(axis(X.r, S.jaw * 0.6), r);
        turn = qmul(turn, r); Q[k] = turn; P[k] = joint(k);
      }
    });
    return { P, Q };
  }
  function reach(q, i, S, P, Q, joint) {   // bend a leg so that its foot is where the move wants it
    const k0 = q.first, F = S.feet[i], pts = rig.limbs[i].pts, hold = q.foot ? q.n - 1 : q.n, start = joint(k0), up = Q[q.up], rest = pts.slice(0, hold + 1), foot = add(pts[pts.length - 1], world(F[0] * LEG, F[1] * LEG, F[2] * LEG)); foot[1] += ground - pts[pts.length - 1][1];
    const tilt = axis(X.r, F[3]), last = q.foot ? sub(pts[hold], pts[hold + 1]) : null, goal = q.foot ? add(foot, qrot(tilt, last)) : foot, L = []; let sum = 0; for (let j = 0; j < hold; j++) { const l = len(sub(rest[j + 1], rest[j])); L.push(l); sum += l; }
    const now = rest.map((p) => add(start, qrot(up, sub(p, rest[0])))), d = sub(goal, start), far = len(d);
    if (far >= sum * 0.999) { const u = norm(d); for (let j = 0, r = 0; j < hold; j++) { r += L[j]; now[j + 1] = add(start, mul(u, r)); } }
    else for (let it = 0; it < 24; it++) { now[hold] = goal; for (let j = hold - 1; j > 0; j--) now[j] = add(now[j + 1], mul(norm(sub(now[j], now[j + 1])), L[j])); now[0] = start; for (let j = 0; j < hold; j++) now[j + 1] = add(now[j], mul(norm(sub(now[j + 1], now[j])), L[j])); if (len(sub(now[hold], goal)) < 1e-4) break; }
    let turn = up; for (let j = 0; j < hold; j++) { turn = qmul(between(qrot(turn, sub(rest[j + 1], rest[j])), sub(now[j + 1], now[j])), turn); Q[k0 + j] = turn; P[k0 + j] = now[j]; }
    if (q.foot) { Q[k0 + hold] = tilt; P[k0 + hold] = now[hold]; }
  }
  const M = new Float64Array(bones.length * 12);
  function skin(pose) {
    bones.forEach((b, k) => { const [x, y, z, w] = pose.Q[k], p = pose.P[k], a = b.a, o = k * 12; const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) M[o + r * 4 + c] = m[r * 3 + c]; M[o + r * 4 + 3] = p[r] - (m[r * 3] * a[0] + m[r * 3 + 1] * a[1] + m[r * 3 + 2] * a[2]); } });
    const { J, K } = W, m = new Float64Array(12);
    for (let i = 0; i < n; i++) { m.fill(0); const g = N.map[i]; for (let e = 0; e < 4; e++) { const w = K[g * 4 + e]; if (!w) continue; const o = J[g * 4 + e] * 12; for (let k = 0; k < 12; k++) m[k] += w * M[o + k]; }
      const x = P0[i * 3], y = P0[i * 3 + 1], z = P0[i * 3 + 2], a = N0[i * 3], b = N0[i * 3 + 1], c = N0[i * 3 + 2]; let l = 0; for (let r = 0; r < 3; r++) { positions[i * 3 + r] = m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3]; const q = m[r * 4] * a + m[r * 4 + 1] * b + m[r * 4 + 2] * c; nrm[i * 3 + r] = q; l += q * q; } l = Math.sqrt(l) || 1; for (let r = 0; r < 3; r++) nrm[i * 3 + r] /= l; }
  }
  const travel = (st) => { const v = add(mul(X.r, st.x), mul(X.f, st.z)); return { x: v[0], z: v[2], turn: 0 }; };
  function poseAt(strips, t) { const st = state(strips, t); if (!strips.length) return { positions: Float32Array.from(P0), normals: N0, travel: { x: 0, z: 0, turn: 0 } }; skin(pose(st.S)); return { positions, normals: nrm, travel: travel(st) }; }
  // the bones as lines, for drawing them over the model; ends(i) = the tip of limb i and the way it points, for fire and sparks from a mouth
  function bonesAt(strips, t) { const st = state(strips, t), { P, Q } = strips.length ? pose(st.S) : { P: bones.map((b) => b.a), Q: bones.map(() => [0, 0, 0, 1]) }; return { lines: bones.map((b, k) => ({ a: P[k], b: add(P[k], qrot(Q[k], sub(b.b, b.a))), limb: b.limb, role: b.limb < 0 ? "body" : rig.limbs[b.limb].role })), travel: travel(st) }; }
  // the feet alone, for footprints: the tips of the legs, with the way each foot points
  const soles = rig.limbs.map((q, i) => (q.role === "leg" ? i : -1)).filter((i) => i >= 0);
  function feetAt(strips, t) {
    const st = state(strips, t), { P, Q } = strips.length ? pose(st.S) : { P: bones.map((b) => b.a), Q: bones.map(() => [0, 0, 0, 1]) };
    return { feet: soles.map((i) => { const k = C.limbs[i].first + C.limbs[i].n - 1, b = bones[k], tip = add(P[k], qrot(Q[k], sub(b.b, b.a))), paw = rig.limbs[i].foot, l = paw ? len(sub(b.b, b.a)) * 1.25 : C.limbs[i].long * 0.1; let d = paw ? sub(tip, P[k]) : sub(b.b, bones[C.limbs[i].first].a); d = [d[0], 0, d[2]]; return { at: paw ? add(P[k], mul(sub(tip, P[k]), 0.55)).map((x, j) => (j === 1 ? tip[1] : x)) : tip, dir: len(d) > 1e-5 ? norm(d) : X.f, long: l, wide: l * (paw ? 0.85 : 0.55), paw }; }), travel: travel(st) };
  }
  return { creature: true, humanoid: true, clips: [], count: n, rig, bones, limbs: C.limbs, leg: LEG, weights: W, map: N.map, poseAt, bonesAt, feetAt };
}

function normals(v, f, w) {
  const s = new Float64Array(w.n * 3); for (let t = 0; t < f.length; t += 3) { const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], x = v[c] - v[a], y = v[c + 1] - v[a + 1], z = v[c + 2] - v[a + 2], nx = uy * z - uz * y, ny = uz * x - ux * z, nz = ux * y - uy * x; for (let k = 0; k < 3; k++) { const i = w.id[f[t + k]] * 3; s[i] += nx; s[i + 1] += ny; s[i + 2] += nz; } }
  const n = new Float32Array(v.length); for (let i = 0; i < n.length; i += 3) { const k = w.id[i / 3] * 3, l = Math.hypot(s[k], s[k + 1], s[k + 2]) || 1; n[i] = s[k] / l; n[i + 1] = s[k + 1] / l; n[i + 2] = s[k + 2] / l; } return n;
}
// which bones move which knot, and how much. Each limb claims the skin it reaches first by walking over the surface, so a claw
// resting against the shell doesn't take the shell along; then the borders are softened.
function weights(N, rig, C, bones, nb, n) {
  const chains = [rig.body, ...rig.limbs.map((q) => q.pts)], m = N.m, best = new Float32Array(m).fill(Infinity), own = new Int32Array(m).fill(-1), info = chains.map((pts) => { const o = new Array(m); for (let i = 0; i < m; i++) o[i] = onChain(pts, at3(N.C, i)); return o; });
  const nearest = new Int32Array(m); for (let i = 0; i < m; i++) for (let c = 1; c < chains.length; c++) if (info[c][i].d < info[nearest[i]][i].d) nearest[i] = c;
  const thick = chains.map((pts, c) => { const L = chainLen(pts), bins = Array.from({ length: 12 }, () => []); for (let i = 0; i < m; i++) { const q = info[c][i]; if (!q.before) bins[Math.min(11, Math.floor(q.s / L * 12))].push([q.d, nearest[i] === c]); }
    const least = median(bins.filter((b) => b.length).map((b) => b.reduce((s, x) => Math.min(s, x[0]), Infinity))), usual = median(bins.map((b) => median(b.filter((x) => x[1]).map((x) => x[0]))).filter((x) => x > 0)); return Math.max(0.012, least, Math.min(usual, Math.max(0.05, least * 3))); });   // how thick the limb is round its bones; a tongue or a skin fold inside it doesn't count
  chains.forEach((pts, c) => {
    const seeds = [], T = thick[c]; for (let i = 0; i < m; i++) { const q = info[c][i]; if (q.d < T * 1.6 && q.before < T * 0.3 && (nearest[i] === c || q.d < T * 0.4)) seeds.push([i, 0]); } if (!seeds.length) return;
    const w = walk(N, seeds); for (let i = 0; i < m; i++) { const q = info[c][i], cost = w.d[i] + 0.8 * Math.max(0, q.d - T) + (c ? q.before * 2.5 : 0); if (cost < best[i]) { best[i] = cost; own[i] = c; } }
  });
  const nB = bones.length, F = Array.from({ length: m }, () => null);
  const spread = (c, q) => {   // along a chain: one bone, or two near the joint between them
    const out = new Float32Array(nB), first = c ? C.limbs[c - 1].first : 0, k = c ? C.limbs[c - 1].n : nb, up = c ? C.limbs[c - 1].up : -1; let run = 0; const pts = chains[c];
    const cuts = [0]; for (let j = 0; j < k; j++) { run += len(sub(pts[j + 1], pts[j])); cuts.push(run); } let j = 0; while (j < k - 1 && q.s > cuts[j + 1]) j++;
    const soft = Math.min(thick[c] * 1.3 + q.d * 0.35, (cuts[j + 1] - cuts[j]) * 0.5), lo = q.s - cuts[j] - (j ? 0 : q.before), hi = cuts[j + 1] - q.s; let a = 0, b = 0;
    if (j > 0 || up >= 0) a = lo < soft ? 0.5 * (1 - smooth(clamp(lo / soft, 0, 1))) : 0; if (!j && up >= 0 && q.before > 0) a = 0.5 + 0.5 * smooth(q.before / soft); if (j < k - 1) b = hi < soft ? 0.5 * (1 - smooth(hi / soft)) : 0;
    out[first + j] += 1 - a - b; if (a) out[j ? first + j - 1 : up] += a; if (b) out[first + j + 1] += b; return out;
  };
  for (let i = 0; i < m; i++) if (own[i] >= 0) F[i] = spread(own[i], info[own[i]][i]);
  const passes = thick.map((T) => clamp(Math.round(T / 0.016), 1, 7));   // thin limbs keep a sharper edge
  for (let it = 0; it < 7; it++) { const G2 = F.slice(); for (let i = 0; i < m; i++) { if (!F[i] || it >= passes[own[i]] || !N.next[i].length) continue; const s = Float32Array.from(F[i]); let c = 1; for (const j of N.next[i]) if (F[j]) { for (let k = 0; k < nB; k++) s[k] += F[j][k]; c++; } for (let k = 0; k < nB; k++) s[k] /= c; G2[i] = s; } for (let i = 0; i < m; i++) F[i] = G2[i]; }
  // a small loose piece is stiff: all of it goes with the skin it sits on. A loose piece no bone reached goes with its nearest neighbour
  const main = N.size.indexOf(Math.max(...N.size)), groups = new Map(); for (let i = 0; i < m; i++) if (N.part[i] !== main && (N.size[N.part[i]] < m * 0.04 || !F[i])) (groups.get(N.part[i]) || groups.set(N.part[i], []).get(N.part[i])).push(i);
  const host = []; for (let i = 0; i < m; i++) if (!groups.has(N.part[i]) && F[i]) host.push(i);
  for (const list of groups.values()) { let bi = -1, bd = Infinity; const some = list.filter((_, k) => k % Math.max(1, Math.floor(list.length / 40)) === 0); for (const h of host) for (const i of some) { const dx = N.C[i * 3] - N.C[h * 3], dy = N.C[i * 3 + 1] - N.C[h * 3 + 1], dz = N.C[i * 3 + 2] - N.C[h * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bi = h; } } if (bi >= 0) for (const i of list) F[i] = F[bi]; }
  const J = new Uint16Array(m * 4), K = new Float32Array(m * 4);
  for (let i = 0; i < m; i++) { const f = F[i]; if (!f) { J[i * 4] = Math.floor((nb - 1) / 2); K[i * 4] = 1; continue; } const top = []; for (let k = 0; k < nB; k++) if (f[k] > 0.004) top.push(k); top.sort((a, b) => f[b] - f[a]); top.length = Math.min(4, top.length); const s = top.reduce((q, k) => q + f[k], 0) || 1; top.forEach((k, e) => { J[i * 4 + e] = k; K[i * 4 + e] = f[k] / s; }); }
  return { J, K, own, thick };
}
// where an emitter on limb i sits, and which way that limb points: a dragon's jaw, a crab's claw
function limbAt(c, strips, t, i) { const L = c.bonesAt(strips, t).lines.filter((q) => q.limb === i); if (!L.length) return null; const e = L[L.length - 1], q = c.rig.limbs[i], d = norm(sub(e.b, e.a)); if (q.role !== "jaw" || q.on == null) return { at: e.b, dir: d };
  const head = c.bonesAt(strips, t).lines.filter((k) => k.limb === q.on).pop(), f = norm(sub(head.b, head.a)); return { at: lerp(e.b, head.b, 0.5), dir: norm(add(mul(d, 0.35), f)) }; }   // out of the open mouth, along the head
const memo = new WeakMap();   // one working creature for each pair of model and rig
function creatureOf(mesh, rig) { let a = memo.get(rig); if (!a || a.mesh !== mesh) { a = { mesh, c: load(mesh, rig) }; memo.set(rig, a); } return a.c; }

module.exports = { ROLES, MOVES, GROUPS, getMove, movesFor, guess, clean, mirrored, load, creatureOf, limbAt, axes, thin, network };
