// Pixel Scape particle effects in the window: the Particles card. The engine is engine/particles.js, the drawing is particles3d.js.
// An effect lives on an object or a lamp in o.emit, replaced, never changed. Desktop app only.
import "./footsteps3d.js";   // before the particles: its steps kick up dust
import { setBody } from "./particles3d.js";
import { bodyAt, filmTime } from "./char-app.js";

/* h = { scene(), selected(), select(o), commit(), changed(kind), say(text, isError), addLamp() } */
export function createParticles(h) {
  const PT = window.require("../engine/particles.js"); setBody(bodyAt, filmTime); let work = {};
  const me = () => h.selected() || null, is = () => !!(me() && me().emit), limbs = () => { const o = me(), r = o && o.rig && o.rig.creature; return r ? r.limbs : []; };
  function press(kind) {   // on the selected thing, or on a small new lamp in front of the camera
    let o = me(); if (!o || o.type === "terrain") { o = h.addLamp(); if (/fire/i.test(kind) || kind === "Sparks") Object.assign(o, { col: "#FF8A3C", pow: 60, range: 5 }); else o.pow = 0; o.glow = false; h.select(o); }
    const jaw = limbs().findIndex((q) => q.role === "jaw"), claw = limbs().findIndex((q) => q.role === "claw"), old = o.emit, extra = PT.KINDS[kind].from === "Limb" ? (jaw >= 0 ? { limb: jaw } : claw >= 0 ? { limb: claw } : { from: "Middle" }) : o.type === "light" && PT.KINDS[kind].from === "Surface" ? { from: "Middle", area: 0.6 } : {};
    o.emit = PT.make(kind, Object.assign(extra, old ? { start: old.start, stop: old.stop } : null)); work = {}; h.commit(); h.changed("val"); h.say(kind + " added. Its settings are in the Particles card."); return o;
  }
  function off() { const o = me(); if (!o || !o.emit) return; delete o.emit; work = {}; h.commit(); h.changed("val"); h.say("Particles removed"); }
  function dials() { const o = me(), e = o && o.emit; if (!e) return PT.make("Embers"); if (work.src !== e) work = { src: e, m: Object.assign({}, e, { place: e.from === "Limb" ? "limb:" + e.limb : e.from }) }; return work.m; }
  function tune() { const o = me(); if (!o || !o.emit || work.src !== o.emit) return; const m = Object.assign({}, work.m), p = /^limb:(\d+)$/.exec(m.place || ""); m.from = p ? "Limb" : m.place || m.from; if (p) m.limb = +p[1]; delete m.place; const n = PT.clean(m); if (n && JSON.stringify(n) !== JSON.stringify(o.emit)) { const keep = work.m; o.emit = n; work = { src: n, m: keep }; } }
  const placed = () => { tune(); h.commit(); h.changed("val"); };
  return { PT, me, is, limbs, press, off, dials, tune, placed };
}

