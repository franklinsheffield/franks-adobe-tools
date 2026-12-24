// Pose -> everything the drawing needs this instant: smoothing between network frames, idle life, springs, eyelids, mouth.
// Time comes in as an argument and random numbers are seeded, so a take always plays back the same way.
import { NEUTRAL, KEYS, clamp } from "./face/mapping.mjs";

export const EXPRESSIONS = {
  happy: { label: "Happy", smile: 0.9, lidBottom: 1.5, brow: 0.35 },
  wow: { label: "Wow", wideEye: 1, brow: 1, jaw: 0.45, round: 0.7 },
  sly: { label: "Sly", lidTop: 0.42, lidBottom: 0.8, smile: 0.6, brow: -0.5 },
  sleepy: { label: "Sleepy", lidTop: 0.6, brow: -0.2, smile: -0.2, pitch: -7 },
};
const EXTRA = { lidTop: 0, lidBottom: 0, wideEye: 0 };
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

export class Animator {
  constructor(rig, { seed = 7 } = {}) {
    this.rig = rig; this.rand = rng(seed); this.cur = { ...NEUTRAL }; this.ex = { ...EXTRA, brow: 0, smile: 0, jaw: 0, round: 0, pitch: 0 };
    this.t = 0; this.nextBlink = 2; this.blinkAt = -1; this.liveness = 0; this.lean = 0; this.voice = 0;
    this.springs = Object.fromEntries((rig.springs || []).map((s) => [s.id, { a: 0, v: 0 }])); this.prev = null;
  }
  /** target: the latest pose or null (nobody there). mode "voice": the pose only carries the mouth. Returns the frame state. */
  step(dt, target, { expression = null, mode = "face" } = {}) {
    dt = clamp(dt, 0, 0.1); this.t += dt; const t = this.t, k = (s) => 1 - Math.exp(-dt / s);
    const face = target && mode === "face";
    this.liveness += ((face ? 1 : 0) - this.liveness) * k(0.35);
    const idle = 1 - this.liveness, goal = { ...NEUTRAL, ...(target || {}) };
    // idle life: slow drifting looks when no camera drives the head; speech makes it nod along
    const sway = { yaw: 7 * Math.sin(t * 0.43) + 3 * Math.sin(t * 1.07 + 1), pitch: 2.5 * Math.sin(t * 0.61 + 2) + 5 * this.voice, roll: 2.2 * Math.sin(t * 0.37 + 0.5), gazeX: 0.35 * Math.sin(t * 0.43 + 0.4), gazeY: 0.12 * Math.sin(t * 0.7) };
    if (!face) for (const key of Object.keys(sway)) goal[key] = sway[key];
    const quick = { blinkL: 0.012, blinkR: 0.012, jaw: 0.018, wide: 0.03, round: 0.03 };
    for (const key of KEYS) this.cur[key] += (goal[key] - this.cur[key]) * k(quick[key] ?? (face ? 0.035 : 0.25));
    const c = this.cur, E = EXPRESSIONS[expression] || {};
    for (const key of Object.keys(this.ex)) this.ex[key] += ((E[key] || 0) - this.ex[key]) * k(0.09);
    this.voice += (c.jaw - this.voice) * k(c.jaw > this.voice ? 0.05 : 0.25);

    // its own blinks, only while no camera sees the performer's eyes
    if (this.blinkAt < 0 && t > this.nextBlink) { this.blinkAt = t; }
    let own = 0;
    if (this.blinkAt >= 0) { const b = t - this.blinkAt; own = b < 0.07 ? b / 0.07 : b < 0.11 ? 1 : Math.max(0, 1 - (b - 0.11) / 0.12); if (b > 0.23) { this.blinkAt = -1; this.nextBlink = t + 1.6 + this.rand() * 3.8; } }
    own *= idle;

    const body = { yaw: c.yaw, pitch: c.pitch + this.ex.pitch, roll: c.roll, x: c.x, y: c.y, near: c.near };
    const R = this.rig.limits; body.yaw = soft(body.yaw, R.yaw); body.pitch = soft(body.pitch, R.pitch); body.roll = soft(body.roll, R.roll);
    this.lean += ((body.yaw / R.yaw) * 5 + (body.roll / R.roll) * 7 + body.x * 5 - this.lean) * k(0.28);
    body.lean = this.lean; body.breath = 1.6 * Math.sin(t * 1.5);

    // springs: pushed by the head's acceleration, pulled back to rest
    const head = body.yaw * 0.9 - body.roll * 1.6 + body.x * 20 + body.lean, vel = this.prev === null || !dt ? 0 : (head - this.prev) / dt; this.prev = head;
    for (const s of this.rig.springs || []) {
      const q = this.springs[s.id], steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
      const pull = clamp(vel * s.drag, -1.2, 1.2) * (s.dir[1] > 0 ? 1 : -1);
      const hang = s.gravity ? -body.roll * (Math.PI / 180) * s.gravity : 0;
      for (let i = 0; i < steps; i++) { q.v += (s.stiff * (hang + pull - q.a) - s.damp * q.v) * h; q.a += q.v * h; }
      q.a = clamp(q.a, -s.max, s.max);
    }

    // one-eyed characters use the eye nearer the camera, because the far eye reads badly on a turned head
    const wR = clamp(0.5 - body.yaw / 40), lids = this.rig.eyes.map((e) => (e.side === "L" ? c.blinkL : e.side === "R" ? c.blinkR : c.blinkL * (1 - wR) + c.blinkR * wR));
    const jaw = clamp(Math.max(c.jaw, this.ex.jaw)), smile = clamp(c.smile + this.ex.smile, -1, 1);
    return {
      t, body, springs: Object.fromEntries(Object.entries(this.springs).map(([id, q]) => [id, q.a])),
      eyes: lids.map((b) => { const shut = Math.max(b, own); return { shut: Math.max(shut, this.ex.lidTop * (1 - shut) + shut), low: Math.max(this.ex.lidBottom, clamp(smile - 0.45)), wide: this.ex.wideEye * (1 - shut), x: clamp(c.gazeX, -1, 1), y: clamp(c.gazeY, -1, 1) }; }),
      brow: clamp(c.brow + this.ex.brow, -1, 1), mouth: { open: jaw, width: 1 + 0.22 * c.wide + 0.12 * Math.max(0, smile) - 0.42 * Math.max(c.round, this.ex.round), smile }, voice: this.voice,
    };
  }
}
/** Full travel near the middle, easing towards the limit instead of stopping dead. */
export const soft = (v, lim) => lim * Math.tanh(v / lim);

