// The director of a clip: hears where the phrases are, gives the puppet gestures, cuts the camera and times the captions.
// Numbers only, and the same recording always gives the same film.
const hash = (i) => { let n = Math.imul(i + 17, 374761393); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const ease = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a || 1))); return k * k * (3 - 2 * k); };

/** [[start, end], ...] in seconds: talking, split at pauses of 0.28 s or more. */
export function phrases(x, rate) {
  const hop = Math.round(rate / 100), n = Math.ceil(x.length / hop), loud = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = i * hop; j < Math.min(x.length, (i + 1) * hop); j += 2) { s += x[j] * x[j]; k++; } loud[i] = Math.sqrt(s / Math.max(1, k)); }
  const sorted = [...loud].sort((a, b) => a - b), top = sorted[Math.floor(n * 0.95)] || 0, floor = sorted[Math.floor(n * 0.1)] || 0, gate = Math.max(0.0015, floor + (top - floor) * 0.09), out = []; let on = -1, quiet = 0;
  for (let i = 0; i <= n; i++) { if (i < n && loud[i] > gate) { if (on < 0) on = i; quiet = 0; } else if (on >= 0 && (++quiet > 28 || i === n)) { const end = i - quiet + 1; if (end - on > 8) out.push([on / 100, end / 100]); on = -1; quiet = 0; } }
  return out;
}

const both = (a) => ({ armL: a, armR: a });
const GESTURES = [
  () => ({ ...both({ up: 34, out: 20, bend: 10 }), brow: 0.7, roll: -6 }), // open hands
  () => ({ armR: { up: 40, in: 12, bend: 32 }, brow: 0.5, roll: 5 }), // hand to the chest
  () => ({ yaw: -20, gazeX: -0.45, brow: 0.3 }), () => ({ yaw: 20, gazeX: 0.45, brow: 0.3 }), // to one side, to the other
  () => ({ armL: { up: 44, in: 6, bend: 14, nod: 18 }, pitch: 4, brow: 0.6 }), // making a point
  () => ({ lean: 4, roll: 9, brow: 0.8 }), () => ({ ...both({ up: 24, in: 30, bend: 22 }), pitch: -5 }), // tilts in, hands together
];
/** Phrases -> cues for Acting: comes up from under the desk, says hello, then a new gesture for every thought. */
export function direct(ph, seed = 1, { popUp = true } = {}) {
  const cues = [], end = ph.length ? ph[ph.length - 1][1] : 0; if (popUp && ph.length) cues.push({ from: -1, to: Math.max(0.05, Math.min(0.12, ph[0][0] - 0.25)), ease: 0.18, lift: -5.2, pitch: 12, blink: 0 });
  if (ph.length) cues.push({ from: ph[0][0], to: Math.min(ph[0][1] + 0.3, ph[0][0] + 1.5), armR: { up: 64, bend: 16, in: -18, wave: (t) => Math.sin(t * 15) * 24 }, roll: 6, brow: 0.8, gazeX: 0, gazeY: 0 });
  let was = -1; ph.forEach(([a, b], i) => { const from = i ? a : a + 1.7, parts = Math.max(1, Math.round((b - from) / 1.8)); if (b - from < 0.35) return; for (let k = 0; k < parts; k++) { let g = Math.floor(hash(seed * 101 + i * 13 + k) * GESTURES.length); if (g === was) g = (g + 1) % GESTURES.length; was = g; const len = (b - from) / parts; cues.push({ from: from + len * k + 0.05, to: from + len * (k + 1) - 0.05, ease: 0.2, ...GESTURES[g]() }); } });
  if (ph.length > 1) cues.push({ from: end + 0.2, to: 1e6, yaw: 0, roll: 10, pitch: 2, gazeX: 0, gazeY: 0, brow: 0.9 }); return cues;
}
/** Where the camera is at time t: { y, d, side, tight }. A slow push in, and a close-up on some phrases. */
export function shot(ph, t, length, seed = 1) {
  let close = false; ph.forEach(([a, b], i) => { if (i > 1 && i < ph.length - 1 && b - a < 4 && hash(seed * 7 + i) < 0.34 && !(i > 2 && hash(seed * 7 + i - 1) < 0.34) && t > a - 0.08 && t < b + 0.12) close = true; });
  const k = ease(0, length || 1, t); return close ? { y: 0.1, d: 10.6, side: 0, tight: true } : { y: -0.75 + 0.35 * k, d: 17.2 - 2.4 * k, side: 0.05 - 0.1 * k, tight: false };
}
/** What is said, as typed -> captions of a few words, timed over the talking. One line per phrase fits exactly; anything else is spread out. */
export function captions(text, ph) {
  const lines = String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean); if (!lines.length || !ph.length) return [];
  const chunk = (line) => { const out = []; let now = ""; for (const w of line.split(/\s+/)) { if (now && (now.length + 1 + w.length > 14 || /[.!?,;:]$/.test(now))) { out.push(now); now = w; } else now = now ? now + " " + w : w; } if (now) out.push(now); return out; }, weight = (s) => s.replace(/[^\p{L}\p{N}]/gu, "").length + 2 + (/[.!?,;:]$/.test(s) ? 1.5 : 0), out = [];
  const lay = (words, at) => { const all = words.reduce((s, w) => s + weight(w), 0); let k = 0; for (const w of words) { const from = at(k / all); k += weight(w); out.push({ from, to: at(k / all, true), text: w }); } };
  if (lines.length === ph.length) lines.forEach((l, i) => { const [a, b] = ph[i]; lay(chunk(l), (k) => a + (b - a) * k); });
  else { const total = ph.reduce((s, [a, b]) => s + b - a, 0); lay(lines.flatMap(chunk), (k, isEnd) => { let left = k * total; for (const [a, b] of ph) { if (left < b - a - (isEnd ? -1e-6 : 1e-6)) return a + left; left -= b - a; } return ph[ph.length - 1][1]; }); }
  // the last word of a phrase stays up a moment, but never over the next one
  out.forEach((c, i) => { const next = out[i + 1]?.from ?? Infinity; c.to = Math.min(next, Math.max(c.to, c.from + 0.25) + (next - c.to > 0.12 ? 0.35 : 0)); }); return out;
}
