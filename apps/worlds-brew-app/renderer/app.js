// Pixel Scape (PX-10) desktop app: the window's UI.
// Library (scenes, drag-and-drop assets, object list) | live GPU viewport + control pads | Inspector tabs,
// with a render bar along the bottom. The scene is the same plain data the Photoshop plugin uses.
import { createWorkspace, STEPS } from "./workspace.js";
import { Viewport, snapshot } from "./view3d.js";
import { axisGizmo, palette } from "./ux.js";
import { renderGPU, passPictures } from "./gpurender.js";
import * as BR from "./bridge-app.js";
import * as LIB from "./library-app.js";
import * as TLAB from "./terrainlab.js";
import { createTexPaint } from "./texpaint.js";
import * as KIT from "./kitlib-app.js";
import { createMotion } from "./motion-app.js";
import { createCamPath, CAMPATH_HELP } from "./campath.js";
import { createMeshEdit, modelCard, editDefaults, MODEL_HELP } from "./meshedit.js";
import { createPhysics, physicsCard, PHYSICS_HELP } from "./physics-app.js";
import { createChars, movesCard, MOVES_HELP } from "./char-app.js";
import { createText, textCard, TEXT_HELP } from "./text-app.js";
import { createFur, furCard, furBrush, FUR_HELP } from "./furpanel.js";
import { createMood, moodCard, MOOD_HELP } from "./mood-app.js";
import { createMusic, musicCard, isMusic, MUSIC_HELP } from "./music-app.js";
import { createPlants, plantsCard, PLANTS_HELP } from "./plants-app.js";
import { createCreatures, creatureCard, CREATURE_HELP } from "./creature-app.js";
import { createFootsteps, footstepsCard, FOOTSTEPS_HELP } from "./footsteps-app.js";
import { createParticles, particlesCard, PARTICLES_HELP } from "./particles-app.js";
import { createGame, gameCards, GAME_HELP, PIECES } from "./game-app.js";
import { createBlender } from "./blender-app.js";
import { createLabLink } from "./lablink-app.js";
import { overWeather } from "./weather3d.js";
import { createPicture, pictureCard, PICTURE_HELP } from "./picture-app.js";
import { createSculptLive, sculptCard, sculptDefaults, SCULPT_HELP } from "./sculptlive.js";
import { MeshoptDecoder } from "./vendor/meshopt_decoder.module.js";

const req = window.require;
const { ipcRenderer } = req("electron");
const S = req("../engine/scene.js");
const E = req("../engine/engine.js");
const ED = req("../engine/editor.js");
const PK = req("../engine/packs.js");
const CT = req("../engine/controls.js");
const PNG = req("../engine/kit/png.js");
const { createUI, el, clear } = req("../engine/kit/ui.js");
const { pressGlow } = req("../engine/kit/layout.js");
const HELP = Object.assign(req("./help-app.js"), SCULPT_HELP, MODEL_HELP, PHYSICS_HELP, TEXT_HELP, PICTURE_HELP, MOVES_HELP, MOOD_HELP, FUR_HELP, PLANTS_HELP, CREATURE_HELP, PARTICLES_HELP, FOOTSTEPS_HELP, GAME_HELP);   // hover help text for the app's own controls (shared texts come from engine/kit/help-text.js)
const SC = req("./scaletools.js");
const SF = req("../engine/surface.js");
const LENS = req("../engine/lens.js"), MOOD_LIST = req("../engine/mood.js").MOODS;
const VIDEO = "./video.js";   // the same for films: MP4 writer, not in the web build
const MO = req("../engine/motion.js");
const CINEMA = "./cinema.js";   // loaded on first use (its path tracer is large); the web build leaves it out
const MODELS = req("../engine/models.js");
const GB = req("../geo/build.js"), GB2 = req("../geo/buildings.js");

const WEB = !!window.__psWeb;   // the browser / Discord build (web/): no Photoshop bridge there
const desktop = window.require;   // a name of its own, so web/build.js leaves the file out of the browser build
const SHOW = WEB ? null : desktop("../engine/showcase.js");   // the cinematic ready-made scenes
const WX = req("../engine/weather.js");   // rain and snow
const APP = "Pixel Scape", CODE = "PX-10", GLOW = "#5effc8", VERSION = "0.28.0";
const BLANK = () => S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 32, haze: 12, fog: 0, fogH: 1, clouds: 30, cloud3d: 1, water: false, ground: true, waterLvl: 0,
  cam: { yaw: 30, pitch: 16, dist: 16, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [], name: "Untitled" });

// ---- state
const NONE = S.obj("sphere", 0, 0, 0, 1, "Matte");
const st = {
  scene: S.loadPreset("Chrome Garden"), sel: NONE,
  view: { gizmo: "move", step: "med", stick: true, camLock: false, libPack: WEB ? "Classic" : "Showcase", addPack: "Shapes", moveGroup: "Walk", myKind: "Textures", brush: "raise", bsize: 0.12, bpow: 0.5, lockScale: true, realH: 1.8, matchId: 0 },
  out: { quality: "final", engine: "gpu", w: 1920, h: 1080, autoSend: false },
  sculpt: sculptDefaults(),
  furb: furBrush(),   // the fur brush (furpanel.js)
  medit: editDefaults(),   // model editing (meshedit.js)
  film: { format: "mp4", blur: true }
};
let lablink = null;   // work from and to the other Labs (lablink-app.js); null in the web build
let blender = null;   // the Blender bridge (blender-app.js); null in the web build
let plants = null;   // plants and their wind (plants-app.js); null in the web build
let txt = null, pics = null;   // 3D text and logos (text-app.js), pictures to 3D (picture-app.js); null in the web build
let beasts = null, bits = null, prints = null;   // creature rigs, particle effects and footprints (creature-app.js, particles-app.js, footsteps-app.js); null in the web build
let chars = null;   // characters and their moves (char-app.js); null in the web build
let phys = null;  // physics on the timeline (physics-app.js); null in the web build
let music = null;   // the film's track (music-app.js); null in the web build
let mood = null;  // moods and light effects (mood-app.js)
let cpath = null;   // the camera path in the view (campath.js, desktop)
let mot = null;   // the motion timeline (motion-app.js); null in the web build
const hasSel = () => st.sel !== NONE && st.scene.objs.includes(st.sel);
// the selected surface layer (a stand-in when there is none, so the Surfaces dials always have something to read)
const NOLAYER = SF.layer({ name: "-" });
st.view.layI = 0;
Object.defineProperty(st, "lay", { get: () => { const Ls = hasSel() && st.sel.layers; if (!Ls || !Ls.length) return NOLAYER; st.view.layI = Math.max(0, Math.min(Ls.length - 1, st.view.layI)); return Ls[st.view.layI]; } });
const hasLay = () => st.lay !== NOLAYER;
// the lens as photographers say it: millimetres for the chosen film size (the scene keeps the field of view)
st.lens = { get mm() { return Math.round(LENS.fovToMM(st.scene.cam.fov, st.scene.camSensor)); }, set mm(v) { st.scene.cam.fov = Math.max(2, Math.min(120, LENS.mmToFov(v, st.scene.camSensor))); } };
const is = (...types) => () => hasSel() && types.includes(st.sel.type);
const refs = {};
let filePath = null, dirty = false, homeCam = null, rendering = false, cancelReq = false, finishReq = false, lastStretch = null;
const camSlots = [null, null, null];

// ---- undo: a stack of light snapshots (objects are shallow copies; meshes, images and sculpt grids are shared, never mutated)
const hist = { list: [], i: -1 };
// building together (web/multi.js, Discord D4) hooks in here: commit / loaded / sel / drag / draw, canSelect
const net = {};
const netCall = (k) => { if (net[k]) try { net[k](); } catch (err) { console.error("[multi]", err); } };
function snap() { const sc = st.scene; return { scene: Object.assign({}, sc, { cam: Object.assign({}, sc.cam), objs: sc.objs.map((o) => Object.assign({}, o, o.layers ? { layers: o.layers.map((L) => Object.assign({}, L)) } : null)) }, sc.motion ? { motion: MO.clone(sc.motion) } : null), sel: hasSel() ? st.sel.id : null }; }
function commit() { medit.settle(); if (txt) txt.settle(); if (plants) plants.settle(); if (mot) mot.record(); else MO.prune(st.scene); hist.list = hist.list.slice(0, hist.i + 1); hist.list.push(snap()); if (hist.list.length > 80) hist.list.shift(); hist.i = hist.list.length - 1; markDirty(); netCall("commit"); }
function resetHistory() { hist.list = [snap()]; hist.i = 0; }
function restore(sn) {
  const byId = new Map(st.scene.objs.map((o) => [o.id, o])), cam = st.scene.cam;
  const objs = sn.scene.objs.map((c) => { const o = byId.get(c.id) || {}; Object.keys(o).forEach((k) => { if (!(k in c) && k[0] !== "_") delete o[k]; }); return Object.assign(o, c, c.layers ? { layers: c.layers.map((L) => Object.assign({}, L)) } : null); });
  delete st.scene.motion; delete st.scene.game; Object.assign(st.scene, sn.scene, { objs, cam }, sn.scene.motion ? { motion: MO.clone(sn.scene.motion) } : null); st.sel = objs.find((o) => o.id === sn.sel) || NONE; if (mot) mot.restored(); changed("sel");
}
function undo() { if (sculpt.active) { sculpt.undo(); return; } if (hist.i > 0) { hist.i--; restore(hist.list[hist.i]); markDirty(); setStatus("Undo"); netCall("commit"); } }
function redo() { if (sculpt.active) { sculpt.redo(); return; } if (hist.i < hist.list.length - 1) { hist.i++; restore(hist.list[hist.i]); markDirty(); setStatus("Redo"); netCall("commit"); } }
function markDirty() { dirty = true; title(); }
function title() { const n = filePath ? req("path").basename(filePath) : (st.scene.name || "Untitled"); ipcRenderer.send("app:title", (dirty ? "* " : "") + n + "  -  " + APP); if (refs.docName) refs.docName.textContent = String(n).toUpperCase() + (dirty ? "  *" : ""); }

function setStatus(msg, err) { if (refs.status) { refs.status.textContent = msg; refs.status.className = "status" + (err ? " err" : ""); } if (refs.led) refs.led.set(err ? "err" : rendering ? "busy" : "ready"); }

// ---- change hub
let TP = null;   // painting on models (texpaint.js)
let fur = null;   // the fur brush (furpanel.js)
let uis = [], play = null, space = null;   // play: the Play step, space: the seven-step workspace (desktop only, workspace.js)
function changed(kind) {
  if (kind === "drag") { mood.tune(); medit.tune(); if (txt) txt.tune(false); if (plants) plants.tune(false); if (beasts) { beasts.tune(false); bits.tune(); prints.tune(); } if (chars) chars.tune(); if (phys) phys.tune(); }
  if (kind !== "drag" && kind !== "view") uis.forEach((u) => u.refreshAll());
  else if (refs.insp) refs.insp.refreshAll();
  refreshObjList();
  if (phys) phys.sync(kind);
  if (chars) chars.sync(kind);
  vp.sync(st.scene, hasSel() ? st.sel : null, st.view.gizmo); sculpt.sync(hasSel() ? st.sel : null, st.view.gizmo, st.scene.objs); medit.sync(hasSel() ? st.sel : null, st.view.gizmo, st.scene.objs);
  if (fur) fur.sync();
  if (TP) TP.sync();   // paint undo / redo, the brush ring
  if (refs.axes) refs.axes.update();
  if (space) space.sync();
  updateHint();
  if (mot) { if (kind === "view") mot.viewed(); else mot.draw(); }
  if (kind === "drag") netCall("drag");
}
function select(o) { if (o && o !== NONE && net.canSelect && !net.canSelect(o)) return;
  if (cpath) cpath.clear();
  st.sel = o || NONE; lastStretch = hasSel() ? { sx: st.sel.sx || 1, sy: st.sel.sy || 1, sz: st.sel.sz || 1 } : null; changed("sel"); netCall("sel"); }
function edited() { // a committed Inspector edit
  mood.tune(); medit.tune(); if (pics) pics.tune(); if (txt) txt.tune(true); if (plants) plants.tune(true); if (beasts) { beasts.tune(true); bits.tune(); prints.tune(); } if (chars) chars.tune(); if (phys) phys.tune();
  if (hasSel() && st.view.lockScale && lastStretch && SC.applyLock(st.sel, lastStretch)) { /* spread W / H / D */ }
  if (hasSel()) lastStretch = { sx: st.sel.sx || 1, sy: st.sel.sy || 1, sz: st.sel.sz || 1 };
  if (hasLay() && st.lay.shader && (st.lay.shader.bt !== st.lay.shader.t || st.lay.shader.bs !== st.lay.shader.size)) { try { LIB.rebake(st.lay); } catch (err) { setStatus(String(err.message || err), true); } }   // shader Time / Detail changed: bake again
  commit(); changed("val");
}
function loadScene(sc, path) { st.scene = sc; st.sel = NONE; filePath = path || null; dirty = false; if (mot) mot.loaded(); homeCam = CT.camCopy(sc.cam); resetHistory(); changed("scene"); title(); netCall("loaded"); }

// ---- colour picker: the system colour dialog through a hidden <input type="color">
function pickColor(hex) {
  return new Promise((resolve) => {
    const i = document.createElement("input"); i.type = "color"; i.value = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#ffffff";
    i.style.position = "fixed"; i.style.left = "-100px"; document.body.appendChild(i);
    i.addEventListener("change", () => { resolve(i.value.toUpperCase()); i.remove(); }); i.addEventListener("blur", () => setTimeout(() => i.remove(), 2000));
    i.click();
  });
}

// ---- viewport
const canvas = document.getElementById("vp");
const vp = new Viewport(canvas, {
  time: () => (mot ? mot.time : 0),
  onGizmoDrag(on, o) { if (on) { gz = o; if (o) { o._s0 = o.s; o._h0 = o.h; o._py0 = gizmoY; o._low = st.view.stick && o.type !== "light" && Math.abs(CT.rest(st.scene, Object.assign({}, o)).y - o.y) < 0.02; } } else { gz = null; commit(); changed("val"); } },
  onGizmoChange(o, n, mode) {
    if (!o) return;
    const r3 = (v) => +v.toFixed(3);
    if (mode === "translate") { o.x = r3(n.position.x); o.y = r3(n.position.y); o.z = r3(n.position.z); }
    else if (mode === "rotate") {
      const up = o.type === "terrain" || o.type === "light", d = 180 / Math.PI, tip = !up && Math.abs(n.rotation.x) + Math.abs(n.rotation.z) > 1e-4, q = tip ? 10 : 1;   // whole degrees upright, tenths when tipped
      const put = (k, v) => { o[k] = MO.track(st.scene.motion, o.id, k) ? MO.near(v, o[k] || 0) : v; };
      put("ry", Math.round((((n.rotation.y * d) % 360 + 360) % 360) * q) / q % 360);
      if (!up) { put("rx", Math.round(n.rotation.x * d * q) / q || 0); put("rz", Math.round(n.rotation.z * d * q) / q || 0); if (o._low) CT.rest(st.scene, o); }   // what stood on the ground stays on it
    }   // an animated turn carries on from where it is, not back through zero
    else if (mode === "scale") {
      // the centre (XYZ) handle: Three's uniform scale divides by the grab point's distance from the centre, which is ~0
      // there, so one pixel blew meshes up. Size from the pointer's up / down travel instead (up = bigger, x2 per 150 px).
      if (vp.tc.axis === "XYZ" && o.type !== "light") {
        const k = Math.pow(2, (o._py0 - gizmoY) / 150);
        o.s = r3(Math.max(o.type === "terrain" ? 0.5 : 0.02, Math.min(400, (o._s0 || o.s) * k))); if (o.type === "terrain") o.h = r3(Math.max(0.1, (o._h0 || o.h) * k));
        if (o.type !== "terrain" && st.view.stick) CT.rest(st.scene, o);
      }
      else if (o.type === "terrain") { const k = (n.scale.x + n.scale.z) / 2; o.s = r3(Math.max(0.5, (o._s0 || o.s) * k)); o.h = r3(Math.max(0.1, (o._h0 || o.h) * n.scale.y)); }
      else if (o.type !== "light") {
        const ex = o.s * (o.sx || 1), ey = o.s * (o.sy || 1), ez = o.s * (o.sz || 1), rx = n.scale.x / ex, ry = n.scale.y / ey, rz = n.scale.z / ez;
        if (Math.abs(rx - ry) < 1e-4 && Math.abs(ry - rz) < 1e-4) o.s = r3(Math.max(0.02, o.s * rx));
        else { o.sx = r3(Math.max(0.05, (o.sx || 1) * rx)); o.sy = r3(Math.max(0.05, (o.sy || 1) * ry)); o.sz = r3(Math.max(0.05, (o.sz || 1) * rz)); }
        if (st.view.stick) CT.rest(st.scene, o);
      }
    }
    changed("drag");
  },
  camera: () => { const c = mot ? mot.camera() : null; if (cpath) cpath.before(c || st.scene.cam); return c; },
  onDraw() { placeFrameGuide(); netCall("draw"); }
});
let gz = null, gizmoY = 0;
// the pointer's height, read before the gizmo handles the move (capture phase), for the centre scale handle
window.addEventListener("pointermove", (e) => { gizmoY = e.clientY; }, true); window.addEventListener("pointerdown", (e) => { gizmoY = e.clientY; }, true);
const vpwrap = document.getElementById("vpwrap");

// the render frame: the area outside the output's aspect ratio is dimmed
function placeFrameGuide() {
  let g = refs.frame; if (!g) { g = refs.frame = el("div", { class: "frameguide" }); g.style.cssText = "position:absolute;pointer-events:none;box-shadow:0 0 0 2000px rgba(0,0,0,0.45);border:1px solid rgba(94,255,200,0.6)"; vpwrap.appendChild(g); }
  const W = vpwrap.clientWidth, H = vpwrap.clientHeight, A = st.out.w / st.out.h; let w = W, h = W / A; if (h > H) { h = H; w = H * A; }
  g.style.left = (W - w) / 2 + "px"; g.style.top = (H - h) / 2 + "px"; g.style.width = w + "px"; g.style.height = h + "px";
}

// live key hints in the status bar: they follow the tool, the selection and what the pointer is over
let hover = "none";   // none | obj | empty | gizmo
function keyHints() {
  const g = st.view.gizmo, sel = hasSel(), K = (k, t) => [k, t];
  if (drag && drag.kind === "move") return [K("Shift", "lift instead"), K("Esc", "deselect after")];
  if (drag && (drag.kind === "orbit" || drag.kind === "pan")) return [K("Drag", drag.kind === "orbit" ? "orbit" : "pan"), K("Wheel", "zoom")];
  if (g === "paint" && TP) return TP.keys();
  if (g === "fur" && fur) return fur.keys();
  if (sculpt.active) return [K("Drag", "sculpt"), K("Shift", "smooth"), K("Ctrl", "invert"), K("[ ]", "brush size"), K("Alt-drag", "orbit"), K("Esc", "finish")];
  if (medit.active) return [K("Click", "pick"), K("Shift", "add"), K("1 2 3", "kind"), K("X", "extrude"), K("I", "inset"), K("V", "bevel"), K("C", "cut"), K("Esc", "finish")];
  if (g === "sculpt") return [K("Drag", "sculpt terrain"), K("Alt-drag", "orbit"), K("Right-drag", "pan"), K("W", "back to move")];
  const out = [];
  if (hover === "obj") out.push(K("Drag", g === "move" ? "move" : "select"), K("Shift-drag", "up / down"), K("Double-click", "frame it"));
  else if (hover === "empty") out.push(K("Drag", "orbit"), K("Right-drag", "pan"), K("Wheel", "zoom"), K("Click", "deselect"));
  if (sel) out.push(K("Arrows", "nudge"), K("[ ]", "spin"), K("- =", "size"), K("Del", "remove"), K("F", "frame"));
  else out.push(K("Tab", "select next"), K("A", "frame all"), K("H", "home view"));
  out.push(K("W E R B", "tools"), K(MOD + "K", "commands"));
  return out;
}
const MOD = /Mac/.test(navigator.platform) ? "\u2318" : "Ctrl+";
function updateHint() {
  const h = refs.keys; if (!h) return;
  const sig = JSON.stringify(keyHints()); if (h.__sig === sig) return; h.__sig = sig; clear(h);
  keyHints().forEach(([k, t]) => { h.appendChild(el("span", { class: "kh" }, [el("kbd", { text: k }), el("span", { text: t })])); });
}

