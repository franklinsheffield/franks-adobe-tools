// Figure Lab auto rig: bones come from the drawn parts.
// Body -> hips, spine, chest. Head -> head. Long parts (arms, legs, tails) -> two segments + an end joint.
// Arms and legs are told apart by where they join the body, and left/right by side (the figure faces +Z,
// so its left is +X). Rest rotations are all identity, so every bone's axes are the world axes.
import { dilate, bbox, distanceField, makeMask } from "./mask.js";
import { smooth } from "./geom.js";

function stats(m) {
  let n = 0, sx = 0, sy = 0;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x]) { n++; sx += x; sy += y; }
  const cx = sx / n, cy = sy / n; let xx = 0, yy = 0, xy = 0;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x]) { const dx = x - cx, dy = y - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  const a = 0.5 * Math.atan2(2 * xy, xx - yy), ax = [Math.cos(a), Math.sin(a)];
  let lo = Infinity, hi = -Infinity, wlo = Infinity, whi = -Infinity;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x]) {
    const t = (x - cx) * ax[0] + (y - cy) * ax[1], s = -(x - cx) * ax[1] + (y - cy) * ax[0];
    if (t < lo) lo = t; if (t > hi) hi = t; if (s < wlo) wlo = s; if (s > whi) whi = s;
  }
  return { n, c: [cx, cy], ax, lo, hi, len: hi - lo, wid: whi - wlo };
}

const HUMAN = { arm: ["UpperArm", "LowerArm", "Hand"], leg: ["UpperLeg", "LowerLeg", "Foot"] };

