// One vertical clip: a soft puppet at a podcast desk, moved by a voice recording. frame(t) draws any moment of it.
import { makeSoft } from "./view.js";
import { Stage } from "./stage.js";
import { Acting } from "./act.js";
import { backWall, desk } from "./set.js";
import { phrases, direct, shot, captions } from "./direct.js";

export const TAIL = 0.8, MAX_SECONDS = 180, SETS = { podcast: "Podcast desk", colour: "Plain colour" };
const ease = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
let font = null;

export class Film {
  /** o: { design, voice (AudioBuffer), text, set, colour, accent, seed, density, W, H }. Await ready() once before frame(). */
  constructor(o) { this.o = { set: "podcast", colour: "#b45cff", accent: "#baff29", seed: 3, density: 1, W: 1080, H: 1920, text: "", ...o }; }
  async ready() {
    const { voice, W, H, design, density, seed, colour, accent, set } = this.o; font ??= new FontFace("Saira", "url(/renderer/skin/saira-600.woff2)").load().then((f) => document.fonts.add(f)); await font.catch(() => {});
    const mono = new Float32Array(voice.length); for (let c = 0; c < voice.numberOfChannels; c++) { const d = voice.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / voice.numberOfChannels; }
    this.ph = phrases(mono, voice.sampleRate); this.length = voice.duration + TAIL; this.act = new Acting(mono, voice.sampleRate, { cues: direct(this.ph, seed, { popUp: set === "podcast" }), seed }); this.words(this.o.text);
    this.gl = document.createElement("canvas"); this.stage = new Stage(this.gl, { preserve: true, rimA: colour, rimB: accent, shadow: density < 0.5 ? 1024 : 2048 }); this.stage.size(W, H, 1); this.canvas = document.createElement("canvas"); this.canvas.width = W; this.canvas.height = H; this.g = this.canvas.getContext("2d", { willReadFrequently: true });
    const bg = (this.back = document.createElement("canvas")); bg.width = W; bg.height = H; const g = bg.getContext("2d");
    if (set === "podcast") { const wall = backWall({ a: colour, b: accent }); this.stage.scene.add(wall); this.stage.look([0, -0.55, 0], 17); this.stage.draw(); g.filter = `blur(${(15 * W) / 1080}px)`; g.drawImage(this.gl, -W * 0.03, -H * 0.03, W * 1.06, H * 1.06); g.filter = "none"; this.stage.scene.remove(wall); wall.traverse((m) => { m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose(); }); this.stage.scene.add(desk({ b: accent })); }
    else { const q = g.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.45, H * 0.7); q.addColorStop(0, `color-mix(in srgb, ${colour} 80%, white)`); q.addColorStop(1, `color-mix(in srgb, ${colour} 70%, black)`); g.fillStyle = q; g.fillRect(0, 0, W, H); }
    this.puppet = await makeSoft(design, density); if (this.puppet.cute) { this.puppet.bone.root.scale.multiplyScalar(set === "podcast" ? 0.82 : 0.88); if (set === "podcast") { this.puppet.drop += 1.25; this.puppet.group.position.x = 0.08; } } /* a wide head fits a phone, and short legs stay behind the desk */ this.stage.scene.add(this.puppet.group); this.now = -1; return this;
  }
  words(text) { this.o.text = text; this.caps = captions(text, this.ph); }
  frame(t, step = 1 / 24) {
    const { W, H, seed, accent } = this.o, g = this.g, jump = this.now < 0 || t < this.now || t - this.now > 0.5; for (let q = jump ? Math.max(0, t - 0.4) : this.now + step; q < t + step / 2; q += step) this.puppet.pose(this.act.at(Math.min(q, t)), step); this.now = t;
    const cam = shot(this.ph, t, this.length, seed); this.stage.look([0, cam.y, 0], cam.d, cam.side, 0.05); this.stage.draw();
    const k = 1.08 + (17 / cam.d - 1) * 0.55; g.drawImage(this.back, W / 2 - (W * k) / 2, H / 2 - (H * k) / 2, W * k, H * k); g.drawImage(this.gl, 0, 0);
    const v = g.createRadialGradient(W / 2, H * 0.45, H * 0.32, W / 2, H * 0.5, H * 0.72); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(6,2,12,.55)"); g.fillStyle = v; g.fillRect(0, 0, W, H);
    const c = this.caps.findIndex((q) => t >= q.from && t < q.to); if (c >= 0) {
      const q = this.caps[c], z = W / 1080, pop = 0.9 + 0.1 * ease(0, 0.09, t - q.from); g.save(); g.translate(W / 2, H * 0.815); let px = 104 * z; g.font = `600 ${px}px Saira, sans-serif`; const wide = g.measureText(q.text).width; if (wide > W * 0.86) g.font = `600 ${(px *= (W * 0.86) / wide)}px Saira, sans-serif`;
      g.scale(pop, pop); g.textAlign = "center"; g.lineJoin = "round"; g.lineWidth = 20 * z; g.strokeStyle = "#0b0612"; g.fillStyle = c % 3 === 1 ? accent : "#ffffff"; g.strokeText(q.text, 0, 0); g.fillText(q.text, 0, 0); g.restore(); }
    return this.canvas;
  }
  dispose() { this.puppet?.dispose(); this.stage?.renderer.dispose(); this.stage?.renderer.forceContextLoss(); this.puppet = null; }
}
