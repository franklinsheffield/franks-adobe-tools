// A soft puppet on a canvas, worked by the same Animator as the drawn ones, so the camera, the voice, the expressions,
// OBS and Cast Spells drive both kinds the same way.
import { SoftPuppet } from "./puppet.js";
import { Stage } from "./stage.js";
import { plan, checkDesign } from "./design.js";
import { toPose } from "./pose.js";

/** How many drawings a second a 2D puppet gets. */
export const TWOS = 12;
const picture = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i; };
/** A design -> a puppet ready for a stage. density 1 = every strand. */
export async function makeSoft(design, density = 1) {
  const p = plan(checkDesign(design)); if (p.shirt?.picture) p.shirt.image = await picture(p.shirt.picture).catch(() => null); return new SoftPuppet(p, { density });
}
const slowCard = (gl) => { const x = gl.getExtension("WEBGL_debug_renderer_info"); return /swiftshader|llvmpipe|software/i.test(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ""); };

export class SoftView {
  constructor(canvas, { preserve = false } = {}) {
    this.canvas = canvas; this.stage = new Stage(canvas, { preserve }); this.puppet = null; this.run = 0; this.last = 0; this.slow = 0;
    this.density = slowCard(this.stage.renderer.getContext()) ? 0.12 : 1; // how much fur this computer can move; falls by itself when frames come late
  }
  /** quick: fewer strands, for while a slider moves. Resolves false when a newer load overtook this one. */
  async load(design, { quick = false } = {}) {
    const run = ++this.run, next = await makeSoft(design, this.density * (quick ? 0.3 : 1)); if (run !== this.run) { next.dispose(); return false; }
    const old = this.puppet; this.puppet = next; this.design = design; this.stage.flat(next.flat); this.stage.scene.add(next.group); if (old) { next.t = old.t; next.spring = old.spring; old.dispose(); } this.last = this.drawn = 0; return true;
  }
  fit() { const { width: w, height: h } = this.canvas; if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.stage.size(w, h); const wide = w / h; this.stage.look([0, -0.75, 0], 13.2 * Math.max(1, 0.92 / wide)); }
  /** F = Animator.step(...) */
  draw(F) {
    if (!this.puppet) return; this.fit(); const now = performance.now(), dt = Math.min(0.1, Math.max(0.004, (now - (this.last || now - 16)) / 1000));
    if (this.last) this.#pace(now - this.last); this.last = now; if (!this.puppet.flat) { this.puppet.pose(toPose(F), dt); return this.stage.draw(); }
    // drawings change 12 times a second, as in a cartoon; the ink line 4 times
    if (!(now - this.drawn < 1000 / TWOS - 4)) { this.puppet.pose(toPose(F), Math.min(0.12, (now - (this.drawn || now - 83)) / 1000)); this.drawn = now; } this.stage.fine = this.density < 0.5 ? 1 : 2; this.stage.draw(Math.floor(now / 250));
  }
  /** Frames later than 24 a second for two seconds: thin the coat rather than stutter on stream. */
  #pace(ms) { if (ms > 400) return; this.slow = ms > 42 ? this.slow + ms : Math.max(0, this.slow - ms * 2); if (this.slow > 2000 && this.density > 0.12) { this.slow = -3000; this.density = Math.max(0.12, this.density * 0.6); this.load(this.design); } }
  dispose() { this.run++; this.puppet?.dispose(); this.stage.dispose(); }
}
