// The body of a soft puppet: plain numbers, no Three.js. Every part is { v, f, n, w } = corners, triangles, smooth normals, and which
// bones move each corner (two per corner: w[i*4] = bone, w[i*4+1] = how much, w[i*4+2], w[i*4+3] = the second).
// The head is made the way real foam puppets are: one skin wrapped round a hinge, slit open at the front. Lower the jaw bone and it flaps.
// Units: a head is about 2 high. x = right on screen, y = up, z = towards you.
export const BONES = ["root", "body", "head", "jaw", "armL1", "armL2", "handL", "armR1", "armR2", "handR"], B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function normals(v, f) {
  const n = new Float32Array(v.length); for (let i = 0; i < f.length; i += 3) { const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; } }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n;
}
/** A sheet of cols x rows corners. at(u, t) -> { p, w }, u and t from 0 to 1. ring: the last column meets the first. flip: turn it inside out. */
export function sheet(cols, rows, at, { ring = false, flip = false } = {}) {
  const v = [], w = [], uv = [], f = []; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const u = ring ? i / cols : i / (cols - 1), t = j / (rows - 1), q = at(u, t); v.push(...q.p); w.push(...q.w); uv.push(u, t); }
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < (ring ? cols : cols - 1); i++) { const a = j * cols + i, b = j * cols + ((i + 1) % cols), c = a + cols, d = b + cols; f.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); }
  const V = Float32Array.from(v), F = Uint32Array.from(f); return { v: V, f: F, n: normals(V, F), w: Float32Array.from(w), uv: Float32Array.from(uv) };
}
export function join(parts) {
  const len = (k) => parts.reduce((s, p) => s + p[k].length, 0), out = { v: new Float32Array(len("v")), n: new Float32Array(len("n")), w: new Float32Array(len("w")), uv: new Float32Array(len("uv")), f: new Uint32Array(len("f")) }, at = { v: 0, n: 0, w: 0, uv: 0, f: 0 };
  for (const p of parts) { const base = at.v / 3; for (const k of ["v", "n", "w", "uv"]) { out[k].set(p[k], at[k]); at[k] += p[k].length; } for (const i of p.f) out.f[at.f++] = i + base; } return out;
}
const one = (bone) => [bone, 1, bone, 0], two = (a, b, t) => [a, 1 - t, b, t];
/** A stretched ball that belongs to one bone. turn = the ball's own axes as three directions. */
export function ball([x, y, z], [rx, ry, rz], bone, { cols = 28, rows = 18, axes = null, pow = 1 } = {}) {
  const X = axes || [[1, 0, 0], [0, 1, 0], [0, 0, 1]], s = (q) => Math.sign(q) * Math.abs(q) ** pow;
  return sheet(cols, rows, (u, t) => { const a = u * TAU, b = (t - 0.5) * Math.PI, q = [s(Math.cos(b)) * s(Math.sin(a)) * rx, s(Math.sin(b)) * ry, s(Math.cos(b)) * s(Math.cos(a)) * rz]; return { p: [0, 1, 2].map((k) => [x, y, z][k] + q[0] * X[0][k] + q[1] * X[1][k] + q[2] * X[2][k]), w: one(bone) }; }, { ring: true });
}
const sub = (a, b) => a.map((x, i) => x - b[i]), add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
/** A soft tube along points, thick[i] at each, closed at both ends. w(t) = bones along it. */
export function tube(points, thick, w, { cols = 20, rows = 40 } = {}) {
  const n = points.length - 1, at = (t) => { const q = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i, P = (j) => points[clamp(j, 0, n)], c = (a, b, c2, d) => 0.5 * (2 * b + (c2 - a) * f + (2 * a - 5 * b + 4 * c2 - d) * f * f + (3 * b - a - 3 * c2 + d) * f ** 3); return { p: [0, 1, 2].map((k) => c(P(i - 1)[k], P(i)[k], P(i + 1)[k], P(i + 2)[k])), r: mix(thick[i], thick[i + 1], f * f * (3 - 2 * f)) }; };
  let long = 0; for (let i = 1; i <= n; i++) long += Math.hypot(...sub(points[i], points[i - 1])); const e0 = clamp(thick[0] / long, 0.02, 0.45), e1 = clamp(thick[n] / long, 0.02, 0.45), row = (t) => (t < 0.25 ? e0 * (1 - Math.cos((t / 0.25) * Math.PI * 0.5)) : t > 0.75 ? 1 - e1 * (1 - Math.cos(((1 - t) / 0.25) * Math.PI * 0.5)) : mix(e0, 1 - e1, (t - 0.25) / 0.5)); // a quarter of the rings round off each end
  return sheet(cols, rows, (u, T) => {
    const t = row(T), k = t < e0 ? Math.sqrt(Math.max(0, 1 - (1 - t / e0) ** 2)) : t > 1 - e1 ? Math.sqrt(Math.max(0, 1 - (1 - (1 - t) / e1) ** 2)) : 1, q = at(t), d = unit(sub(at(t + 0.01).p, at(t - 0.01).p)), side = unit(cross(Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], d)), up = cross(d, side), a = u * TAU;
    return { p: add(add(q.p, side, Math.cos(a) * q.r * k), up, Math.sin(a) * q.r * k), w: w(t) };
  }, { ring: true });
}