const squash = (cy, e, y) => cy + (y - cy) * (1 - 0.92 * Math.max(e.shut, e.low * 0.25)) * (1 + 0.12 * e.wide);

/** A moving part's own shift, in drawing units, before the head warp. Returns [x, y] for a rest point. */
export function local(L, rig, F, x, y) {
  const m = L.moves; if (m) {
    if (m.part === "iris") { const e = F.eyes[m.eye || 0]; x += e.x * m.x; y -= e.y * m.y; if (m.cy !== undefined) y = squash(m.cy, e, y); }
    else if (m.part === "eye") { const e = F.eyes[m.eye || 0]; y = squash(m.cy, e, y); x += e.x * (m.x || 0); y -= e.y * (m.y || 0); } // a whole eye in one piece: it blinks by squashing flat
    else if (m.part === "lidTop") { const e = F.eyes[m.eye || 0]; y += e.shut * m.y - e.wide * 3; }
    else if (m.part === "lidBottom") { const e = F.eyes[m.eye || 0]; y -= Math.max(e.low, e.shut) * m.y; }
    else if (m.part === "brow") { y -= F.brow * m.y - F.eyes[m.eye || 0].shut * m.y * 0.5; }
    else if (m.part === "mouth" || m.part === "mouthLine") {
      const M = rig.mouth, u = (x - M.x) / (M.w / 2), W = F.mouth.width;
      x = M.x + (x - M.x) * W;
      if (m.part === "mouth") y = M.y + (y - M.y) * (0.1 + 0.9 * F.mouth.open); // hangs from the top lip, like a jaw
      y -= F.mouth.smile * M.smile * (u * u - 0.35);
    } else if (m.part === "float") { x += m.x * Math.sin(F.t * m.rate + (m.phase || 0)); y += m.y * Math.cos(F.t * m.rate * 0.8 + (m.phase || 0)); }
    else if (m.part === "spin") { const a = F.t * m.rate, dx = x - m.cx, dy = (y - m.cy); x = m.cx + dx * Math.cos(a) - dy * Math.sin(a); y = m.cy + dx * Math.sin(a) + dy * Math.cos(a); }
    else if (m.part === "pulse") { const k = 1 + m.grow * F.voice; x = m.cx + (x - m.cx) * k; y = m.cy + (y - m.cy) * k; }
  }
  return [x, y];
}
/** A layer's opacity this frame. */
export function alphaOf(L, F) {
  const p = L.moves?.part, o = F.mouth.open; let a = L.opacity ?? 1;
  if (p === "mouth") a *= L.moves.keep ? 1 : clamp((o - 0.05) / 0.07); else if (p === "mouthLine") a *= 1 - clamp((o - 0.09) / 0.07);
  else if (p === "eyeShut") a *= clamp((F.eyes[L.moves.eye || 0].shut - 0.6) / 0.15); // a drawn closed eye takes over from the open one
  else if (L.moves?.swap) a *= 1 - clamp((F.eyes[L.moves.eye || 0].shut - 0.7) / 0.15);
  if (L.glow) a *= L.glow[0] + (L.glow[1] - L.glow[0]) * F.voice;
  return a;
}
