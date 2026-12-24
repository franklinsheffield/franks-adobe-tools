// Pixel Scape particle effects in the live view and the GPU engine: the particles engine/particles.js works out, drawn by particledraw.js.
import { worldHooks } from "./view3d.js";
import { build, show, use } from "./particledraw.js";

const PT = window.require("../engine/particles.js"); use(PT);
let body = null, clock = null;   // body(object, time) -> how a character stands at a moment, clock(scene) -> the film's time, or null while nothing is on the timeline (char-app.js)
export const setBody = (fn, time) => { body = fn; clock = time; };
// without a timeline the view's own clock runs. A burst would then be over long ago, so it goes off again and again
function when(sc, o, t) { const f = clock ? clock(sc) : null; if (f != null) return f; const e = o.emit; return e.burst ? e.start + t % (e.life * 1.35 + 1) : t; }
function drop(world, m) { world.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
function sync(world, sc) {
  const list = world.noWeather ? [] : PT.emitters(sc); if (!list.length && !world.bits) return;   // Cinema paints them over its picture
  if (!world.bits) { world.bits = new Map(); const was = world.dispose; world.dispose = function () { for (const m of this.bits.values()) drop(this, m); this.bits = null; this.dispose = was; was.call(this); }; }
  const used = new Set(); for (const o of list) {
    let m = world.bits.get(o.id); if (m && m.userData.room < o.emit.count) { drop(world, m); m = null; } if (!m) { m = build(o.emit.count); world.bits.set(o.id, m); world.scene.add(m); }
    used.add(o.id); show(m, PT.system(sc, o, when(sc, o, world.waveT || 0), body), PT.floorOf(sc));
  }
  for (const [id, m] of world.bits) if (!used.has(id)) { drop(world, m); world.bits.delete(id); }
}
worldHooks.sync.push(sync);
worldHooks.moving.push((sc) => PT.emitters(sc).length > 0 && !(clock && clock(sc) != null));
worldHooks.tick.push((world, sc) => { const now = performance.now(); if (now < (world.bitsNext || 0)) return; sync(world, sc); world.bitsNext = now + (performance.now() - now) * 2; });
worldHooks.picture.push((res, data, cam, t) => { PT.paint(res.rgba, res.w, res.h, data, cam, t || 0, res.depth, body); });