// parts: [{mask, kind, name}], frame from inflate.frameFor, info: per-part {z0} from inflateCharacter
export function buildRig(parts, frame, info) {
  const S = parts.map((p) => stats(p.mask));
  let root = parts.findIndex((p) => p.kind === "body");
  if (root < 0) root = S.reduce((b, s, i) => (s.n > S[b].n ? i : b), 0);
  // touching parts: overlap after a small dilation
  const grown = parts.map((p) => dilate(p.mask, 4));
  const touch = parts.map(() => parts.map(() => 0)), meet = parts.map(() => parts.map(() => null));
  for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
    let n = 0, sx = 0, sy = 0; const A = grown[a].data, B = grown[b].data, w = parts[a].mask.w;
    for (let i = 0; i < A.length; i++) if (A[i] && B[i]) { n++; sx += i % w; sy += (i / w) | 0; }
    touch[a][b] = touch[b][a] = n; if (n) meet[a][b] = meet[b][a] = [sx / n, sy / n];
  }
  // spanning tree from the body, strongest contact first; parts touching nothing hang off the body
  const parent = parts.map(() => -2); parent[root] = -1; const order = [root];
  while (order.length < parts.length) {
    let best = null;
    for (const a of order) for (let b = 0; b < parts.length; b++) if (parent[b] === -2 && touch[a][b] && (!best || touch[a][b] > best[2])) best = [a, b, touch[a][b]];
    if (!best) {
      // a part drawn apart from the others (a gap between arm and body): hang it off the body at its closest point
      const b = parent.indexOf(-2), body = parts[root].mask, inv = makeMask(body.w, body.h);
      for (let i = 0; i < inv.data.length; i++) inv.data[i] = body.data[i] ? 0 : 1;
      const d = distanceField(inv, false), m = parts[b].mask; let bi = -1, bd = Infinity;
      for (let i = 0; i < m.data.length; i++) if (m.data[i] && d[i] < bd) { bd = d[i]; bi = i; }
      if (bi >= 0) meet[root][b] = meet[b][root] = [bi % m.w, (bi / m.w) | 0];
      best = [root, b, 0];
    }
    parent[best[1]] = best[0]; order.push(best[1]);
  }
  const joints = []; const z = (pi) => (info && info[pi] ? info[pi].z0 : 0);
  const add = (name, par, p2, pi, role) => { joints.push({ name, parent: par, p2, pos: frame.to3(p2[0], p2[1], z(pi)), part: pi, role: role || null }); return joints.length - 1; };
  const chains = parts.map(() => null);

  // body: vertical-ish chain hips -> spine -> chest along the body's long axis, bottom to top
  const B = S[root]; let bax = B.ax; if (bax[1] < 0) bax = [-bax[0], -bax[1]]; // points down the page
  const bAt = (f) => [B.c[0] + bax[0] * (B.hi - (B.hi - B.lo) * f), B.c[1] + bax[1] * (B.hi - (B.hi - B.lo) * f)]; // f=0 bottom, 1 top
  const hips = add("hips", -1, bAt(0.3), root, "hips"), spine = add("spine", hips, bAt(0.5), root, "spine"), chest = add("chest", spine, bAt(0.72), root, "chest");
  chains[root] = [hips, spine, chest]; chains[root].end = bAt(1);
  const bodyTop = bAt(1)[1], bodyBot = bAt(0)[1];

  // classify children of the body
  const kids = order.filter((i) => i !== root);
  const roleOf = (pi) => {
    const k = parts[pi].kind;
    if (parent[pi] !== root) return k === "head" ? "head" : "other";
    const at = meet[root][pi] || S[pi].c, rel = (at[1] - bodyTop) / Math.max(1, bodyBot - bodyTop);
    if (k === "head" || k === "arm" || k === "leg") return k;
    if (S[pi].c[1] < bodyTop && Math.abs(S[pi].c[0] - B.c[0]) < B.wid * 0.6) return "head";
    if (S[pi].len < S[pi].wid * 1.6) return "other";
    return rel > 0.62 ? "leg" : "arm";
  };
  const roles = parts.map((p, i) => (i === root ? "body" : roleOf(i)));
  // one head only (the biggest), and humanoid sides
  let headPart = -1; roles.forEach((r, i) => { if (r === "head" && (headPart < 0 || S[i].n > S[headPart].n)) headPart = i; });
  roles.forEach((r, i) => { if (r === "head" && i !== headPart) roles[i] = "other"; });
  const side = (pi) => ((S[pi].c[0] - B.c[0]) >= 0 ? "left" : "right"); // +x on the page = +X = the figure's left

  for (const pi of kids) {
    const s = S[pi], par = parent[pi], at = meet[par][pi] || s.c;
    // chain direction: from the end nearer the joint to the far end
    const e1 = [s.c[0] + s.ax[0] * s.lo, s.c[1] + s.ax[1] * s.lo], e2 = [s.c[0] + s.ax[0] * s.hi, s.c[1] + s.ax[1] * s.hi];
    // arms start at the end nearer the chest, legs nearer the hips, anything else nearer where it touches
    const ref = par === root && roles[pi] === "arm" ? joints[chest].p2 : par === root && roles[pi] === "leg" ? joints[hips].p2 : at;
    const near = Math.hypot(e1[0] - ref[0], e1[1] - ref[1]) < Math.hypot(e2[0] - ref[0], e2[1] - ref[1]);
    let start = near ? e1 : e2, end = near ? e2 : e1;
    // start a little inside the part, toward where it meets its parent
    start = [start[0] * 0.55 + at[0] * 0.45 + (end[0] - start[0]) * 0.08, start[1] * 0.55 + at[1] * 0.45 + (end[1] - start[1]) * 0.08];
    if (s.len < s.wid * 1.6 || roles[pi] === "head") {
      // round parts (heads, hands, hats): from the contact point through the centre
      const dx = s.c[0] - at[0], dy = s.c[1] - at[1], l = Math.hypot(dx, dy) || 1, r = Math.max(s.len, s.wid) / 2;
      start = [at[0] + (dx / l) * 2, at[1] + (dy / l) * 2]; end = [s.c[0] + (dx / l) * r, s.c[1] + (dy / l) * r];
    }
    const lerp = (f) => [start[0] + (end[0] - start[0]) * f, start[1] + (end[1] - start[1]) * f];
    // parent joint: the body joint nearest to where this part meets it, or the parent part's chain joint
    const pj = chains[par] ? chains[par].reduce((best, j) => (Math.hypot(joints[j].p2[0] - at[0], joints[j].p2[1] - at[1]) < Math.hypot(joints[best].p2[0] - at[0], joints[best].p2[1] - at[1]) ? j : best), chains[par][0]) : hips;
    const role = roles[pi], nm = parts[pi].name || role + pi;
    let chain;
    if (role === "head") {
      chain = [add("head", par === root ? chest : pj, start, pi, "head")];
      if (par === root) joints[chain[0]].parent = chest;
    } else if (role === "arm" || role === "leg") {
      const sd = side(pi), H = HUMAN[role];
      const j0 = add(sd + H[0], par === root ? (role === "leg" ? hips : chest) : pj, start, pi, sd + H[0]);
      const j1 = add(sd + H[1], j0, lerp(0.5), pi, sd + H[1]);
      const j2 = add(sd + H[2], j1, lerp(0.86), pi, sd + H[2]);
      chain = [j0, j1, j2];
    } else if (s.len > s.wid * 1.6) {
      const j0 = add(nm + "_1", pj, start, pi), j1 = add(nm + "_2", j0, lerp(0.5), pi); chain = [j0, j1];
    } else chain = [add(nm, pj, start, pi)];
    chain.end = end; chains[pi] = chain;
  }
  // only one of each humanoid role: duplicates (3 arms...) lose the role but keep their bones
  const seen = new Set();
  for (const j of joints) { if (!j.role) continue; if (seen.has(j.role)) { j.role = null; j.name += "_" + joints.indexOf(j); } else seen.add(j.role); }
  // unique names
  const names = new Set(); for (const j of joints) { let n = j.name, k = 2; while (names.has(n)) n = j.name + "_" + k++; j.name = n; names.add(n); }
  const endPos = parts.map((p, i) => (chains[i] && chains[i].end ? frame.to3(chains[i].end[0], chains[i].end[1], z(i)) : null));
  return { joints, chains, endPos, parent, roles, root, sides: parts.map((p, i) => (roles[i] === "arm" || roles[i] === "leg" ? side(i) : null)) };
}

