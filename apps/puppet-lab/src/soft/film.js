// One vertical clip: a soft puppet in a place (places.js), moved by a voice recording. frame(t) draws any moment of it.
import { makeSoft, TWOS } from "./view.js";
import { Stage } from "./stage.js";
import { Acting } from "./act.js";
import { PLACES } from "./places.js";
import { openBackdrop, cover } from "./backdrop.js";
import { phrases, direct, shot, captions } from "./direct.js";

export const TAIL = 0.8, MAX_SECONDS = 180, SETS = { ...Object.fromEntries(Object.entries(PLACES).map(([k, p]) => [k, p.name])), colour: "Plain colour", own: "My picture or video" };
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const ease = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
let font = null;

/** 2D: a film becomes paint: few tones, a little of the place's colour, quieter than the puppet. */
let cut = null; function paper(g, W, H, colour) { const w = Math.min(W, 432), h = Math.round((w * H) / W); cut ??= document.createElement("canvas"); cut.width = w; cut.height = h; const c = cut.getContext("2d", { willReadFrequently: true }); c.filter = `blur(${(w / 150).toFixed(2)}px) saturate(1.35)`; c.drawImage(g.canvas, 0, 0, w, h); c.filter = "none"; const d = c.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4) { const l = Math.max(p[i], p[i + 1], p[i + 2], 1), k = (Math.round((l / 255) * 6) / 6) * 255 / l; p[i] *= k; p[i + 1] *= k; p[i + 2] *= k; } c.putImageData(d, 0, 0); g.save(); g.imageSmoothingQuality = "high"; g.drawImage(cut, 0, 0, W, H); g.globalAlpha = 0.16; g.fillStyle = colour; g.fillRect(0, 0, W, H); g.restore(); }