// ---------- the head ----------
/** d = the design's head numbers: w, h, z (half sizes), egg (-1 wide top .. 1 wide bottom), square (0 round .. 1 blocky), mouth (height, -1..1), smile, jaw (how far the chin sticks out), snout (0..1, a muzzle) */
export function headShape(d) {
  const hinge = [d.mouth * d.h, -0.05 * d.z], pow = 1 - 0.35 * (d.square || 0), PI2 = Math.PI / 2;
  const warp = ([x, y, z]) => { const k = y / d.h, e = 1 - (d.egg || 0) * 0.28 * k, chin = 1 + (d.jaw || 0) * smooth(0.1, -0.7, k) * smooth(-0.1, 0.6, z / d.z), nose = d.snout ? d.snout * 0.75 * Math.exp(-(((k - d.mouth) / 0.42) ** 2)) * Math.exp(-((x / (0.62 * d.w)) ** 2)) * smooth(0.15, 1, z / d.z) : 0; return [x * e, y, z * e * chin * (1 + nose)]; };
  const ray = (r, a) => { // from the hinge of this slice out to the skin
    const hy = hinge[0] * r, hz = hinge[1] * r, dy = Math.sin(a), dz = Math.cos(a), Y = d.h * r, Z = d.z * r, A = (dy / Y) ** 2 + (dz / Z) ** 2, Bq = 2 * ((hy * dy) / Y ** 2 + (hz * dz) / Z ** 2), C = (hy / Y) ** 2 + (hz / Z) ** 2 - 1, t = (-Bq + Math.sqrt(Math.max(0, Bq * Bq - 4 * A * C))) / (2 * A); return [hy + dy * t, hz + dz * t];
  };
  const lip = (s) => 0.02 + (d.smile ?? 0.35) * 0.55 * s * s, slice = (u) => { const a = (u - 0.5) * Math.PI * 0.995; return { x: Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** pow * d.w, r: Math.cos(a) ** pow, s: a / PI2 }; };
  const jawAt = (t, r) => (1 - smooth(0.16, 0.36, t)) * smooth(0.02, 0.55, r);
  /** The skin at u (left to right) and t (lower lip, under the chin, back, top, upper lip). */
  const skin = (u, t) => { const { x, r, s } = slice(u), a = lip(s) - t * TAU, [y, z] = ray(Math.max(r, 1e-3), a); return { p: warp([x, y, z]), w: two(B.head, B.jaw, jawAt(t, r)) }; };
  return { hinge: warp([0, hinge[0], hinge[1]]), skin, slice, warp, lip, jawAt, raw: hinge };
}
export function head(d, { cols = 72, rows = 110 } = {}) {
  const S = headShape(d), skin = sheet(cols, rows, (u, t) => S.skin(u, 0.004 + t * 0.992), { flip: true });
  // the lining: a felt plate behind each lip, meeting at the hinge
  const plate = (t, flip) => sheet(48, 16, (u, q) => { const l = S.skin(u, t), { x, r } = S.slice(u), h = S.warp([x, S.raw[0] * r, S.raw[1] * r]), k = 1 - q; return { p: add([0, 1, 2].map((i) => mix(l.p[i], h[i], k)), [0, (t < 0.5 ? -1 : 1) * 0.07 * Math.sin(k * Math.PI) * r, 0]), w: two(B.head, B.jaw, l.w[3]) }; }, { flip });
  const low = plate(0.004, false), top = plate(0.996, true);
  const L = S.skin(0.5, 0.004).p, H = S.hinge, reach = L[2] - H[2], tw = d.w * 0.42; // the tongue lies on the lower plate
  const tongue = sheet(24, 14, (u, t) => { const a = u * TAU, b = (t - 0.5) * Math.PI, x = Math.cos(b) * Math.sin(a), z = Math.cos(b) * Math.cos(a), y = Math.sin(b), q = z * 0.5 + 0.5, dip = 1 - 0.35 * Math.exp(-((x / 0.16) ** 2)) * smooth(-0.2, 1, y); return { p: [x * tw * (0.75 + 0.25 * q), mix(H[1], L[1], 0.12 + q * 0.7) - 0.035 + y * 0.075 * d.h * dip, H[2] + reach * (0.1 + 0.68 * q)], w: one(B.jaw) }; }, { ring: true });
  return { skin, lining: join([low, top]), tongue, S, cols, rows };
}
/** Where a straight line from inside the head, in this direction, leaves the skin: { p, n }. */
export function onSkin(mesh, dir, from = [0, 0, 0]) {
  let best = -2, at = 0; const D = unit(dir); for (let i = 0; i < mesh.v.length; i += 3) { const q = unit([mesh.v[i] - from[0], mesh.v[i + 1] - from[1], mesh.v[i + 2] - from[2]]), c = q[0] * D[0] + q[1] * D[1] + q[2] * D[2]; if (c > best) { best = c; at = i; } }
  return { p: [...mesh.v.slice(at, at + 3)], n: [...mesh.n.slice(at, at + 3)] };
}

