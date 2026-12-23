// The motion library's front door: list the moves, get a canonical pose at a time, and join moves into one track.
import { blendPoses, mirrorPose } from "./canon.js";
import { OUR_MOVES } from "./moves.js";

const byId = new Map(OUR_MOVES.map((m) => [m.id, m]));
export const GROUPS = ["Walk", "Run", "Stand", "Gesture", "Action", "Dance"];
export const allMoves = () => [...byId.values()];
// "wave:mirrored" is the wave with left and right swapped
const MIRROR = ":mirrored";
export const getMove = (id) => { const m = byId.get(id.endsWith(MIRROR) ? id.slice(0, -MIRROR.length) : id); if (!m) throw new Error("No move called " + id); return m; };
// more moves (free recorded clips, see capture.js) join the same list
export function addMoves(list) { for (const m of list) { if (byId.has(m.id)) throw new Error("There are two moves called " + m.id); byId.set(m.id, m); } }

// a list of recorded poses as a move: smooth between the kept frames
export function framesMove(info, frames) {
  let F = typeof frames === "function" ? null : frames;
  return { speed: 0, ...info, fn: (t) => { F = F || frames(); const x = Math.max(0, Math.min(1, t / info.length)) * (F.length - 1), i = Math.min(F.length - 2, Math.floor(x)); return blendPoses(F[i], F[i + 1], x - i); } };
}

export function moveTime(m, t) { return m.loop ? ((t % m.length) + m.length) % m.length : Math.max(0, Math.min(m.length, t)); }
export function poseOf(id, t, find = getMove) { const m = find(id), p = m.fn(moveTime(m, t)); return id.endsWith(MIRROR) ? mirrorPose(p) : p; }

// strips: [{ clip, start, length, from = 0, speed = 1, blend = 0 }] in seconds, played in order of start.
// Where a strip starts it fades in over `blend` seconds from whatever was playing. Between strips the last one holds.
// Returns { pose, travel } where travel is metres walked forward on the reference body.
// find: where to look moves up (a character adds the clips saved in its own file).
export function poseStrips(strips, t, find = getMove) {
  const S = strips.filter((s) => s.length > 0).slice().sort((a, b) => a.start - b.start); if (!S.length) return null;
  let pose = null, travel = 0;
  S.forEach((s, i) => {
    if (i && t < s.start) return;
    const rate = s.speed === undefined ? 1 : s.speed, from = s.from || 0, local = Math.max(0, Math.min(s.length, t - s.start)), m = find(s.clip);
    const p = poseOf(s.clip, from + local * rate, find), fade = i ? Math.min(s.blend || 0, s.length) : 0;
    const f = fade > 0 ? Math.max(0, Math.min(1, (t - s.start) / fade)) : 1;
    pose = pose ? blendPoses(pose, p, f * f * (3 - 2 * f)) : p;
    // while one strip plays past the start of the next, only the newest one moves the character
    const until = S[i + 1] ? Math.min(local, Math.max(0, S[i + 1].start - s.start)) : local; travel += m.speed * rate * (m.loop || rate <= 0 ? until : Math.min(until, Math.max(0, m.length - from) / rate)); // a move that ends stops walking too
  });
  return { pose, travel };
}
