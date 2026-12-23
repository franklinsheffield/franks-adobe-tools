// Pixel Scape physics in the window: the Physics card, working the simulations out, and showing them on the Motion timeline.
// The engine is engine/physics.js; renderer/simview.js draws the results. app.js calls createPhysics(h), tune() when a dial moves,
// sync(kind) after every change, and ready() before playing or rendering a film.
import { bakeScene, setTime, applySim, overSmoke } from "./simview.js";
import { worldHooks } from "./view3d.js";

const req = window.require;
const PH = req("../engine/physics.js"), MO = req("../engine/motion.js"), CT = req("../engine/controls.js");
const KINDS = Object.keys(PH.KINDS), LABEL = { solid: "Solid", break: "Breaks", cloth: "Cloth", smoke: "Smoke, fire", flow: "Water", liquid: "Liquid" }, FIRST = 6;   // the first settings of each kind are always shown
worldHooks.sync.push(applySim); worldHooks.picture.push(overSmoke);

/* h = { st, mot, scene(), selected(), commit(), changed(kind), say(text, isError), busy(), leave() } */
export function createPhysics(h) {
  let res = null, baking = null, stop = false, shown = false, work = {}, seaWork = null, failed = "";
  const sc = h.scene, base = () => MO.sceneAt(sc(), 0), can = (o) => !!o && o.type !== "light" && o.type !== "terrain", any = () => PH.has(sc()), onGround = (o) => o.y - CT.rest(sc(), Object.assign({}, o)).y < 0.05;
  const kind = () => { const o = h.selected(); return o && o.sim && o.sim.on !== false && PH.KINDS[o.sim.kind] ? o.sim.kind : "none"; };
  h.mot.hooks.push((scene, t) => { if (res && shown) setTime(res, t); });
  function clear() { shown = false; setTime(null); }
  const fresh = () => !!res && !PH.stale(base(), res);
  // settings are replaced, never changed in place, so undo steps stay whole. The dials work on copies
  const dials = { kind: { get: kind, set: (k) => setKind(k) } };
  for (const k of KINDS) dials[k] = { get: () => { const o = h.selected(), src = kind() === k ? o.sim : null; if (!src) return PH.DEFAULTS[k]; if (!work.o || work.o !== o || work.src !== src) work = { o, src, m: PH.clean(k, src) }; return work.m; } };
  dials.sea = { get: () => { const s = sc().sea; if (!s) return PH.DEFAULTS.sea; if (!seaWork || seaWork.src !== s) seaWork = { src: s, m: PH.clean("sea", s) }; return seaWork.m; } };
  dials.seaOn = { get: () => !!sc().sea && sc().sea.on !== false && !!sc().water, set: (v) => { sc().sea = v ? PH.look("sea", "Breeze") : null; if (v) { sc().water = true; sc().ground = false; MO.ensure(sc()); } else delete sc().sea; } };
  dials.gravity = { get: () => { const g = sc().physics && sc().physics.gravity; return Number.isFinite(g) ? g : 9.8; }, set: (v) => { sc().physics = Object.assign({}, sc().physics, { gravity: v }); } };
  const sim = Object.defineProperties({ all: false }, dials);
  function tune() {
    const o = h.selected(); if (work.o && work.o === o && o.sim === work.src && JSON.stringify(PH.clean(o.sim.kind, o.sim)) !== JSON.stringify(work.m)) { o.sim = Object.assign({}, work.m); work.src = o.sim; }
    if (seaWork && sc().sea === seaWork.src && JSON.stringify(PH.clean("sea", seaWork.src)) !== JSON.stringify(seaWork.m)) { sc().sea = Object.assign({}, seaWork.m); seaWork.src = sc().sea; }
  }
  function setKind(k) { const o = h.selected(); if (!can(o)) return; if (k === "none") { delete o.sim; return; } o.sim = PH.look(k, Object.keys(PH.LOOKS[k])[0]); if (k === "break" && !onGround(o)) o.sim = Object.assign({}, o.sim, { anchor: false }); MO.ensure(sc()); }   // lifted off the ground: it falls
  function useLook(k, name) { if (k === "sea") sc().sea = PH.look("sea", name, sc().sea); else { const o = h.selected(); if (!o) return; o.sim = PH.look(k, name, kind() === k ? o.sim : null); } h.commit(); h.changed("val"); h.say(name); }

  // work the scene out. Quick when nothing changed; parts that did not change are kept
  function bake() {
    if (baking) return baking; if (!any()) { h.say("Nothing to work out yet. Pick what an object does in the Physics card.", true); return Promise.resolve(false); }
    if (fresh()) { shown = true; setTime(res, h.mot.time); return Promise.resolve(true); }
    stop = false; failed = ""; const t0 = performance.now(), scene = base();
    baking = bakeScene(scene, MO.sceneAt, { stop: () => stop, progress: (p, what) => { h.say(what + "... " + Math.round(p * 100) + "%"); if (h.meter) h.meter(p); } }).then((r) => {
      if (!r) { h.say("Stopped."); return false; } res = r; shown = true; setTime(res, h.mot.time); const w = (r.warnings || [])[0]; h.say(w || "Worked out " + r.frames + " frames in " + ((performance.now() - t0) / 1000).toFixed(1) + " s. Press Play.", !!w); return true;
    }).catch((err) => { failed = err.message || String(err); h.say("Physics: " + failed, true); return false; }).finally(() => { baking = null; h.changed("val"); });
    h.refresh(); return baking;
  }
  // before playing or rendering: true = go on now, a promise = wait for it
  function ready() { if (!any()) { if (shown) clear(); return true; } if (fresh()) { shown = true; setTime(res, h.mot.time); return true; } return bake(); }
  const quick = () => !!PH.seaOf(sc()) && !sc().objs.some((o) => PH.simOf(o));   // open water alone needs no working out
  function sync(what) {   // an edited scene shows itself again until it is worked out anew
    if (what === "view" || h.mot.playing || h.busy()) return; if (quick() && !baking && what !== "drag" && !fresh()) { bake(); return; } if (!shown) return; if (what === "drag") { const o = h.selected(); if (o && (o.sim || any())) clear(); return; }
    if (!fresh()) clear(); else setTime(res, h.mot.time);
  }
  function permanent() {   // the scene as it stands at the playhead, made of ordinary models
    if (!shown || !fresh()) { h.say("Work it out first, then move the playhead to the moment you want.", true); return; }
    const t = h.mot.time, now = PH.snapshot(MO.sceneAt(sc(), t), res, t), had = new Set(sc().objs.filter((o) => { const s = PH.simOf(o); return s && s.kind !== "smoke"; }).map((o) => o.id)); clear(); let n = 0;
    now.objs.forEach((q) => { const i = sc().objs.findIndex((o) => o.id === q.id); if (i < 0 || !had.has(q.id)) return; const o = sc().objs[i], c = Object.assign({}, q); delete c.sim; delete c.edit; delete c._mk; delete c._mv; Object.keys(o).forEach((k) => { if (!(k in c)) delete o[k]; }); Object.assign(o, c); if (sc().motion) sc().motion.tracks = sc().motion.tracks.filter((tr) => tr.on !== o.id || !/^(x|y|z|r[xyz]|quat|s|s[xyz])$/.test(tr.p)); n++; });
    h.commit(); h.changed("scene"); h.say(n + (n === 1 ? " object is an ordinary model" : " objects are ordinary models") + " now, as at " + t.toFixed(2) + " s. Undo brings the physics back.");
  }
  function keys() { if (!shown || !fresh()) { h.say("Work it out first.", true); return; } const n = PH.toTracks(sc(), res, MO); if (!n) { h.say("Only solid objects that stay whole can become keyframes.", true); return; } clear(); h.commit(); h.changed("scene"); h.say(n + (n === 1 ? " object moves" : " objects move") + " by keyframes now."); }
  return { sim, KINDS, can, kind, any, bake, ready, tune, sync, clear, permanent, keys, useLook, setKind, cancel: () => { stop = true; }, forStill: (data) => (shown && fresh() ? PH.snapshot(data, res, h.mot.time) : data), over: overSmoke,
    get result() { return res; }, get shown() { return shown; }, get baking() { return !!baking; }, get state() { return baking ? "WORKING IT OUT..." : !any() ? "NO PHYSICS YET" : shown && res ? "READY: " + res.frames + " FRAMES, " + Math.max(1, Math.round(res.bytes / 1e6)) + " MB" : failed ? "NOT WORKED OUT" : "CHANGED: PRESS WORK IT OUT, OR PLAY"; } };
}

