"use strict";
// Pixel Scape: what a music track does over time, so lamps and effects can follow it. Plain numbers in, plain data out, no window.
// The sound itself is not kept in the scene, only how loud its parts are 60 times a second (about 20 KB a minute):
//   scene.motion.music = { name, file, from, fps, n, bass, mid, high, beat }   bass ... beat = one byte per step, as base64 text
//     file = its name in the Music library, from = the second of the track where the film starts
const BANDS = ["Beat", "Bass", "Middle", "Treble"], KEY = { Beat: "beat", Bass: "bass", Middle: "mid", Treble: "high" }, FPS = 60, MAX = 1800;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pack = (u) => { if (typeof btoa !== "function") return Buffer.from(u).toString("base64"); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const unpack = (t) => { if (typeof atob !== "function") return new Uint8Array(Buffer.from(t, "base64")); const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); return u; };

const ranked = (a, k) => { const s = Float32Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * k))] : 0; };
// loudness -> 0..1 over the track's own range, up at once and down in a moment, so a light has a clear hit and a soft tail
function follow(a, fall) {
  const hi = ranked(a, 0.97), lo = Math.min(ranked(a, 0.2) * 0.8, hi * 0.6), out = new Uint8Array(a.length); if (hi < 1e-3) return out;
  const k = Math.exp(-1 / FPS / fall); let v = 0; for (let i = 0; i < a.length; i++) { v = Math.max(clamp((a[i] - lo) / (hi - lo), 0, 1), v * k); out[i] = Math.round(v * 255); } return out;
}
// channels = one Float32Array per channel, rate = samples a second
function analyse(channels, rate) {
  const len = Math.min(channels[0].length, MAX * rate), n = Math.max(1, Math.floor(len / rate * FPS)), low = new Float32Array(n), mid = new Float32Array(n), high = new Float32Array(n), c = channels.slice(0, 2);
  const K = (f) => 1 - Math.exp(-2 * Math.PI * f / rate), kl = K(150), k1 = K(350), k2 = K(2200), k3 = K(5000); let a = 0, b = 0, m1 = 0, m2 = 0, h1 = 0;
  for (let i = 0; i < n; i++) {
    const s0 = Math.floor(i * rate / FPS), s1 = Math.min(len, Math.floor((i + 1) * rate / FPS)); let sl = 0, sm = 0, sh = 0;
    for (let s = s0; s < s1; s++) {
      let x = 0; for (const q of c) x += q[s]; x /= c.length; if (!(x > -8 && x < 8)) x = 0;
      a += (x - a) * kl; b += (a - b) * kl; m1 += (x - m1) * k1; m2 += (x - m2) * k2; h1 += (x - h1) * k3; const m = m2 - m1, h = x - h1; sl += b * b; sm += m * m; sh += h * h;
    }
    const w = Math.max(1, s1 - s0); low[i] = Math.sqrt(sl / w); mid[i] = Math.sqrt(sm / w); high[i] = Math.sqrt(sh / w);
  }
  // beats: sudden rises that stand out from the second around them, at most five a second
  const top = Math.max(ranked(low, 0.97), 1e-3), topM = Math.max(ranked(mid, 0.97), 1e-3), rise = new Float32Array(n), beat = new Uint8Array(n);
  const was = (q, i) => Math.min(i > 0 ? q[i - 1] : 0, i > 1 ? q[i - 2] : 0); for (let i = 0; i < n; i++) rise[i] = Math.max(0, low[i] - was(low, i)) / top + 0.4 * Math.max(0, mid[i] - was(mid, i)) / topM;
  const half = FPS >> 1; let sum = 0, last = -99, v = 0; for (let i = 0; i < Math.min(n, half); i++) sum += rise[i]; const fall = Math.exp(-1 / FPS / 0.16);
  for (let i = 0; i < n; i++) {
    if (i + half < n) sum += rise[i + half]; if (i - half - 1 >= 0) sum -= rise[i - half - 1]; const mean = sum / (Math.min(n - 1, i + half) - Math.max(0, i - half) + 1), next = i + 1 < n ? rise[i + 1] : 0;
    v *= fall; if (rise[i] > 0.12 && rise[i] > mean * 2.2 && rise[i] >= next && i - last >= FPS / 5) { v = Math.max(v, clamp(0.55 + rise[i] * 0.6, 0, 1)); last = i; } beat[i] = Math.round(v * 255);
  }
  return { fps: FPS, n, bass: pack(follow(low, 0.14)), mid: pack(follow(mid, 0.18)), high: pack(follow(high, 0.08)), beat: pack(beat) };
}
const open = new Map();   // text -> bytes; a few tracks at most
function bytes(t) { let u = open.get(t); if (!u) { if (open.size > 12) open.clear(); u = unpack(t); open.set(t, u); } return u; }
// how strong a part of the track is at t seconds into the film, 0..1. Nothing before its start or after its end
function level(m, band, t) {
  if (!m) return 0; const u = bytes(m[KEY[band] || "beat"]), x = (t + (m.from || 0)) * m.fps, i = Math.floor(x + 1e-6); if (i < 0 || i >= m.n) return 0;
  const a = u[i], b = i + 1 < m.n ? u[i + 1] : a; return (b > a ? a : a + (b - a) * clamp(x - i, 0, 1)) / 255;   // hits stay sharp, tails run smoothly
}
const seconds = (m) => (m ? Math.max(0, m.n / m.fps - (m.from || 0)) : 0);
// from a scene file: whole and inside its limits, or nothing
function clean(m) {
  if (!m || typeof m !== "object" || m.fps !== FPS || !Number.isInteger(m.n) || m.n < 1 || m.n > MAX * FPS) return null; const size = Math.ceil(m.n / 3) * 4, out = { name: String(m.name || "Music").slice(0, 120), file: String(m.file || "").replace(/[/\\:]/g, "").replace(/^\.+/, "").slice(0, 160), from: 0, fps: FPS, n: m.n };
  if (typeof m.from === "number" && isFinite(m.from)) out.from = clamp(m.from, 0, m.n / FPS);
  for (const k of Object.values(KEY)) { if (typeof m[k] !== "string" || m[k].length !== size || !/^[A-Za-z0-9+/]*={0,2}$/.test(m[k])) return null; out[k] = m[k]; } return out;
}
module.exports = { BANDS, analyse, level, seconds, clean };
