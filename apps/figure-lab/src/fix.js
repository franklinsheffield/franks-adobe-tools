// Figure Lab "Hands and face" fixes (Clean tab). AI meshes and inflated drawings usually end in blobby hands
// and a lumpy face. These tools swap each hand for a clean stylised one with finger bones, and smooth and mirror
// the face. Meshes are { pos, idx } in the figure frame (metres, facing +z, figure's left = +x).
import { v3 } from "./geom.js";
import { remesh, fillHoles, compact, smooth, symmetrize, weld } from "./clean.js";

export const HAND_STYLES = { mitten: "Mitten (thumb + mitten)", four: "Cartoon (4 fingers)", five: "Natural (5 fingers)" };

// Unit UV sphere, scaled to radii r, rotated into the frame (u, v, n), at centre c
function ellipsoid(c, r, u, v, n, seg = 14) {
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const th = (Math.PI * i) / seg;
    for (let j = 0; j < seg; j++) {
      const ph = (2 * Math.PI * j) / seg, a = Math.cos(th) * r[0], b = Math.sin(th) * Math.cos(ph) * r[1], d = Math.sin(th) * Math.sin(ph) * r[2];
      pos.push(c[0] + u[0] * a + v[0] * b + n[0] * d, c[1] + u[1] * a + v[1] * b + n[1] * d, c[2] + u[2] * a + v[2] * b + n[2] * d);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), cc = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg);
    idx.push(a, cc, b, b, cc, d);
  }
  return weld({ pos: new Float32Array(pos), idx: new Uint32Array(idx) }, 1e-7);
}
// keep the outward winding whatever the handedness of (u, v, n)
function orient(m, c) {
  let s = 0; const p = m.pos;
  for (let t = 0; t < m.idx.length; t += 3) {
    const A = m.idx[t] * 3, B = m.idx[t + 1] * 3, C = m.idx[t + 2] * 3;
    const n = v3.cross(v3.sub([p[B], p[B + 1], p[B + 2]], [p[A], p[A + 1], p[A + 2]]), v3.sub([p[C], p[C + 1], p[C + 2]], [p[A], p[A + 1], p[A + 2]]));
    s += v3.dot(n, v3.sub([p[A], p[A + 1], p[A + 2]], c));
  }
  if (s < 0) for (let t = 0; t < m.idx.length; t += 3) { const q = m.idx[t + 1]; m.idx[t + 1] = m.idx[t + 2]; m.idx[t + 2] = q; }
  return m;
}
const join = (ms) => { const pos = [], idx = []; for (const m of ms) { const b = pos.length / 3; pos.push(...m.pos); for (const i of m.idx) idx.push(i + b); } return { pos: new Float32Array(pos), idx: new Uint32Array(idx) }; };

// Where a hand sits on the mesh: wrist, axis, length, wrist radius
export function measureHand(mesh, wrist, toward) {
  const u = v3.norm(toward), P = mesh.pos;
  let n = v3.sub([0, 0, 1], v3.scale(u, u[2])); n = v3.len(n) < 1e-3 ? [0, 1, 0] : v3.norm(n);
  const v = v3.cross(n, u);
  // wrist radius: vertices in a thin slab at the wrist
  const slab = [];
  for (let i = 0; i < P.length; i += 3) { const d = v3.sub([P[i], P[i + 1], P[i + 2]], wrist), t = v3.dot(d, u); if (Math.abs(t) < 0.02) slab.push(v3.len(v3.sub(d, v3.scale(u, t)))); }
  slab.sort((a, b) => a - b);
  const r = slab.length ? Math.min(0.06, Math.max(0.012, slab[Math.floor(slab.length * 0.5)])) : 0.03;
  // hand length: farthest vertex beyond the wrist, near the axis
  let L = 0;
  for (let i = 0; i < P.length; i += 3) { const d = v3.sub([P[i], P[i + 1], P[i + 2]], wrist), t = v3.dot(d, u); if (t > 0 && v3.len(v3.sub(d, v3.scale(u, t))) < r * 3) L = Math.max(L, t); }
  L = Math.min(Math.max(L, r * 3), r * 7);
  return { wrist, u, v, n, r, L };
}

