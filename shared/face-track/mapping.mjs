// Face values -> one small "pose" object. No camera, DOM or MediaPipe code here, so it runs (and is tested) in Node.
//
// Pose: screen directions, as the viewer sees the character.
//   yaw (+ = facing screen right), pitch (+ = up), roll (+ = clockwise), all in degrees
//   x, y (head position in the picture, -1..1, + = right / up), near (1 = the neutral distance)
//   blinkL, blinkR (the eye on the screen's left / right, 0 open .. 1 shut), gazeX, gazeY (-1..1), brow (-1..1)
//   jaw (0..1), wide, round, smile (0..1; smile can go to -1)
export const NEUTRAL = Object.freeze({ yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, near: 1, blinkL: 0, blinkR: 0, gazeX: 0, gazeY: 0, brow: 0, jaw: 0, wide: 0, round: 0, smile: 0 });
export const KEYS = Object.keys(NEUTRAL);
const DEG = 180 / Math.PI;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ramp = (v, a, b) => clamp((v - a) / (b - a));

/** Head angles from MediaPipe's 4 x 4 face matrix (column-major; x = picture right, y = up, z = towards the camera). */
export function anglesOf(m) {
  return { yaw: Math.atan2(m[8], m[10]) * DEG, pitch: Math.atan2(m[9], Math.hypot(m[8], m[10])) * DEG, roll: Math.atan2(m[4], m[5]) * DEG };
}

/** Lip gap and mouth width as a share of face height, measured in 3D so a turned head still reads. MediaPipe's own "jawOpen"
 *  stays under 0.1 in ordinary speech and drops to 0 on a three-quarter view, so talking is read from the lips instead. */
export function lipsOf(marks, aspect = 1) {
  if (!marks || marks.length < 468) return { lip: 0, lipW: 0 };
  const d = (a, b) => Math.hypot((marks[a].x - marks[b].x) * aspect, marks[a].y - marks[b].y, (marks[a].z - marks[b].z) * aspect);
  const face = d(10, 152) || 1; return { lip: (d(13, 14) + d(82, 87) + d(312, 317)) / 3 / face, lipW: d(78, 308) / face };
}

/** Unfiltered values straight from one FaceLandmarker result, or null when there is no face. Not mirrored. aspect = picture width / height. */
export function rawOf(result, aspect = 1) {
  const cats = result?.faceBlendshapes?.[0]?.categories, mat = result?.facialTransformationMatrixes?.[0]?.data;
  if (!cats || !mat) return null;
  const s = {}; for (const c of cats) s[c.categoryName] = c.score;
  const g = (k) => s[k] || 0;
  return {
    ...anglesOf(mat), tx: mat[12], ty: mat[13], tz: mat[14], ...lipsOf(result.faceLandmarks?.[0], aspect),
    blinkOwnL: g("eyeBlinkLeft"), blinkOwnR: g("eyeBlinkRight"),
    gazeX: (g("eyeLookOutLeft") + g("eyeLookInRight") - g("eyeLookInLeft") - g("eyeLookOutRight")) / 2,
    gazeY: (g("eyeLookUpLeft") + g("eyeLookUpRight") - g("eyeLookDownLeft") - g("eyeLookDownRight")) / 2,
    brow: g("browInnerUp") * 0.6 + (g("browOuterUpLeft") + g("browOuterUpRight")) * 0.4 - (g("browDownLeft") + g("browDownRight")) * 0.5,
    jaw: g("jawOpen") * (1 - 0.6 * g("mouthClose")),
    wide: (g("mouthStretchLeft") + g("mouthStretchRight")) / 2 + (g("mouthSmileLeft") + g("mouthSmileRight")) * 0.2,
    round: Math.max(g("mouthPucker"), g("mouthFunnel") * 1.3),
    smile: (g("mouthSmileLeft") + g("mouthSmileRight") - g("mouthFrownLeft") - g("mouthFrownRight")) / 2,
  };
}

