// Microphone -> mouth. For people who don't want a camera on. Works on numbers only (mic.mjs feeds it), so it runs in Node.
import { clamp } from "./mapping.mjs";

/** Loudness and tone of one block: { rms, low, high } where low / high are the energy either side of about 1.2 kHz. */
export function blockOf(time, freqDb, sampleRate) {
  let s = 0; for (const v of time) s += v * v;
  const hz = sampleRate / 2 / freqDb.length; let low = 0, high = 0;
  for (let i = 1; i < freqDb.length; i++) { const f = i * hz; if (f < 150 || f > 5000) continue; const p = 10 ** (freqDb[i] / 10); if (f < 1200) low += p; else high += p; }
  return { rms: Math.sqrt(s / time.length), low, high };
}

/** Follows the speaker's own level: learns the room noise and the loud peaks, so quiet and loud mics both work. */
export class VoiceMouth {
  constructor({ gain = 1 } = {}) { this.gain = gain; this.floor = 0.004; this.peak = 0.06; this.jaw = 0; this.tone = 0.5; }
  next({ rms, low, high }, dt) {
    const k = (s) => 1 - Math.exp(-dt / s);
    this.floor += (rms - this.floor) * (rms < this.floor ? k(0.15) : k(12)); this.floor = clamp(this.floor, 0.0005, 0.05);
    this.peak = Math.max(this.peak + (Math.max(rms, 0.02) - this.peak) * k(rms > this.peak ? 0.05 : 8), this.floor * 3);
    const gate = this.floor * 1.8, level = rms > gate ? clamp((rms - gate) / (this.peak - gate)) : 0;
    const target = clamp(level ** 0.7 * this.gain);
    this.jaw += (target - this.jaw) * k(target > this.jaw ? 0.025 : 0.07);
    if (level > 0.05) this.tone += (high / (low + high + 1e-12) - this.tone) * k(0.06);
    const bright = clamp((this.tone - 0.05) / 0.4); // "ee" and "s" carry more high sound than "oo"
    return { jaw: this.jaw * (1 - 0.35 * bright), wide: bright * clamp(this.jaw * 2), round: (1 - bright) * clamp(this.jaw * 1.4) * 0.6, level };
  }
}