export class Film {
  /** o: { design, voice (AudioBuffer), text, set (a key of SETS), own (a picture or video file, for set "own"), blur 0..1 (for own), colour, accent, seed, density, W, H }. Await ready() once before frame(). */
  constructor(o) { this.o = { set: "podcast", colour: "#b45cff", accent: "#baff29", seed: 3, density: 1, W: 1080, H: 1920, text: "", ...o }; }
  async ready() {
    const { voice, W, H, design, density, seed, colour, accent, set, own, blur = 0 } = this.o, place = PLACES[set]; this.place = place; font ??= new FontFace("Saira", "url(/renderer/skin/saira-600.woff2)").load().then((f) => document.fonts.add(f)); await font.catch(() => {});
    const mono = new Float32Array(voice.length); for (let c = 0; c < voice.numberOfChannels; c++) { const d = voice.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / voice.numberOfChannels; }
    this.ph = phrases(mono, voice.sampleRate); this.length = voice.duration + TAIL; this.act = new Acting(mono, voice.sampleRate, { cues: direct(this.ph, seed, { popUp: !!place }), seed }); this.words(this.o.text);
    this.gl = document.createElement("canvas"); this.stage = new Stage(this.gl, { preserve: true, rimA: colour, rimB: accent, ...place?.light, shadow: density < 0.5 ? 1024 : 2048 }); this.flat = design.style === "2d"; this.stage.flat(this.flat); this.stage.size(W, H, 1); this.canvas = document.createElement("canvas"); this.canvas.width = W; this.canvas.height = H; this.g = this.canvas.getContext("2d", { willReadFrequently: true });
    const bg = (this.back = document.createElement("canvas")); bg.width = W; bg.height = H; const g = bg.getContext("2d");
    if (place?.scene) { const r = await fetch(`/renderer/scenes/${place.scene}.webm`); if (!r.ok) throw new Error("The scene is missing from the app."); this.own = await openBackdrop(new File([await r.blob()], place.scene, { type: "video/webm" })); this.haze = 0.0035 * W; this.lay(); this.stage.scene.add(place.front({ a: colour, b: accent })); }
    else if (place) {
      const wall = place.back({ a: colour, b: accent }), soft = (o) => (o.traverse((m) => { m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose(); }), o); if (this.flat) { wall.scale.setScalar(0.66); wall.position.y = -0.2; } /* a drawing has no depth to make the wall smaller */ this.stage.scene.add(wall); this.stage.look([0, -0.55, 0], 17); this.stage.draw();
      if (!this.flat) g.filter = `blur(${(((set === "podcast" ? 15 : 7) * W) / 1080).toFixed(2)}px)`; g.drawImage(this.gl, -W * 0.03, -H * 0.03, W * 1.06, H * 1.06); g.filter = "none"; if (this.flat) { g.fillStyle = `color-mix(in srgb, ${colour} 38%, #1a1030)`; g.globalAlpha = place.kind === "cute" ? 0.18 : 0.5; g.fillRect(0, 0, W, H); g.globalAlpha = 1; } /* a quiet wall: the puppet is the drawing to look at */
      this.stage.scene.remove(soft(wall)); this.stage.scene.add(place.front({ a: colour, b: accent }));
    } else { const q = g.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.45, H * 0.7); q.addColorStop(0, `color-mix(in srgb, ${colour} 80%, white)`); q.addColorStop(1, `color-mix(in srgb, ${colour} 70%, black)`); g.fillStyle = q; g.fillRect(0, 0, W, H); if (set === "own" && own) { this.own = await openBackdrop(own); this.haze = blur * 0.02 * W; this.lay(); } }
    this.puppet = await makeSoft(design, density); if (this.puppet.cute) { this.puppet.bone.root.scale.multiplyScalar(place ? 0.82 : 0.88); if (place) { this.puppet.drop += 1.25; this.puppet.group.position.x = 0.08; } } /* a wide head fits a phone, and short legs stay behind the desk */ this.stage.scene.add(this.puppet.group); this.now = -1; return this;
  }
  /** The picture or the video's frame of this moment, on the back. */
  lay() { const { W, H } = this.o, g = this.back.getContext("2d"), b = this.haze, [x, y, w, h] = cover(this.own.w, this.own.h, W + b * 4, H + b * 4); g.save(); if (b > 0.3) g.filter = `blur(${b.toFixed(2)}px)`; this.own.draw(g, x - b * 2, y - b * 2, w, h); g.restore(); if (this.flat && this.place) paper(g, W, H, this.o.colour); }
  /** Before frame(t) when there is a video behind the puppet: wait for its frame. Gives nothing back when there is nothing to wait for. */
  before(t) { if (this.flat) t = Math.floor(t * TWOS + 1e-6) / TWOS; return this.own && !this.own.still ? this.own.before(t).then(() => { if (this.stage) this.lay(); }) : null; }
  /** Dust, fireflies, sparks: lights that drift between the wall and the puppet. */
  drift(g, t, k) {
    const a = this.place?.air; if (!a) return; const { W, H, accent } = this.o, z = W / 1080; g.save(); g.fillStyle = a.colour || accent; if (!this.flat) g.globalCompositeOperation = "lighter";
    for (let i = 0; i < a.n; i++) { const far = 0.5 + rnd(i, 1), x = (((rnd(i, 2) + 0.03 * Math.sin(t * (0.3 + rnd(i, 3) * 0.5) + i)) * W - W / 2) * k) + W / 2, y = ((((rnd(i, 4) * 1920 - t * a.rise * 3 * far + 6 * Math.sin(t * 0.7 + i)) % 1920) + 1920) % 1920) * z, on = a.blink ? Math.max(0, Math.sin(t * (0.8 + rnd(i, 5)) + i * 2.4)) : 0.55 + 0.45 * Math.sin(t * 0.6 + i), r = a.size * far * z; if (y > H * 0.86) continue; g.globalAlpha = on * a.k; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); if (!this.flat && !a.plain) { g.globalAlpha = on * a.k * 0.16; g.beginPath(); g.arc(x, y, r * 3.6, 0, 7); g.fill(); } } g.restore();
  }
  words(text) { this.o.text = text; this.caps = captions(text, this.ph); }
  frame(time, step = 1 / 24) {
    const t = this.flat ? Math.floor(time * TWOS + 1e-6) / TWOS : time, { W, H, seed, accent } = this.o, g = this.g, jump = this.now < 0 || t < this.now || t - this.now > 0.5; for (let q = jump ? Math.max(0, t - 0.4) : this.now + step; q < t + step / 2; q += step) this.puppet.pose(this.act.at(Math.min(q, t)), step); this.now = t;
    const cam = shot(this.ph, time, this.length, seed); this.stage.look([0, cam.y, 0], cam.d, cam.side, this.flat ? 0.3 : 0.05); this.stage.draw(Math.floor(t * 4 + 1e-6));
    const k = 1.08 + (17 / cam.d - 1) * 0.55; g.drawImage(this.back, W / 2 - (W * k) / 2, H / 2 - (H * k) / 2, W * k, H * k); this.drift(g, t, k); g.drawImage(this.gl, 0, 0);
    const v = g.createRadialGradient(W / 2, H * 0.45, H * 0.32, W / 2, H * 0.5, H * 0.72); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(6,2,12,${{ cute: 0.16, scape: 0.36 }[this.place?.kind] ?? 0.55})`); g.fillStyle = v; g.fillRect(0, 0, W, H);
    const c = this.caps.findIndex((q) => t >= q.from && t < q.to); if (c >= 0) {
      const q = this.caps[c], z = W / 1080, pop = 0.9 + 0.1 * ease(0, 0.09, t - q.from); g.save(); g.translate(W / 2, H * 0.815); let px = 104 * z; g.font = `600 ${px}px Saira, sans-serif`; const wide = g.measureText(q.text).width; if (wide > W * 0.86) g.font = `600 ${(px *= (W * 0.86) / wide)}px Saira, sans-serif`;
      g.scale(pop, pop); g.textAlign = "center"; g.lineJoin = "round"; g.lineWidth = 20 * z; g.strokeStyle = "#0b0612"; g.fillStyle = c % 3 === 1 ? accent : "#ffffff"; g.strokeText(q.text, 0, 0); g.fillText(q.text, 0, 0); g.restore(); }
    return this.canvas;
  }
  dispose() { this.own?.dispose(); this.puppet?.dispose(); this.stage?.dispose(); this.puppet = this.stage = null; }
}