// A clean stylised hand: palm + fingers (+ thumb). side: "left" (+x) or "right". Returns { mesh, fingers }
export function makeHand(H, style = "four", side = "left", opts = {}) {
  const { wrist, u, v, n, r, L } = H, at = (a, b, c) => v3.add(wrist, v3.add(v3.scale(u, a), v3.add(v3.scale(v, b), v3.scale(n, c))));
  const parts = [], fingers = [];
  const palmLen = style === "mitten" ? 0.55 * L : 0.5 * L, pw = r * 1.3, pt = r * 0.7, minR = opts.minR ?? 0.008;
  parts.push(orient(ellipsoid(at(palmLen * 0.5, 0, 0), [palmLen * 0.62, pw, pt], u, v, n), at(palmLen * 0.5, 0, 0)));
  parts.push(orient(ellipsoid(at(0, 0, 0), [r * 0.9, r * 0.95, r * 0.8], u, v, n), wrist)); // wrist cuff, blends into the forearm
  // the thumb sits on the side toward the front of the body (n), so the hand reads correctly from the front
  const thumbSide = side === "left" ? -1 : 1;
  const k = style === "mitten" ? 1 : style === "four" ? 3 : 4;
  for (let f = 0; f < k; f++) {
    const off = k === 1 ? 0 : (f / (k - 1) - 0.5) * pw * 1.5, fr = k === 1 ? pw * 0.85 : Math.max(minR, (pw * 1.5) / (k - 1) * 0.5);
    const len = (k === 1 ? 0.55 : 0.5) * L * (k > 1 ? 1 - Math.abs(f / (k - 1) - 0.4) * 0.35 : 1), base = at(palmLen * 0.92, off, 0), tip = at(palmLen * 0.92 + len, off * 1.15, 0);
    const mid = v3.lerp(base, tip, 0.5);
    parts.push(orient(ellipsoid(mid, [len * 0.55, fr, Math.min(fr, pt * 0.9)], v3.norm(v3.sub(tip, base)), v, n), mid));
    fingers.push({ name: ["Index", "Middle", "Ring", "Little"][k === 1 ? 0 : f] || "Finger" + f, base, mid, tip, r: fr });
  }
  const tb = at(palmLen * 0.3, thumbSide * pw * 0.8, pt * 0.5), tt = at(palmLen * 0.85, thumbSide * pw * 1.35, pt * 1.3), tm = v3.lerp(tb, tt, 0.5);
  parts.push(orient(ellipsoid(tm, [v3.len(v3.sub(tt, tb)) * 0.6, Math.max(minR, r * 0.45), Math.max(minR, r * 0.4)], v3.norm(v3.sub(tt, tb)), v, n), tm));
  fingers.push({ name: "Thumb", base: tb, mid: tm, tip: tt, r: Math.max(minR, r * 0.45) });
  return { mesh: join(parts), fingers };
}

// Cut away the old hand beyond the wrist (keeps the forearm), close the hole
export function cutHand(mesh, H, keep = 0.08) {
  const P = mesh.pos, gone = new Uint8Array(P.length / 3);
  for (let i = 0; i < P.length; i += 3) {
    const d = v3.sub([P[i], P[i + 1], P[i + 2]], H.wrist), t = v3.dot(d, H.u);
    if (t > H.L * keep && v3.len(v3.sub(d, v3.scale(H.u, t))) < H.r * 3.2 + t * 0.6) gone[i / 3] = 1;
  }
  const idx = [];
  for (let t = 0; t < mesh.idx.length; t += 3) if (!gone[mesh.idx[t]] && !gone[mesh.idx[t + 1]] && !gone[mesh.idx[t + 2]]) idx.push(mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]);
  return fillHoles(compact({ pos: mesh.pos, idx: new Uint32Array(idx) }));
}

// Hands for a rigged figure: replaces every hand found in the rig. Returns { mesh, fingers: [{hand, side, ...}] }
export function fixHands(mesh, rig, style = "four", cells = 128) {
  let m = { pos: mesh.pos, idx: mesh.idx }; const add = [], fingers = [], anchors = [];
  let ext = 0; for (let i = 1; i < mesh.pos.length; i += 3) ext = Math.max(ext, mesh.pos[i]);
  const minR = (ext / cells) * 0.8; // thinner fingers than this vanish in the remesh
  for (const side of ["left", "right"]) {
    const h = rig.joints.findIndex((j) => j.role === side + "Hand"); if (h < 0) continue;
    const arm = rig.joints[h].part, end = rig.endPos && rig.endPos[arm], wrist = rig.joints[h].pos;
    const lower = rig.joints[rig.joints[h].parent].pos, toward = end && v3.len(v3.sub(end, wrist)) > 1e-3 ? v3.sub(end, wrist) : v3.sub(wrist, lower);
    const H = measureHand(m, wrist, toward);
    m = cutHand(m, H);
    const hand = makeHand(H, style, side, { minR }); add.push(hand.mesh);
    anchors.push({ center: v3.add(H.wrist, v3.scale(H.u, H.L * 0.6)), radius: H.L * 0.8 });
    for (const f of hand.fingers) fingers.push({ ...f, hand: h, side });
  }
  if (!add.length) throw new Error("No hands found: the rig needs arms with hands (draw two arms).");
  return { mesh: remesh(join([m, ...add]), cells), fingers, anchors };
}