// the Inspector's Particles card. k = { el, btn, live }
export function particlesCard(ui, k) {
  const { card, sliderRow, segGroup, row, hexField, checkRow, showIf, bind, clear } = ui, { el, btn, live } = k, on = () => live.is(), only = (n, fn) => { showIf(n, fn); return n; }, m = () => live.dials(), head = (text) => el("div", { class: "lbl3", text });
  const columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }), even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); }, wrap = (...n) => el("div", { class: "row wrap" }, n);
  const kind = (n) => { const b = btn(n, () => live.press(n)); ui.helpAt(b, { key: "bit." + n, name: n, kind: "button" }); bind(() => b.classList.toggle("on", on() && m().kind === n)); return b; };
  const hex = (label, key) => { const r = row(label, hexField(() => m()[key], (v) => { m()[key] = v; }, false)); ui.helpAt(r, { key: "em." + key, name: label, kind: "colour" }); return r; };
  const from = el("select", { "data-key": "em.place" }), fromRow = row("Comes from", from); ui.helpAt(fromRow, { key: "em.place", name: "Comes from", kind: "menu" });
  bind(() => { const o = live.me(), list = [["Middle", "Its middle"]].concat(o && o.type === "mesh" ? [["Surface", "All over it"]] : [], live.limbs().map((q, i) => ["limb:" + i, "Tip: " + q.name])), sig = JSON.stringify(list); if (from.__sig !== sig) { from.__sig = sig; clear(from); list.forEach(([v, l]) => from.appendChild(el("option", { value: v, text: l }))); } from.value = m().place || "Middle"; });
  from.addEventListener("change", () => { m().place = from.value; live.placed(); });
  return card("Particles", [
    el("div", { class: "hint", text: "Embers, sparks, smoke and fire. They come off the selected object or lamp. With nothing selected they get a place of their own, which you can move." }), even(3, Object.keys(live.PT.KINDS).map(kind)),
    only(head("THIS EFFECT"), on), only(fromRow, on), only(wrap(sliderRow("In the air", "em.count", 1, live.PT.MAX, 1, ""), sliderRow("Lasts for", "em.life", 0.1, 20, 0.05, " s")), on), only(wrap(sliderRow("Bit size", "em.size", 0.005, 4, 0.005, ""), sliderRow("Ends at", "em.grow", 0, 12, 0.05, "x")), on),
    only(wide(4, segGroup("em.push", live.PT.PUSH.map((v) => ({ v, l: v })))), on), only(wrap(sliderRow("Push", "em.speed", 0, 20, 0.05, ""), sliderRow("Spread", "em.spread", 0, 180, 1, " deg")), on), only(wrap(sliderRow("Rises or falls", "em.lift", -15, 15, 0.05, ""), sliderRow("Air drag", "em.drag", 0, 6, 0.05, "")), on),
    only(wrap(sliderRow("Eddies", "em.swirl", 0, 5, 0.05, ""), sliderRow("Takes the wind", "em.wind", 0, 3, 0.05, "x")), on), only(wrap(sliderRow("Start area", "em.area", 0, 60, 0.05, ""), sliderRow("Strength", "em.glow", 0, 4, 0.05, "")), on), only(wrap(hex("New colour", "col"), hex("Old colour", "col2")), on),
    only(wrap(sliderRow("Begins at", "em.start", 0, 60, 0.05, " s"), sliderRow("Ends after", "em.stop", 0, 60, 0.05, " s")), on), only(checkRow("All at once", "em.burst"), on), only(even(1, [btn("Remove particles", live.off)]), on)
  ]);
}

const WHAT = { "Lava fountain": "glowing lava thrown up that falls back in arcs", Rubble: "stones flung out by a blow", Embers: "glowing specks that drift up", Sparks: "bright sparks that fly out and fall", Ash: "grey flakes that sink through the air", Dust: "soft clouds of dust along the ground", Fireflies: "slow lights that blink", Magic: "a shimmer all over the object", Campfire: "a small fire", "Fire breath": "a jet of fire, from a creature's mouth when it has one", Smoke: "a column of smoke", Shockwave: "one ring of dust, for an impact" };
export const PARTICLES_HELP = Object.assign({
  "tab:Particles": "Embers, sparks, ash, dust, smoke and fire.", "card:Particles": "Embers, sparks, ash, dust, smoke and fire.", "em.place": "Where they start. A creature with bones can use the tip of any limb, such as its jaw.", "em.count": "How many are in the air at once.", "em.life": "How long each one lasts.", "em.size": "How large each one starts.", "em.grow": "How large it is at the end, compared with the start.", "em.push": "The way they set off. Ahead follows the object or the limb.",
  "em.speed": "How fast they set off.", "em.spread": "How wide they fan out.", "em.lift": "Above 0 they rise like heat, below 0 they fall.", "em.drag": "How soon the air slows them.", "em.swirl": "Makes them wander.", "em.wind": "How much the wind takes them. The wind is set in the Light step, on the Weather card.", "em.area": "How far from the middle they start.", "em.glow": "How bright, or for smoke, dust and ash how thick.", "em.col": "Colour when new.", "em.col2": "Colour at the end of its life.",
  "em.start": "The moment in the film when they begin.", "em.stop": "The moment in the film when no more come. 0 means they never stop.", "em.burst": "One burst instead of a stream.", "btn:Remove particles": "Takes this effect off."
}, Object.fromEntries(Object.entries(WHAT).map(([k, v]) => ["bit." + k, "Adds " + v + "."])));