// ---- pointer: select, drag-move, orbit / pan / zoom, sculpt
let drag = null;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
// touch: two fingers pinch to zoom and drag to pan (phones, tablets, touch screens). Runs before the handlers below.
const touchPts = new Map(); let pinch = null, touchHold = false;
const pinchInfo = () => { const [a, b] = [...touchPts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size === 2) {
    if (drag && (drag.kind === "move" || drag.kind === "lift" || drag.kind === "sculpt") && drag.moved) { commit(); changed("val"); }
    else if (drag && drag.cam) { Object.assign(st.scene.cam, drag.cam); }
    drag = null; touchHold = true; const p = pinchInfo(); pinch = Object.assign(p, { cam: Object.assign({}, st.scene.cam) });
    e.stopImmediatePropagation();
  } else if (touchHold) e.stopImmediatePropagation();
}, true);
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "touch" || !touchPts.has(e.pointerId)) return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!pinch) { if (touchHold) e.stopImmediatePropagation(); return; }
  e.stopImmediatePropagation(); if (st.view.camLock || touchPts.size < 2) return;
  const p = pinchInfo(), sc = st.scene;
  ED.pan(sc.cam, pinch.cam, p.x - pinch.x, p.y - pinch.y, canvas.width / canvas.height); CT.camZoom(sc.cam, pinch.d / p.d); changed("view");
}, true);
const touchUp = (e) => {
  if (e.pointerType !== "touch") return;
  touchPts.delete(e.pointerId);
  if (pinch && touchPts.size < 2) { pinch = null; changed("view"); }
  if (touchHold) { e.stopImmediatePropagation(); if (!touchPts.size) touchHold = false; }
};
canvas.addEventListener("pointerup", touchUp, true); canvas.addEventListener("pointercancel", touchUp, true);
canvas.addEventListener("pointerdown", (e) => {
  if (vp.tc.dragging || vp.overGizmo() || medit.over()) return;
  canvas.setPointerCapture(e.pointerId); canvas.focus();
  const sc = st.scene, hit = vp.pick(e.clientX, e.clientY), base = { x: e.clientX, y: e.clientY, moved: false, cam: Object.assign({}, sc.cam) };
  if (e.button === 2 || e.button === 1 || (e.shiftKey && !(hit && hit.obj.type !== "terrain"))) { drag = Object.assign(base, { kind: "pan" }); return; }
  if (e.altKey) { drag = Object.assign(base, { kind: "orbit" }); return; }
  if (sculpt.active || medit.active) { drag = Object.assign(base, { kind: "orbit", clickPick: st.sel }); return; }   // beside the model: look around, keep sculpting
  if (st.view.gizmo === "sculpt") {
    const t = terrainUnder(e.clientX, e.clientY);
    if (t) { t.o._undo = t.o.sculpt; drag = Object.assign(base, { kind: "sculpt", o: t.o, ref: ED.heightAt(t.o, t.u, t.v) }); sculptAt(t); return; }
  }
  if (hit && hit.obj.type !== "terrain") {
    const o = hit.obj; if (st.sel !== o) select(o);
    if (st.view.gizmo === "move" || st.view.gizmo === "sculpt") {
      const g = st.view.stick ? CT.groundHit(sc, vp.rayAt(e.clientX, e.clientY), o) : CT.planeHit(vp.rayAt(e.clientX, e.clientY), o.y);
      drag = Object.assign(base, { kind: e.shiftKey ? "lift" : "move", o, off: g ? { x: o.x - g.x, z: o.z - g.z } : { x: 0, z: 0 }, y0: o.y });
    } else drag = Object.assign(base, { kind: "click", o });
    return;
  }
  drag = Object.assign(base, { kind: "orbit", clickPick: hit ? hit.obj : null });
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) { const h = vp.overGizmo() ? "gizmo" : vp.pick(e.clientX, e.clientY), hv = h === "gizmo" ? "gizmo" : h && h.obj.type !== "terrain" ? "obj" : "empty"; if (hv !== hover) { hover = hv; updateHint(); } }
  if (!drag) { if (st.view.gizmo === "sculpt") { const t = terrainUnder(e.clientX, e.clientY); vp.setRing(t ? t.p : null, t ? st.view.bsize * 2 * t.o.s : 1); } return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; if (!drag.moved) return;
  const sc = st.scene;
  if (drag.kind === "orbit") { if (st.view.camLock) return; ED.orbit(sc.cam, drag.cam, dx, dy); changed("view"); }
  else if (drag.kind === "pan") { if (st.view.camLock) return; ED.pan(sc.cam, drag.cam, dx, dy, canvas.width / canvas.height); changed("view"); }
  else if (drag.kind === "move") {
    const ray = vp.rayAt(e.clientX, e.clientY), g = st.view.stick ? CT.groundHit(sc, ray, drag.o) : CT.planeHit(ray, drag.y0);
    if (g) { CT.placeAt(sc, drag.o, g.x + drag.off.x, g.z + drag.off.z, st.view.stick); if (!st.view.stick) drag.o.y = drag.y0; }
    changed("drag");
  } else if (drag.kind === "lift") { drag.o.y = +(drag.y0 - dy * sc.cam.dist / 400).toFixed(3); changed("drag"); }
  else if (drag.kind === "sculpt") { const t = terrainUnder(e.clientX, e.clientY, drag.o); if (t) sculptAt(t, drag.ref); }
});
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null; updateHint();
  try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ok */ }
  if (d.kind === "orbit" && !d.moved) select(d.clickPick);      // a click: select the terrain under it, or nothing
  else if ((d.kind === "move" || d.kind === "lift" || d.kind === "sculpt") && d.moved) { commit(); changed("val"); }
  else if (d.kind === "sculpt") { commit(); changed("val"); }
  else if (d.kind === "orbit" || d.kind === "pan") changed("view");
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("dblclick", (e) => { const h = vp.pick(e.clientX, e.clientY); if (h) { select(h.obj); CT.frame(st.scene, h.obj); changed("view"); } });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (st.view.camLock) return; CT.camZoom(st.scene.cam, Math.pow(1.0015, e.deltaY)); changed("view"); }, { passive: false });
canvas.addEventListener("pointerleave", () => { vp.setRing(null); hover = "none"; updateHint(); });

// ---- sculpting models by hand (sculptlive.js)
const sculpt = createSculptLive(vp, { state: st.sculpt, status: setStatus, onChange: () => uis.forEach((u) => u.refreshAll()), onLeave: () => leaveSculpt(),
  onFinish: () => { commit(); changed("val"); setStatus("Sculpt finished."); } });
// ---- editing models by points, edges and faces, and their modifiers (meshedit.js)
const medit = createMeshEdit(vp, { state: st.medit, scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), commit: () => commit(), changed: (k) => changed(k), status: setStatus,
  replaceStep: () => { if (hist.i >= 0) hist.list[hist.i] = snap(); }, onLeave: (quiet) => { st.view.gizmo = "move"; if (quiet) setTimeout(() => changed("val"), 0); else { changed("val"); setStatus("Editing finished. The model stays editable."); } } });
Object.defineProperty(st, "mod", { get: () => medit.dials() });
if (!WEB) {
  const host = { scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), select: (o) => select(o), commit: () => commit(), changed: (k) => changed(k), say: setStatus, follow: medit.follow, ipc: ipcRenderer, decode: (name, buf, max) => decodeImage(name, buf, max), place: (o, at) => CT.placeAt(st.scene, o, at.x, at.z, true),
    add: (model, half, mat) => { leaveSculpt(); const o = ED.addMesh(st.scene, model, mat), c = st.scene.cam; o.s = half; o.smooth = true; o.ry = Math.round(c.yaw || 0); ED.dropToGround(st.scene, o); return o; } };
  txt = createText(host); pics = createPicture(host); plants = createPlants(Object.assign({}, host, { time: () => (mot ? mot.time : 0) }));
  Object.defineProperty(st, "pl", { get: () => plants.dials() }); st.plv = plants.view;
  Object.defineProperty(st, "txt", { get: () => txt.dials() }); Object.defineProperty(st, "pic", { get: () => pics.dials() });
}
const showTab = (title) => { if (refs.tabs && refs.tabs.__tabs) refs.tabs.__tabs.choose(title); };
function leaveSculpt() { if (sculpt.active || medit.active) { st.view.gizmo = "move"; changed("val"); } }

function terrainUnder(cx, cy, only) {
  const ray = vp.rayAt(cx, cy); let best = null, bd = Infinity;
  for (const o of only ? [only] : st.scene.objs) { if (o.type !== "terrain") continue; const h = ED.terrainHit(o, ray); if (!h) continue; const d = Math.hypot(h.x - ray.ox, h.y - ray.oy, h.z - ray.oz); if (d < bd) { bd = d; best = { o, u: h.u, v: h.v, p: h }; } }
  return best;
}
function sculptAt(t, ref) { ED.sculpt(t.o, st.view.brush, t.u, t.v, st.view.bsize, st.view.bpow, ref); vp.setRing(t.p, st.view.bsize * 2 * t.o.s); changed("drag"); }