// Finger bones: two per finger, children of the hand. Returns a new rig (the hand fix can be run again).
const VRM_FINGER = { Thumb: ["ThumbMetacarpal", "ThumbProximal"], Index: ["IndexProximal", "IndexIntermediate"], Middle: ["MiddleProximal", "MiddleIntermediate"], Ring: ["RingProximal", "RingIntermediate"], Little: ["LittleProximal", "LittleIntermediate"] };
export function addFingerBones(rig, fingers, frame) {
  const base = rig.baseCount ?? rig.joints.length, joints = rig.joints.slice(0, base).map((j) => ({ ...j }));
  const to2 = (p) => [p[0] / frame.s + frame.cx, frame.ground - p[1] / frame.s];
  const segs = [];
  for (const f of fingers) {
    const roles = VRM_FINGER[f.name] || [null, null];
    const a = joints.length; joints.push({ name: f.side + f.name + "1", parent: f.hand, p2: to2(f.base), pos: f.base, part: rig.joints[f.hand].part, role: roles[0] ? f.side + roles[0] : null, finger: true });
    const b = joints.length; joints.push({ name: f.side + f.name + "2", parent: a, p2: to2(f.mid), pos: f.mid, part: rig.joints[f.hand].part, role: roles[1] ? f.side + roles[1] : null, finger: true });
    segs.push({ a, b, base: f.base, mid: f.mid, tip: f.tip, r: f.r });
  }
  return { ...rig, joints, baseCount: base, fingerSegs: segs };
}

// After skinWeights(): vertices on a finger follow its bones
export function fingerWeights(mesh, rig, skin) {
  if (!rig.fingerSegs) return skin;
  const P = mesh.pos, J = skin.joints, W = skin.weights;
  const segDist = (p, a, b) => { const ab = v3.sub(b, a), t = Math.max(0, Math.min(1, v3.dot(v3.sub(p, a), ab) / (v3.dot(ab, ab) || 1))); return [v3.len(v3.sub(p, v3.add(a, v3.scale(ab, t)))), t]; };
  for (let v = 0; v < P.length / 3; v++) {
    const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; let best = null;
    for (const s of rig.fingerSegs) {
      const [d1] = segDist(p, s.base, s.mid), [d2, t2] = segDist(p, s.mid, s.tip), d = Math.min(d1, d2);
      if (d < s.r * 1.6 && (!best || d < best.d)) best = { d, j: d2 < d1 ? s.b : s.a, t2: d2 < d1 ? t2 : 0 };
    }
    if (!best) continue;
    J[v * 4] = best.j; W[v * 4] = 1; for (let k = 1; k < 4; k++) { J[v * 4 + k] = 0; W[v * 4 + k] = 0; }
  }
  return skin;
}

// Face fix: smooth the head (strongest on the face), and mirror it left/right. Returns { pos, idx }
export function fixFace(mesh, rig, opts = {}) {
  const h = rig.joints.findIndex((j) => j.role === "head"); if (h < 0) throw new Error("No head found in the rig.");
  const neck = rig.joints[h].pos, P = mesh.pos, n = P.length / 3, mask = new Float32Array(n);
  let top = neck[1]; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  const H = Math.max(0.05, top - neck[1]);
  for (let v = 0; v < n; v++) {
    const y = P[v * 3 + 1]; if (y < neck[1] - H * 0.1) continue;
    const inHead = Math.min(1, (y - (neck[1] - H * 0.1)) / (H * 0.25)), face = P[v * 3 + 2] > 0 ? 1 : 0.5;
    mask[v] = inHead * face;
  }
  let m = smooth({ pos: P, idx: mesh.idx }, opts.smooth ?? 6, mask);
  if (opts.mirror !== false) {
    const s = symmetrize(m, "both"), out = Float32Array.from(m.pos);
    for (let v = 0; v < n; v++) if (mask[v] > 0) for (let k = 0; k < 3; k++) out[v * 3 + k] += (s.pos[v * 3 + k] - out[v * 3 + k]) * Math.min(1, mask[v] * 1.5);
    m = { pos: out, idx: m.idx };
  }
  return m;
}
