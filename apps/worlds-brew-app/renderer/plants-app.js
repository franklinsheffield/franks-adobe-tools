// Pixel Scape plants in the window: the Plants card, growing them again when a setting changes, and the wind.
// The engine is engine/plants.js. A plant or a whole field is an ordinary model with o.plant = its settings, replaced, never changed.
// app.js calls createPlants(h), tune(false) while a dial moves, tune(true) after every change and settle() at the start of every
// commit. Desktop app only: in the web build plants are models that stand still.
import * as THREE from "three";
import { worldHooks } from "./view3d.js";

const load = window.require;   // not "req": web/build.js bundles everything a renderer file asks for by that name
let PL = null;

/* ---------- the wind: a plant's points bend with the time of the picture ---------- */
const calm = (o) => o.sim && o.sim.on !== false;   // physics has it
function restore(rec) { const n = rec.node, m = n.userData.wind; if (!m) return; if (n.geometry === m.geo) n.geometry = m.own; m.geo.dispose(); n.userData.wind = null; }
function blow(world, sc) {
  let any = false;
  for (const [o, rec] of world.nodes) {
    const n = rec.node; if (!o.plant && !n.userData.wind) continue; if (!n.isMesh || calm(o) || !PL.moves(o, sc)) { restore(rec); continue; } let m = n.userData.wind; any = true;
    if (m && n.geometry !== m.geo && n.geometry !== m.own) { m.geo.dispose(); m = null; }   // the model itself was grown again
    if (!m) {   // the same surface with points of its own
      const own = n.geometry, geo = new THREE.BufferGeometry(); for (const k in own.attributes) if (k !== "position") geo.setAttribute(k, own.attributes[k]);
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(own.attributes.position.array.length), 3).setUsage(THREE.DynamicDrawUsage)); geo.boundingBox = own.boundingBox; geo.boundingSphere = own.boundingSphere.clone(); geo.boundingSphere.radius *= 1.3; m = n.userData.wind = { own, geo, pts: null };
    }
    n.geometry = m.geo; m.pts = PL.swayed(o, sc, world.waveT || 0, m.pts); const f = o.mesh.f, A = m.geo.attributes.position, p = A.array, a = m.pts;
    for (let i = 0, w = 0; i < f.length; i++, w += 3) { const v = f[i] * 3; p[w] = a[v]; p[w + 1] = a[v + 1]; p[w + 2] = a[v + 2]; } A.needsUpdate = true;
  }
  if (any && !world.windDispose) { const was = world.dispose; world.windDispose = true; world.dispose = function () { for (const rec of this.nodes.values()) restore(rec); was.call(this); }; }
}
worldHooks.sync.push((world, sc) => { if (PL) blow(world, sc); });
worldHooks.moving.push((sc) => !!PL && sc.objs.some((o) => o.plant && !calm(o) && PL.moves(o, sc)));
// the live view: big fields skip frames instead of slowing the window down
worldHooks.tick.push((world, sc) => { if (!PL) return; const now = performance.now(); if (now < (world.windNext || 0)) return; blow(world, sc); const spent = performance.now() - now; world.windNext = now + spent * 3; });