// ---- adding things: click a tile (in front of the camera) or drag it into the view (where it lands)
const SHAPES = [["terrain", "Terrain"], ["sphere", "Sphere"], ["cube", "Cube"], ["cylinder", "Cylinder"], ["cone", "Cone"], ["torus", "Torus"], ["light", "Light"], ["pawn", "Pawn"], ["rock", "Rock"]];
function addThing(key, at) {
  const sc = st.scene, [kind, id] = key.split(":");
  let o;
  if (kind === "shape") o = ED.addObject(sc, id);
  else { const c = sc.cam; o = PK.put(id, +(c.tx).toFixed(2), +(c.tz).toFixed(2), 1); o.vc = true; sc.objs.push(o); if (!at) { const n = sc.objs.length, a = n * 2.399963; CT.placeAt(sc, o, c.tx + Math.cos(a) * 1.5, c.tz + Math.sin(a) * 1.5, true); } }
  if (!o) return null;
  if (at) { if (o.type === "terrain") { o.x = +at.x.toFixed(2); o.z = +at.z.toFixed(2); } else CT.placeAt(sc, o, at.x, at.z, true); if (o.type === "light") o.y = +(at.y + 1.6).toFixed(2); }
  else if (o.type !== "terrain" && o.type !== "light") CT.rest(sc, o);
  select(o); commit(); setStatus("Added " + ED.label(o).toLowerCase().replace(/#\d+/, "").trim()); return o;
}
let dragKey = null, dragLib = null, dragKit = null;
vpwrap.addEventListener("dragover", (e) => {
  e.preventDefault(); vpwrap.classList.add("drop");
  const m = document.getElementById("dropmark"), r = vpwrap.getBoundingClientRect(); m.style.display = "block"; m.style.left = (e.clientX - r.left) + "px"; m.style.top = (e.clientY - r.top) + "px";
});
vpwrap.addEventListener("dragleave", () => { vpwrap.classList.remove("drop"); document.getElementById("dropmark").style.display = "none"; });
vpwrap.addEventListener("drop", async (e) => {
  e.preventDefault(); vpwrap.classList.remove("drop"); document.getElementById("dropmark").style.display = "none";
  const at = CT.groundHit(st.scene, vp.rayAt(e.clientX, e.clientY), null);
  const key = e.dataTransfer.getData("text/wb-asset") || dragKey; dragKey = null;
  if (key) { addThing(key, at); return; }
  if (dragKit) { const m = dragKit; dragKit = null; addKitModel(m, at); return; }
  if (dragLib) { const it = dragLib, h = vp.pick(e.clientX, e.clientY); dragLib = null; applyLibItem(it, h ? h.obj : null, it.kind === "Terrains" && !(h && h.obj.type === "terrain") ? at : null); return; }
  const shaderFiles = Array.from(e.dataTransfer.files || []).filter((f) => /\.(glsl|frag|fs|shader)$/i.test(f.name) && f.path);
  if (shaderFiles.length) {   // shader files dropped from Finder / Explorer: into the library, and onto the object under the pointer
    const r = await importPathsToLibrary("Shaders", shaderFiles.map((f) => f.path)); if (!r || !r.added.length) return;
    const it = LIB.list("Shaders").find((x) => x.name === r.added[0]), h = vp.pick(e.clientX, e.clientY); if (it && (h || hasSel())) applyLibItem(it, h ? h.obj : null, null); return;
  }
  for (const f of Array.from(e.dataTransfer.files || [])) {   // model files or images dropped from Finder / Explorer
    const ext = f.name.split(".").pop().toLowerCase(), buf = await f.arrayBuffer();
    if (music && isMusic(f.name)) { await music.add(f.name, new Uint8Array(buf)); showTab("Music"); } else
    if (ext === "svg" && txt) { txt.addLogo(f.name, new TextDecoder().decode(buf)); showTab("Text"); } else
    if (["obj", "stl", "glb", "gltf"].concat(chars ? "vrm" : []).includes(ext)) importModelData(f.name, buf, at);
    else if (isStudio(f.name)) await importStudioFile(f.name, buf, f.path ? req("path").dirname(f.path) : null, at);
    else if (["png", "jpg", "jpeg", "webp"].includes(ext)) { const h = vp.pick(e.clientX, e.clientY), o = h ? h.obj : hasSel() ? st.sel : null; if (o && o.type !== "light") { o.img = await decodeImage(f.name, buf); select(o); commit(); setStatus("Surface image on " + ED.label(o).toLowerCase()); } else if (pics) { if (await pics.add(f.name, buf, null, at)) showTab("Picture to 3D"); } else setStatus("Drop the image onto an object to wrap it.", true); }
  }
});

// ---- your library (0.10): textures, terrains and shaders in Documents/Pixel Scape/Library
// it = a LIB.list() entry; target = the object under the pointer (drag) or null (click: the selection); at = ground point
async function applyLibItem(it, target, at) {
  try {
    if (it.kind === "Terrains" && it.type === "geo") return await addGeoFromFolder(it.path, at);
    if (it.kind === "Terrains") {
      const hm = await LIB.loadTerrain(it, decodeImage);
      let o = target && target.type === "terrain" ? target : hasSel() && st.sel.type === "terrain" && !at ? st.sel : null;
      if (!o) { o = ED.addObject(st.scene, "terrain"); if (!o) return; if (at) { o.x = +at.x.toFixed(2); o.z = +at.z.toFixed(2); } }
      o.hmap = hm; o.sculpt = null; o.sculptV = (o.sculptV || 0) + 1; select(o); commit(); changed("val"); setStatus("Terrain from the library: " + it.name); return o;
    }
    const o = target || (hasSel() ? st.sel : null);
    if (!o || o.type === "light") { setStatus("Select an object first, or drag the " + (it.kind === "Textures" ? "texture" : "shader") + " onto one.", true); return null; }
    if (o !== st.sel) select(o);
    if (it.kind === "Textures") refs.layOps.add([SF.layer({ name: it.name.slice(0, 30), img: await LIB.picture(it.path, decodeImage, 1024), wrap: o.type === "mesh" && o.mesh.uv ? "UV" : "Box" })]);
    else refs.layOps.add(await LIB.shaderLayers(it, decodeImage, o));
    setStatus((it.kind === "Textures" ? "Texture " : "Shader ") + it.name + " on " + ED.label(o).toLowerCase().replace(/#\d+/, "").trim() + " (Surfaces card)"); return o;
  } catch (err) { setStatus(String(err.message || err), true); return null; }
}
async function importToLibrary(kind, dirs) {
  const exts = { Textures: ["png", "jpg", "jpeg", "webp"], Terrains: ["png", "jpg", "jpeg", "wbterrain"], Shaders: ["glsl", "frag", "fs", "shader"] }[kind];
  const p = await ipcRenderer.invoke("dlg:open", { title: "Import " + kind.toLowerCase() + (dirs ? " (folders)" : ""), multi: true, dirs, filters: dirs ? undefined : [{ name: kind, extensions: exts }] }); if (!p) return;
  return importPathsToLibrary(kind, p);
}
async function importPathsToLibrary(kind, paths) {
  try {
    const r = await LIB.importPaths(kind, paths); st.view.myKind = kind; await refs.drawMyLib();
    setStatus(r.added.length ? "Imported " + r.added.length + " into " + kind + (r.skipped.length ? " (skipped " + r.skipped.join(", ") + ")" : "") + ". Click one to use it, or drag it onto an object." : "Nothing to import" + (r.skipped.length ? ": " + r.skipped.join(", ") : ""), !r.added.length);
    return r;
  } catch (err) { setStatus(String(err.message || err), true); return null; }
}
async function importHeightmap() {
  if (!hasSel() || st.sel.type !== "terrain") return;
  const p = await ipcRenderer.invoke("dlg:open", { title: "Import heightmap (white = high)", filters: [{ name: "Heightmaps", extensions: ["png", "jpg", "jpeg", "wbterrain"] }] }); if (!p) return;
  const path = req("path"), it = { kind: "Terrains", type: /\.wbterrain$/i.test(p[0]) ? "terrain" : "heightmap", name: path.basename(p[0]).replace(/\.[^.]+$/, ""), path: p[0] };
  return applyLibItem(it, st.sel);
}
async function saveTerrainToLibrary() {
  if (!hasSel() || st.sel.type !== "terrain") return;
  try { const n = await LIB.saveTerrain(st.sel, st.scene.name + " terrain"); st.view.myKind = "Terrains"; await refs.drawMyLib(); setStatus("Saved to your library: Terrains / " + n); } catch (err) { setStatus(String(err.message || err), true); }
}
function rebakeShader() {
  if (!hasLay() || !st.lay.shader) return;
  try { LIB.rebake(st.lay); edited(); setStatus("Shader baked at " + st.lay.shader.t + " s, " + st.lay.shader.size + " px"); } catch (err) { setStatus(String(err.message || err), true); }
}

// ---- files
const still = (sc) => { const b = phys ? phys.forStill(sc) : sc, a = plants ? plants.forStill(b) : b; return mood.lampsAt(chars ? chars.forStill(a) : a, mot ? mot.time : 0); };   // the scene at the playhead, for the ray tracer
async function importModelData(name, buf, at, part) {   // .vrm is a .glb with a list of its bones
  if (chars) name = name.replace(/\.vrm$/i, ".glb");   // part = one of several: the caller selects, places and commits
  try {
    await MeshoptDecoder.ready;   // the 3D library's files are meshopt-compressed (gltf-transform)
    // JPEG / WebP textures inside .glb / .gltf: decode them here (the model reader only reads PNG by itself)
    const decoded = {}, pics = MODELS.gltfImages(name, buf), big = WEB ? 2048 : 4096, each = pics.length > 5 ? 2048 : big;
    for (const im of pics) if (im.mime !== "image/png") {
      try { const p = await decodeImage("tex", im.bytes.buffer.slice(im.bytes.byteOffset, im.bytes.byteOffset + im.bytes.byteLength), each); decoded[im.index] = { w: p.w, h: p.h, rgba: p.d }; } catch (e) { /* unreadable: material colour */ }
    }
    const m = ED.parseModel(name, buf, { decoded, meshopt: MeshoptDecoder, skin: big }), o = ED.addMesh(st.scene, m, "Matte");
    // one colour texture: also show it at full detail as a UV surface layer (the per-triangle colours stay underneath)
    if (m.texture) { o.layers = [SF.layer({ name: "Model texture", img: { w: m.texture.w, h: m.texture.h, d: m.texture.d, name }, wrap: "UV" })]; delete m.texture; }
    // relief, roughness, metal, glow and more than one picture: one sheet for all of it (engine/modelskin.js)
    const sk = m.sheet; if (sk) { delete m.sheet; o.layers = [SF.layer({ name: "Model texture", img: Object.assign(sk.img, { name }), pbr: Object.assign(sk.pbr, { name: name + " surface" }), nrm: true, bump: 1, wrap: "UV" })]; if (sk.glow) o.layers.push(SF.layer({ name: "Model glow", img: Object.assign(sk.glow, { name: name + " glow" }), wrap: "UV", blend: "Relief", glow: +sk.glowK.toFixed(2) })); }
    const alive = !!chars && /\.glb$/i.test(name) && chars.adopt(o, buf);
    if (part) return o;
    if (at) CT.placeAt(st.scene, o, at.x, at.z, true); select(o); commit(); changed("val"); setStatus("Imported " + name + " (" + m.tris.toLocaleString() + " triangles" + (sk ? ", " + (sk.materials > 1 ? sk.materials + " materials, " : "") + "surface " + sk.size : "") + ")" + (alive ? ". It has bones: pick moves in the Moves tab." : "")); if (alive) showTab("Moves");
    return o;
  }
  catch (err) { if (part) throw err; setStatus(String(err.message || err), true); return null; }
}
// a model from Frank's 3D library (kitlib-app.js): download, then the same import as a dropped .glb
let kitBusy = false;
async function addKitModel(m, at) {
  if (kitBusy) { setStatus("Still downloading the last model...", true); return; }
  kitBusy = true;
  try {
    setStatus("Downloading " + m.name + " (" + KIT.size(m.bytes) + ")...");
    const buf = await KIT.download(m, (got, total) => setStatus("Downloading " + m.name + ": " + Math.round((100 * got) / total) + "%"));
    const o = await importModelData(m.name.replace(/[^\w\- ()]+/g, "").trim().slice(0, 60) + ".glb", buf, at);
    if (o) setStatus("Added " + m.name + " from the 3D library" + (m.attribution ? ". Credit: " + KIT.credit(m) : " (" + m.license + ")"));
  } catch (err) { setStatus("3D library: " + String(err.message || err), true); }
  finally { kitBusy = false; }
}
async function importModel() {
  const p = await ipcRenderer.invoke("dlg:open", { title: "Import model", filters: [{ name: "3D models", extensions: ["glb", "gltf", "obj", "stl"].concat(WEB ? [] : STUDIO_IN.concat("vrm")) }] }); if (!p) return;
  const b = await ipcRenderer.invoke("fs:read", p[0]), name = req("path").basename(p[0]), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  if (isStudio(name)) await importStudioFile(name, buf, req("path").dirname(p[0]), null); else importModelData(name, buf);
}
// ---- studio file formats: FBX and USD in, USD / FBX / EXR out (studio-app.js, loaded when first used; desktop app only)
const STUDIO = "./studio-app.js", STUDIO_IN = ["fbx", "usd", "usda", "usdc", "usdz"], isStudio = (n) => !WEB && STUDIO_IN.includes(String(n).split(".").pop().toLowerCase());
async function importStudioFile(name, buf, folder, at) {
  const n0 = st.scene.objs.length;
  try {
    setStatus("Reading " + name + "..."); const r = await (await import(STUDIO)).importStudio(name, buf, folder), added = [];
    for (const m of r.models) { const o = await importModelData(m.name, m.buf, null, true); Object.assign(o, m.at); added.push(o); }
    if (at) added.forEach((o) => { o.x = +(o.x + at.x).toFixed(3); o.z = +(o.z + at.z).toFixed(3); });
    select(added[added.length - 1]); commit(); changed("val"); setStatus(["Imported " + name + ": " + added.length + (added.length === 1 ? " object" : " objects")].concat(r.notes).join(". ")); return added;
  } catch (err) { st.scene.objs.length = n0; select(null); setStatus(String(err.message || err), true); return null; }
}
const fileBase = () => (st.scene.name || "Untitled").replace(/[^\w\- ]+/g, "").trim() || "Untitled";
// a long job with the render light, Cancel on the Render button and one status line. job(hooks) -> the closing message, or null when cancelled
async function studioJob(what, job) {
  if (rendering) { cancelReq = true; return null; } if (mot) mot.stop(); leaveSculpt();
  rendering = true; cancelReq = false; refs.go.textContent = "Cancel render"; refs.meter.run(); refs.led.set("busy"); setStatus(what + "..."); vp.paused = true; const t0 = performance.now(); let msg = null, bad = false;
  try { msg = await job({ status: (s) => { refs.status.textContent = what + ": " + s; }, frame: () => {}, stop: () => (cancelReq ? "cancel" : null) }); return msg; }
  catch (err) { msg = what + " failed: " + (err.message || err); bad = true; return null; }
  finally { rendering = false; vp.paused = false; vp.dirty = true; refs.go.textContent = "Render PNG"; if (msg && !bad) refs.meter.done((performance.now() - t0) / 1000); else refs.meter.idle(); setStatus(msg || what + " cancelled", bad); }
}
async function exportScene(file, kind) {
  if (WEB) return null; const A = await import(STUDIO); if (!file) file = await ipcRenderer.invoke("dlg:save", { title: "Export scene", name: fileBase() + "." + (kind || "glb"), filters: A.EXPORTS }); if (!file) return null;
  const P = req("path"), dir = P.dirname(file), name = P.basename(file);
  return studioJob("Export", async (hooks) => {
    const files = await A.exportScene(st.scene, name, {}, hooks); if (!files) return null;
    for (const f of files) { const p = P.join(dir, f.name); if (P.dirname(p) !== dir) await ipcRenderer.invoke("fs:mkdir", P.dirname(p)); await ipcRenderer.invoke("fs:write", p, f.bytes); }
    return "Exported " + files[0].name + (files.length > 1 ? " and " + (files.length - 1) + " pictures" : "");
  });
}
async function saveEXR(file) {
  if (WEB) return null; if (st.out.engine === "ray") { setStatus("The Ray traced engine has no linear light to save. Choose GPU or Cinema next to OUTPUT.", true); return null; }
  if (!file) file = await ipcRenderer.invoke("dlg:save", { title: "Save EXR", name: fileBase() + ".exr", filters: [{ name: "OpenEXR", extensions: ["exr"] }] }); if (!file) return null;
  return studioJob("EXR", async (hooks) => {
    const r = await (await import(STUDIO)).renderEXR(st.scene, st.scene.cam, st.out.w, st.out.h, { engine: st.out.engine, quality: st.out.quality, samples: st.out.samples || 0, t: mot ? mot.time : 0 }, hooks); if (!r) return null;
    await ipcRenderer.invoke("fs:write", file, r.bytes); return "Saved " + req("path").basename(file) + ": " + st.out.w + " x " + st.out.h + ", " + (r.bytes.length / 1e6).toFixed(1) + " MB";
  });
}
async function decodeImage(name, buf, max) {
  max = max || 1024;
  const bmp = await createImageBitmap(new Blob([buf])), k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.drawImage(bmp, 0, 0, w, h);
  return { w, h, d: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), name };
}
async function loadTexture() {
  if (!hasSel()) return;
  const p = await ipcRenderer.invoke("dlg:open", { title: "Surface image", filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }] }); if (!p) return;
  const b = await ipcRenderer.invoke("fs:read", p[0]); st.sel.img = await decodeImage(req("path").basename(p[0]), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); edited(); setStatus("Surface image: " + st.sel.img.name);
}
// ---- surface layers: pictures, masks and presets
async function pickPicture(title) {
  const p = await ipcRenderer.invoke("dlg:open", { title, filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }] }); if (!p) return null;
  const b = await ipcRenderer.invoke("fs:read", p[0]); return decodeImage(req("path").basename(p[0]), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
async function loadLayerPicture(asNew) {
  if (!hasSel() || st.sel.type === "light") return; const img = await pickPicture("Layer picture"); if (!img) return;
  if (asNew || !hasLay()) refs.layOps.add([SF.layer({ name: img.name.replace(/\.\w+$/, "").slice(0, 30), img, wrap: st.sel.type === "mesh" && st.sel.mesh.uv ? "UV" : "Box" })]);
  else { st.lay.img = img; edited(); }
  setStatus("Layer picture: " + img.name);
}
async function loadLayerMask() { if (!hasLay()) return; const img = await pickPicture("Mask picture (white shows the layer)"); if (!img) return; st.lay.mimg = img; st.lay.mask = "Bitmap"; edited(); }
async function addPreset(name, saved) {
  if (!hasSel() || st.sel.type === "light") return;
  let Ls;
  if (saved) { const j = JSON.parse(await ipcRenderer.invoke("surf:load", name)); Ls = j.layers.map((L) => SF.layer(Object.assign({}, S.unpackLayer(L), { id: undefined }))); Ls.forEach((L) => { L.id = SF.layer().id; }); }
  else Ls = SF.preset(name);
  refs.layOps.add(Ls); setStatus("Added surface preset: " + name);
}
async function saveLayerPreset(name) {
  if (!hasSel() || !(st.sel.layers || []).length) return;
  name = String(name || "").trim() || (st.sel.layers[0].name + " stack");
  const json = JSON.stringify({ worldsBrewLayers: 1, layers: st.sel.layers.map((L) => S.packLayer(L)) });
  const n = await ipcRenderer.invoke("surf:save", name, json); await refs.fillPresets(); setStatus("Saved surface preset: " + n);
}
async function askSave() {
  if (!dirty) return true;
  const r = await ipcRenderer.invoke("dlg:ask", { message: "Save changes to " + (st.scene.name || "this scene") + "?", detail: "Your changes are lost if you don't save them.", buttons: ["Save", "Don't Save", "Cancel"] });
  if (r === 2) return false; if (r === 0) return await save(false); return true;
}
async function save(as) {
  leaveSculpt();
  let p = filePath;
  if (!p || as) { p = await ipcRenderer.invoke("dlg:save", { title: "Save scene", name: (st.scene.name || "Untitled").replace(/[^\w\- ]+/g, "") + ".wbscene" }); if (!p) return false; }
  const name = req("path").basename(p).replace(/\.(wbscene|json)$/i, ""); st.scene.name = name; if (filePath && p !== filePath) delete st.scene.labId;   // a copy sends films of its own
  await ipcRenderer.invoke("fs:write", p, S.toJSON(st.scene)); filePath = p; dirty = false; title(); setStatus("Saved " + req("path").basename(p)); return true;
}
async function openScene(p) {
  if (!(await askSave())) return;
  if (!p) { const r = await ipcRenderer.invoke("dlg:open", { title: "Open scene" }); if (!r) return; p = r[0]; }
  try { const b = await ipcRenderer.invoke("fs:read", p), sc = S.fromJSON(new TextDecoder().decode(b)); sc.name = sc.name || req("path").basename(p).replace(/\.\w+$/, ""); loadScene(sc, p); CT.frame(st.scene); changed("view"); setStatus("Opened " + req("path").basename(p)); }
  catch (err) { setStatus("Could not open that file: " + (err.message || err), true); }
}
async function newScene() { if (!(await askSave())) return; loadScene(BLANK()); setStatus("New scene. Drag shapes and models in from the Library."); }

// ---- render to PNG (the full-quality CPU ray tracer)
// hand control back to the window for a moment. A message (not setTimeout) so the browser can't throttle it to once a second
const yieldNow = () => new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res(); }; ch.port2.postMessage(0); });
async function renderNow() {
  leaveSculpt();
  if (rendering) { cancelReq = true; return; }
  if (mot) mot.stop(); if (phys && phys.any()) await phys.ready(); const cam = (mot && mot.camera()) || st.scene.cam, t = mot ? mot.time : 0;   // the picture you see at the playhead
  const W = Math.max(16, Math.min(8000, Math.round(st.out.w))), H = Math.max(16, Math.min(8000, Math.round(st.out.h))), ray = st.out.engine === "ray", cine = st.out.engine === "cinema" && !WEB, gpu = !ray && !cine, q = st.out.quality;
  const what = (gpu ? "GPU " : cine ? "Cinema " : "Ray traced ") + (q === "final" ? "Final" : "Draft") + " " + W + " x " + H;
  rendering = true; cancelReq = false; finishReq = false; refs.go.textContent = gpu ? "Rendering..." : "Cancel render"; refs.meter.run(); setStatus("Rendering " + what + "..."); refs.led.set("busy");
  const t0 = performance.now(); vp.paused = true;   // the live view rests while a render runs
  try {
    const r = cine ? await (await import(CINEMA)).renderCinema(st.scene, cam, W, H, { quality: q, samples: st.out.samples || 0, t }, { status: (t) => { refs.status.textContent = what + ": " + t; }, frame: (c, done, total) => showProgress(c, done, total, what), stop: () => (cancelReq ? "cancel" : finishReq ? "finish" : "") })
      : gpu ? await renderGPU(st.scene, cam, W, H, { quality: q, passes: true, t }, { status: (t) => { refs.status.textContent = what + ": " + t; } })
      : await E.render(still(st.scene), cam, W, H, { aa: q === "final" ? 2 : 1, passes: true, slice: 400 }, { yield: (p) => { refs.status.textContent = "Rendering " + what + "...  " + Math.round(p * 100) + "%"; return yieldNow(); }, cancelled: () => cancelReq });
    if (!r) { refs.meter.idle(); document.getElementById("shot").hidden = true; setStatus("Render cancelled"); return; }
    if (ray && phys && phys.shown) phys.over(r, st.scene, cam);
    if (ray) overWeather(r, st.scene, cam, t);
    if (ray) mood.over(r, st.scene, cam, t);
    const secs = (performance.now() - t0) / 1000; refs.lastRender = r; refs.lastSecs = secs; refs.meter.done(secs);
    refs.lastMeta = { scene: st.scene.name || "Scene", w: W, h: H, engine: gpu ? "gpu" : cine ? "cinema" : "ray", quality: q, app: VERSION };
    showShot(r, W, H, what); setStatus("Rendered " + what + " in " + secs.toFixed(1) + " s" + (cine ? ", " + r.samples + " samples" : ""));
    if (st.out.autoSend) await sendToPhotoshop();
  } catch (err) { refs.meter.idle(); if (cine) document.getElementById("shot").hidden = true; setStatus("Render failed: " + (err.message || err), true); }
  finally { rendering = false; vp.paused = false; vp.dirty = true; refs.go.textContent = "Render PNG"; refs.led.set("ready"); }
}
// ---- render the film: every frame at the output size, to an MP4 or a folder of PNGs
async function renderFilm(file) {
  if (rendering) { cancelReq = true; return null; } if (!mot) return null; mot.stop(); leaveSculpt(); if (MO.alive(st.scene)) MO.ensure(st.scene);
  if (!MO.moves(st.scene)) { setStatus("Nothing moves yet. Pick a camera move in the Motion card first.", true); return null; }
  if (st.out.engine === "ray") { setStatus("Films are drawn by the GPU or Cinema. Choose one of them next to OUTPUT.", true); return null; }
  if (phys && phys.any() && !(await phys.ready())) return null;
  const mp4 = st.film.format !== "png", base = (st.scene.name || "film").replace(/[^\w\- ]+/g, "");
  if (!file) file = await ipcRenderer.invoke("dlg:save", { title: mp4 ? "Save the film" : "Save the frames (a folder with this name)", name: base + (mp4 ? ".mp4" : ".png"), filters: [mp4 ? { name: "MP4 video", extensions: ["mp4"] } : { name: "PNG frames", extensions: ["png"] }] }); if (!file) return null;
  const box = document.getElementById("shot"), img = document.getElementById("shotimg"), row = box.querySelector(".shotrow"), left = el("span", { class: "lbl3 cineleft" }), secs = (s) => (s > 90 ? Math.round(s / 60) + " MIN" : Math.max(1, Math.round(s)) + " S");
  clear(row); row.appendChild(left); row.appendChild(btn("Cancel", () => { cancelReq = true; }, "Stop and throw this film away", "btn cinecancel")); left.textContent = "Starting..."; img.removeAttribute("src"); box.hidden = false;
  rendering = true; cancelReq = false; refs.go.textContent = "Cancel render"; refs.meter.run(); setStatus("Rendering the film..."); refs.led.set("busy"); vp.paused = true; let shown = 0;
  try {
    const r = await (await import(VIDEO)).renderVideo({ scene: st.scene, file, W: st.out.w, H: st.out.h, format: st.film.format, engine: st.out.engine, quality: st.out.quality, samples: st.out.samples || 0, blur: st.film.blur, audio: music ? await music.forFilm(st.scene.motion.dur) : null, before: (sc, t) => mot.hooks.forEach((f) => f(sc, t)) },
      { stop: () => cancelReq, status: (s) => { refs.status.textContent = "Film: " + s; }, frame: (c, done, total, wait) => { left.textContent = "FRAME " + done + " OF " + total + (done < total && done > 2 ? "   ABOUT " + secs(wait) + " LEFT" : ""); refs.status.textContent = "Film: frame " + done + " of " + total; const now = performance.now(); if (now - shown > 500 || done === total) { shown = now; img.src = c.toDataURL("image/jpeg", 0.85); } } });
    if (!r) { refs.meter.idle(); box.hidden = true; setStatus("Film cancelled"); return null; }
    refs.lastFilm = r; refs.meter.done(r.ms / 1000); const name = req("path").basename(r.file); clear(row);
    row.appendChild(el("span", { class: "lbl3", text: name + "   " + r.frames + " FRAMES   " + (r.bytes / 1e6).toFixed(1) + " MB" })); if (lablink && mp4) row.append(btn("Send to Lab Studio", () => lablink.film(r, "lab-studio"), "Open this film in Lab Studio to put effects on it. Render and send it again and the clip there updates, with your effects kept", "btn"), btn("Send to Mosh Lab", () => lablink.film(r, "mosh-lab"), "Open this film in Mosh Lab. Render and send it again and the clip there updates, with your layers kept", "btn")); row.appendChild(btn("Show in folder", () => ipcRenderer.invoke("app:reveal", r.file), "", "btn")); row.appendChild(btn("Close", () => { box.hidden = true; }, "", "btn"));
    setStatus("Saved " + name + ": " + r.frames + " frames in " + (r.ms / 1000).toFixed(1) + " s" + (music && music.track && !r.sound ? ", without sound: " + ((await music.sound().catch(() => null)) ? "this computer can't put music in an MP4" : "the music file is missing") : "")); return r;
  } catch (err) { refs.meter.idle(); box.hidden = true; setStatus("Film failed: " + (err.message || err), true); return null; }
  finally { rendering = false; vp.paused = false; vp.dirty = true; refs.go.textContent = "Render PNG"; refs.led.set("ready"); }
}
// ---- Photoshop bridge: renders go to Documents/Pixel Scape; the Bridge panel in Photoshop places them
async function sendToPhotoshop() {
  if (!refs.lastPics) { await renderNow(); if (!refs.lastPics || st.out.autoSend) return; }
  try {
    const r = await BR.sendRender(refs.lastPics, refs.lastMeta); refs.lastSent = r;
    setStatus("Sent to Photoshop: " + r.info.scene + " (" + r.info.w + " x " + r.info.h + "). In Photoshop, press Place as layer in the Pixel Scape Bridge panel.");
  } catch (err) { setStatus("Couldn't send to Photoshop: " + (err.message || err), true); }
}
function applyDocSize(j) {
  st.out.w = j.w; st.out.h = j.h; uis.forEach((u) => u.refreshAll()); placeFrameGuide();
  setStatus("Output matched to the Photoshop document" + (j.doc ? " " + j.doc : "") + ": " + j.w + " x " + j.h);
}
async function usePhotoshopPicture(asNew) {
  const p = refs.psPic; if (!p || !hasSel() || st.sel.type === "light") return;
  try { const img = await BR.loadPicture(p);
    if (asNew || !hasLay()) refs.layOps.add([SF.layer({ name: img.name.slice(0, 30), img, wrap: st.sel.type === "mesh" && st.sel.mesh.uv ? "UV" : "Box" })]); else { st.lay.img = img; edited(); }
    setStatus("Surface picture from Photoshop: " + img.name);
  } catch (err) { setStatus("Couldn't read the Photoshop picture: " + (err.message || err), true); }
}