// the Inspector's Physics card. k = { el, btn, live, hasSel(), selected() }
export function physicsCard(ui, k) {
  const { card, sliderRow, segGroup, selectRow, checkRow, row, hexField, showIf, bind } = ui, { el, btn, live } = k, head = (text) => el("div", { class: "lbl3", text }), wrap = (n) => el("div", { class: "row wrap" }, n);
  const lookBtn = (v, n) => { const b = btn(n, () => live.useLook(v, n)); ui.helpAt(b, { key: "look." + v + "." + n, name: n, kind: "button" }); return b; };
  const only = (n, fn) => { showIf(n, fn); return n; }, even = (n, list) => el("div", {}, [el("div", { style: { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" } }, list)]), fill = (n, seg) => { Object.assign(seg.style, { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }); return el("div", {}, [seg]); };
  function control(at, p) {
    const [key, name, a, b, step] = p, path = "sim." + at + "." + key;
    if (Array.isArray(a)) return selectRow(name, path, a.map((v) => ({ v, l: v }))); if (a === "toggle") return checkRow(name, path);
    if (a === "colour") { const n = row(name, hexField(() => live.sim[at][key], (v) => { live.sim[at][key] = v; })); ui.helpAt(n, { key: path, name, kind: "colour" }); return n; }
    return sliderRow(name, path, a, b, step, "");
  }
  function settings(at, list, on) { const out = []; let dials = [], late = false; const flush = () => { if (dials.length) { const l = late; out.push(only(wrap(dials), () => on() && (!l || live.sim.all))); dials = []; } };
    list.forEach((p, i) => { if (i === FIRST) { flush(); late = true; } const n = control(at, p); if (typeof p[2] === "number") { dials.push(n); return; } flush(); const l = late; out.push(only(n, () => on() && (!l || live.sim.all))); }); flush(); return out; }
  const sel = () => live.can(k.selected()), info = el("div", { class: "lbl3" }); bind(() => { info.textContent = live.state; });
  return card("Physics", [
    info, even(3, [btn("Work it out", () => { if (live.baking) live.cancel(); else live.bake(); }), btn("Make permanent", live.permanent), btn("To keyframes", live.keys)]),
    only(el("div", { class: "hint", text: "Select an object to let it fall, break, hang, smoke or flow." }), () => !sel()),
    only(head("THIS OBJECT"), sel), only(fill(3, segGroup("sim.kind", [{ v: "none", l: "Still" }].concat(live.KINDS.map((v) => ({ v, l: LABEL[v] }))))), sel),
    ...live.KINDS.flatMap((v) => { const on = () => sel() && live.kind() === v; return [only(even(3, Object.keys(PH.LOOKS[v]).map((n) => lookBtn(v, n))), on), ...settings(v, PH.KINDS[v].params, on)]; }),
    only(checkRow("All settings", "sim.all"), () => (sel() && live.kind() !== "none") || live.sim.seaOn),
    head("OPEN SEA"), checkRow("Moving waves", "sim.seaOn"), only(even(3, Object.keys(PH.LOOKS.sea).map((n) => lookBtn("sea", n))), () => live.sim.seaOn), ...settings("sea", PH.SEA, () => live.sim.seaOn),
    head("WORLD"), wrap([sliderRow("Gravity", "sim.gravity", 0, 30, 0.1, "")]),
    el("div", { class: "hint", text: "Play and Render video work changes out first. The same settings always give the same result." })
  ]);
}

// hover help for the card, in help-app.js's format. The settings carry their own texts
export const PHYSICS_HELP = Object.assign({
  "tab:Physics": "Let objects fall, break, drape, smoke or flow, and give the water real waves.", "card:Physics": "Let objects fall, break, drape, smoke or flow, and give the water real waves.",
  "btn:Work it out": "Calculates the physics for the whole film. Press again to stop. Play and Render video do this by themselves.", "btn:Make permanent": "Turns the moment at the playhead into ordinary models you can edit, light and export.", "btn:To keyframes": "Writes the moves of solid objects onto the Motion timeline, where you can change them.",
  "sim.kind": "Still keeps the object where it is. " + KINDS.map((k) => LABEL[k] + ": " + PH.KINDS[k].help).join(" "), "sim.all": "Shows every setting instead of the most used ones.", "sim.seaOn": "Replaces the flat water with waves that foam, carry floating things and make rings. Switches the flat ground off so the water is deep.", "sim.gravity": "How strongly things fall. Earth is 9.8, the Moon 1.6."
}, ...KINDS.flatMap((k) => [Object.fromEntries(PH.KINDS[k].params.map((p) => ["sim." + k + "." + p[0], p[6]])), Object.fromEntries(Object.keys(PH.LOOKS[k]).map((n) => ["look." + k + "." + n, "Starting settings: " + n.toLowerCase() + "."]))]),
  Object.fromEntries(PH.SEA.map((p) => ["sim.sea." + p[0], p[6]])), Object.fromEntries(Object.keys(PH.LOOKS.sea).map((n) => ["look.sea." + n, "A ready-made sea: " + n.toLowerCase() + "."])));