/* ---------- leaves and bark: the pictures of plantskin.js as textures, made once for each kind ---------- */
const skins = new Map();
function skin(kind) {
  if (skins.has(kind)) return skins.get(kind); const SK = load("../engine/plantskin.js"), k = SK.skin(kind); let out = null;
  if (k) { const tex = (d, colour) => { const t = new THREE.DataTexture(d, k.w, k.h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    out = { map: tex(k.rgba, true), normal: tex(k.normal, false), gain: 1 / new THREE.Color().setRGB(SK.WHITE, 0, 0, THREE.SRGBColorSpace).r }; }
  skins.set(kind, out); return out;
}

/* h = { scene(), selected(), add(model, half, material), select(o), commit(), changed(kind), say(text, isError), follow(o, was), time() } */
export function createPlants(h) {
  PL = load("../engine/plants.js"); worldHooks.skin = skin; const CT = load("../engine/controls.js"), ED = load("../engine/editor.js"), copy = (x) => JSON.parse(JSON.stringify(x));
  let work = {}, from = null, stills = 0; const view = { how: "One" }, is = (o) => !!o && o.type === "mesh" && !!o.plant, me = () => (is(h.selected()) ? h.selected() : null);

  // the ground under a field, in the field's own directions and size. Nothing grows under water, except reeds near the shore
  function ground(o, s, k) {
    const sc = h.scene(), base = ED.groundY(sc), a = (o.ry || 0) * Math.PI / 180, c = Math.cos(a), d = Math.sin(a), hills = sc.objs.filter((q) => q.type === "terrain"), low = s.kind === "Reeds" ? 0.5 : 0;
    return (x, z) => { const wx = o.x + (x * c + z * d) * k * (o.sx || 1), wz = o.z + (z * c - x * d) * k * (o.sz || 1); let y = null; for (const q of hills) { const t = CT.terrainY(q, wx, wz); if (t != null && (y == null || t > y)) y = t; } if (y == null) { if (sc.water && !sc.ground) return s.kind === "Reeds" ? base / k : null; y = 0; } return sc.water && y < base - low ? null : y / k; };
  }
  function put(o, s, draft) {
    const was = Object.assign({}, o), k = o.s / (o.plant.half || o.s), r = PL.build(draft && s.quality !== "Draft" ? Object.assign({}, s, { quality: "Draft" }) : s, ground(o, s, k));
    o.mesh = r.model; o.s = r.half * k; o.y = +(r.mid * k * (o.sy || 1)).toFixed(3); r.settings.quality = s.quality; o.plant = Object.assign({}, r.settings, { half: r.half, at: spot(o) }); if (o.edit) { delete o.edit; r.notes.push("The point and face edits were taken off, because it grew again."); }
    if (!from || from.o !== o) from = { o, was }; if (r.notes.length && !draft) h.say(r.notes.join(" ")); return r;
  }
  const spot = (o) => [o.x, o.z, o.ry || 0, +(o.s).toFixed(4)].join();

  function dials() { const o = me(); if (!o) return PL.DEFAULTS; if (work.o !== o || work.src !== o.plant) work = { o, src: o.plant, m: copy(PL.settings(o.plant)), sig: JSON.stringify(PL.settings(o.plant)), rough: false }; return work.m; }
  function tune(done) {
    const o = me(); if (!o || work.o !== o || work.src !== o.plant) return; const sig = JSON.stringify(work.m); if (sig === work.sig && !(done && work.rough)) return; const was = JSON.parse(work.sig), m = work.m;
    if (Object.keys(m).every((k) => k === "sway" || m[k] === was[k]) && !work.rough) { o.plant = Object.assign({}, o.plant, { sway: m.sway }); work.src = o.plant; work.sig = sig; return; }   // only the wind: nothing to grow
    try { put(o, copy(m), !done); work = { o, src: o.plant, m: Object.assign(m, PL.settings(o.plant)), rough: !done }; work.sig = JSON.stringify(m); } catch (err) { h.say(String(err.message || err), true); if (done) { h.changed("val"); work = {}; } else work.sig = sig; }
  }
  function settle() { if (!from) return; const { o, was } = from; from = null; if (h.scene().objs.includes(o)) h.follow(o, was); }
  function change(fn) { const o = me(); if (!o) return; fn(dials()); tune(true); h.commit(); h.changed("val"); }

  function add(kind, field) {
    const K = PL.KINDS[kind], s = PL.settings(Object.assign({ kind, seed: 1 + h.scene().objs.length * 7 % 97 }, field ? K.field : null));
    try {
      const r = PL.build(s, null), o = h.add(r.model, r.half, "Matte"); o.smooth = false; o.vc = true; o.ry = 0; if (field) { o.x = +h.scene().cam.tx.toFixed(1); o.z = +h.scene().cam.tz.toFixed(1); } o.plant = Object.assign({}, r.settings, { half: r.half });
      try { put(o, s); } catch (err) { h.scene().objs.splice(h.scene().objs.indexOf(o), 1); throw err; } from = null; h.select(o); h.commit(); h.changed("val"); h.say((field ? r.n.toLocaleString("en-US") + " plants. " : kind + " added. ") + "Change it in the Plants card."); return o;
    } catch (err) { h.say(String(err.message || err), true); return null; }
  }
  const press = (kind) => add(kind, view.how === "Area");
  const again = () => change((m) => { m.seed = m.seed % 9999 + 1; });
  const replant = () => { const o = me(); if (!o) return; try { put(o, PL.settings(o.plant)); h.commit(); h.changed("val"); h.say("The plants stand on the ground again."); } catch (err) { h.say(String(err.message || err), true); } };
  const moved = () => { const o = me(); return !!o && !!o.plant.at && o.plant.at !== spot(o); };
  function fixed() { const o = me(); if (!o) return; delete o.plant; h.commit(); h.changed("val"); h.say("This is an ordinary model now, without wind."); }
  // the ray tracer reads models, not the live view: hand it the plants as the wind holds them now
  const forStill = (data) => (data.objs.some((o) => is(o) && PL.moves(o, data)) ? Object.assign({}, data, { objs: data.objs.map((o) => { const v = is(o) && !calm(o) ? PL.swayed(o, data, h.time()) : null; if (!v) return o; const n = Object.assign({}, o, { mesh: Object.assign({}, o.mesh, { id: "wind" + ++stills, v }) }); delete n._mk; delete n._mv; return n; }) }) : data);
  return { PL, is, view, dials, tune, settle, change, add, press, again, replant, moved, fixed, forStill };
}

// the Inspector's Plants card. k = { el, btn, live, selected() }
export function plantsCard(ui, k) {
  const { card, sliderRow, segGroup, row, hexField, showIf, bind } = ui, { el, btn, live } = k, PL = live.PL, on = () => live.is(k.selected()), only = (n, fn) => { showIf(n, fn); return n; }, m = () => live.dials(), head = (text) => el("div", { class: "lbl3", text });
  const columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }), even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); }, wrap = (...n) => el("div", { class: "row wrap" }, n);
  const kind = (n) => { const b = btn(n, () => live.press(n)); ui.helpAt(b, { key: "plant." + n, name: n, kind: "button" }); return b; };
  const colour = row("Leaf colour", hexField(() => m().leafCol || "", (v) => { m().leafCol = v || ""; }, true)); ui.helpAt(colour, { key: "pl.leafCol", name: "Leaf colour", kind: "colour" });
  const hint = el("div", { class: "hint" }); bind(() => { hint.textContent = on() ? "" : "Pick a plant. Everything grows in front of the camera and stands on the ground or on a mountain."; hint.style.display = on() ? "none" : ""; });
  return card("Plants", [
    hint, wide(2, segGroup("plv.how", [{ v: "One", l: "One plant" }, { v: "Area", l: "Fill an area" }])), even(3, Object.keys(PL.KINDS).map(kind)),
    only(head("THE SELECTED PLANTS"), on), only(wrap(sliderRow("Plants", "pl.count", 1, 3000, 1, ""), sliderRow("Area", "pl.area", 0, 60, 0.5, "")), on), only(wrap(sliderRow("Height", "pl.size", 0.1, 4, 0.05, "x"), sliderRow("Variety", "pl.vary", 0, 100, 1, "%")), on),
    only(wrap(sliderRow("Leaves", "pl.lush", 0, 100, 1, "%")), () => on() && ["Bush", "Oak", "Birch"].includes(m().kind)), only(wide(4, segGroup("pl.season", PL.SEASONS.map((v) => ({ v, l: v })))), on), only(colour, on),
    only(wrap(sliderRow("Sway", "pl.sway", 0, 100, 1, "%"), sliderRow("Steepest slope", "pl.steep", 5, 90, 1, " deg")), on), only(wide(3, segGroup("pl.quality", [{ v: "Draft", l: "Light" }, { v: "Normal", l: "Normal" }, { v: "High", l: "Dense" }])), on),
    only(even(3, [btn("Grow another", live.again), btn("Set on ground", live.replant), btn("Make a model", live.fixed)]), on), only(el("div", { class: "hint", text: "You moved these. Press Set on ground to fit them to the slope here." }), () => on() && live.moved())
  ]);
}