// a Cinema render while it cleans up: the picture so far, and the choice to stop here
function showProgress(canvas, done, total, what) {
  const box = document.getElementById("shot"), img = document.getElementById("shotimg"), row = box.querySelector(".shotrow");
  if (box.hidden || !row.querySelector(".cineleft")) { clear(row); row.appendChild(el("span", { class: "lbl3 cineleft" })); row.appendChild(btn("Finish now", () => { finishReq = true; }, "Keep the picture as it is now", "btn")); row.appendChild(btn("Cancel", () => { cancelReq = true; }, "Throw this render away", "btn cinecancel")); }
  row.querySelector(".cineleft").textContent = what + "  " + Math.round(done / total * 100) + "%  (" + done + " OF " + total + " SAMPLES)"; img.src = canvas.toDataURL("image/jpeg", 0.9); box.hidden = false;
}
// the finished render with its passes: view each one, save the one shown or all of them
function showShot(res, W, H, what) {
  const box = document.getElementById("shot"), img = document.getElementById("shotimg"), row = box.querySelector(".shotrow"); clear(row);
  const pics = passPictures(res, { depth: true, mask: true, sky: true }), pngs = new Map();
  const png = (p) => { if (!pngs.has(p)) pngs.set(p, PNG.encodePNG(p.rgba, W, H, 4)); return pngs.get(p); };
  let cur = pics[0]; refs.lastPng = png(pics[0]); refs.lastPics = pics.map((p) => ({ name: p.name, rgba: p.rgba, get png() { return png(p); } }));
  const b = (l, fn, cls) => { const x = el("button", { class: cls || "btn", text: l }); x.addEventListener("click", fn); return x; };
  const tabs = pics.map((p) => { const x = b(p.name, () => show(p), "btn small"); x.__p = p; return x; });
  function show(p) { cur = p; img.src = PNG.dataURL(p.rgba, W, H, 4); tabs.forEach((t) => t.classList.toggle("on", t.__p === p)); }
  const base = (st.scene.name || "render").replace(/[^\w\- ]+/g, "");
  const suffix = (p) => (p === pics[0] ? "" : "-" + p.name.toLowerCase().replace(/\s+/g, "-"));
  row.appendChild(el("span", { class: "lbl3", text: what + "  PNG" })); tabs.forEach((t) => row.appendChild(t));
  row.appendChild(b("Save PNG...", async () => { const p = await ipcRenderer.invoke("dlg:save", { title: "Save " + cur.name.toLowerCase(), name: base + suffix(cur) + ".png", filters: [{ name: "PNG image", extensions: ["png"] }] }); if (!p) return; await ipcRenderer.invoke("fs:write", p, png(cur)); setStatus("Saved " + req("path").basename(p)); }));
  row.appendChild(b("Save all passes...", async () => { const p = await ipcRenderer.invoke("dlg:save", { title: "Save the render and its passes", name: base + ".png", filters: [{ name: "PNG image", extensions: ["png"] }] }); if (!p) return;
    const stem = p.replace(/\.png$/i, ""); for (const q of pics) await ipcRenderer.invoke("fs:write", stem + suffix(q) + ".png", png(q)); setStatus("Saved " + pics.length + " PNGs: " + req("path").basename(stem) + "*.png"); }));
  if (!WEB) row.appendChild(b("Send to Photoshop", () => sendToPhotoshop()));
  if (lablink) row.appendChild(b("Send to Lab Studio", () => lablink.picture(refs.lastPics, { w: W, h: H }, "lab-studio")));
  row.appendChild(b("Close", () => { box.hidden = true; }));
  show(pics[0]); box.hidden = false;
}

// key, fill and rim softboxes, sized for the selected object
function studioLights() {
  const o = hasSel() && st.sel.type !== "light" ? st.sel : null, c = st.scene.cam, size = o ? Math.max(0.3, Math.max(...Object.values(SC.dims(o)).filter((v) => typeof v === "number")) / 2) : c.dist / 5;
  const at = o ? { x: o.x, y: o.y, z: o.z } : { x: c.tx, y: c.ty, z: c.tz }, made = LENS.threePoint(c, at, size).map((l) => S.light(l.x, l.y, l.z, l.col, l.pow, l.range, l));
  st.scene.objs.push(...made); select(made[0]); commit(); changed("val"); setStatus("Studio lights added: key, fill and rim" + (o ? " around " + ED.label(o).toLowerCase() : ""));
}
// ---- UI building blocks
const btn = (l, fn, t, cls) => { const b = el("button", { class: cls || "btn small", text: l, title: t || "" }); b.addEventListener("click", fn); return b; };
// a button that repeats while held
function holdBtn(label, fn, title) {
  const b = el("button", { class: "btn wbpadbtn", text: label, title: title || "" }); let t = null, n = 0;
  const stop = () => { if (t) { clearTimeout(t); t = null; if (n) { commit(); changed("val"); } } };
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); n = 0; const go = () => { fn(); n++; changed("drag"); t = setTimeout(go, n === 1 ? 380 : 70); }; go(); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((k) => b.addEventListener(k, stop));
  return b;
}
const gap = () => el("div", {});
function cross(cap, l, r, u, d, extra) { return el("div", { class: "wbcross" }, [gap(), u, gap(), l, extra || gap(), r, gap(), d, gap(), el("div", { class: "wbcap", text: cap })]); }

// ---- header
function buildTop(ui) {
  const top = document.getElementById("top"), h = ui.brand.header({ title: APP, code: CODE }); refs.led = h; h.node.classList.add("slim");
  refs.docName = el("span", { class: "docname" });
  top.appendChild(h.node);
  top.appendChild(el("div", { class: "menu" }, [refs.docName, btn("New", () => newScene()), btn("Open...", () => openScene()), btn("Save", () => save(false)), btn("Save as...", () => save(true)),
    btn("Import model...", () => importModel(), "Add a .glb, .gltf, .obj, .stl, .fbx or .usd model"), btn("Terrain Lab...", () => openTerrainLab(), "Build a real 3D terrain from satellite data (Cmd/Ctrl+T)"), btn("Undo", () => undo()), btn("Redo", () => redo()),
    ...(WEB ? [] : [btn("Send to Photoshop", () => sendToPhotoshop(), "Send the last render (or render now) with its passes; the Pixel Scape Bridge panel in Photoshop places it as a layer group"),
      ui.brand.toggle("Auto-send", "out.autoSend")])]));
}