export const HUMANOID_REQUIRED = ["hips", "spine", "head", "leftUpperArm", "leftLowerArm", "leftHand", "rightUpperArm", "rightLowerArm", "rightHand", "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot"];
export function humanoidMissing(rig) { const have = new Set(rig.joints.map((j) => j.role)); return HUMANOID_REQUIRED.filter((r) => !have.has(r)); }

// Skin weights: each vertex follows the bones of its own part; it blends between neighbouring
// bones along the chain so elbows and knees bend smoothly. Up to 2 influences per vertex.
export function skinWeights(mesh, rig) {
  const n = mesh.pos.length / 3, J = new Uint16Array(n * 4), W = new Float32Array(n * 4), F = mesh.frame;
  for (let v = 0; v < n; v++) {
    const pi = mesh.part[v], chain = rig.chains[pi];
    const x = mesh.pos[v * 3] / F.s + F.cx, y = F.ground - mesh.pos[v * 3 + 1] / F.s;
    if (!chain || chain.length === 1) { J[v * 4] = chain ? chain[0] : 0; W[v * 4] = 1; continue; }
    const pts = chain.map((j) => rig.joints[j].p2).concat([chain.end]);
    // nearest segment and how far along it
    let best = 0, bt = 0, bd = Infinity;
    for (let k = 0; k < chain.length; k++) {
      const a = pts[k], b = pts[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; const tc = Math.max(0, Math.min(1, t));
      const d = Math.hypot(x - a[0] - dx * tc, y - a[1] - dy * tc);
      if (d < bd - 1e-6) { bd = d; best = k; bt = t; }
    }
    // blend across the joint at the start of the segment (and the end, toward the next one)
    const segLen = Math.hypot(pts[best + 1][0] - pts[best][0], pts[best + 1][1] - pts[best][1]) || 1, bw = Math.min(0.35, 18 / segLen);
    let a = chain[best], b = chain[best], wa = 1;
    if (best > 0 && bt < bw) { b = chain[best - 1]; wa = 0.5 + 0.5 * smooth(bt / bw); }
    else if (best < chain.length - 1 && bt > 1 - bw) { b = chain[best + 1]; wa = 0.5 + 0.5 * smooth((1 - bt) / bw); }
    J[v * 4] = a; W[v * 4] = wa; if (b !== a) { J[v * 4 + 1] = b; W[v * 4 + 1] = 1 - wa; }
  }
  return { joints: J, weights: W };
}

export { bbox };

// Name parts found in a drawing: the biggest is the body, a round part above it is the head, long parts
// hanging from its lower third are legs, other long parts are arms.
export function guessKinds(masks) {
  if (!masks.length) return [];
  const S = masks.map(stats), body = S.reduce((b, s, i) => (s.n > S[b].n ? i : b), 0), B = S[body];
  let bax = B.ax; if (bax[1] < 0) bax = [-bax[0], -bax[1]];
  const top = B.c[1] + bax[1] * B.lo, bot = B.c[1] + bax[1] * B.hi;
  let head = -1;
  S.forEach((s, i) => { if (i !== body && s.c[1] < top + (bot - top) * 0.15 && Math.abs(s.c[0] - B.c[0]) < B.wid * 0.7 && (head < 0 || s.n > S[head].n)) head = i; });
  return S.map((s, i) => {
    if (i === body) return "body"; if (i === head) return "head";
    if (s.len < s.wid * 1.6) return "other";
    const upper = s.c[1] - (s.len / 2) * Math.abs(s.ax[1]); // top end of the part
    return upper > top + (bot - top) * 0.62 ? "leg" : "arm";
  });
}
