// A voice recording -> a performance. No camera: the mouth follows the syllables, the head follows the stress, eyes blink in the pauses.
//   const act = new Acting(samples, rate); act.at(t) -> a pose for SoftPuppet.pose()
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (i) => { let n = Math.imul(i + 11, 374761393); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const wander = (t, k) => { const i = Math.floor(t), f = smooth(0, 1, t - i); return (hash(i * 7 + k) * (1 - f) + hash(i * 7 + 7 + k) * f) * 2 - 1; };
export const FPS = 60;

/** Loudness of the voiced part of speech, 60 times a second, 0..1 for this recording's own level. */
export function envelope(x, rate) {
  const n = Math.max(1, Math.ceil((x.length / rate) * FPS)), out = new Float32Array(n), W = Math.round(rate * 0.028); let lp = 0, hp = 0; const y = new Float32Array(x.length), a = 1 - Math.exp((-2 * Math.PI * 1100) / rate), b = 1 - Math.exp((-2 * Math.PI * 160) / rate); for (let i = 0; i < x.length; i++) { lp += a * (x[i] - lp); hp += b * (lp - hp); y[i] = lp - hp; } // vowels live between about 160 and 1100 Hz; an "s" does not open a mouth
  for (let i = 0; i < n; i++) { const c = Math.round((i / FPS) * rate); let s = 0, k = 0; for (let j = Math.max(0, c - W); j < Math.min(y.length, c + W); j += 2) { s += y[j] * y[j]; k++; } out[i] = Math.sqrt(s / Math.max(1, k)); }
  const sorted = [...out].sort((p, q) => p - q), top = sorted[Math.floor(n * 0.96)] || 1, floor = sorted[Math.floor(n * 0.08)]; for (let i = 0; i < n; i++) out[i] = clamp((out[i] - floor * 1.5) / Math.max(1e-6, top - floor * 1.5), 0, 1.15); return out;
}
/** Loudness -> jaw: a puppeteer's hand opens on each syllable and shuts between them, a touch early. */
export function jawFrom(env) {
  const n = env.length, out = new Float32Array(n), R = 7; let v = 0; for (let i = 0; i < n; i++) { let lo = 9, hi = 0; for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) { lo = Math.min(lo, env[j]); hi = Math.max(hi, env[j]); } const e = env[Math.min(n - 1, i + 2)], flap = hi > 0.12 ? (e - lo * 0.75) / Math.max(0.12, hi - lo * 0.75) : 0, want = clamp(flap, 0, 1) * clamp(0.25 + hi * 0.85, 0, 1) * (e > 0.05 ? 1 : 0); v += (want - v) * (want > v ? 0.5 : 0.38); out[i] = v; } return out;
}
export class Acting {
  /** cues: [{ from, to, ...pose numbers }] laid over the automatic acting, eased in and out (ease seconds, default 0.18) */
  constructor(samples, rate, { cues = [], seed = 1, lively = 1 } = {}) {
    this.env = envelope(samples, rate); this.jaw = jawFrom(this.env); this.length = samples.length / rate; this.cues = cues; this.seed = seed; this.lively = lively; const n = this.env.length;
    // talking or not, and where it is stressed
    this.talk = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { v += ((this.env[i] > 0.12 ? 1 : 0) - v) * (this.env[i] > 0.12 ? 0.25 : 0.05); this.talk[i] = v; } this.beat = new Float32Array(n); let b = 0; for (let i = 6; i < n; i++) { const rise = Math.max(0, this.env[i] - this.env[i - 6]); b = Math.max(b * 0.9, rise); this.beat[i] = this.beat[i - 1] + (b - this.beat[i - 1]) * 0.25; }
    this.blinks = []; for (let t = 0.9, i = 0; t < this.length; i++) { let at = t; for (let q = t; q < Math.min(this.length, t + 1.2); q += 0.05) if (this.read(this.talk, q) < 0.35) { at = q; break; } this.blinks.push(at); t = at + 1.8 + hash(i + seed * 31) * 2.4; }
  }
  read(a, t) { const x = clamp(t * FPS, 0, a.length - 1), i = Math.floor(x), f = x - i; return a[i] * (1 - f) + a[Math.min(a.length - 1, i + 1)] * f; }
  at(t) {
    const L = this.lively, k = this.read(this.talk, t), b = this.read(this.beat, t), s = this.seed * 13, look = Math.floor(t / 1.7 + hash(s)), gx = (hash(look * 3 + s) * 2 - 1) * 0.35, gy = (hash(look * 5 + s) * 2 - 1) * 0.15; let blink = 0; for (const q of this.blinks) blink = Math.max(blink, 1 - smooth(0.05, 0.13, Math.abs(t - q)));
    const p = { jaw: this.read(this.jaw, t), yaw: L * (wander(t * 0.7, s) * 12 + wander(t * 1.9, s + 1) * 5 * k), pitch: L * (wander(t * 0.8, s + 2) * 4 - b * 9 + k * 2), roll: L * (wander(t * 0.6, s + 3) * 6 + wander(t * 2.3, s + 4) * 3 * k), blink, gazeX: gx, gazeY: gy, brow: clamp(b * 1.3 + wander(t * 0.5, s + 5) * 0.25, -1, 1), lift: L * (b * 0.09 + Math.sin(t * 1.9) * 0.015), lean: L * wander(t * 0.5, s + 6) * 2.5,
      armL: { up: 6 + L * (wander(t * 1.1, s + 7) * 9 + b * 22), out: L * wander(t * 0.7, s + 8) * 5, bend: L * (6 + b * 16), wave: L * wander(t * 1.6, s + 9) * 10 * k }, armR: { up: 6 + L * (wander(t * 1.0, s + 10) * 9 + b * 18), out: L * wander(t * 0.8, s + 11) * 5, bend: L * (6 + b * 14), wave: L * wander(t * 1.5, s + 12) * 10 * k } };
    for (const c of this.cues) { const e = c.ease ?? 0.18, w = Math.min(smooth(c.from - e, c.from + e, t), 1 - smooth(c.to - e, c.to + e, t)); if (w <= 0) continue; for (const [key, v] of Object.entries(c)) { if (["from", "to", "ease"].includes(key)) continue; if (typeof v === "function") p[key] = (p[key] || 0) * (1 - w) + v(t) * w; else if (typeof v === "object") for (const [q, x] of Object.entries(v)) p[key][q] = (p[key][q] || 0) * (1 - w) + (typeof x === "function" ? x(t) : x) * w; else p[key] = (p[key] || 0) * (1 - w) + v * w; } }
    return p;
  }
}