// ---- library: scenes, add (drag and drop), objects
async function openReady(pk, name) {
  if (!(await askSave())) return;
  if (pk === "Showcase") { setStatus("Growing " + name + "..."); await new Promise((q) => setTimeout(q, 30)); }   // so the line shows before the work starts
  loadScene(pk === "Showcase" ? SHOW.make(name) : pk === "Classic" ? S.loadPreset(name) : PK.loadMap(pk, name)); setStatus("Loaded " + name);
}
function buildLibrary(ui) {
  const lib = document.getElementById("lib"), { card, segGroup, row, bind, showIf } = ui;
  const list = (SHOW ? SHOW.NAMES : []).map((name) => ["Showcase", name]).concat(Object.keys(S.PRESETS).map((name) => ["Classic", name]));
  PK.PACKS.forEach((pk) => Object.keys(PK.MAPS[pk]).forEach((name) => list.push([pk, name])));
  const cells = list.map(([pk, name]) => {
    const img = el("img", {}), c = el("div", { class: "wbcell", title: "Load " + name }, [img, el("div", { class: "wbname", text: name })]);
    c.addEventListener("click", () => openReady(pk, name)); if (pk === "Showcase") img.src = "showcase/" + name.toLowerCase().replace(/ /g, "-") + ".jpg";
    c.__pk = pk; c.__name = name; c.__img = img; showIf(c, () => st.view.libPack === pk); return c;
  });
  refs.cells = cells;
  bind(() => cells.forEach((c) => c.classList.toggle("on", c.__name === st.scene.name)));
  lib.appendChild(card("Scenes", [row("", segGroup("view.libPack", (SHOW ? [{ v: "Showcase", l: "Showcase" }] : []).concat([{ v: "Classic", l: "Classic" }],PK.PACKS.map((p) => ({ v: p, l: p }))))), el("div", { class: "wbgrid" }, cells)]));
  // add tiles
  const tiles = [];
  const tile = (key, label, pack) => {
    const img = el("img", {}), t = el("div", { class: "wbtile", draggable: "true", title: label + ": drag into the view, or click to add in front of the camera" }, [img, el("div", { text: label })]);
    t.addEventListener("dragstart", (e) => { dragKey = key; e.dataTransfer.setData("text/wb-asset", key); e.dataTransfer.effectAllowed = "copy"; try { e.dataTransfer.setDragImage(img, 28, 28); } catch (err) { /* ok */ } });
    t.addEventListener("click", () => addThing(key)); t.__key = key; t.__img = img; t.__pack = pack; showIf(t, () => st.view.addPack === pack); tiles.push(t); return t;
  };
  const grid = el("div", { class: "wbtiles" });
  SHAPES.forEach(([k, l]) => grid.appendChild(tile("shape:" + k, l, "Shapes")));
  PK.PACKS.forEach((pk) => PK.assets(pk).forEach((a) => grid.appendChild(tile("asset:" + a.id, a.name, pk))));
  refs.tiles = tiles;
  const count = el("div", { class: "hint" }); bind(() => { count.textContent = tiles.filter((t) => t.__pack === st.view.addPack).length + " items. Drag one into the view, or click it."; });
  lib.appendChild(card("Add", [row("", segGroup("view.addPack", [{ v: "Shapes", l: "Shapes" }].concat(PK.PACKS.map((p) => ({ v: p, l: p }))))), count, grid].concat(txt ? [el("div", {}, [el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px", marginTop: "6px" } }, [btn("Add 3D text", () => { txt.addText(); showTab("Text"); }), btn("Add a logo...", async () => { if (await txt.openLogo()) showTab("Text"); }), btn("Picture, lines...", async () => { if (await pics.pick("Hard lines")) showTab("Picture to 3D"); }), btn("Picture, depth...", async () => { if (await pics.pick("Shaded depth")) showTab("Picture to 3D"); })])])] : [])));
  // Frank's 3D library: ~6,800 free models from the web-pipeline-kit site (kitlib-app.js)
  const kitGrid = el("div", { class: "wbtiles wbkit" }), kitCount = el("div", { class: "hint", text: "Search ~6,800 free models (CC0 / CC BY)." });
  const kitQ = el("input", { type: "search", class: "num wide", placeholder: "Search: tree, ship, chair...", title: "Words to look for in the model names, tags and vibes", "data-key": "view.kitQ" });
  const kitCat = el("select", { "data-key": "view.kitCat", title: "Kind of model" }); kitCat.appendChild(el("option", { value: "", text: "All kinds" }));
  const kitMore = btn("More", () => drawKit(true), "Show more matches"); kitMore.style.display = "none";
  let kitHits = [], kitShown = 0, kitTimer = null;
  const drawKit = async (more) => {
    let idx; try { idx = await KIT.load(); } catch (err) { kitCount.textContent = "The 3D library can't be reached right now (" + String(err.message || err) + ")."; return; }
    if (kitCat.options.length === 1) idx.categories.forEach(([c, n]) => kitCat.appendChild(el("option", { value: c, text: c + " (" + n + ")" })));
    if (!more) { kitHits = KIT.search(kitQ.value, kitCat.value); kitShown = 0; clear(kitGrid); }
    const next = kitHits.slice(kitShown, kitShown + 24); kitShown += next.length;
    next.forEach((m) => {
      const img = el("img", { alt: "", loading: "lazy" }), t = el("div", { class: "wbtile wbkititem", draggable: "true", title: m.name + " (" + m.category + ", " + KIT.size(m.bytes) + ", " + m.license + (m.author ? ", " + m.author : "") + "): click to add in front of the camera, or drag into the view" }, [img, el("div", { text: m.name.slice(0, 18) })]);
      img.addEventListener("error", () => { t.classList.add("nopic"); });   // no preview: the tile shows the name in its place
      img.src = KIT.thumbURL(m);
      t.addEventListener("dragstart", (e) => { dragKit = m; e.dataTransfer.setData("text/wb-kit", m.id); e.dataTransfer.effectAllowed = "copy"; try { e.dataTransfer.setDragImage(img, 28, 28); } catch (err) { /* ok */ } });
      t.addEventListener("click", () => addKitModel(m, null));
      kitGrid.appendChild(t);
    });
    kitCount.textContent = kitHits.length ? kitHits.length.toLocaleString() + " models. Click one to add it, or drag it into the view." : "No models match. Try fewer words.";
    kitMore.style.display = kitShown < kitHits.length ? "" : "none";
  };
  kitQ.addEventListener("input", () => { clearTimeout(kitTimer); kitTimer = setTimeout(() => drawKit(false), 250); });
  kitCat.addEventListener("change", () => drawKit(false));
  refs.drawKit = drawKit;
  kitQ.style.width = "100%"; kitQ.style.boxSizing = "border-box"; kitCat.style.width = "100%";
  lib.appendChild(card("3D library", [kitQ, kitCat, kitCount, kitGrid, kitMore]));
  setTimeout(() => drawKit(false), 0);
  // your own library: Textures / Terrains / Shaders (Documents/Pixel Scape/Library)
  const myGrid = el("div", { class: "wbtiles wbmylib" }), myCount = el("div", { class: "hint" });
  let myItems = [];
  const drawMyLib = async () => {
    const kind = st.view.myKind; myItems = LIB.root() ? LIB.list(kind) : []; clear(myGrid);
    myItems.forEach((it, i) => {
      const img = el("img", {}), lab = el("div", { text: it.name.slice(0, 18) }), t = el("div", { class: "wbtile wblibitem", draggable: "true", "data-lib": kind + ":" + it.name, title: it.name + ": click to use on the selection, or drag it onto an object" }, [img, lab]);
      if (it.thumb) img.src = it.thumb;
      else if (it.type === "terrain") LIB.loadTerrain(it, decodeImage).then((hm) => { img.src = LIB.terrainThumb(hm); }).catch(() => {});
      else if (it.type === "glsl") req("fs").promises.readFile(it.path, "utf8").then((code) => { img.src = LIB.picURL(LIB.bakeGLSL(code, 96, 0, it.name)); }).catch((err) => { t.classList.add("bad"); lab.textContent = "! " + it.name.slice(0, 16); t.title = it.name + ": this shader doesn't compile (click to see why)"; t.dataset.err = String(err.message || err); });
      t.addEventListener("dragstart", (e) => { dragLib = it; e.dataTransfer.setData("text/wb-lib", String(i)); e.dataTransfer.effectAllowed = "copy"; try { e.dataTransfer.setDragImage(img, 28, 28); } catch (err) { /* ok */ } });
      t.addEventListener("click", () => applyLibItem(it, null, null));
      myGrid.appendChild(t);
    });
    myCount.textContent = myItems.length ? myItems.length + " " + kind.toLowerCase() + ". Click one to use it on the selection, or drag it onto an object." : "No " + kind.toLowerCase() + " yet. Import files or a whole folder.";
  };
  refs.drawMyLib = drawMyLib; refs.myLibItems = () => myItems;
  const kindSeg = segGroup("view.myKind", [{ v: "Textures", l: "Textures" }, { v: "Terrains", l: "Terrains" }, { v: "Shaders", l: "Shaders" }]);
  kindSeg.addEventListener("click", () => setTimeout(drawMyLib, 0));
  lib.appendChild(card("My library", [row("", kindSeg), el("div", { class: "row wrap" }, [
    btn("Import files...", () => importToLibrary(st.view.myKind, false), "Copy pictures, heightmaps or shader files into your library"),
    btn("Import folder...", () => importToLibrary(st.view.myKind, true), "Copy every usable file in a folder (and its sub-folders); a folder of material maps becomes one shader"),
    btn("Show folder", () => { if (LIB.root()) ipcRenderer.invoke("app:reveal", LIB.dir(st.view.myKind)); }, "Open the library folder in Finder / Explorer")]), myCount, myGrid]));
  refs.objList = el("div", { class: "wbobjs" });
  lib.appendChild(card("Objects", [refs.objList, el("div", { class: "hint", text: "Click to select. Tab / Shift-Tab steps through, Esc deselects, Delete removes." })]));
}
function refreshObjList() {
  const box = refs.objList; if (!box) return;
  const objs = st.scene.objs, sig = objs.map((o) => o.id).join(",") + "|" + (hasSel() ? st.sel.id : "");
  if (box.__sig === sig) return; box.__sig = sig; clear(box);
  objs.forEach((o) => { const r = el("div", { class: "wbobj" + (o === st.sel ? " on" : "") }, [el("span", { text: o.type === "mesh" ? (o.mesh.name || "Model") : o.type[0].toUpperCase() + o.type.slice(1) }), el("span", { class: "k", text: "#" + o.id })]); r.addEventListener("click", () => select(o)); box.appendChild(r); });
  if (!objs.length) box.appendChild(el("div", { class: "hint", text: "Nothing in the scene yet." }));
}
// library pictures, drawn on the GPU a few at a time so the window stays responsive
async function drawLibrary() {
  const wait = () => new Promise((r) => setTimeout(r, 0));
  for (const t of refs.tiles) {
    const [kind, id] = t.__key.split(":"); let sc, cam;
    if (kind === "shape") { [sc, cam] = ED.iconScene(id); }
    else { sc = { sky: "Noon", sunAz: 210, sunAlt: 40, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: false, waterLvl: 0, objs: [PK.put(id, 0, 0, 1)], cam: { yaw: 28, pitch: 16, dist: 5, fov: 40, tx: 0, ty: 0, tz: 0 } }; CT.frame(sc); sc.cam.dist *= 0.8; cam = sc.cam; }
    t.__img.src = snapshot(S.withDefaults(sc), cam, 112, 112); await wait();
  }
  for (const c of refs.cells) { if (c.__pk === "Showcase") continue; const sc = c.__pk === "Classic" ? S.loadPreset(c.__name) : PK.loadMap(c.__pk, c.__name); c.__img.src = snapshot(sc, sc.cam, 242, 136); await wait(); }
}

// ---- control pads under the view
function buildPads(ui) {
  const pad = document.getElementById("pad"), sc = () => st.scene, step = () => CT.STEP[st.view.step] || CT.STEP.med, sel = () => (hasSel() ? st.sel : null);
  const onSel = (fn) => () => { const o = sel(); if (o) fn(o); };
  const nudge = (dir) => onSel((o) => CT.nudge(sc(), o, dir, st.view.step, st.view.stick));
  const objPad = el("div", { class: "wbpad" }, [
    el("div", { class: "wbpadtitle ctitle", text: "OBJECT" }),
    el("div", { class: "wbprow" }, [
      cross("MOVE", holdBtn("<", nudge("left"), "Left (camera relative)"), holdBtn(">", nudge("right"), "Right"), holdBtn("^", nudge("fwd"), "Away from camera"), holdBtn("v", nudge("back"), "Towards camera")),
      el("div", { class: "wbcol" }, [holdBtn("UP", nudge("up"), "Raise (Page Up)"), holdBtn("DN", nudge("down"), "Lower (Page Down)"), el("div", { class: "wbcap", text: "HEIGHT" })]),
      el("div", { class: "wbcol" }, [holdBtn("<)", onSel((o) => CT.spin(o, -1, st.view.step)), "Spin left ( [ )"), holdBtn("(>", onSel((o) => CT.spin(o, 1, st.view.step)), "Spin right ( ] )"), el("div", { class: "wbcap", text: "SPIN" })]),
      el("div", { class: "wbcol" }, [holdBtn("+", onSel((o) => CT.grow(sc(), o, 1, st.view.step, st.view.stick)), "Bigger ( = )"), holdBtn("-", onSel((o) => CT.grow(sc(), o, -1, st.view.step, st.view.stick)), "Smaller ( - )"), el("div", { class: "wbcap", text: "SIZE" })])
    ]),
    el("div", { class: "wbprow" }, [ui.segGroup("view.step", [{ v: "fine", l: "Fine" }, { v: "med", l: "Medium" }, { v: "big", l: "Big" }]), ui.brand.toggle("Stick to ground", "view.stick")])
  ]);
  const cam = (fn) => () => { if (st.view.camLock) return; fn(sc().cam); };
  const camPad = el("div", { class: "wbpad" }, [
    el("div", { class: "wbpadtitle ctitle", text: "CAMERA" }),
    el("div", { class: "wbprow" }, [
      cross("ORBIT", holdBtn("<", cam((c) => CT.camOrbit(c, step().orbit, 0))), holdBtn(">", cam((c) => CT.camOrbit(c, -step().orbit, 0))), holdBtn("^", cam((c) => CT.camOrbit(c, 0, step().orbit))), holdBtn("v", cam((c) => CT.camOrbit(c, 0, -step().orbit)))),
      cross("PAN", holdBtn("<", cam((c) => CT.camPan(c, -step().move * 2, 0))), holdBtn(">", cam((c) => CT.camPan(c, step().move * 2, 0))), holdBtn("^", cam((c) => CT.camPan(c, 0, step().move * 2))), holdBtn("v", cam((c) => CT.camPan(c, 0, -step().move * 2)))),
      el("div", { class: "wbcol" }, [holdBtn("UP", cam((c) => CT.camPan(c, 0, 0, step().move))), holdBtn("DN", cam((c) => CT.camPan(c, 0, 0, -step().move))), el("div", { class: "wbcap", text: "RAISE" })]),
      el("div", { class: "wbcol" }, [holdBtn("+", cam((c) => CT.camZoom(c, step().zoom)), "Zoom in"), holdBtn("-", cam((c) => CT.camZoom(c, 1 / step().zoom)), "Zoom out"), el("div", { class: "wbcap", text: "ZOOM" })])
    ]),
    el("div", { class: "wbprow" }, CT.VIEWS.map(([v, l]) => btn(l, () => { CT.camView(sc().cam, v); changed("view"); }))),
    el("div", { class: "wbprow" }, [btn("Frame all", () => { CT.frame(sc()); changed("view"); }, "A"), btn("Frame selected", () => { if (hasSel()) { CT.frame(sc(), st.sel); changed("view"); } }, "F"), btn("Home", () => { if (homeCam) { CT.camSet(sc().cam, homeCam); changed("view"); } }, "H"),
      ...camSlots.map((_, i) => { const b = btn("View " + (i + 1), () => { if (camSlots[i]) { CT.camSet(sc().cam, camSlots[i]); changed("view"); setStatus("View " + (i + 1)); } else { camSlots[i] = CT.camCopy(sc().cam); b.classList.add("on"); setStatus("Saved this view as View " + (i + 1) + " (Alt-click to overwrite)"); } }, "Click to save, then click to return. Alt-click overwrites.");
        b.addEventListener("click", (e) => { if (e.altKey) { camSlots[i] = CT.camCopy(sc().cam); b.classList.add("on"); } }); return b; }),
      ui.brand.toggle("Lock camera", "view.camLock")])
  ]);
  pad.appendChild(objPad); pad.appendChild(camPad);
}
function buildToolbar(ui) {
  const tb = document.getElementById("toolbar");
  tb.appendChild(el("span", { class: "lbl3", text: "TOOL" }));
  tb.appendChild(ui.segGroup("view.gizmo", [{ v: "move", l: "Move  W" }, { v: "rotate", l: "Rotate  E" }, { v: "scale", l: "Scale  R" }, { v: "sculpt", l: "Sculpt  B" }, { v: "paint", l: "Paint  P" }].concat(WEB ? [] : [{ v: "edit", l: "Edit  M" }])));
  const sel = el("span", { class: "docname" }); ui.bind(() => { sel.textContent = ED.label(hasSel() ? st.sel : null); }); tb.appendChild(sel);
}

// ---- Inspector
const LIGHT_SW = [["Warm", "#FFC27A"], ["White", "#FFFFFF"], ["Cool", "#9CC8FF"], ["Mint", "#5EFFC8"], ["Pink", "#FF4FD8"], ["Red", "#FF4A3D"], ["Amber", "#FFB000"], ["Violet", "#A070FF"]];
const WATER_SW = [["Deep", "#05171F"], ["Ocean", "#0A3A5C"], ["Tropic", "#0FA3A0"], ["Lagoon", "#2BD9B0"], ["Swamp", "#2E3B1A"], ["Ink", "#020308"]];
const WATER_LOOKS = { Calm: { waveH: 0, ripple: 0.4, foam: 0, clarity: 10, waterRefl: 110 }, Lake: { waveH: 0.08, waveSize: 1.5, ripple: 1, foam: 10, clarity: 30, waterRefl: 100 }, Sea: { waveH: 0.35, waveSize: 2.2, ripple: 1.4, foam: 35, clarity: 15, waterRefl: 100 }, Storm: { waveH: 0.9, waveSize: 3, ripple: 2.4, foam: 70, clarity: 0, waterRefl: 80 } };
function buildInspector(ui) {
  const box = document.getElementById("insp"), { card, sliderRow, segGroup, selectRow, checkRow, showIf, bind, row } = ui;
  const only = (node, fn) => { showIf(node, fn); return node; };
  const none = (text) => only(el("div", { class: "hint", text }), () => !hasSel());
  const matOpts = Object.keys(S.MATS).map((m) => ({ v: m, l: m }));
  const notLight = () => hasSel() && st.sel.type !== "light";
  const objCard = card("Object", [
    none("Click an object in the view, or drag one in from the Library."),
    only(el("div", { class: "row wrap" }, [sliderRow("Left/right", "sel.x", -60, 60, 0.1, ""), sliderRow("Height", "sel.y", -5, 40, 0.1, ""), sliderRow("Back/front", "sel.z", -80, 60, 0.1, "")]), hasSel),
    only(el("div", { class: "row wrap" }, [sliderRow("Spin", "sel.ry", 0, 359, 1, " deg")]), notLight),
    only(el("div", { class: "row wrap" }, [sliderRow("Lean", "sel.rx", -180, 180, 1, " deg"), sliderRow("Roll", "sel.rz", -180, 180, 1, " deg")]), () => notLight() && st.sel.type !== "terrain"),
    only(selectRow("Material", "sel.mat", matOpts, () => { st.sel.refl = null; }), notLight),
    only(checkRow("Hidden in renders", "sel.hide"), () => notLight() && st.sel.type !== "terrain"),
    only(el("div", { class: "row wrap" }, [btn("Drop to ground", () => { CT.rest(st.scene, st.sel); edited(); }), btn("Frame", () => { CT.frame(st.scene, st.sel); changed("view"); }), btn("Duplicate", () => { select(ED.duplicate(st.scene, st.sel)); commit(); }), btn("Delete", () => { ED.remove(st.scene, st.sel); select(null); commit(); })]), hasSel)
  ]);
  // Scale: overall size, width / height / depth stretch with a proportion lock, real-world size, quick sizes, match
  const sizeLine = el("div", { class: "wbsize" }); bind(() => { sizeLine.textContent = notLight() ? SC.sizeText(st.sel) : ""; });
  const realIn = el("input", { type: "text", class: "num wide", title: "Height in metres", "data-key": "sel.realH" }); bind(() => { if (document.activeElement !== realIn && notLight()) realIn.value = String(SC.dims(st.sel).h); });
  realIn.addEventListener("change", () => { const v = parseFloat(realIn.value); if (v > 0 && notLight()) { SC.setHeight(st.scene, st.sel, v, st.view.stick); edited(); } });
  const matchSel = el("select", { "data-key": "sel.match" }); bind(() => { clear(matchSel); matchSel.appendChild(el("option", { value: "", text: "Match size of..." })); st.scene.objs.forEach((o) => { if (o !== st.sel && o.type !== "light") matchSel.appendChild(el("option", { value: String(o.id), text: (o.type === "mesh" ? o.mesh.name : o.type) + " #" + o.id })); }); });
  matchSel.addEventListener("change", () => { const t = st.scene.objs.find((o) => String(o.id) === matchSel.value); if (t && notLight()) { SC.match(st.scene, st.sel, t, st.view.stick); edited(); setStatus("Matched the height of " + ED.label(t).toLowerCase()); } matchSel.value = ""; });
  const scaleCard = card("Scale", [
    none("Select an object to size it."),
    only(sizeLine, notLight),
    only(el("div", { class: "row wrap" }, [sliderRow("Size", "sel.s", 0.05, 40, 0.05, "")]), () => notLight() && st.sel.type !== "terrain"),
    only(el("div", { class: "row wrap" }, [sliderRow("Width", "sel.sx", 0.1, 10, 0.01, "x"), sliderRow("Height", "sel.sy", 0.1, 10, 0.01, "x"), sliderRow("Depth", "sel.sz", 0.1, 10, 0.01, "x")]), () => notLight() && st.sel.type !== "terrain"),
    only(el("div", { class: "row wrap" }, [sliderRow("Footprint", "sel.s", 0.5, 60, 0.1, ""), sliderRow("Peak", "sel.h", 0.2, 30, 0.1, "")]), is("terrain")),
    only(ui.brand.toggle("Lock proportions", "view.lockScale"), () => notLight() && st.sel.type !== "terrain"),
    only(row("Real height", realIn, el("span", { class: "lbl3", text: " m" })), notLight),
    only(el("div", { class: "row wrap" }, SC.REAL.map(([l, m]) => btn(l, () => { SC.setHeight(st.scene, st.sel, m, st.view.stick); edited(); setStatus(l + " height: " + m + " m"); }, m + " m tall"))), notLight),
    only(el("div", { class: "row wrap" }, [btn("x0.5", () => { SC.mul(st.scene, st.sel, 0.5, st.view.stick); edited(); }), btn("x0.9", () => { SC.mul(st.scene, st.sel, 0.9, st.view.stick); edited(); }), btn("x1.1", () => { SC.mul(st.scene, st.sel, 1.1, st.view.stick); edited(); }), btn("x2", () => { SC.mul(st.scene, st.sel, 2, st.view.stick); edited(); }),
      btn("Reset stretch", () => { SC.resetStretch(st.scene, st.sel, st.view.stick); edited(); }), btn("Fit to ground", () => { CT.rest(st.scene, st.sel); edited(); })]), notLight),
    only(row("", matchSel), notLight),
    only(el("div", { class: "hint", text: "1 unit = 1 metre. Or press R and drag the handles in the view: the centre box scales evenly, the coloured boxes stretch one side." }), notLight)
  ]);
  const surf = () => hasSel() && st.sel.type !== "terrain" && st.sel.type !== "light";
  const texName = el("span", { class: "lbl2" }); bind(() => { texName.textContent = surf() && st.sel.img ? "IMAGE  " + String(st.sel.img.name || "").slice(0, 22).toUpperCase() : "NO IMAGE"; });
  const custom = () => surf() && st.sel.mat === "Custom";
  const matCard = card("Material", [
    none("Select an object to edit its surface."),
    only(el("div", { class: "hint", text: "Mountains paint themselves: layered rock on the walls, rubble below, plants on gentle ground, snow up high. Presets below only tint them." }), is("terrain")),
    only(row("Ground", segGroup("sel.tlook", ["Alpine", "Desert", "Volcanic", "Arctic"].map((p) => ({ v: p, l: p })))), is("terrain")),
    only(el("div", { class: "row wrap" }, [sliderRow("Snow line", "sel.snow", 0, 100, 1, "%")]), is("terrain")),
    only(el("div", { class: "lbl3", text: "FINISHES" }), surf),
    only(el("div", { class: "row wrap" }, Object.keys(S.FINISHES).map((n) => btn(n, () => { S.finish(st.sel, n); edited(); setStatus(n); }))), surf),
    only(selectRow("Preset", "sel.mat", matOpts, () => { st.sel.refl = null; }), surf),
    only(row("Colour", ui.hexField(() => (surf() ? st.sel.pcol : "#C8C8C8"), (v) => { if (surf()) st.sel.pcol = v; })), custom),
    only(el("div", { class: "row wrap" }, [sliderRow("Metal", "sel.pmet", 0, 1, 0.01, ""), sliderRow("Roughness", "sel.prough", 0, 1, 0.01, ""), sliderRow("Lacquer", "sel.pcoat", 0, 1, 0.01, "")]), custom),
    only(el("div", { class: "row wrap" }, [sliderRow("Glass", "sel.pglass", 0, 1, 0.01, ""), sliderRow("Bend", "sel.pior", 1, 2.3, 0.01, ""), sliderRow("Velvet", "sel.psheen", 0, 1, 0.01, ""), sliderRow("Glow", "sel.pglow", 0, 20, 0.1, "")]), custom),
    only(el("div", { class: "lbl3", text: "LIGHT THROUGH IT" }), custom), only(el("div", { class: "row wrap" }, [sliderRow("Light in", "sel.ptrans", 0, 1, 0.01, ""), sliderRow("Depth", "sel.pdeep", 1, 100, 1, "%")]), custom),
    only(row("Inside", ui.hexField(() => (surf() && st.sel.pscat) || "#FF7A4A", (v) => { if (surf()) st.sel.pscat = v; })), () => custom() && st.sel.ptrans > 0),
    only(row("Pattern", segGroup("sel.pat", ["None", "Marble", "Wood", "Grid", "Noise"].map((p) => ({ v: p, l: p })))), surf),
    only(el("div", { class: "row wrap" }, [sliderRow("Hue", "sel.hue", 0, 359, 1, " deg")]), () => surf() && !custom()),
    only(el("div", { class: "row wrap" }, [sliderRow("Tex scale", "sel.ts", 0.1, 5, 0.05, "x"), sliderRow("Bump", "sel.bump", 0, 1, 0.01, "")]), surf),
    only(el("div", { class: "lbl3", text: "SURFACE IMAGE" }), surf),
    only(el("div", { class: "row wrap" }, [texName, btn("Load image...", () => loadTexture(), "Wrap a PNG / JPG of your own around this object"), only(btn("Remove", () => { st.sel.img = null; edited(); }), () => surf() && !!st.sel.img)]), surf),
    only(el("div", { class: "hint", text: "Tip: drop a PNG or JPG from Finder straight onto an object in the view." }), surf)
  ]);
  const triLine = el("div", { class: "lbl3" }); bind(() => { triLine.textContent = is("mesh")() ? String(st.sel.mesh.name).toUpperCase() + "  -  " + st.sel.mesh.tris.toLocaleString() + " TRIANGLES" : ""; });
  const meshCard = card("Mesh", [
    triLine, checkRow("Smooth shading", "sel.smooth"),
    only(checkRow("Model colours", "sel.vc"), () => is("mesh")() && !!st.sel.mesh.tc),
    el("div", { class: "row wrap" }, [sliderRow("Displace", "sel.disp", 0, 0.4, 0.01, "")]),
    el("div", { class: "row wrap" }, [btn("Stand upright", () => { const M = req("../engine/models.js"); st.sel.mesh = M.upright(st.sel.mesh); st.sel._mk = null; ED.dropToGround(st.scene, st.sel); edited(); }, "For Z-up files (3D-print exports)"), btn("Import model...", () => importModel())])
  ]);
  showIf(meshCard, is("mesh"));
  const textC = txt ? textCard(ui, { el, btn, live: txt, selected: () => (hasSel() ? st.sel : null) }) : null, picC = pics ? pictureCard(ui, { el, btn, live: pics, selected: () => (hasSel() ? st.sel : null) }) : null;
  const shapeCard = card("Shape", [
    el("div", { class: "lbl3", text: "SURFACE" }),
    el("div", { class: "row wrap" }, [sliderRow("Peak", "sel.h", 0.5, 30, 0.1, ""), sliderRow("Roughness", "sel.rough", 0.3, 0.75, 0.01, ""), sliderRow("Smoothing", "sel.erosion", 0, 8, 1, "")]),
    el("div", { class: "row wrap" }, [sliderRow("Ridges", "sel.detail", 0, 100, 1, "%"), sliderRow("Rain carving", "sel.weather", 0, 100, 1, "%")]),
    el("div", { class: "row wrap" }, [sliderRow("Terraces", "sel.terrace", 0, 14, 1, ""), sliderRow("Plateau", "sel.plateau", 0, 0.8, 0.01, ""), sliderRow("Sharpness", "sel.sharp", 0.4, 3, 0.05, "")]),
    el("div", { class: "row wrap" }, [sliderRow("Shape", "sel.seed", 0, 99, 1, "")]),
    checkRow("Crater (bowl with a rim)", "sel.crater"),
    el("div", { class: "row wrap" }, [btn("New shape", () => { st.sel.seed = Math.floor(Math.random() * 100); edited(); }), btn("Undo stroke", () => { if (st.sel._undo !== undefined) { st.sel.sculpt = st.sel._undo; st.sel._undo = undefined; st.sel.sculptV++; edited(); } }), btn("Clear sculpting", () => { ED.clearSculpt(st.sel); edited(); })]),
    el("div", { class: "lbl3", text: "HEIGHTMAP" }),
    (() => { const n = el("span", { class: "lbl2" }); bind(() => { n.textContent = is("terrain")() && st.sel.hmap ? "MAP  " + String(st.sel.hmap.name).slice(0, 22).toUpperCase() : "GENERATED  SHAPE " + (is("terrain")() ? st.sel.seed : ""); }); return n; })(),
    el("div", { class: "row wrap" }, [btn("Import heightmap...", () => importHeightmap(), "Grey picture, white = high: PNG (16-bit keeps every step), JPG, or a saved terrain"),
      only(btn("Use generated shape", () => { delete st.sel.hmap; st.sel.sculpt = null; st.sel.sculptV = (st.sel.sculptV || 0) + 1; edited(); }), () => is("terrain")() && !!st.sel.hmap),
      btn("Save to library", () => saveTerrainToLibrary(), "Keep this terrain (shape + sculpting) in My library / Terrains")]),
    el("div", { class: "lbl3", text: "BRUSH" }),
    el("div", { class: "row wrap" }, [segGroup("view.brush", ED.BRUSHES.map(([v, l]) => ({ v, l })))]),
    el("div", { class: "row wrap" }, [sliderRow("Brush size", "view.bsize", 0.03, 0.4, 0.01, ""), sliderRow("Strength", "view.bpow", 0.05, 1, 0.05, "")]),
    el("div", { class: "row wrap" }, [btn("Sculpt in the view (B)", () => { st.view.gizmo = "sculpt"; changed("view"); setStatus("Sculpt: drag on the terrain."); })])
  ]);
  showIf(shapeCard, is("terrain"));
  const sculptC = sculptCard(ui, { el, btn, live: sculpt, enter: () => { st.view.gizmo = "sculpt"; changed("val"); }, leave: leaveSculpt, selected: () => (hasSel() ? st.sel : null) });
  const modelC = WEB ? null : modelCard(ui, { el, btn, live: medit, q: st.medit, enter: () => { st.view.gizmo = "edit"; changed("val"); }, leave: () => { leaveSculpt(); setStatus("Editing finished. The model stays editable."); }, selected: () => (hasSel() ? st.sel : null), name: (o) => (o.type === "mesh" ? o.mesh.name : ED.label(o)) + " #" + o.id });
  const swatchBtn = (l, hex, set, t) => { const b = el("button", { class: "btn small wbsw", title: t || hex }, [el("span", { class: "wbdot", style: { backgroundColor: hex } }), el("span", { text: l })]); b.addEventListener("click", () => { set(hex); edited(); }); return b; };
  const lightSel = () => (is("light")() ? st.sel : null);
  const lightCard = card("Light", [
    el("div", { class: "lbl3", text: "SUN" }),
    el("div", { class: "row wrap" }, [sliderRow("Sun angle", "scene.sunAz", 0, 359, 1, " deg"), sliderRow("Sun height", "scene.sunAlt", -5, 85, 1, " deg")]),
    el("div", { class: "row wrap" }, [sliderRow("Sun bright", "scene.sunPow", 0, 300, 1, "%"), sliderRow("Sky light", "scene.ambPow", 0, 300, 1, "%"), sliderRow("Sun softness", "scene.sunSoft", 0, 12, 0.1, "x")]),
    row("Sun colour", ui.hexField(() => st.scene.sunCol || "", (v) => { st.scene.sunCol = v; }, true)),
    el("div", { class: "row wrap" }, [swatchBtn("Sky", "", (v) => { st.scene.sunCol = v; }, "The sky's own sun colour")].concat(LIGHT_SW.map(([l, h]) => swatchBtn(l, h, (v) => { st.scene.sunCol = v; })))),
    el("div", { class: "lbl3", text: "LIGHTS" }),
    el("div", { class: "row wrap" }, [btn("Studio lights", () => studioLights(), "Key, fill and rim softboxes around the selected object (or the point the camera looks at)")]),
    el("div", { class: "row wrap" }, [btn("Add light", () => { select(ED.addObject(st.scene, "light")); commit(); }), btn("Next light", () => { const L = st.scene.objs.filter((o) => o.type === "light"); if (L.length) select(L[(L.indexOf(st.sel) + 1) % L.length]); })]),
    only(el("div", { class: "hint", text: "Select a light (or add one) to set its colour, brightness and reach." }), () => !lightSel()),
    only(row("Kind", segGroup("sel.kind", LENS.LIGHT_KINDS.map((k) => ({ v: k, l: k })))), () => !!lightSel()),
    only(el("div", { class: "row wrap" }, [sliderRow("Turn", "sel.ry", 0, 359, 1, " deg"), sliderRow("Point down", "sel.tilt", -90, 90, 1, " deg")]), () => !!lightSel() && lightSel().kind !== "Bulb"),
    only(el("div", { class: "row wrap" }, [btn("Aim at view centre", () => { const c = st.scene.cam; LENS.aimLight(st.sel, c.tx, c.ty, c.tz); edited(); }, "Turns this lamp to the point the camera looks at")]), () => !!lightSel() && lightSel().kind !== "Bulb"),
    only(el("div", { class: "row wrap" }, [sliderRow("Beam", "sel.cone", 5, 160, 1, " deg"), sliderRow("Soft edge", "sel.edge", 0, 100, 1, "%")]), () => !!lightSel() && lightSel().kind === "Spot"),
    only(el("div", { class: "row wrap" }, [sliderRow("Panel width", "sel.lw", 0.1, 20, 0.1, ""), sliderRow("Panel height", "sel.lh", 0.1, 20, 0.1, "")]), () => !!lightSel() && lightSel().kind === "Area"),
    only(row("Colour", ui.hexField(() => (lightSel() ? lightSel().col : "#FFFFFF"), (v) => { if (lightSel()) lightSel().col = v; })), () => !!lightSel()),
    only(el("div", { class: "row wrap" }, LIGHT_SW.map(([l, h]) => swatchBtn(l, h, (v) => { if (lightSel()) lightSel().col = v; }))), () => !!lightSel()),
    only(el("div", { class: "row wrap" }, LENS.TEMPS.map(([l, k]) => swatchBtn(l, LENS.kelvin(k), (v) => { if (lightSel()) lightSel().col = v; }, l + ", " + k + " K"))), () => !!lightSel()),
    only(el("div", { class: "row wrap" }, [sliderRow("Brightness", "sel.pow", 0, 1500, 5, "%"), sliderRow("Reach", "sel.range", 0.5, 40, 0.5, "")]), () => !!lightSel()),
    only(el("div", { class: "row wrap" }, [sliderRow("Bulb size", "sel.s", 0.05, 1.5, 0.01, "")]), () => !!lightSel() && lightSel().kind !== "Area"),
    only(el("div", { class: "row wrap" }, [checkRow("Visible glow", "sel.glow"), checkRow("Casts shadows", "sel.shadow")]), () => !!lightSel())
  ]);
  const waterCard = card("Water", [
    checkRow("Water plane", "scene.water"),
    el("div", { class: "row wrap" }, Object.keys(WATER_LOOKS).map((k) => btn(k, () => { Object.assign(st.scene, WATER_LOOKS[k]); st.scene.water = true; edited(); setStatus(k + " water"); }))),
    el("div", { class: "row wrap" }, [sliderRow("Level", "scene.waterLvl", -3, 8, 0.05, ""), sliderRow("Wave height", "scene.waveH", 0, 1.5, 0.01, ""), sliderRow("Wave size", "scene.waveSize", 0.3, 4, 0.05, "")]),
    el("div", { class: "row wrap" }, [sliderRow("Wind", "scene.wind", 0, 359, 1, " deg"), sliderRow("Ripples", "scene.ripple", 0, 3, 0.05, ""), sliderRow("Foam", "scene.foam", 0, 100, 1, "%")]),
    el("div", { class: "row wrap" }, [sliderRow("Clarity", "scene.clarity", 0, 100, 1, "%"), sliderRow("Reflection", "scene.waterRefl", 0, 150, 1, "%")]),
    row("Colour", ui.hexField(() => st.scene.waterCol, (v) => { st.scene.waterCol = v; })),
    el("div", { class: "row wrap" }, WATER_SW.map(([l, h]) => swatchBtn(l, h, (v) => { st.scene.waterCol = v; })))
  ]);
  const skyCard = card("Sky", [
    row("", segGroup("scene.sky", Object.keys(S.SKIES).map((k) => ({ v: k, l: k })))),
    el("div", { class: "row wrap" }, [sliderRow("Haze", "scene.haze", 0, 100, 1, "%"), sliderRow("Clouds", "scene.clouds", 0, 100, 1, "%")]),
    ...(WEB ? [] : [checkRow("Deep clouds", "scene.cloud3d"), only(sliderRow("Cloud speed", "scene.cloudGo", 0, 100, 1, "%"), () => !!st.scene.cloud3d)]),
    el("div", { class: "row wrap" }, [sliderRow("Fog", "scene.fog", 0, 100, 1, "%"), sliderRow("Fog height", "scene.fogH", 0.2, 6, 0.1, "")]),
    checkRow("Ground plane", "scene.ground")
  ]);
  const wx = (o, name) => { Object.assign(st.scene, o); edited(); setStatus(name + (o.rain || o.snow ? ". A Storm or Overcast mood gives it a sky to match." : " weather")); };
  const weatherCard = WEB ? null : card("Weather", [
    el("div", { class: "row wrap" }, Object.entries(WX.LOOKS).map(([k, o]) => btn(k, () => wx(o, k)))),
    el("div", { class: "row wrap" }, [sliderRow("Rain", "scene.rain", 0, 100, 1, "%"), sliderRow("Snow", "scene.snow", 0, 100, 1, "%"), sliderRow("Wind force", "scene.wxWind", 0, 100, 1, "%")]),
    el("div", { class: "row wrap" }, [sliderRow("Wind", "scene.wind", 0, 359, 1, " deg"), sliderRow("Wet ground", "scene.wet", 0, 100, 1, "%"), sliderRow("Settled snow", "scene.snowOn", 0, 100, 1, "%")])
  ]);
  const blurOn = () => !!st.scene.camDof, sharpLine = el("div", { class: "wbsize" });
  bind(() => { const r = LENS.sharpRange(st.scene, st.scene.cam), m = (v) => (v === Infinity ? "the horizon" : v.toFixed(v < 10 ? 2 : 0) + " m"); sharpLine.textContent = "Sharp from " + m(r.near) + " to " + m(r.far); });
  const camCard = card("Camera", [
    el("div", { class: "row wrap" }, [sliderRow("Orbit", "scene.cam.yaw", 0, 359, 1, " deg"), sliderRow("Tilt", "scene.cam.pitch", -10, 89, 1, " deg"), sliderRow("Distance", "scene.cam.dist", 2, 160, 0.5, "")]),
    el("div", { class: "row wrap" }, [sliderRow("Aim height", "scene.cam.ty", -5, 30, 0.1, "")]),
    el("div", { class: "lbl3", text: "LENS" }),
    el("div", { class: "row wrap" }, LENS.LENSES.map((mm) => btn(mm + " mm", () => { st.lens.mm = mm; changed("view"); setStatus(mm + " mm lens"); }))),
    el("div", { class: "row wrap" }, [sliderRow("Lens", "lens.mm", 10, 200, 1, " mm")]),
    selectRow("Film size", "scene.camSensor", Object.keys(LENS.SENSORS).map((k) => ({ v: k, l: k }))),
    el("div", { class: "lbl3", text: "FOCUS" }),
    checkRow("Lens blur", "scene.camDof"),
    only(el("div", { class: "row wrap" }, [sliderRow("F-stop", "scene.camF", 0.7, 22, 0.1, ""), sliderRow("Miniature", "scene.camMini", 1, 40, 1, "x")]), blurOn),
    only(el("div", { class: "row wrap" }, [sliderRow("Focus at", "scene.camFocus", 0, 160, 0.1, " m")]), blurOn),
    only(el("div", { class: "row wrap" }, [btn("Focus on selected", () => { if (hasSel()) { const p = S.camBasis(st.scene.cam, 1), o = st.sel; st.scene.camFocus = +Math.hypot(o.x - p.ex, o.y - p.ey, o.z - p.ez).toFixed(2); edited(); } }, "Sharp at the selected object"), btn("Focus on view centre", () => { st.scene.camFocus = 0; edited(); }, "Sharp at the point the camera looks at, wherever it moves")]), blurOn),
    only(sharpLine, blurOn),
    only(el("div", { class: "hint", text: "Lens blur shows in Cinema renders. Big scenes stay sharp with real lenses: raise Miniature to blur them like a model photo." }), blurOn),
    el("div", { class: "lbl3", text: "PICTURE" }),
    row("Look", segGroup("scene.camLook", LENS.LOOKS.map((k) => ({ v: k, l: k })))),
    el("div", { class: "row wrap" }, [sliderRow("Exposure", "scene.camEV", -4, 4, 0.1, " EV"), sliderRow("Bloom", "scene.camBloom", 0, 100, 1, "%")]),
    el("div", { class: "hint", text: "Drag in the view: drag = orbit, right-drag = pan, wheel = zoom. " + (WEB ? "The pads under the view move" : "Nudge pads, above the view, move") + " the camera in fixed steps." })
  ]);

  // Surfaces: a stack of picture layers over the base material (wrap, tile, blend, masks, relief, shine, glow, presets)
  const canLayer = () => hasSel() && st.sel.type !== "light";
  const layList = el("div", { class: "wbobjs wblayers" });
  bind(() => {
    const Ls = canLayer() ? st.sel.layers || [] : [], sig = (canLayer() ? st.sel.id : "-") + "|" + Ls.map((L) => L.id + (L.on ? "+" : "-") + L.name + (L.img ? L.img.name : "")).join(",") + "|" + st.view.layI;
    if (layList.__sig === sig) return; layList.__sig = sig; clear(layList);
    Ls.slice().reverse().forEach((L) => { const i = Ls.indexOf(L);   // top of the list = top of the stack
      const eye = el("button", { class: "btn small wbeye" + (L.on ? " on" : ""), text: L.on ? "ON" : "OFF", title: "Show / hide this layer" });
      eye.addEventListener("click", (e) => { e.stopPropagation(); L.on = !L.on; edited(); });
      const r = el("div", { class: "wbobj" + (i === st.view.layI ? " on" : "") }, [eye, el("span", { text: " " + L.name }), el("span", { class: "k", text: L.img ? String(L.img.name).slice(0, 14) : "no picture" })]);
      r.addEventListener("click", () => { st.view.layI = i; changed("val"); }); layList.appendChild(r); });
    if (!Ls.length) layList.appendChild(el("div", { class: "hint", text: "No layers yet. Add a preset or a picture of your own." }));
  });
  const layOps = { add: (Ls) => { st.sel.layers = (st.sel.layers || []).concat(Ls); st.view.layI = st.sel.layers.length - 1; edited(); },
    move: (d) => { const Ls = st.sel.layers, i = st.view.layI, j = i + d; if (!Ls || j < 0 || j >= Ls.length) return; [Ls[i], Ls[j]] = [Ls[j], Ls[i]]; st.view.layI = j; edited(); },
    remove: () => { const Ls = st.sel.layers; if (!Ls || !Ls.length) return; Ls.splice(st.view.layI, 1); st.view.layI = Math.max(0, st.view.layI - 1); edited(); },
    dup: () => { if (!hasLay()) return; const L = Object.assign({}, st.lay, { id: SF.layer().id, name: st.lay.name + " copy" }); st.sel.layers.splice(st.view.layI + 1, 0, L); st.view.layI++; edited(); } };
  refs.layOps = layOps;
  const presetSel = el("select", { "data-key": "lay.preset" }); const fillPresets = async () => { const saved = await ipcRenderer.invoke("surf:list").catch(() => []); clear(presetSel); presetSel.appendChild(el("option", { value: "", text: "Add a preset..." }));
    SF.presetNames().forEach((n) => presetSel.appendChild(el("option", { value: "b:" + n, text: n }))); saved.forEach((n) => presetSel.appendChild(el("option", { value: "s:" + n, text: "Saved: " + n }))); };
  fillPresets(); refs.fillPresets = fillPresets;
  presetSel.addEventListener("change", async () => { const v = presetSel.value; presetSel.value = ""; if (!v || !canLayer()) return; await addPreset(v.slice(2), v[0] === "s"); });
  const presetName = el("input", { type: "text", class: "num wide", placeholder: "Preset name", title: "Name for the saved stack", "data-key": "lay.presetName" });
  const laySeg = (path, opts) => segGroup(path, opts.map((v) => ({ v, l: v })));
  const lay = (node) => only(node, hasLay), canMove = () => hasLay() && !!st.lay.img, mvKind = () => (canMove() ? SF.motion.kindOf(st.lay) : 0);
  const picName = el("span", { class: "lbl2" }); bind(() => { picName.textContent = hasLay() ? "PICTURE  " + String(st.lay.img ? st.lay.img.name : "none").slice(0, 20).toUpperCase() : ""; });
  const maskName = el("span", { class: "lbl2" }); bind(() => { maskName.textContent = hasLay() && st.lay.mask === "Bitmap" ? "MASK  " + String(st.lay.mimg ? st.lay.mimg.name : "none - load one").slice(0, 20).toUpperCase() : ""; });
  const nameIn = el("input", { type: "text", class: "num wide", title: "Layer name", "data-key": "lay.name" }); bind(() => { if (document.activeElement !== nameIn) nameIn.value = hasLay() ? st.lay.name : ""; });
  nameIn.addEventListener("change", () => { if (hasLay()) { st.lay.name = nameIn.value.slice(0, 40) || "Layer"; edited(); } });
  const psPicName = el("span", { class: "lbl2" }); bind(() => { psPicName.textContent = refs.psPic ? "FROM PHOTOSHOP  " + String(refs.psPic.name).slice(0, 18).toUpperCase() : ""; });
  const surfCard = card("Surfaces", [
    only(el("div", { class: "hint", text: "Select an object to give it surface layers." }), () => !canLayer()),
    only(layList, canLayer),
    only(el("div", { class: "row wrap" }, [presetSel, btn("Picture layer...", () => loadLayerPicture(true), "Add a layer with a PNG / JPG of your own")]), canLayer),
    only(el("div", { class: "row wrap" }, [psPicName, btn("New layer", () => usePhotoshopPicture(true), "Add a layer with the picture Photoshop sent"), only(btn("Use on this layer", () => usePhotoshopPicture(false)), hasLay)]), () => canLayer() && !!refs.psPic),
    only(el("div", { class: "hint", text: "Tip: in Photoshop, the Pixel Scape Bridge panel's Send layer button sends the active layer here as a picture." }), () => canLayer() && !refs.psPic),
    only(el("div", { class: "row wrap" }, [btn("Up", () => layOps.move(1), "Move the layer up the stack"), btn("Down", () => layOps.move(-1)), btn("Duplicate", () => layOps.dup()), btn("Delete", () => layOps.remove())]), () => canLayer() && hasLay()),
    lay(row("Name", nameIn)),
    lay(el("div", { class: "row wrap" }, [picName, btn("Change picture...", () => loadLayerPicture(false))])),
    only(el("div", { class: "lbl3", text: "SHADER" }), () => hasLay() && !!st.lay.shader),
    only(el("div", { class: "row wrap" }, [sliderRow("Time", "lay.shader.t", 0, 60, 0.1, " s"), (() => { const sz = el("select", { "data-key": "lay.shader.size" }); [256, 512, 1024, 2048].forEach((v) => sz.appendChild(el("option", { value: v, text: v + " px" }))); bind(() => { if (hasLay() && st.lay.shader) sz.value = String(st.lay.shader.size || 512); }); sz.addEventListener("change", () => { if (hasLay() && st.lay.shader) { st.lay.shader.size = +sz.value; edited(); } }); return row("Detail", sz); })(), btn("Bake", () => rebakeShader(), "Draw the shader again at this time and detail")]), () => hasLay() && !!st.lay.shader),
    lay(el("div", { class: "lbl3", text: "WRAP" })), lay(row("", laySeg("lay.wrap", SF.WRAPS))),
    lay(el("div", { class: "row wrap" }, [sliderRow("Tile", "lay.tile", 0.1, 20, 0.05, "x"), sliderRow("Turn", "lay.rot", 0, 359, 1, " deg"), sliderRow("Offset X", "lay.ox", -1, 1, 0.01, ""), sliderRow("Offset Y", "lay.oy", -1, 1, 0.01, "")])),
    only(el("div", { class: "lbl3", text: "MOVING" }), canMove), only(row("", laySeg("lay.mv", SF.motion.KINDS)), () => canMove() && !st.lay.paint), only(row("", laySeg("lay.mv", ["Still", "Pulse"])), () => canMove() && !!st.lay.paint),
    only(el("div", { class: "row wrap" }, [sliderRow("Speed", "lay.mvSpeed", -2, 2, 0.01, "x"), only(sliderRow("Direction", "lay.mvDir", 0, 359, 1, " deg"), () => mvKind() === 1), only(sliderRow("Amount", "lay.mvAmt", 0, 100, 1, "%"), () => mvKind() > 1), only(sliderRow("Waves", "lay.mvSize", 1, 8, 1, ""), () => mvKind() === 2 || mvKind() === 3)]), () => mvKind() > 0),
    lay(el("div", { class: "lbl3", text: "BLEND" })), lay(row("", laySeg("lay.blend", SF.BLENDS))),
    lay(el("div", { class: "row wrap" }, [sliderRow("Opacity", "lay.opacity", 0, 100, 1, "%")])),
    lay(el("div", { class: "lbl3", text: "MASK" })), lay(row("", laySeg("lay.mask", SF.MASKS))),
    only(el("div", { class: "row wrap" }, [sliderRow("From", "lay.lo", 0, 1, 0.01, ""), sliderRow("To", "lay.hi", 0, 1, 0.01, ""), sliderRow("Softness", "lay.soft", 0, 0.5, 0.01, "")]), () => hasLay() && (st.lay.mask === "Height" || st.lay.mask === "Slope")),
    only(el("div", { class: "row wrap" }, [maskName, btn("Load mask...", () => loadLayerMask(), "Black hides the layer, white shows it")]), () => hasLay() && st.lay.mask === "Bitmap"),
    only(ui.brand.toggle("Invert mask", "lay.inv"), () => hasLay() && st.lay.mask !== "None"),
    only(el("div", { class: "hint", text: "Height: 0 = bottom of the object, 1 = top. Slope: 0 = walls, 1 = flat ground." }), () => hasLay() && (st.lay.mask === "Height" || st.lay.mask === "Slope")),
    lay(el("div", { class: "lbl3", text: "FINISH" })),
    lay(el("div", { class: "row wrap" }, [sliderRow("Relief", "lay.bump", 0, 3, 0.01, ""), sliderRow("Glow", "lay.glow", 0, 5, 0.05, "")])),
    lay(ui.brand.toggle("Own shine", "lay.shine")),
    only(el("div", { class: "row wrap" }, [sliderRow("Roughness", "lay.rough", 0, 1, 0.01, ""), sliderRow("Metal", "lay.metal", 0, 1, 0.01, "")]), () => hasLay() && st.lay.shine),
    only(el("div", { class: "lbl3", text: "SAVE THIS STACK" }), () => canLayer() && hasLay()),
    only(el("div", { class: "row wrap" }, [presetName, btn("Save preset", () => saveLayerPreset(presetName.value))]), () => canLayer() && hasLay())
  ]);
  const all = [objCard, scaleCard, ...(plants ? [plantsCard(ui, { el, btn, live: plants, selected: () => (hasSel() ? st.sel : null) })] : []), matCard, surfCard, furCard(ui, { el, btn, live: fur, selected: () => (hasSel() ? st.sel : null) }), TP.card, meshCard, ...(textC ? [textC, picC] : []), shapeCard, ...(modelC ? [modelC] : []), sculptC, lightCard, moodCard(ui, { el, btn, live: mood, scene: () => st.scene, mot }), ...(music ? [musicCard(ui, { el, btn, live: music, lamp: mood.lamp })] : []), waterCard, skyCard, ...(weatherCard ? [weatherCard] : []), camCard, ...(mot ? [mot.card(ui), ...(cpath ? [cpath.card(ui, btn)] : []), movesCard(ui, { el, btn, live: chars, view: st.view }), footstepsCard(ui, { el, btn, live: prints }), creatureCard(ui, { el, btn, live: beasts }), particlesCard(ui, { el, btn, live: bits }), physicsCard(ui, { el, btn, live: phys, selected: () => (hasSel() ? st.sel : null) })] : []), ...(play ? gameCards(ui, { el, btn, live: play, commit, exportGLB: () => exportScene(null, "glb") }) : [])];
  if (!WEB) { refs.cards = all; return; }   // arranged by workspace.js
  refs.tabs = ui.tabs(all, { title: "Inspector" });
  box.appendChild(refs.tabs); const film = box.querySelector(".mfilm"); if (film) film.addEventListener("click", () => renderFilm());
}
function buildBar(ui) {
  const bar = document.getElementById("bar"), { segGroup } = ui;
  refs.status = el("div", { class: "status", text: "Starting..." });
  refs.keys = el("div", { class: "keyhints", title: "Keys for what you're doing now" });
  refs.meter = ui.brand.meter(12);
  refs.go = el("button", { class: "apply", text: "Render PNG", title: "Render the scene at the output size, with Depth, Object mask and Sky mask passes (Cmd+R)" }); refs.go.addEventListener("click", () => renderNow());
  const num = (path, title) => { const i = el("input", { type: "text", class: "num", title, "data-key": "out." + path }); ui.bind(() => { i.value = String(st.out[path]); }); i.addEventListener("change", () => { const v = Math.round(parseFloat(i.value)); if (v >= 16 && v <= 8000) st.out[path] = v; ui.refreshAll(); placeFrameGuide(); }); return i; };
  const size = el("select", { "data-key": "out.size" }); [["", "Size..."], ["1920x1080", "HD 1920 x 1080"], ["3840x2160", "4K 3840 x 2160"], ["1080x1080", "Square 1080"], ["1080x1920", "Story 1080 x 1920"], ["2400x1600", "Print 3:2"], ["view", "Match the view"]].forEach(([v, l]) => size.appendChild(el("option", { value: v, text: l })));
  size.addEventListener("change", () => { const v = size.value; if (v === "view") { st.out.h = 1080; st.out.w = Math.round(1080 * vpwrap.clientWidth / vpwrap.clientHeight); } else if (v) { const [w, h] = v.split("x").map(Number); st.out.w = w; st.out.h = h; } size.value = ""; ui.refreshAll(); placeFrameGuide(); });
  bar.appendChild(refs.status); bar.appendChild(refs.keys);
  if (!WEB) return buildOutput(ui, bar, num, size);
  bar.appendChild(el("span", { class: "lbl3", text: "OUTPUT" })); bar.appendChild(num("w", "Width (px)")); bar.appendChild(el("span", { text: "x" })); bar.appendChild(num("h", "Height (px)")); bar.appendChild(size);
  bar.appendChild(segGroup("out.engine", [{ v: "gpu", l: "GPU", t: "Graphics card: the live view's look at full size, in seconds" }, ...(WEB ? [] : [{ v: "cinema", l: "Cinema", t: "Path traced: real light, glass, soft shadows and lens blur, in minutes" }]), { v: "ray", l: "Ray traced", t: "The CPU ray tracer: true reflections and soft light, slower" }]));
  bar.appendChild(segGroup("out.quality", [{ v: "draft", l: "Draft", t: "Fast: one sample per pixel" }, { v: "final", l: "Final", t: "Smooth edges (2x2 samples); on the GPU also sharper shadows and scene reflections" }]));
  bar.appendChild(refs.meter.node); bar.appendChild(refs.go);
}
// desktop: size, renderer and files are cards in the Render step; the bar keeps a line that says what Render will make
function buildOutput(ui, bar, num, size) {
  const { card, row, segGroup } = ui, grid = (...k) => el("div", { class: "wsgrid" }, k), lbl = (s) => el("div", { class: "lbl3", text: s });
  const what = btn("", () => space.tabs.choose("Picture"), "", "btn small wswhat"); ui.helpAt(what, { key: "out.what", name: "Output", kind: "info" });
  ui.bind(() => { what.textContent = st.out.w + " x " + st.out.h + "  " + ({ gpu: "GPU", cinema: "Cinema", ray: "Ray traced" })[st.out.engine] + "  " + (st.out.quality === "final" ? "Final" : "Draft"); });
  bar.appendChild(what); bar.appendChild(refs.meter.node); bar.appendChild(refs.go);
  refs.cards.push(card("Picture", [
    lbl("SIZE"), row("", num("w", "Width (px)"), el("span", { text: "x" }), num("h", "Height (px)"), size),
    lbl("RENDERER"), segGroup("out.engine", [{ v: "gpu", l: "GPU", t: "Graphics card: the live view's look at full size, in seconds" }, { v: "cinema", l: "Cinema", t: "Path traced: real light, glass, soft shadows and lens blur, in minutes" }, { v: "ray", l: "Ray traced", t: "The CPU ray tracer: true reflections and soft light, slower" }], "wsseg"),
    lbl("QUALITY"), segGroup("out.quality", [{ v: "draft", l: "Draft", t: "Fast: one sample per pixel" }, { v: "final", l: "Final", t: "Smooth edges (2x2 samples); on the GPU also sharper shadows and scene reflections" }], "wsseg")
  ]), card("Send it out", [
    grid(btn("Save EXR...", () => saveEXR(), "Linear light, depth and masks for compositing"), btn("Export scene...", () => exportScene(), "GLB for games and the web, USD or FBX for Blender, Cinema 4D, Unreal and others"), btn("Render video...", () => renderFilm(), "Render the whole film at the output size"), btn("Send to Photoshop", () => sendToPhotoshop()), btn("Send to Blender", () => blender.send()), btn("Blender add-on...", () => blender.addon())),
    ui.brand.toggle("Auto-send", "out.autoSend")
  ]));
}

// ---- command palette (Cmd/Ctrl+K): every action in one searchable list
function commands() {
  const C = [], add = (group, label, run, keys, top) => C.push({ group, label, run, keys, top });
  const M = MOD, sc = () => st.scene, view = (fn) => () => { fn(); changed("view"); };
  add("File", "New scene", () => newScene(), M + "N", true); add("File", "Open scene...", () => openScene(), M + "O", true);
  add("File", "Save", () => save(false), M + "S", true); add("File", "Save as...", () => save(true), M + "Shift+S");
  add("File", "Import model...", () => importModel(), M + "I", true); if (txt) { add("Add", "3D text", () => { txt.addText(); showTab("Text"); }); add("Add", "Logo from an SVG file...", async () => { if (await txt.openLogo()) showTab("Text"); }); add("Add", "Picture to 3D, hard lines...", async () => { if (await pics.pick("Hard lines")) showTab("Picture to 3D"); }); add("Add", "Picture to 3D, shaded depth...", async () => { if (await pics.pick("Shaded depth")) showTab("Picture to 3D"); }); }
  if (!WEB) { add("File", "Export scene (GLB, USD, FBX)...", () => exportScene()); add("Render", "Save EXR...", () => saveEXR()); } add("Render", "Render PNG", () => renderNow(), M + "R", true);
  if (!WEB) add("Photoshop", "Send to Photoshop", () => sendToPhotoshop(), "", true); if (!WEB) { add("Blender", "Send to Blender", () => blender.send(), "", true); add("Blender", "Get the Blender add-on...", () => blender.addon()); }
  if (lablink) { add("Labs", "Update from the Labs", () => lablink.update()); if (refs.lastPics) add("Labs", "Send picture to Lab Studio", () => lablink.picture(refs.lastPics, { w: refs.lastMeta.w, h: refs.lastMeta.h }, "lab-studio")); if (refs.lastFilm && /\.mp4$/i.test(refs.lastFilm.file)) { add("Labs", "Send film to Lab Studio", () => lablink.film(refs.lastFilm, "lab-studio")); add("Labs", "Send film to Mosh Lab", () => lablink.film(refs.lastFilm, "mosh-lab")); } } if (!WEB) add("Photoshop", (st.out.autoSend ? "Turn off" : "Turn on") + " Auto-send", () => { st.out.autoSend = !st.out.autoSend; changed("val"); });
  if (play) { add("Play", "Play the scene", () => play.play(), "", true); add("Play", "Save the game...", () => play.saveGame()); add("Play", "Start the game here", () => play.startHere()); Object.keys(PIECES).forEach((n) => add("Game piece", n, () => play.piece(n))); add("Game piece", "Character", () => play.hero()); if (hasSel() && st.sel.type !== "light") Object.keys(play.GM.ROLES).forEach((r) => add("Role in the game", r, () => play.useRole(r))); }
  add("Render", "Draft quality", () => { st.out.quality = "draft"; changed("val"); }); add("Render", "Render on the GPU", () => { st.out.engine = "gpu"; changed("val"); }); add("Render", "Render with the ray tracer", () => { st.out.engine = "ray"; changed("val"); }); add("Render", "Final quality", () => { st.out.quality = "final"; changed("val"); });
  [["HD 1920 x 1080", 1920, 1080], ["4K 3840 x 2160", 3840, 2160], ["Square 1080", 1080, 1080], ["Story 1080 x 1920", 1080, 1920], ["Print 3:2", 2400, 1600]].forEach(([l, w, h]) => add("Render size", l, () => { st.out.w = w; st.out.h = h; uis.forEach((u) => u.refreshAll()); placeFrameGuide(); }));
  add("Edit", "Undo", () => undo(), M + "Z", true); add("Edit", "Redo", () => redo(), M + "Shift+Z");
  if (hasSel()) {
    add("Edit", "Duplicate selected", () => { select(ED.duplicate(sc(), st.sel)); commit(); }, M + "D", true);
    add("Edit", "Delete selected", () => { ED.remove(sc(), st.sel); select(null); commit(); }, "Del");
    add("Edit", "Drop selected to ground", () => { CT.rest(sc(), st.sel); edited(); });
    add("Edit", "Deselect", () => select(null), "Esc");
    if (st.sel.type !== "light") {
      SC.REAL.forEach(([l, m]) => add("Size", l + " height (" + m + " m)", () => { SC.setHeight(sc(), st.sel, m, st.view.stick); edited(); }));
      [0.5, 2].forEach((k) => add("Size", "Scale x" + k, () => { SC.mul(sc(), st.sel, k, st.view.stick); edited(); }));
      add("Size", "Reset stretch", () => { SC.resetStretch(sc(), st.sel, st.view.stick); edited(); });
      if (st.sel.type !== "terrain") Object.keys(S.FINISHES).forEach((n) => add("Finish", n, () => { S.finish(st.sel, n); edited(); }));
      Object.keys(S.MATS).forEach((m) => add("Material", m, () => { st.sel.mat = m; st.sel.refl = null; edited(); }));
      if (st.sel.type !== "terrain") add("Material", "Load surface image...", () => loadTexture());
      SF.presetNames().forEach((n) => add("Surfaces", "Add preset: " + n, () => addPreset(n, false)));
      add("Surfaces", "Add picture layer...", () => loadLayerPicture(true));
      if (refs.psPic) add("Surfaces", "Add the picture from Photoshop", () => usePhotoshopPicture(true));
      if (hasLay()) { add("Surfaces", "Delete layer", () => refs.layOps.remove()); add("Surfaces", "Duplicate layer", () => refs.layOps.dup()); add("Surfaces", (st.lay.on ? "Hide" : "Show") + " layer", () => { st.lay.on = !st.lay.on; edited(); }); }
    }
  }
  [["move", "Move", "W"], ["rotate", "Rotate", "E"], ["scale", "Scale", "R"], ["sculpt", "Sculpt", "B"], ["paint", "Paint", "P"]].concat(WEB ? [] : [["edit", "Edit model", "M"]]).forEach(([g, l, k]) => add("Tool", l, () => { st.view.gizmo = g; changed("view"); }, k));
  CT.VIEWS.forEach(([v, l]) => add("View", l + " view", view(() => CT.camView(sc().cam, v))));
  add("View", "Frame all", view(() => CT.frame(sc())), "A", true); add("View", "Frame selected", view(() => { if (hasSel()) CT.frame(sc(), st.sel); }), "F");
  add("View", "Home view", view(() => { if (homeCam) CT.camSet(sc().cam, homeCam); }), "H");
  add("View", st.view.camLock ? "Unlock camera" : "Lock camera", () => { st.view.camLock = !st.view.camLock; changed("val"); });
  if (space) STEPS.forEach((x, i) => add("Step", x.id, () => space.go(x.id), M + (i + 1)));
  if (refs.tabs && refs.tabs.__tabs) refs.tabs.__tabs.items.forEach((it) => add(it.step || "Inspector", it.title + (WEB ? " tab" : " card"), () => refs.tabs.__tabs.choose(it.title)));
  Object.keys(S.SKIES).forEach((k) => add("Sky", k, () => { sc().sky = k; edited(); }));
  MOOD_LIST.concat(mood.mine).forEach((m) => add("Mood", m.name, () => mood.use(m))); if (sc().moodName) add("Mood", "No mood", () => mood.none());
  if (plants) Object.keys(plants.PL.KINDS).forEach((k) => { add("Plants", k, () => { plants.add(k); showTab("Plants"); }); add("Plants", k + " field", () => { plants.add(k, true); showTab("Plants"); }); });
  if (bits) Object.keys(bits.PT.KINDS).forEach((k) => add("Particles", k, () => { bits.press(k); showTab("Particles"); }));
  if (!WEB) Object.entries(WX.LOOKS).forEach(([k, o]) => add("Weather", k + " weather", () => { Object.assign(sc(), o); edited(); }));
  Object.keys(WATER_LOOKS).forEach((k) => add("Water", k + " water", () => { Object.assign(sc(), WATER_LOOKS[k]); sc().water = true; edited(); }));
  add("Water", sc().water ? "Remove water" : "Add water", () => { sc().water = !sc().water; edited(); });
  if (!WEB) add("Render", "Render with Cinema (path traced)", () => { st.out.engine = "cinema"; changed("val"); });
  LENS.LENSES.forEach((mm) => add("Camera", mm + " mm lens", view(() => { st.lens.mm = mm; })));
  add("Camera", (sc().camDof ? "Turn off" : "Turn on") + " lens blur", () => { sc().camDof = !sc().camDof; edited(); });
  LENS.LOOKS.forEach((k) => add("Camera", k + " look", () => { sc().camLook = k; edited(); }));
  if (mot) {
    add("Motion", mot.playing ? "Pause" : "Play", () => mot.toggle(), "Space", true); add("Motion", mot.open ? "Hide the timeline" : "Show the timeline", () => mot.show(!mot.open)); add("Motion", "Render video...", () => renderFilm(), "", true);
    add("Motion", mot.rec ? "Turn REC off" : "Turn REC on", () => { mot.rec = !mot.rec; }); add("Motion", "Camera key here", () => mot.key("camera"), "K"); add("Motion", "Follow selected", () => mot.follow());
    Object.keys(MO.CAM_MOVES).forEach((n) => add("Camera move", n, () => mot.camMove(n))); Object.keys(MO.SUN_MOVES).forEach((n) => add("Sun", n, () => mot.sunMove(n)));
    if (hasSel()) { Object.keys(MO.CLIPS).forEach((n) => add("Move the object", n, () => mot.clip(n))); ["position", "turn", "size", "look"].forEach((k) => add("Motion", "Key " + k + " here", () => mot.key(k))); }
  }
  add("Light", "Studio lights (key, fill, rim)", () => studioLights());
  add("Light", "Add light", () => { select(ED.addObject(sc(), "light")); commit(); });
  SHAPES.forEach(([k, l]) => add("Add shape", l, () => addThing("shape:" + k)));
  PK.PACKS.forEach((pk) => PK.assets(pk).forEach((a) => add("Add " + pk, a.name, () => addThing("asset:" + a.id))));
  const load = (pk, name) => () => openReady(pk, name);
  if (SHOW) SHOW.NAMES.forEach((n) => add("Showcase", n, load("Showcase", n)));
  Object.keys(S.PRESETS).forEach((n) => add("Scene", n, load("Classic", n)));
  PK.PACKS.forEach((pk) => Object.keys(PK.MAPS[pk]).forEach((n) => add(pk + " map", n, load(pk, n))));
  if (space) C.push(...space.controls());
  sc().objs.forEach((o) => add("Select", ED.label(o).toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), () => { select(o); }));
  return C;
}
let lastPalKey = 0;   // the menu accelerator and the key handler can both see Cmd+K: act once
const pal = palette(commands, (c) => setStatus(c.group + ": " + c.label));

// ---- keys
function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === "k") { e.preventDefault(); lastPalKey = Date.now(); pal.toggle(); return; }
  if (pal.isOpen) return;
  if (space && !(TL && TL.isOpen) && space.onKey(e)) { e.preventDefault(); return; }
  if (TL && TL.isOpen) return;   // Terrain Lab has the keyboard
  const t = e.target && e.target.tagName; if (/INPUT|SELECT|TEXTAREA/.test(t || "")) return;
  if (uis.some((u) => u.brand && u.brand.selectedDial) && /Arrow/.test(e.key)) return;   // a selected knob takes the arrows
  if (e.metaKey || e.ctrlKey) return;   // menu shortcuts
  if (beasts && !rendering && beasts.onKey(e)) { e.preventDefault(); return; }
  if (cpath && !rendering && cpath.onKey(e)) { e.preventDefault(); return; }
  if (mot && !rendering && document.getElementById("shot").hidden && mot.onKey(e)) { e.preventDefault(); return; }
  const key = String(e.key || ""), k = key.toLowerCase(), big = e.shiftKey ? "big" : st.view.step, sc = st.scene;
  const done = () => { e.preventDefault(); commit(); changed("val"); };
  if (key === "Escape") { if (!document.getElementById("shot").hidden) { document.getElementById("shot").hidden = true; return; } select(null); return; }
  const g = { w: "move", e: "rotate", r: "scale", b: "sculpt", m: WEB ? "" : "edit" }[k]; if (g) { st.view.gizmo = g; changed("view"); return; }
  if ((key === "Delete" || key === "Backspace") && hasSel()) { ED.remove(sc, st.sel); select(null); commit(); return; }
  if (key === "Tab") { e.preventDefault(); select(CT.cycle(sc, hasSel() ? st.sel : null, e.shiftKey ? -1 : 1)); return; }
  if (k === "f") { if (hasSel()) CT.frame(sc, st.sel); else CT.frame(sc); changed("view"); return; }
  if (k === "a") { CT.frame(sc); changed("view"); return; }
  if (k === "h" && homeCam) { CT.camSet(sc.cam, homeCam); changed("view"); return; }
  const dir = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "fwd", ArrowDown: "back", PageUp: "up", PageDown: "down" }[key];
  if (dir) {
    if (hasSel()) { CT.nudge(sc, st.sel, dir, big, st.view.stick); return done(); }
    const o = (CT.STEP[big] || CT.STEP.med).orbit; ({ left: () => CT.camOrbit(sc.cam, o, 0), right: () => CT.camOrbit(sc.cam, -o, 0), fwd: () => CT.camOrbit(sc.cam, 0, o), back: () => CT.camOrbit(sc.cam, 0, -o), up: () => CT.camZoom(sc.cam, 0.9), down: () => CT.camZoom(sc.cam, 1.1) })[dir]();
    e.preventDefault(); changed("view"); return;
  }
  if (hasSel() && (key === "[" || key === "]")) { CT.spin(st.sel, key === "]" ? 1 : -1, big); return done(); }
  if (hasSel() && (key === "-" || key === "=" || key === "+")) { CT.grow(sc, st.sel, key === "-" ? -1 : 1, big, st.view.stick); return done(); }
}
document.addEventListener("keydown", onKey);
ipcRenderer.on("menu", (e, cmd) => ({ terrainLab: () => openTerrainLab(), new: newScene, open: () => openScene(), save: () => save(false), saveAs: () => save(true), importModel, render: renderNow, undo, redo,
  palette: () => { if (Date.now() - lastPalKey > 200) pal.toggle(); }, duplicate: () => { if (hasSel()) { select(ED.duplicate(st.scene, st.sel)); commit(); } }, frameAll: () => { CT.frame(st.scene); changed("view"); }, home: () => { if (homeCam) { CT.camSet(st.scene.cam, homeCam); changed("view"); } } }[cmd] || (() => {}))());
ipcRenderer.on("app:close-request", async () => { if (await askSave()) ipcRenderer.send("app:close-ok"); });

// ---- Terrain Lab (0.11): real terrains from elevation data + Sentinel-2 photos
let TL = null;
function openTerrainLab() { if (TL) TL.open(); }
// t = { name, mesh (geo/build.js grid, metres), pic ({ w, h, d } RGBA), info } -> a textured mesh object, 40 m wide in the scene
function addTerrain(t, at) {
  const m = t.mesh, I = m.idx, uv = new Float32Array(I.length * 2);
  for (let k = 0; k < I.length; k++) { uv[k * 2] = m.uv[I[k] * 2]; uv[k * 2 + 1] = 1 - m.uv[I[k] * 2 + 1]; }   // the app's v runs up (as for .glb imports)
  const mesh = MODELS.finishMesh(t.name, m.pos, I, null, uv);
  const o = ED.addMesh(st.scene, mesh, "Matte", { smooth: true, geo: t.info || null });
  o.s = 20; if (at) { o.x = +at.x.toFixed(2); o.z = +at.z.toFixed(2); } CT.rest(st.scene, o);
  o.layers = [SF.layer({ name: "Satellite photo", img: { w: t.pic.w, h: t.pic.h, d: t.pic.d, name: t.name }, wrap: "UV" })].concat(t.layers || []);
  if (t.buildings && t.buildings.idx.length) addBuildingsFor(o, m.pos, t.buildings, t.name);
  select(o); CT.frame(st.scene, o); commit(); changed("val");
  setStatus("Terrain " + t.name + ": " + (t.info ? (t.info.w / 1000).toFixed(1) + " x " + (t.info.d / 1000).toFixed(1) + " km of real ground, shown 40 m wide" : "added"));
  return o;
}
// the buildings as their own object, lined up with their terrain (both meshes are in the same metres; each object
// stores its mesh normalised around its own middle, so the scale and position follow from the two middles)
function frameOf(P) { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
  return { c: [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), half: Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1 }; }
function addBuildingsFor(ter, terP, bm, name) {
  const I = bm.idx, tc = new Uint8Array(I.length);   // one colour per triangle (its first corner's)
  for (let k = 0; k < I.length; k += 3) { const q = I[k] * 3; tc[k] = bm.col[q]; tc[k + 1] = bm.col[q + 1]; tc[k + 2] = bm.col[q + 2]; }
  const mesh = MODELS.finishMesh(name + " buildings", bm.pos, I, tc), ft = frameOf(terP), fb = frameOf(bm.pos), k = ter.s / ft.half;
  const o = ED.addMesh(st.scene, mesh, "Matte", { smooth: false });
  o.s = +(fb.half * k).toFixed(4); o.x = +(ter.x + (fb.c[0] - ft.c[0]) * k).toFixed(4); o.y = +(ter.y + (fb.c[1] - ft.c[1]) * k).toFixed(4); o.z = +(ter.z + (fb.c[2] - ft.c[2]) * k).toFixed(4); o.ry = ter.ry || 0;
  return o;
}
// a Terrain Lab folder from My library / Terrains -> the scene (rebuilt from its 16-bit heightmap + photo)
async function addGeoFromFolder(dir, at) {
  const fsp = req("fs").promises, p = req("path"), j = JSON.parse(await fsp.readFile(p.join(dir, "terrain.json"), "utf8"));
  const hp = req("../engine/pngdec.js").decodePNG(new Uint8Array(await fsp.readFile(p.join(dir, "height16.png")))), n = hp.w, h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = j.heightM.min + (hp.gray16 ? hp.gray16[i] / 65535 : hp.rgba[i * 4] / 255) * (j.heightM.max - j.heightM.min);
  const mo = j.mesh || {}, grid = Math.min(WEB ? 384 : 512, n), mesh = GB.grid({ n, h, min: j.heightM.min, max: j.heightM.max }, { w: j.sizeM.w, d: j.sizeM.d }, { n: grid, exag: j.heightScale || 1, smooth: mo.smooth || 0, water: mo.water == null ? null : mo.water, base: mo.base || "skirt" });
  const b = await fsp.readFile(p.join(dir, "photo.jpg")), pic0 = await decodeImage("photo.jpg", b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), WEB ? 2048 : 4096), pic = (mo.base || "skirt") === "skirt" ? GB.addBand(pic0) : pic0;
  // buildings.json (outlines + heights) -> the buildings, seated on this terrain, roofs coloured from the photo
  let buildings = null, bj = null; try { bj = JSON.parse(await fsp.readFile(p.join(dir, "buildings.json"), "utf8")); } catch (e) { /* none saved */ }
  if (bj && bj.list && bj.list.length) buildings = GB2.mesh(bj.list, { n, h }, { w: j.sizeM.w, d: j.sizeM.d }, { lo: mesh.minH, exag: j.heightScale || 1, water: mo.water == null ? null : mo.water }, { scale: (j.buildings && j.buildings.heightScale) || 1, photo: pic0 });
  const near = TLAB["closeLayers"], layers = near ? near({ n, h }, { w: j.sizeM.w, d: j.sizeM.d }, grid, { exag: j.heightScale || 1, smooth: mo.smooth || 0, base: mo.base || "skirt", close: (j.invented && j.invented.level) || "off" }) : [];   // relief finer than the mesh
  return addTerrain({ name: j.name || p.basename(dir), mesh, pic, buildings, layers, info: { lat: j.centre.lat, lon: j.centre.lon, w: j.sizeM.w, d: j.sizeM.d, min: j.heightM.min, max: j.heightM.max, exag: j.heightScale || 1, folder: dir } }, at);
}

// ---- start-up
const root = document.getElementById("app");
// 3.0 interface, same as the plugins: Night Arcade style, pixel type, LCD value boxes, hover help with the HELP switch
root.classList.add("brand-console", "arcade", "ui3", "glass");
const ui = createUI({ getState: () => st, onChange: () => edited(), onLive: () => changed("drag"), pickColor, brand: "console", glow: GLOW, storeKey: "worlds-lab", arcade: true, glass: "WB-10", helpText: HELP });
const lui = createUI({ getState: () => st, onChange: () => changed("val"), pickColor, brand: "console", glow: GLOW, storeKey: "worlds-lab", arcade: true, glass: "WB-10", helpText: HELP });
uis = [ui, lui]; refs.insp = ui;
ui.help.onChange((on) => { if (lui.help.on !== on) lui.help.setOn(on); }); lui.help.onChange((on) => { if (ui.help.on !== on) ui.help.setOn(on); });   // one HELP switch for the whole app
// the family's own icons: arrows become icons (their words stay for screen readers), Save / Undo / Redo get one beside the word
function brandIcons() {
  const face = { "|<": "start", "<": "prev", ">": "next", "^": "prev", v: "prev", "+": "plus", "-": "minus", "<)": "undo", "(>": "redo" }, beside = { Save: "save", Undo: "undo", Redo: "redo" };
  document.querySelectorAll("#motion .btn, #pad .btn, #top .btn").forEach((b) => {
    const t = b.textContent.trim(); if (b.querySelector(".gicon")) return;
    if (face[t]) { ui.face(b, face[t]); if (t === "^") b.classList.add("up"); if (t === "v") b.classList.add("down"); } else if (beside[t]) b.insertBefore(el("img", { class: "gicon", src: ui.glass.icon(beside[t]), alt: "" }), b.firstChild);
  });
}
let sweepT = null; const sweepAll = () => { clearTimeout(sweepT); sweepT = setTimeout(() => { brandIcons(); ui.sweep(document.getElementById("insp")); ["top", "lib", "centre", "bar"].forEach((id) => lui.sweep(document.getElementById(id)));
  root.querySelectorAll("#insp .tabbtn").forEach((n) => { if (n.__help && n.__help.kind === "tab") n.__help.kind = "seg"; });   // the app's tabs have no on/off dot
  root.querySelectorAll(".wbcell, .wbtile, .wbobj").forEach((n) => { if (n.__help) return; const u = n.closest("#insp") ? ui : lui, nm = (n.textContent || "").trim().slice(0, 40);
    u.helpAt(n, n.classList.contains("wbcell") ? { key: "lib.scene", name: nm, kind: "grid" } : n.classList.contains("wblibitem") ? { key: "lib.my", name: nm, kind: "grid" } : n.classList.contains("wbtile") ? { key: "lib.add", name: nm, kind: "grid" } : n.closest(".wblayers") ? { key: "lay.row", name: nm, kind: "info" } : { key: "lib.obj", name: nm, kind: "info" }); }); }, 60); };
new MutationObserver(sweepAll).observe(root, { childList: true, subtree: true });   // panes that redraw (layers, objects) get their help too
TP = createTexPaint({ canvas, vp, st, commit, changed, select, setStatus, decodeImage, LIB, ipcRenderer, blocked: () => pal.isOpen || (TL && TL.isOpen),
  createUI: (o) => createUI(Object.assign({ pickColor, brand: "console", glow: GLOW, storeKey: "worlds-lab", arcade: true, glass: "WB-10", helpText: HELP }, o)) });
uis.push(TP.ui); TP.ui.help.onChange((on) => { if (lui.help.on !== on) lui.help.setOn(on); }); lui.help.onChange((on) => { if (TP.ui.help.on !== on) TP.ui.help.setOn(on); });
fur = createFur({ canvas, vp, st, commit, changed, say: setStatus, refresh: () => uis.forEach((u) => u.refreshAll()), blocked: () => pal.isOpen || (TL && TL.isOpen) });
buildTop(lui); buildLibrary(lui); buildToolbar(lui); buildPads(lui);
if (!WEB) mot = createMotion({ st, vp, mount: document.getElementById("motion"), btn, help: (n, i) => lui.helpAt(n, i), hasSel, select, commit, before: () => (hist.list[hist.i] || {}).scene, say: setStatus, busy: () => rendering, leave: () => leaveSculpt(),
  sync: () => { vp.sync(st.scene, hasSel() ? st.sel : null, st.view.gizmo); if (refs.axes) refs.axes.update(); }, refresh: () => uis.forEach((u) => u.refreshAll()), ready: () => (phys ? phys.ready() : true) });
if (mot) { cpath = createCamPath({ st, vp, canvas, mot, shown: () => !space || space.step === "Animate", select, changed, say: setStatus }); Object.assign(HELP, CAMPATH_HELP); }
if (mot) { phys = createPhysics({ mot, scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), commit, changed, say: setStatus, busy: () => rendering, refresh: () => uis.forEach((u) => u.refreshAll()) }); st.sim = phys.sim;
  chars = createChars({ mot, scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), commit, changed, say: setStatus, select, importFile: (n, b) => importModelData(n, b), openFile: () => importModel() }); Object.assign(HELP, chars.help); Object.defineProperty(st, "strip", { get: () => chars.dials() }); mot.onStrip = chars.pickStrip;
  beasts = createCreatures({ vp, canvas, scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), commit, changed, say: setStatus, chars, time: () => mot.time });
  st.cr = { get role() { return beasts.view.role; }, set role(v) { beasts.view.role = v; }, get show() { return beasts.bones.on; }, set show(v) { beasts.bones.on = v; vp.dirty = true; }, get dial() { return beasts.dials(); } };
  bits = createParticles({ scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), select, commit, changed, say: setStatus, addLamp: () => { const c = st.scene.cam, o = S.obj("light", +c.tx.toFixed(2), +Math.max(0.3, (st.scene.waterLvl || 0) + 0.3).toFixed(2), +c.tz.toFixed(2), 0.12); st.scene.objs.push(o); return o; } }); Object.defineProperty(st, "em", { get: () => bits.dials() });
  prints = createFootsteps({ scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), commit, changed, say: setStatus, chars }); Object.defineProperty(st, "steps", { get: () => prints.dials() }); }
