// Pixel Scape app: the camera path in the 3D view (desktop). The path is the film camera's keys (engine/campath.js), drawn as a line with a
// round handle for every point, the picked point's aim, and a small camera at the playhead. Everything here edits those keys, so the
// timeline, undo and saved scenes need nothing extra. It shows in the Animate step while you look around; never in a render.
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
const req = window.require;
const CP = req("../engine/campath.js"), MO = req("../engine/motion.js");
const { el } = req("../engine/kit/ui.js");
const N = 240, GAP = 2, HIT = 11, MINT = 0x5effc8, CYAN = 0x4fd8ff;
const v3 = (p) => new THREE.Vector3(p.x, p.y, p.z), near = (a, b) => a != null && Math.abs(a - b) < 1e-3;

export const CAMPATH_HELP = {
  "card:Camera path": "Build the camera's route through the scene from points, and drag them in the view.",
  "view.camPath": "Draws the camera's route in the 3D view while you are in the Animate step. It never shows in a render.",
  "btn:Add this view": "Adds what you see now as the next point, two seconds after the last one. Look around, press it again, and the camera flies between them.",
  "btn:Whole path": "Steps back until the whole route is in view, so you can drag its points.",
  "btn:Even speed": "Shares the time out by distance, so the camera doesn't rush one stretch and crawl the next. The route keeps its points.",
  "btn:Close the loop": "Adds a last point where the first one is, so the film can repeat without a jump.",
  "btn:Look through": "Moves the playhead to the picked point and shows what the camera sees there.",
  "btn:Set to this view": "Moves the picked point to where you are looking from now.",
  "btn:Delete point": "Takes the picked point out of the route (Delete key). Undo brings it back."
};

