// Shows any puppet, drawn or soft, on the canvases of one page. The 3D part is only loaded when a soft puppet is first picked.
import { loadPuppet, PuppetView } from "./engine.js";
import { Animator } from "./animator.js";
import { RIG } from "./soft/pose.js";

export const isSoft = (rig) => rig?.format === "puppet-soft/1";
export class Viewer {
  /** flat, soft: two canvases on top of each other; only one shows. */
  constructor(flat, soft) { this.c = { flat, soft }; this.view = {}; this.kind = null; this.anim = null; this.puppet = null; this.run = 0; }
  size(w, h) { for (const c of Object.values(this.c)) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  /** Change puppet; the old one stays up until the new one is ready. Returns false when a later pick overtook this one. */
  async load(base) {
    const run = ++this.run, r = await fetch(base + "puppet.json"); if (!r.ok) throw new Error("its file is missing"); const rig = await r.json(), kind = isSoft(rig) ? "soft" : "flat";
    if (kind === "soft") { const { SoftView } = await import("./soft/view.js"); if (run !== this.run) return false; const v = (this.view.soft ??= new SoftView(this.c.soft)); if (!(await v.load(rig)) || run !== this.run) return false; this.puppet = { rig }; }
    else { const p = await loadPuppet(base); if (run !== this.run) return false; if (this.view.flat) this.view.flat.load(p); else this.view.flat = new PuppetView(this.c.flat, p); this.puppet = p; }
    this.kind = kind; this.anim = new Animator(kind === "soft" ? RIG : rig); for (const k of ["flat", "soft"]) this.c[k].hidden = k !== kind; return true;
  }
  draw(dt, pose, how) { if (this.kind) this.view[this.kind].draw(this.anim.step(dt, pose, how)); }
}