mood = createMood({ scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), select, commit, changed, say: setStatus, ipc: ipcRenderer, vp, root: () => LIB.root(), playing: () => !!(mot && mot.playing), busy: () => rendering, time: () => (mot ? mot.time : 0), mot, decode: decodeImage }); st.lamp = mood.dials;
if (mot) { mot.moodNamed = mood.named; music = createMusic({ scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), commit, changed, say: setStatus, ipc: ipcRenderer, mot, root: () => LIB.root(), busy: () => rendering }); st.music = music.dials; Object.assign(HELP, MUSIC_HELP); }
if (!WEB) { play = createGame({ S, CT, scene: () => st.scene, selected: () => (hasSel() ? st.sel : null), select, commit, changed, say: setStatus, busy: () => rendering, show: showTab, job: studioJob, name: () => fileBase(), sample: async () => { await chars.sample(); return hasSel() ? st.sel : null; },
  pause: (on) => { if (on) { if (mot) mot.stop(); leaveSculpt(); } vp.paused = on; vp.dirty = true; }, save: (o) => ipcRenderer.invoke("dlg:save", o), write: (f, b) => ipcRenderer.invoke("fs:write", f, b) }); st.game = play.game; }
buildInspector(ui); buildBar(lui);
if (!WEB) {
  const names = (g, o) => Object.keys(o).map((n) => [n, n + g]);
  refs.cards.forEach((c) => c.querySelectorAll(".mfilm").forEach((n) => n.addEventListener("click", () => renderFilm())));
  space = createWorkspace({ st, ui, lui, refs, btn, cards: refs.cards, commands, find: () => pal.open(), say: setStatus, changed, selected: () => (hasSel() ? ED.label(st.sel) : ""),
    leaveTool: () => { leaveSculpt(); if (st.view.gizmo !== "move") { st.view.gizmo = "move"; changed("val"); } }, timeline: (on) => mot.show(on), timelineOpen: () => mot.open, onStep: () => { vp.dirty = true; },
    shelves: [   // ready-made things per step: each button runs the Find command of that group
      { step: "Scene", name: "Plants", help: "shelf.plants", group: "Plants", list: Object.keys(plants.PL.KINDS) },
      { step: "Scene", name: "Fields of plants", help: "shelf.fields", group: "Plants", list: Object.keys(plants.PL.KINDS).map((k) => k + " field") },
      { step: "Build", name: "Tools", help: "shelf.tool", group: "Tool", list: [["Edit model", "Edit model"], "Sculpt"] },
      { step: "Build", name: "Text and logos", help: "shelf.text", group: "Add", list: ["3D text", ["Logo (SVG)", "Logo from an SVG file..."]] },
      { step: "Build", name: "Pictures to 3D", help: "shelf.picture", group: "Add", list: [["Hard lines...", "Picture to 3D, hard lines..."], ["Shaded depth...", "Picture to 3D, shaded depth..."]] },
      { step: "Build", name: "Shapes", help: "shelf.shape", group: "Add shape", list: SHAPES.map(([, l]) => l).filter((l) => l !== "Light") },
      { step: "Surface", name: "Finishes", help: "shelf.finish", group: "Finish", list: Object.keys(S.FINISHES), replaces: true },
      { step: "Surface", name: "Layer looks", help: "shelf.layer", group: "Surfaces", list: SF.presetNames().map((n) => [n, "Add preset: " + n]) },
      { step: "Light", name: "Skies", help: "shelf.sky", group: "Sky", list: Object.keys(S.SKIES) },
      { step: "Light", name: "Lamps", help: "shelf.lamp", group: "Light", list: ["Add light", ["Studio lights", "Studio lights (key, fill, rim)"]] },
      { step: "Light", name: "Weather", help: "shelf.weather", group: "Weather", list: names(" weather", WX.LOOKS) },
      { step: "Light", name: "Water looks", help: "shelf.water", group: "Water", list: names(" water", WATER_LOOKS) },
      { step: "Animate", name: "Camera moves", help: "shelf.cam", group: "Camera move", list: Object.keys(MO.CAM_MOVES), replaces: true },
      { step: "Animate", name: "Object moves", help: "shelf.obj", group: "Move the object", list: Object.keys(MO.CLIPS), replaces: true },
      { step: "Animate", name: "Sun moves", help: "shelf.sun", group: "Sun", list: Object.keys(MO.SUN_MOVES), replaces: true },
      { step: "Play", name: "Game pieces", help: "shelf.piece", group: "Game piece", list: Object.keys(PIECES).concat("Character") },
      { step: "Render", name: "Sizes", help: "shelf.size", group: "Render size", list: [["HD", "HD 1920 x 1080"], ["4K", "4K 3840 x 2160"], ["Square", "Square 1080"], ["Story", "Story 1080 x 1920"], ["Print 3:2", "Print 3:2"]] },
      { step: "Render", name: "Lenses", help: "shelf.lens", group: "Camera", list: LENS.LENSES.map((mm) => [mm + " mm", mm + " mm lens"]), replaces: true }
    ] });
  refs.tabs = { __tabs: space.tabs };
}
TL = TLAB.createTerrainLab({ mount: root, glow: GLOW, version: VERSION,
  createUI: (o) => createUI(Object.assign({ pickColor, brand: "console", glow: GLOW, storeKey: "worlds-lab", arcade: true, glass: "WB-10", helpText: HELP }, o)),
  terrainsDir: () => (LIB.root() ? LIB.dir("Terrains") : null), libChanged: () => { if (st.view.myKind === "Terrains" && refs.drawMyLib) refs.drawMyLib(); },
  addTerrain: (t) => addTerrain(t), closed: () => changed("view") });