/* h = { st, vp, canvas, mot, shown() -> the path may show, select(o), changed(kind), say(text, err) } */
export function createCamPath(h) {
  const { st, vp, canvas, mot } = h, sc = () => st.scene; if (st.view.camPath == null) st.view.camPath = true;
  const flat = (o) => Object.assign({ depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false }, o);
  const group = new THREE.Group(); group.visible = false; vp.world.scene.add(group);
  const add = (o, order) => { o.renderOrder = order; o.frustumCulled = false; group.add(o); return o; };
  const disc = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill(); return new THREE.CanvasTexture(c); })();
  const dpr = vp.renderer.getPixelRatio();
  const under = add(new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(flat({ color: 0x000000, opacity: 0.6 }))), 12);
  const line = add(new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(flat({ color: MINT }))), 13);
  const beads = add(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial(flat({ color: MINT, size: 4 * dpr, sizeAttenuation: false, map: disc }))), 13);   // one every half second: close together = slow
  const rim = add(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial(flat({ color: 0x000000, size: 17 * dpr, sizeAttenuation: false, map: disc }))), 14);
  const dots = add(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial(flat({ vertexColors: true, size: 13 * dpr, sizeAttenuation: false, map: disc }))), 15);
  const aimLine = add(new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(flat({ color: CYAN, opacity: 0.8 }))), 13);
  const aimDot = add(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial(flat({ color: CYAN, size: 11 * dpr, sizeAttenuation: false }))), 15);
  const body = add(new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(flat({ color: 0xffffff }))), 16);
  { const a = 0.8, b = 0.45, c = -1.2, q = [[-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]], v = []; q.forEach((p, i) => v.push(0, 0, 0, ...p, ...p, ...q[(i + 1) % 4])); v.push(-a * 0.5, b, c, 0, b * 1.8, c, 0, b * 1.8, c, a * 0.5, b, c); body.geometry.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); }
  const setPos = (o, list) => { o.geometry.dispose(); o.geometry = new THREE.BufferGeometry(); o.geometry.setAttribute("position", new THREE.Float32BufferAttribute(list.flatMap((p) => [p.x, p.y, p.z]), 3)); };

  // ---- the arrows on the picked point
  const proxy = new THREE.Object3D(); vp.world.scene.add(proxy); let armed = false;
  const tc = new TransformControls(vp.camera, canvas); tc.setSize(0.7); tc.setMode("translate"); const arrows = tc.getHelper(); vp.world.scene.add(arrows); vp.tc2 = tc;
  tc.addEventListener("change", () => { vp.dirty = true; });
  tc.addEventListener("dragging-changed", (e) => { armed = e.value; if (!e.value) finish(); });
  tc.addEventListener("objectChange", () => { if (armed && at != null) shift(proxy.position); });

  let at = null, onAim = false, pts = [], path = [], sig = "", drag = null, view = null;
  const has = () => CP.times(sc().motion).length > 0, following = () => !!(sc().motion && sc().motion.look), key = () => (at == null ? null : pts.find((p) => near(at, p.t)) || null);
  function rebuild() {
    const m = sc().motion, look = m && m.look ? sc().objs.find((o) => o.id === m.look) : null;
    const s = m ? JSON.stringify([m.tracks.filter((tr) => tr.on === "cam" || (look && tr.on === look.id)), look && [look.id, look.x, look.y, look.z], at]) : ""; if (s === sig) return; sig = s;
    pts = CP.points(sc()); path = CP.samples(sc(), N); if (at != null && !key()) at = null;
    setPos(line, path); setPos(under, path.map((p) => ({ x: p.x, y: p.y - 0.01, z: p.z }))); setPos(dots, pts.map((p) => p.pos)); setPos(rim, pts.map((p) => p.pos));
    const a = path.length ? path[0].t : 0, b = path.length ? path[path.length - 1].t : 0, half = []; for (let t = a + 0.5; t < b - 1e-6 && half.length < 400; t += 0.5) half.push(CP.posOf(CP.camAt(sc(), t))); setPos(beads, half);
    dots.geometry.setAttribute("color", new THREE.Float32BufferAttribute(pts.flatMap((p) => (near(at, p.t) ? [1, 1, 1] : [0.37, 1, 0.78])), 3));
    const k = key(); aimLine.visible = !!k; aimDot.visible = !!k && !following(); if (k) { setPos(aimLine, [k.pos, k.aim]); setPos(aimDot, [k.aim]); if (!armed) proxy.position.copy(v3(onAim ? k.aim : k.pos)); }
  }
  // called by the view just before it draws; cam = the camera it draws with
  function before(cam) {
    view = cam; let on = !!st.view.camPath && !mot.playing && h.shown() && has();
    if (on) { rebuild(); const c = CP.camAt(sc(), mot.time), p = CP.posOf(c), e = CP.posOf(cam), d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
      on = d > 0.02 * Math.max(cam.dist, 0.5);   // looking through the film camera: its own path would fill the picture
      if (on) { body.position.copy(v3(p)); body.up.set(0, 1, 0); body.lookAt(2 * p.x - c.tx, 2 * p.y - c.ty, 2 * p.z - c.tz); body.scale.setScalar(d * 0.035); } }
    group.visible = on; const eye = CP.posOf(cam), grip = on && !!key() && !(onAim && following()) && proxy.position.distanceTo(v3(eye)) > 0.05 * Math.max(cam.dist, 0.5);   // no arrows in your own eye
    if (grip && tc.object !== proxy) tc.attach(proxy); else if (!grip && tc.object) tc.detach();
  }

  // ---- editing
  const M = () => sc().motion;
  function redraw() { mot.draw(); vp.dirty = true; }
  function shift(p) { if (at == null) return; if (onAim) CP.aimAt(sc(), at, p); else CP.moveTo(sc(), at, p); redraw(); }
  function finish() { if (at == null) return; mot.edit(() => {}, onAim ? "Moved the aim of the point" : "Moved the point"); }
  function pick(t, aim) { h.select(null); at = t; onAim = !!aim; sig = ""; h.changed("val"); }
  function clear() { if (at == null) return; at = null; onAim = false; sig = ""; vp.dirty = true; }
  const say = (text) => h.say(text, true);
  const views = () => (mot.camera() ? Object.assign({}, mot.camera()) : sc().cam);
  function addView() { if (mot.rec) { say("Turn REC off first: it already sets camera keys while you look around."); return; } let t = null; mot.stop(); mot.edit(() => { const keep = Object.assign({}, sc().cam); Object.assign(sc().cam, views()); t = CP.append(sc(), GAP); Object.assign(sc().cam, keep); });
    if (t == null) { say("The film is as long as it can be."); return; } const n = CP.times(M()).length; pick(t); h.say(n === 1 ? "First point set. Look around and press Add this view again." : "Point " + n + " at " + t.toFixed(1) + " s. Press Play to fly it, or Whole path to drag it."); }
  function overview() {
    if (!has()) { say("No path yet. Press Add this view."); return; } if (mot.rec) { say("Turn REC off first, or looking around would change the path."); return; } mot.stop(); rebuild();
    const box = new THREE.Box3(); path.forEach((p) => box.expandByPoint(v3(p))); pts.forEach((p) => box.expandByPoint(v3(p.aim))); const s = box.getBoundingSphere(new THREE.Sphere()), c = sc().cam, first = CP.camAt(sc(), pts[0].t);
    c.fov = Math.max(35, c.fov); Object.assign(c, { tx: s.center.x, ty: s.center.y, tz: s.center.z, yaw: first.yaw + 50, pitch: 35, dist: Math.max(1, s.radius) / Math.sin(c.fov / 2 * Math.PI / 180) * 1.1 }); h.changed("view");
    h.say("Drag a point to move it. Double-click the line to add one.");
  }
  function through() { if (key()) mot.seek(at, true); }
  function set() { if (!key()) return; mot.edit(() => { const keep = Object.assign({}, sc().cam); Object.assign(sc().cam, views()); CP.replace(sc(), at); Object.assign(sc().cam, keep); }, "The point is where you look from now"); }
  function remove() { if (!key()) return false; const t = at; mot.edit(() => CP.remove(sc(), t), "Point deleted"); clear(); h.changed("val"); return true; }
  function even() { if (CP.times(M()).length < 3) { say("Even speed needs at least three points."); return; } let ok = false; at = null; mot.edit(() => { ok = CP.even(sc()); }); if (ok) h.say("The camera now travels at an even speed"); else say("There is no distance to share out on this path."); h.changed("val"); }
  function close() { if (CP.times(M()).length < 2) { say("Closing the loop needs at least two points."); return; } let t = null; mot.edit(() => { t = CP.close(sc()); }); if (t == null) say("The path already ends where it starts."); else h.say("The camera now ends where it starts, at " + t.toFixed(1) + " s"); h.changed("val"); }

  // ---- the pointer: a point follows it across the screen, the arrows move it along one direction
  const scr = (p) => vp.project(p.x, p.y, p.z), gapTo = (p, e) => { const q = scr(p); return q.z > 1 || q.z < -1 ? Infinity : Math.hypot(q.x - e.clientX, q.y - e.clientY); };
  function hit(e) {
    if (!group.visible) return null; let best = null, d = HIT; const k = key();
    pts.forEach((p) => { const g = gapTo(p.pos, e); if (g < d) { d = g; best = { t: p.t, aim: false, p: p.pos }; } }); if (k && !following()) { const g = gapTo(k.aim, e); if (g < d) best = { t: k.t, aim: true, p: k.aim }; } return best;
  }
  const own = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.altKey || !group.visible || (tc.object && tc.axis)) return; const q = hit(e); if (!q) return;
    own(e); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a made-up pointer in a test */ } canvas.focus(); if (!near(at, q.t) || onAim !== q.aim) pick(q.t, q.aim); const s = scr(q.p); drag = { x: e.clientX, y: e.clientY, dx: s.x - e.clientX, dy: s.y - e.clientY, z: s.z, moved: false };
  }, true);
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) { if (group.visible) canvas.style.cursor = hit(e) ? "grab" : ""; return; } own(e); if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return; drag.moved = true;
    const n = vp.ndc(e.clientX + drag.dx, e.clientY + drag.dy); shift(new THREE.Vector3(n.x, n.y, drag.z).unproject(vp.camera));
  }, true);
  const up = (e) => { if (!drag) return; own(e); const d = drag; drag = null; if (d.moved) finish(); };
  canvas.addEventListener("pointerup", up, true); canvas.addEventListener("pointercancel", up, true);
  canvas.addEventListener("dblclick", (e) => {
    if (!group.visible || path.length < 2 || hit(e)) return; let best = null, d = HIT; path.forEach((p) => { const g = gapTo(p, e); if (g < d) { d = g; best = p; } }); if (!best) return;
    own(e); let t = null; mot.edit(() => { t = CP.insert(sc(), best.t); }); if (t != null) { pick(t); h.say("Point added at " + t.toFixed(1) + " s"); }
  }, true);
  function onKey(e) { const k = e.key; if (at == null || !group.visible) return false; if (k === "Delete" || k === "Backspace") return remove(); if (k === "Escape") { clear(); h.changed("val"); return true; } return false; }

  // ---- the Camera path card
  function card(ui, btn) {
    const { checkRow, bind } = ui, only = (n, f) => { ui.showIf(n, f); return n; }, wrap = (...k) => el("div", { class: "row wrap meven" }, k), picked = () => at != null && CP.times(M()).some((t) => near(at, t));
    const info = el("div", { class: "wbsize" }); bind(() => { const T = CP.times(M()); info.textContent = !T.length ? "No points yet" : T.length + (T.length === 1 ? " point" : " points, " + (T[T.length - 1] - T[0]).toFixed(1) + " s"); });
    const who = el("div", { class: "lbl3" }); bind(() => { who.textContent = "POINT " + (CP.times(M()).findIndex((t) => near(at, t)) + 1) + (picked() ? " AT " + at.toFixed(1) + " S" : ""); });
    return ui.card("Camera path", [
      info, wrap(btn("Add this view", addView), btn("Whole path", overview)), checkRow("Show in the view", "view.camPath"),
      only(wrap(btn("Even speed", even), btn("Close the loop", close)), () => CP.times(M()).length > 1),
      only(who, picked), only(wrap(btn("Look through", through), btn("Set to this view", set), btn("Delete point", remove)), picked),
      only(el("div", { class: "hint", text: "Drag a point, or its arrows, in the view. The square is what the camera looks at. Double-click the line to add a point." }), has)
    ]);
  }
  return { before, card, clear, onKey, pick, addView, overview, even, close, remove, set, through, get at() { return at; }, get points() { return pts; }, get visible() { return group.visible; }, get dragging() { return armed || !!drag; } };
}