const SHUT = 0.016, TALK = 0.1; // lip gap: closed lips, and an ordinary speaker's open vowel
/** Raw values -> pose, relative to the performer's own resting face. gain: { head, mouth, blink } (1 = normal). talk = this speaker's widest lip gap, open = what their open eyes read now. */
export function toPose(raw, rest = null, { mirror = true, gain = {}, talk = TALK, open = null } = {}) {
  const r = rest || {}, d = (k) => raw[k] - (r[k] || 0), f = mirror ? -1 : 1;
  const head = gain.head ?? 1, mouth = gain.mouth ?? 1, blink = gain.blink ?? 1;
  // a resting eye rarely reads 0, and a shut eye rarely reads 1
  const lid = (k) => { const b = clamp((open || r)[k] || 0, 0, 0.36); return ramp(raw[k] * blink, b + 0.12, b + 0.34); };
  const ownL = lid("blinkOwnL"), ownR = lid("blinkOwnR");
  return {
    yaw: clamp(d("yaw") * f * head, -60, 60), pitch: clamp(d("pitch") * head, -45, 45), roll: clamp(d("roll") * f * head, -45, 45),
    x: clamp((d("tx") / 14) * f * head, -1, 1), y: clamp((d("ty") / 14) * head, -1, 1), near: clamp(r.tz ? r.tz / raw.tz : 1, 0.6, 1.6),
    blinkL: mirror ? ownL : ownR, blinkR: mirror ? ownR : ownL, // the performer's left eye is on the picture's right
    gazeX: clamp(d("gazeX") * f * 1.6, -1, 1), gazeY: clamp(d("gazeY") * 1.6, -1, 1), brow: clamp(d("brow") * 1.6, -1, 1),
    jaw: Math.max(ramp(raw.lip * mouth, SHUT, talk), clamp((d("jaw") - 0.12) * 2 * mouth)),
    wide: clamp(((d("lipW") - 0.01) / 0.06) * mouth), round: clamp(Math.max((-d("lipW") - 0.015) / 0.05, (d("round") - 0.12) * 1.5) * mouth), smile: clamp((raw.smile - clamp(r.smile || 0, -0.2, 0.2)) * 1.5, -1, 1),
  };
}

/** Average of several raw frames: the performer's resting face. */
export function averageRaw(list) {
  const out = {}; if (!list.length) return null;
  for (const k of Object.keys(list[0])) out[k] = list.reduce((a, r) => a + r[k], 0) / list.length;
  return out;
}

/** One Euro filter (Casiez, Roussel, Vogel 2012): steady when still, quick when moving. */
export class OneEuro {
  constructor(minCut = 1.5, beta = 0.05, dCut = 1) { Object.assign(this, { minCut, beta, dCut, x: null, dx: 0 }); }
  next(v, dt) {
    if (this.x === null || !(dt > 0)) { this.x = v; return v; }
    const a = (c) => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    this.dx += a(this.dCut) * ((v - this.x) / dt - this.dx);
    this.x += a(this.minCut + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}
// head and gaze get the most smoothing; blinks and mouth must stay quick or speech looks late
const TUNE = { yaw: [1.2, 0.04], pitch: [1.2, 0.04], roll: [1.2, 0.04], x: [1, 0.8], y: [1, 0.8], near: [0.8, 0.5], blinkL: [9, 1], blinkR: [9, 1], gazeX: [2, 1], gazeY: [2, 1], brow: [2, 1], jaw: [7, 1.5], wide: [4, 1], round: [4, 1], smile: [2, 1] };
export class PoseFilter {
  constructor() { this.f = Object.fromEntries(KEYS.map((k) => [k, new OneEuro(...TUNE[k])])); }
  next(pose, dt) { const o = {}; for (const k of KEYS) o[k] = this.f[k].next(pose[k], dt); return o; }
}

/** Collects the resting face, then turns every raw frame into a smoothed pose. */
export class PoseTracker {
  constructor(opts = {}) { this.opts = opts; this.restMs = opts.restMs ?? 700; this.reset(); }
  reset() { this.rest = null; this.pool = []; this.since = null; this.filter = new PoseFilter(); this.last = null; this.talk = TALK; this.open = null; }
  /** Learn the resting face again from the next frames ("Set neutral"). */
  recentre() { this.rest = null; this.pool = []; this.since = null; }
  next(raw, t) {
    if (!raw) { this.last = null; return null; }
    if (!this.rest) { this.since ??= t; this.pool.push(raw); if (this.pool.length >= 5 && t - this.since >= this.restMs) this.rest = averageRaw(this.pool); }
    const dt = this.last === null ? 0 : (t - this.last) / 1000; this.last = t;
    // learn how wide this person opens up, so a mumbler and a shouter both use the whole mouth
    this.talk += (Math.max(raw.lip, 0.075) - this.talk) * (1 - Math.exp(-dt / (raw.lip > this.talk ? 0.4 : 20))); this.talk = clamp(this.talk, 0.075, 0.26);
    // an open eye reads differently as the head turns or looks down: follow slow changes, ignore quick ones (blinks)
    this.open ??= { blinkOwnL: raw.blinkOwnL, blinkOwnR: raw.blinkOwnR };
    for (const k of ["blinkOwnL", "blinkOwnR"]) { const up = raw[k] - this.open[k]; this.open[k] += up * (1 - Math.exp(-dt / (up < 0.12 ? 0.4 : up < 0.25 ? 1.2 : 8))); }
    return this.filter.next(toPose(raw, this.rest || averageRaw(this.pool), { ...this.opts, talk: this.talk, open: this.open }), dt);
  }
}