uis.push(TL.ui); TL.ui.help.onChange((on) => { if (lui.help.on !== on) lui.help.setOn(on); }); lui.help.onChange((on) => { if (TL.ui.help.on !== on) TL.ui.help.setOn(on); });
refs.axes = axisGizmo(vpwrap, () => st.scene.cam, {   // the view ball: drag to orbit, snap to axes, ZOOM / PAN / FRAME / HOME
  change: (name) => { changed("view"); if (name) setStatus(name); }, locked: () => st.view.camLock,
  zoom: (f) => CT.camZoom(st.scene.cam, f), pan: (c0, dx, dy) => ED.pan(st.scene.cam, c0, dx, dy, canvas.width / canvas.height),
  frame: () => { CT.frame(st.scene, hasSel() ? st.sel : undefined); }, home: () => { if (homeCam) { CT.camSet(st.scene.cam, homeCam); changed("view"); setStatus("Home view"); } },
  help: (n, info) => lui.helpAt(n, info) });
pressGlow(root);
homeCam = CT.camCopy(st.scene.cam); resetHistory(); uis.forEach((u) => u.refreshAll()); changed("scene"); title();
setStatus("Ready. Drag shapes and models in from the Library, then Render PNG.");
setTimeout(() => drawLibrary().catch((err) => console.error(err)), 50);
ipcRenderer.invoke("app:info").then((info) => {   // the Photoshop bridge folder + watching for the panel's requests
  if (!WEB) BR.setRoot(window.__wbBridgeRoot || info.docs);
  try { LIB.setRoot(window.__wbLibDocs || info.docs); refs.drawMyLib(); mood.scan(); } catch (err) { console.error(err); }
  if (!WEB) { blender = createBlender({ root: () => BR.root(), scene: () => st.scene, out: () => st.out, name: () => fileBase(), busy: () => rendering || sculpt.active || medit.active || !!drag, job: studioJob, importModel: (n, b) => importModelData(n, b, null, true), select, commit, changed, say: setStatus, reveal: (f) => ipcRenderer.invoke("app:reveal", f),
    detach: (o) => { ["text", "edit", "plant", "rig", "emit", "steps", "sim", "sculpt"].forEach((k) => { delete o[k]; }); Object.keys(o).forEach((k) => { if (k[0] === "_") delete o[k]; }); o.sculpt = null; } }); refs.blenderWatch = blender.watch(); }
  if (!WEB) { LIB.setRefresh(async () => { if (st.view.myKind === "Shaders") await refs.drawMyLib(); }); lablink = createLabLink({ docs: window.__wbLibDocs || info.docs, version: VERSION, scene: () => st.scene, busy: () => rendering || sculpt.active || medit.active || !!drag || !!gz, decode: decodeImage, LIB, importModel: (n, b) => importModelData(n, b, null, true), select, commit, changed, say: setStatus }); LIB.refresh(); }
  if (!WEB) refs.bridgeWatch = BR.watch({ docSize: applyDocSize, picture: (p) => { refs.psPic = p; uis.forEach((u) => u.refreshAll()); setStatus("Photoshop sent a picture: " + p.name + " (Surfaces card)"); } });
}).catch((err) => console.error(err));