const TALL = { Grass: "a tuft of grass", Meadow: "grass with flowers", Reeds: "tall reeds with brown heads. They also grow at the water's edge", Fern: "a fern", Bush: "a leafy bush", Oak: "a broad tree", Birch: "a slim tree with white bark", Pine: "a pine tree", Palm: "a palm tree" };
export const PLANTS_HELP = Object.assign({
  "tab:Plants": "Grass, flowers, bushes and trees that move in the wind.", "card:Plants": "Grass, flowers, bushes and trees that move in the wind.", "plv.how": "One plant, or a whole area of them.",
  "pl.count": "How many plants grow here.", "pl.area": "How far the plants spread from the middle, in scene units.", "pl.size": "How tall they are, compared with a normal plant of this kind.", "pl.vary": "How much the plants differ in height.", "pl.lush": "How full of leaves it is.",
  "pl.season": "Colours of the season. Spring brings blossom and Autumn turns leaves on bushes, oaks and birches. Dry works on all of them.", "pl.leafCol": "Your own leaf colour. Empty uses the colours of the season.", "pl.sway": "How far these plants bend. The wind itself is set in the Light step, on the Weather card.", "pl.steep": "Nothing grows on ground steeper than this.", "pl.quality": "How much detail goes into the plants. Dense looks best and renders slower.",
  "btn:Grow another": "Grows different plants with the same settings.", "btn:Set on ground": "Fits the plants to the ground where they are now, for example after moving them.", "btn:Make a model": "Turns the plants into an ordinary model. They no longer move, and these settings go away.", "shelf.plants": "Adds one plant in front of the camera.", "shelf.fields": "Fills the area in front of the camera."
}, Object.fromEntries(Object.entries(TALL).map(([k, v]) => ["plant." + k, "Adds " + v + "."])));
