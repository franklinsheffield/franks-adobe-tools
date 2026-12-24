// What the Animator works out for a drawn puppet -> the pose of a soft one. No pictures, no 3D: just numbers.
/** The Animator needs to know a rig: every soft puppet has the same one. */
export const RIG = { format: "puppet-soft/1", limits: { yaw: 38, pitch: 20, roll: 24 }, eyes: [{ side: "L" }, { side: "R" }], springs: [] };
const drift = (t, a, b) => 0.6 * Math.sin(t * a + b) + 0.4 * Math.sin(t * a * 2.3 + b * 1.7);

export function toPose(F) {
  const { body: B, eyes: [l, r], mouth: M } = F, t = F.t, v = F.voice, arm = (k) => ({ up: 6 + drift(t, 0.7, k) * 7 + v * 26 * (0.7 + 0.5 * drift(t, 1.3, k + 2)), out: drift(t, 0.5, k + 4) * 5, bend: 5 + v * 16, wave: drift(t, 1.5, k + 6) * 12 * v });
  return { jaw: M.open, yaw: B.yaw, pitch: B.pitch, roll: B.roll, lean: B.lean * 0.35, shift: B.x * 0.5, lift: (B.breath || 0) * 0.012 + v * 0.05 - (B.y || 0) * 0.3,
    blinkL: l.shut, blinkR: r.shut, squint: Math.max(l.low, r.low) * 0.5, wide: Math.max(l.wide, r.wide), gazeX: (l.x + r.x) / 2, gazeY: (l.y + r.y) / 2, brow: F.brow, armL: arm(1), armR: arm(5) };
}