// for the automated tests
window.__wb = { SHOW, get space() { return space; }, get play() { return play; }, get fur() { return fur; }, sculpt, medit, get txt() { return txt; }, get pics() { return pics; }, get plants() { return plants; }, get blender() { return blender; }, get lablink() { return lablink; }, get chars() { return chars; }, get beasts() { return beasts; }, get bits() { return bits; }, get prints() { return prints; }, get phys() { return phys; }, get music() { return music; }, mood, MO, get mot() { return mot; }, get cpath() { return cpath; }, CP: req("../engine/campath.js"), renderFilm, exportScene, saveEXR, importStudioFile, TL: () => TL, TP: () => TP, HELP, newScene, importModel, decodeImage, addKitModel, KIT, addTerrain, addGeoFromFolder, openTerrainLab, importModelData, LIB, applyLibItem, importPathsToLibrary, rebakeShader, uis, sweepAll, BR, sendToPhotoshop, refs, pal, commands, st, vp, S, ED, CT, PK, SC, addThing, select, changed, commit, undo, redo, loadScene, renderNow, save, openScene, snap, hist, net, resetHistory, setStatus, get homeCam() { return homeCam; }, get filePath() { return filePath; }, set filePath(p) { filePath = p; }, get dirty() { return dirty; }, set dirty(v) { dirty = v; }, NONE };