// ---------- body, arms, hands ----------
export function body(d, { cols = 64, rows = 60 } = {}) { // d: w (half width), shoulder height top, belly
  const top = d.top, low = d.top - 5.2; return sheet(cols, rows, (u, t) => {
    const a = u * TAU, y = mix(low, top, t), k = Math.max(0, top - y), neck = d.neck, r = k < 0.55 ? mix(neck * 0.35, neck, Math.sqrt(k / 0.55)) : mix(neck, d.w, smooth(0.35, 1.7, k)) * (1 + (d.belly || 0) * 0.3 * Math.exp(-(((k - 2.7) / 1.1) ** 2)));
    return { p: [Math.sin(a) * r, y, Math.cos(a) * r * 0.78], w: two(B.body, B.head, 0.55 * smooth(0.9, 0.1, k)) }; }, { ring: true });
}
/** side = -1 left on screen, 1 right. d: thick, x (shoulder), y, elbow [x, y, z], hand [x, y, z], long: times the fingers' length. tips: where a claw would sit */
export function arm(side, d) {
  const [a1, a2, h] = side < 0 ? [B.armL1, B.armL2, B.handL] : [B.armR1, B.armR2, B.handR], m = ([x, y, z]) => [x * side, y, z], S = m(d.shoulder), E = m(d.elbow), H = m(d.hand);
  const mid = (p, q, k) => add(p, sub(q, p), k);
  const sleeve = tube([S, mid(S, E, 0.5), E, mid(E, H, 0.5), H], [d.thick * 1.15, d.thick * 1.05, d.thick * 0.92, d.thick * 0.9, d.thick * 0.82], (t) => (t < 0.5 ? (t < 0.2 ? two(B.body, a1, smooth(-0.08, 0.2, t)) : two(a1, a2, smooth(0.36, 0.64, t))) : t < 0.72 ? two(a1, a2, smooth(0.36, 0.64, t)) : two(a2, h, smooth(0.86, 1, t))), { cols: 26, rows: 56 });
  // a hand: a flat palm, four fingers of their own lengths that curl a little more at every joint, and a thumb that stands off to the side
  const out = unit(add(unit(sub(H, E)), [0, 1, 0], 0.75)), palm = unit(m(d.palm || [0, 0, 1])), across = unit(cross(out, palm)), face = cross(across, out), g = d.finger || 0.2, C = add(H, out, g * 1.7), long = d.long || 1, bony = d.bony || 0, tips = [], thumb = side * -1;
  const at = (x, y, z) => add(add(add(C, across, x * g * thumb), out, y * g), face, z * g), parts = [ball(C, [g * 1.42, g * 1.72, g * 0.72], h, { axes: [across, out, face], pow: 0.8 }), ball(at(0.85, -0.45, 0.3), [g * 0.66, g * 1.0, g * 0.55], h, { axes: [across, out, face], cols: 20, rows: 14 })];
  const finger = (x, y, z, lean, reach, thick, curl) => { // lean: degrees to the thumb's side; curl: degrees at each joint
    const R = Math.PI / 180, dir = (k) => { const c = curl * R * k, l = lean * R; return add(add([0, 0, 0], add(add([0, 0, 0], across, Math.sin(l) * thumb), out, Math.cos(l)), Math.cos(c)), face, Math.sin(c)); }, L = reach * g * long, p = [at(x, y, z)]; for (const [k, part] of [[0.4, 0.46], [1.5, 0.31], [2.6, 0.23]]) p.push(add(p.at(-1), dir(k), L * part));
    const mid = (i) => add(p[i], sub(p[i + 1], p[i]), 0.5), slim = 1 - 0.16 * bony, w = [1, 0.95 * slim, 1 + 0.12 * bony, 0.86 * slim, 0.93 + 0.12 * bony, 0.82 * slim, 0.74].map((k) => k * thick * g), end = dir(2.8); tips.push({ p: add(p[3], end, -g * 0.12), d: end }); parts.push(tube([p[0], mid(0), p[1], mid(1), p[2], mid(2), p[3]], w, () => one(h), { cols: 18, rows: 44 })); };
  finger(1.0, 1.0, 0, 10, 3.35, 0.46, 9); finger(0.34, 1.24, 0, 3, 3.75, 0.48, 11); finger(-0.34, 1.18, 0, -5, 3.45, 0.46, 14); finger(-0.98, 0.85, 0, -15, 2.7, 0.4, 17); finger(1.0, -0.35, 0.3, 42, 3.0, 0.54, 8);
  return { sleeve, hand: join(parts), joints: [S, E, H], tips, g };
}
