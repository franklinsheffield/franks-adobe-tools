// Pixel Scape model editing in the window: the cage over the model, picking points, edges and faces, the handles, and the Model card
// with its edit tools and modifier list. The engine is engine/objedit.js (which joins engine/polymesh.js and engine/modifiers.js to scene objects).
// app.js calls createMeshEdit(vp, hooks), sync() after every vp.sync(), tune() when a dial moves and settle() at the start of every commit.
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";

const req = window.require;
const OE = req("../engine/objedit.js"), PM = req("../engine/polymesh.js"), MF = req("../engine/modifiers.js"), MO = req("../engine/motion.js");
const MANIFOLD = "./vendor/manifold.js";   // loaded on first use; the web build leaves it out
const MINT = 0x5effc8, PICK = 0xffb347, NEAR = 14;

// the Model card's values (st.medit). Lengths are parts of the original model, where 2 is its longest side
export const editDefaults = () => ({ mode: "faces", tool: "translate", dist: 0.4, each: false, width: 0.15, depth: 0, bwidth: 0.1, segs: 3, cuts: 1, slide: 0, crease: 1, modI: 0 });
const OPS = {   // what each tool picks, which dials it follows and what it does
  extrude: { kind: "faces", keys: ["dist", "each"], run: (m, s, q) => PM.extrude(m, s, { distance: q.dist, each: q.each }) },
  inset: { kind: "faces", keys: ["width", "depth", "each"], run: (m, s, q) => PM.inset(m, s, { width: q.width, depth: q.depth, each: q.each }) },
  bevel: { kind: "edges", keys: ["bwidth", "segs"], run: (m, s, q) => PM.bevel(m, s, { width: q.bwidth, segments: q.segs }) },
  cut: { kind: "edges", keys: ["cuts", "slide"], run: (m, s, q) => PM.loopCut(m, s[0], { cuts: q.cuts, slide: q.slide }) },
  crease: { kind: "edges", keys: ["crease"], run: (m, s, q) => PM.setCrease(m, s, q.crease) },
  split: { kind: "faces", keys: [], run: (m, s) => PM.subdivide(m, { faces: s }) },
  remove: { kind: "faces", keys: [], run: (m, s) => { if (s.length >= m.f.length) throw new Error("this would remove the whole model; press Finish and Delete instead"); return PM.deleteFaces(m, s); } }
};
const NAMES = { extrude: "Extrude", inset: "Inset", bevel: "Bevel", cut: "Loop cut", crease: "Crease", split: "Split faces", remove: "Delete faces" };
const MODS = [["mirror", "Mirror"], ["array", "Array"], ["subdivide", "Smooth"], ["bevel", "Round edges"], ["boolean", "Cut / join"]];
const ALL = Object.assign({}, ...Object.values(MF.DEFAULTS)), copy = (x) => JSON.parse(JSON.stringify(x));

// hooks: { state, scene(), selected(), commit(), changed(kind), replaceStep(), status(text, isError), onLeave() }
export function createMeshEdit(vp, hooks) {
  const q = hooks.state, canvas = vp.canvas, status = (t, bad) => hooks.status(t, bad);
  let obj = null, cur = null, curFor = null, last = null, from = null, wasm = null, loading = null, press = null, grab = null, errors = [], errorsFor = null, frame = 0;
  const ctx = () => ({ objs: hooks.scene().objs, manifold: wasm });

  /* ---------- the edit of the selected object: its own, or a first one that is not in the scene yet ---------- */
  function edit(o) { if (OE.valid(o)) { cur = o.edit; curFor = o; return cur; } const key = o.type === "mesh" ? o.mesh : o.type; if (!cur || curFor !== o || cur.first !== key) { cur = Object.assign(OE.open(o), { first: key }); curFor = o; } return cur; }
  const sel = () => (obj && edit(obj).sel) || { kind: q.mode, list: [] };
  function setSel(kind, list) { const e = Object.assign({}, edit(obj), { sel: { kind, list } }); if (OE.valid(obj)) obj.edit = e; else cur = e; q.mode = kind; }
  // the picked parts as points, edges or faces, whichever a tool needs
  function picked(kind) {
    const s = sel(), m = edit(obj).base; if (s.kind === kind) return s.list;
    const on = new Set(s.kind === "points" ? s.list : s.kind === "edges" ? s.list.flat() : s.list.flatMap((i) => m.f[i].v));
    if (kind === "points") return [...on];
    if (kind === "faces") return m.f.flatMap((f, i) => (f.v.every((p) => on.has(p)) ? [i] : []));
    if (s.kind === "faces") { const seen = new Map(); for (const i of s.list) m.f[i].v.forEach((a, k, v) => { const b = v[(k + 1) % v.length]; seen.set(PM.ekey(a, b), [a, b]); }); return [...seen.values()]; }
    return PM.edges(m).filter(([a, b]) => on.has(a) && on.has(b));
  }

  /* ---------- changing a model ---------- */
  // put a change on the object. The paint and the keyframes follow at the next settle()
  function put(o, change) { edit(o); if (!OE.valid(o) && cur.sel && !("sel" in change)) change = Object.assign({ sel: cur.sel }, change);
    if (!OE.valid(o)) change = Object.assign({ base: cur.base }, change);
    const was = Object.assign({}, o); errors = OE.apply(o, change, ctx()); errorsFor = o; if (!from || from.o !== o) from = { o, was };
    const e = errors.find((x) => !x.wait); if (e) status((MODS.find((m) => m[0] === e.type) || ["", "Modifier"])[1] + ": " + e.message, true); if (errors.some((x) => x.wait)) engine(); return errors; }
  function attempt(fn) { try { fn(); return true; } catch (err) { status(String(err.message || err), true); return false; } }
  function op(name) {
    if (!obj) return false; const O = OPS[name], list = picked(O.kind); if (!list.length) { status("Pick " + (O.kind === "faces" ? "a face" : "an edge") + " first.", true); return false; }
    return attempt(() => { const before = edit(obj).base, r = O.run(before, list, q); show(r); last = { name, o: obj, before, list, result: r.mesh, sig: sig(name) }; hooks.commit(); hooks.changed("val"); status(NAMES[name] + ": " + r.mesh.f.length.toLocaleString("en-US") + " faces. " + (O.keys.length ? "Its dials still change it." : "")); });
  }
  const sig = (name) => OPS[name].keys.map((k) => q[k]).join();
  function show(r) { const s = r.faces.length ? { kind: "faces", list: r.faces } : r.edges.length ? { kind: "edges", list: r.edges } : { kind: q.mode, list: q.mode === "points" ? r.points : [] }; put(obj, { base: r.mesh, sel: s }); q.mode = s.kind; }
  // a dial moved: redo the last tool with the new value, or run the modifier list again
  function tune() {
    const o = hooks.selected(); if (!o || !OE.can(o)) return;
    if (last && last.o === obj && obj && OE.valid(obj) && obj.edit.base === last.result && sig(last.name) !== last.sig) attempt(() => { last.sig = sig(last.name); const r = OPS[last.name].run(last.before, last.list, q); show(r); last.result = r.mesh; });
    if (work && work.o === o && OE.valid(o)) { const i = o.edit.mods.indexOf(work.src); if (i >= 0) { const next = Object.assign({}, work.src); let diff = false; for (const k in MF.DEFAULTS[next.type]) if (JSON.stringify(work.m[k]) !== JSON.stringify(next[k])) { next[k] = copy(work.m[k]); diff = true; }
      if (diff) attempt(() => { const mods = o.edit.mods.slice(); mods[i] = next; work.src = next; put(o, { mods }); }); } }
  }
  // before a commit: paint moves over to the new triangles, keyframes follow the model's new centre, booleans follow moved shapes
  function settle() {
    if (from) { const { o, was } = from; from = null; if (hooks.scene().objs.includes(o)) { attempt(() => { if (OE.carryPaint(was, o)) status("The paint moved over to the new shape."); }); follow(o, was); } }
    const r = OE.refresh(hooks.scene().objs, wasm); if (r.wait) engine(); if (r.errors.length) status("Cut / join: " + r.errors[0].message, true);
  }
  function follow(o, was) {
    const mo = hooks.scene().motion; if (!mo) return;
    for (const [k, fn] of [["x", (v) => v + o.x - was.x], ["y", (v) => v + o.y - was.y], ["z", (v) => v + o.z - was.z], ["s", (v) => v * o.s / was.s]]) { if (Math.abs(o[k] - was[k]) < 1e-9) continue; const t = MO.track(mo, o.id, k); if (!t) continue; if (t.k) t.k.forEach((p) => { p.v = fn(p.v); }); if (t.bake) t.bake = Object.assign({}, t.bake, { v: Array.from(t.bake.v, fn) }); }
  }
  // the cutting engine (Manifold, Apache 2.0) loads on first use, then the waiting booleans run
  function engine() {
    if (wasm || loading) return loading; status("Loading the cutting engine...");
    loading = (async () => {
      const file = req("path").join(decodeURIComponent(new URL(".", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), "vendor", "manifold.wasm");
      wasm = await MF.loadManifold((await import(MANIFOLD)).default, { wasmBinary: new Uint8Array(req("fs").readFileSync(file)) });
      settle(); hooks.replaceStep(); hooks.changed("val"); if (!errors.some((x) => !x.wait)) { errors = []; status("Cut / join is ready."); }
    })().catch((err) => { loading = null; status("The cutting engine did not start: " + (err.message || err), true); });
    return loading;
  }

  /* ---------- modifiers ---------- */
  let work = null;   // the picked modifier as the dials see it: { o, src, m }
  const mods = () => { const o = hooks.selected(); return o && OE.valid(o) ? o.edit.mods : []; };
  const target = () => { const o = hooks.selected(); return o && OE.can(o) ? o : null; };
  const modNow = () => { const L = mods(); if (!L.length) return null; q.modI = Math.max(0, Math.min(L.length - 1, q.modI)); return L[q.modI]; };
  function dials() { const src = modNow(), o = target(); if (!src) return ALL; if (!work || work.src !== src || work.o !== o) work = { o, src, m: Object.assign(copy(ALL), copy(src)) }; return work.m; }
  function setMods(list, say) { const o = target(); if (!o) return false; return attempt(() => { const had = OE.valid(o) ? o.edit.base : null; put(o, { mods: list }); if (!had && !obj) q.mode = "faces"; hooks.commit(); hooks.changed("val"); if (say && !errors.length) status(say); }); }
  function addMod(type) {
    const o = target(); if (!o) return false; const extra = {}, L = mods(); if (type === "boolean") { const b = seconds(o)[0]; if (!b) { status("Cut / join needs a second shape in the scene.", true); return false; } extra.with = b.id; b.hide = true; }
    if (type === "mirror") extra.cut = true; q.modI = L.length; return setMods(L.concat(MF.modifier(type, extra)), MODS.find((m) => m[0] === type)[1] + " added.");
  }
  // shapes that can cut this one: closest first
  const seconds = (o) => hooks.scene().objs.filter((b) => b !== o && OE.can(b) && !OE.circular(o, b, ctx())).sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y, a.z - o.z) - Math.hypot(b.x - o.x, b.y - o.y, b.z - o.z));
  const stackOps = {
    remove: () => { const L = mods().slice(), m = L[q.modI]; if (!m) return; L.splice(q.modI, 1); const b = m.type === "boolean" && hooks.scene().objs.find((x) => x.id === m.with); if (b) delete b.hide; setMods(L, "Modifier removed."); },
    move: (d) => { const L = mods().slice(), i = q.modI, j = i + d; if (!L[i] || !L[j]) return; [L[i], L[j]] = [L[j], L[i]]; q.modI = j; setMods(L, "Order changed."); },
    toggle: (i) => { const L = mods().slice(); L[i] = Object.assign({}, L[i], { on: L[i].on === false }); setMods(L, "Modifier " + (L[i].on ? "on." : "off.")); },
    second: (id) => { const L = mods().slice(), m = L[q.modI], b = hooks.scene().objs.find((x) => x.id === id), was = m && hooks.scene().objs.find((x) => x.id === m.with); if (!m || !b) return; if (was) delete was.hide; b.hide = true; L[q.modI] = Object.assign({}, m, { with: id }); setMods(L, "Second shape changed."); },
    apply: () => { const o = target(); if (!o || !mods().length) return; attempt(() => { OE.applyMods(o); cur = null; hooks.commit(); hooks.changed("val"); status("The modifiers are part of the model now."); }); }
  };

  /* ---------- the cage ---------- */
  const group = new THREE.Group(); group.matrixAutoUpdate = false; group.visible = false; vp.world.scene.add(group);
  const lift = (m) => { m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n gl_Position.z -= 0.0006 * gl_Position.w;"); }; return m; };   // drawn just in front of the model
  const line = (color, opacity, depthTest) => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), lift(new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest, depthWrite: false, fog: false, toneMapped: false }))); l.renderOrder = 12; l.frustumCulled = false; group.add(l); return l; };
  const dots = (color, size) => { const p = new THREE.Points(new THREE.BufferGeometry(), lift(new THREE.PointsMaterial({ color, size, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false, toneMapped: false }))); p.renderOrder = 13; p.frustumCulled = false; group.add(p); return p; };
  const back = line(MINT, 0.16, false), cage = line(MINT, 0.75, true), hotLine = line(PICK, 1, false), allDots = dots(MINT, 7), hotDots = dots(PICK, 10); hotDots.material.depthTest = false; hotDots.renderOrder = 14;
  const hotFace = new THREE.Mesh(new THREE.BufferGeometry(), lift(new THREE.MeshBasicMaterial({ color: PICK, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false }))); hotFace.renderOrder = 11; hotFace.frustumCulled = false; group.add(hotFace);
  const grip = new THREE.Object3D(); group.add(grip);
  const tc = new TransformControls(vp.camera, canvas), helper = tc.getHelper(); tc.setSize(0.75); tc.setSpace("world"); vp.world.scene.add(helper);
  const setPos = (n, list) => { n.geometry.dispose(); n.geometry = new THREE.BufferGeometry(); n.geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(list), 3)); n.visible = list.length > 0; };
  let drawn = null, drawnSel = null, tris = null;
  function draw() {
    const e = edit(obj), m = e.base, s = sel(); if (e.fit) { const M = MF.objMatrix(obj, e.fit); group.matrix.set(...M, 0, 0, 0, 1); group.matrixWorldNeedsUpdate = true; }
    if (drawn !== m) { const L = PM.edges(m).flatMap(([a, b]) => [...m.v[a], ...m.v[b]]); setPos(back, L); setPos(cage, L); setPos(allDots, m.v.flat()); tris = null; }
    if (drawn !== m || drawnSel !== s) {
      const P = picked("points").map((i) => m.v[i]); setPos(hotDots, s.kind === "points" ? P.flat() : []); setPos(hotLine, s.kind === "points" ? [] : picked("edges").flatMap(([a, b]) => [...m.v[a], ...m.v[b]]));
      setPos(hotFace, s.kind === "faces" ? s.list.flatMap((i) => PM.triangulate(m, i).flatMap((t) => t.flatMap((k) => m.v[m.f[i].v[k]]))) : []);
      if (!grab) { if (P.length) { const c = [0, 0, 0]; P.forEach((p) => p.forEach((x, k) => { c[k] += x / P.length; })); grip.position.set(...c); grip.rotation.set(0, 0, 0); grip.scale.set(1, 1, 1); if (tc.object !== grip) tc.attach(grip); } else if (tc.object) tc.detach(); }
    }
    allDots.visible = s.kind === "points"; tc.setMode(q.tool); drawn = m; drawnSel = s; vp.dirty = true;
  }
  tc.addEventListener("change", () => { vp.dirty = true; });
  tc.addEventListener("dragging-changed", (ev) => {
    if (ev.value) { grip.updateMatrix(); grab = { base: edit(obj).base, points: picked("points"), inv: grip.matrix.clone().invert(), moved: false }; last = null; }
    else if (grab) { cancelAnimationFrame(frame); frame = 0; const g = grab; if (g.moved) pull(); grab = null; drawnSel = null; if (g.moved) { hooks.commit(); hooks.changed("val"); } else draw(); }
  });
  function pull() { frame = 0; if (!grab || !obj) return; grip.updateMatrix(); const M = grip.matrix.clone().multiply(grab.inv), v = new THREE.Vector3(); attempt(() => put(obj, { base: PM.movePoints(grab.base, grab.points, (p) => v.set(...p).applyMatrix4(M).toArray()).mesh })); hooks.changed("drag"); }
  tc.addEventListener("objectChange", () => { if (!grab) return; grab.moved = true; if (!frame) frame = requestAnimationFrame(pull); });

  /* ---------- picking: a click without a drag. Drags go on to the camera ---------- */
  const screen = (p) => { const v = new THREE.Vector3(...p).applyMatrix4(group.matrix).project(vp.camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, v.z]; };
  function faceAt(x, y) {
    const m = edit(obj).base, r = vp.rayAt(x, y), inv = group.matrix.clone().invert(), o = new THREE.Vector3(r.ox, r.oy, r.oz).applyMatrix4(inv), d = new THREE.Vector3(r.dx, r.dy, r.dz).transformDirection(inv), ray = new THREE.Ray(o, d), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), hit = new THREE.Vector3(); let best = -1, dist = Infinity;
    if (!tris) tris = m.f.flatMap((f, i) => PM.triangulate(m, i).map((t) => [i, f.v[t[0]], f.v[t[1]], f.v[t[2]]]));
    for (const [i, a, b, c] of tris) if (ray.intersectTriangle(A.set(...m.v[a]), B.set(...m.v[b]), C.set(...m.v[c]), true, hit)) { const l = hit.distanceTo(o); if (l < dist) { dist = l; best = i; } }
    return best;
  }
  function pickAt(x, y) {   // -> { kind, item } or null. Points and edges come from the face under the pointer, or from the outline close to it
    const m = edit(obj).base, f = faceAt(x, y), kind = q.mode; if (kind === "faces") return f < 0 ? null : f;
    const ps = f >= 0 ? m.f[f].v : null, reach = f >= 0 ? Infinity : NEAR; let best = null, d = reach;
    if (kind === "points") { for (const i of ps || m.v.keys()) { const s = screen(m.v[i]), l = Math.hypot(s[0] - x, s[1] - y); if (s[2] < 1 && l < d) { d = l; best = i; } } return best; }
    for (const [a, b] of ps ? ps.map((p, i) => [p, ps[(i + 1) % ps.length]]) : PM.edges(m)) { const s = screen(m.v[a]), t = screen(m.v[b]), ux = t[0] - s[0], uy = t[1] - s[1], k = Math.max(0, Math.min(1, ((x - s[0]) * ux + (y - s[1]) * uy) / (ux * ux + uy * uy || 1))), l = Math.hypot(s[0] + ux * k - x, s[1] + uy * k - y); if (l < d) { d = l; best = [a, b]; } }
    return best;
  }
  const same = (a, b) => (Array.isArray(a) ? PM.ekey(...a) === PM.ekey(...b) : a === b);
  function click(x, y, add) { const hit = pickAt(x, y), s = sel(), old = s.kind === q.mode ? s.list : picked(q.mode); if (hit == null && add) return; const has = hit != null && old.some((i) => same(i, hit));
    setSel(q.mode, hit == null ? [] : add ? (has ? old.filter((i) => !same(i, hit)) : old.concat([hit])) : [hit]); last = null; hooks.changed("val"); }
  canvas.addEventListener("pointerdown", (e) => { press = obj && e.button === 0 && !e.altKey && !over() ? { x: e.clientX, y: e.clientY, shift: e.shiftKey } : null; }, true);
  canvas.addEventListener("pointerup", (e) => { const p = press; press = null; if (p && obj && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) setTimeout(() => { if (obj) click(p.x, p.y, p.shift); }, 0); }, true);
  canvas.addEventListener("dblclick", (e) => { if (!obj) return; e.stopImmediatePropagation(); if (q.mode === "edges" && sel().list.length) loop(); }, true);
  const over = () => !!(obj && tc.object && (tc.axis || tc.dragging));
  function all() { const m = edit(obj).base, n = q.mode === "faces" ? m.f.map((_, i) => i) : q.mode === "points" ? m.v.map((_, i) => i) : PM.edges(m); setSel(q.mode, sel().list.length === n.length ? [] : n); hooks.changed("val"); }
  function loop() { if (!obj) return; const L = picked("edges"); if (!L.length) { status("Pick an edge first.", true); return; } const m = edit(obj).base, seen = new Map(); for (const e of L) for (const x of PM.edgeLoop(m, e)) seen.set(PM.ekey(...x), x); setSel("edges", [...seen.values()]); hooks.changed("val"); }
  function mode(kind) { if (obj) setSel(kind, picked(kind)); else q.mode = kind; hooks.changed("val"); }
  const KEYS = { 1: () => mode("points"), 2: () => mode("edges"), 3: () => mode("faces"), w: () => tool("translate"), e: () => tool("rotate"), r: () => tool("scale"), x: () => op("extrude"), i: () => op("inset"), v: () => op("bevel"), c: () => op("cut"), l: loop, a: () => all(), delete: () => op("remove"), backspace: () => op("remove"), escape: () => hooks.onLeave() };
  function tool(t) { q.tool = t; hooks.changed("val"); }
  window.addEventListener("keydown", (e) => {
    if (!obj || e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
    const fn = KEYS[String(e.key).toLowerCase()]; if (!fn && !/^(Tab|\[|\]|-|=|\+|b|p)$/i.test(e.key)) return;   // the rest would act on the whole object
    e.preventDefault(); e.stopImmediatePropagation(); if (fn) fn();
  }, true);

  /* ---------- in and out ---------- */
  function close() { obj = null; group.visible = false; if (tc.object) tc.detach(); last = null; grab = null; drawn = drawnSel = null; vp.dirty = true; }
  // after every vp.sync()
  function sync(o, gizmo, objs) {
    if (gizmo !== "edit" || !o || !objs.includes(o) || !OE.can(o)) { if (obj) close(); return; }
    if (obj !== o) { if (obj) close(); try { edit(o); } catch (err) { status("Can't edit this model: " + err.message, true); hooks.onLeave(true); return; } obj = o; if (cur.sel) q.mode = cur.sel.kind; }
    else if (!grab) { edit(o); if (cur.sel && cur.sel.kind !== q.mode) setSel(q.mode, picked(q.mode)); }
    group.visible = true; vp.selBox.visible = false; if (vp.tc.object) vp.tc.detach(); draw();
  }
  return { follow, get active() { return !!obj; }, get object() { return obj; }, get sel() { return obj ? sel() : null; }, get mesh() { return obj ? edit(obj).base : null; }, get ready() { return !!wasm; }, get errors() { return errorsFor === hooks.selected() ? errors : []; }, tc, OE,
    sync, tune, settle, op, all, loop, mode, tool, setSel: (k, l) => { setSel(k, l); hooks.changed("val"); }, over, engine, mods, modNow, dials, addMod, seconds, stackOps, can: OE.can, screen: (p) => screen(p) };
}

// the Inspector's Model card. k = { el, btn, live, enter(), leave(), selected(), name(obj) }
export function modelCard(ui, k) {
  const { card, sliderRow, segGroup, checkRow, showIf, bind, clear } = ui, { el, btn, live } = k, on = () => live.active, wrap = (...n) => el("div", { class: "row wrap" }, n);
  const even = (n, list) => el("div", {}, [el("div", { class: "row wrap", style: { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" } }, list)]), head = (text) => el("div", { class: "lbl3", text });
  const wide = (n, seg) => { Object.assign(seg.style, { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }); return el("div", {}, [seg]); };   // a full-width row of equal buttons
  const only = (n, fn) => { showIf(n, fn); return n; }, info = el("div", { class: "lbl3" });
  bind(() => { const s = live.sel, m = live.mesh; info.textContent = m ? m.v.length.toLocaleString("en-US") + " POINTS   " + m.f.length.toLocaleString("en-US") + " FACES   " + s.list.length.toLocaleString("en-US") + " PICKED" : ""; });
  const modeSeg = segGroup("medit.mode", [["points", "Points"], ["edges", "Edges"], ["faces", "Faces"]].map(([v, l]) => ({ v, l }))), toolSeg = segGroup("medit.tool", [["translate", "Move"], ["rotate", "Turn"], ["scale", "Size"]].map(([v, l]) => ({ v, l })));
  const is = (t) => () => { const m = live.modNow(); return !!m && m.type === t; }, some = () => live.mods().length > 0;
  const list = el("div", { class: "wbobjs wbmods" });
  bind(() => { const L = live.mods(), sig = JSON.stringify([L.map((m) => [m.type, m.on !== false]), k.q.modI, live.errors.map((e) => [e.index, e.message])]); if (list.__sig === sig) return; list.__sig = sig; clear(list); live.modNow();
    L.forEach((m, i) => { const bad = live.errors.find((e) => e.index === i && !e.wait), sw = el("span", { class: "k", role: "switch", "aria-checked": String(m.on !== false), text: m.on === false ? "OFF" : "ON" }), r = el("div", { class: "wbobj" + (i === k.q.modI ? " on" : "") }, [el("span", { text: (i + 1) + "  " + MODS.find((x) => x[0] === m.type)[1] + (bad ? "  (" + bad.message + ")" : "") }), sw]);
      sw.addEventListener("click", (e) => { e.stopPropagation(); live.stackOps.toggle(i); }); r.addEventListener("click", () => { k.q.modI = i; ui.refreshAll(); }); list.appendChild(r); }); });
  const second = el("select", { "data-key": "mod.with" }); bind(() => { const o = k.selected(), m = live.modNow(); clear(second); if (!o || !m || m.type !== "boolean") return; const L = live.seconds(o); if (!L.some((b) => b.id === m.with)) second.appendChild(el("option", { value: "", text: "Pick a shape..." })); L.forEach((b) => second.appendChild(el("option", { value: String(b.id), text: k.name(b) }))); second.value = m.with == null ? "" : String(m.with); });
  second.addEventListener("change", () => { if (second.value) live.stackOps.second(Number(second.value)); });
  const c = card("Model", [
    only(el("div", { class: "hint", text: "Shape this object by its points, edges and faces, or stack modifiers that you can change later." }), () => !on()),
    only(wrap(btn("Edit this model", k.enter)), () => !on()),
    only(info, on), only(wide(3, modeSeg), on), only(wide(3, toolSeg), on),
    only(even(3, [btn("Extrude", () => live.op("extrude")), btn("Inset", () => live.op("inset")), btn("Bevel", () => live.op("bevel")), btn("Loop cut", () => live.op("cut")), btn("Split faces", () => live.op("split")), btn("Crease", () => live.op("crease")), btn("Pick loop", live.loop), btn("Pick all", () => { if (on()) live.all(); }), btn("Delete faces", () => live.op("remove"))]), on),
    only(head("EXTRUDE AND INSET"), on), only(wrap(sliderRow("Distance", "medit.dist", -2, 2, 0.01, ""), sliderRow("Inset width", "medit.width", 0, 1, 0.01, ""), sliderRow("Inset depth", "medit.depth", -1, 1, 0.01, "")), on), only(checkRow("Each face by itself", "medit.each"), on),
    only(head("BEVEL, CUT AND CREASE"), on), only(wrap(sliderRow("Bevel width", "medit.bwidth", 0, 0.6, 0.005, ""), sliderRow("Bevel steps", "medit.segs", 1, 12, 1, "")), on), only(wrap(sliderRow("Cuts", "medit.cuts", 1, 12, 1, ""), sliderRow("Slide", "medit.slide", -1, 1, 0.01, ""), sliderRow("Crease sharp", "medit.crease", 0, 1, 0.05, "")), on),
    only(wrap(btn("Finish editing", k.leave)), on),
    head("MODIFIERS"), even(3, MODS.map(([t, l]) => btn(l, () => live.addMod(t)))), only(list, some),
    only(even(4, [btn("Earlier", () => live.stackOps.move(-1)), btn("Later", () => live.stackOps.move(1)), btn("Take off", live.stackOps.remove), btn("Apply all", live.stackOps.apply)]), some),
    only(wide(3, segGroup("mod.axis", [["x", "Left/right"], ["y", "Top/bottom"], ["z", "Front/back"]].map(([v, l]) => ({ v, l })))), is("mirror")), only(wrap(sliderRow("Mirror line", "mod.offset", -2, 2, 0.01, "")), is("mirror")), only(checkRow("Cut at the line", "mod.cut"), is("mirror")), only(wide(2, segGroup("mod.side", [{ v: 1, l: "Keep right / top" }, { v: -1, l: "Keep left / bottom" }])), () => is("mirror")() && !!live.dials().cut),
    only(wrap(sliderRow("Copies", "mod.count", 1, 60, 1, ""), sliderRow("Step across", "mod.step.0", -4, 4, 0.05, ""), sliderRow("Step up", "mod.step.1", -4, 4, 0.05, ""), sliderRow("Step back", "mod.step.2", -4, 4, 0.05, "")), is("array")), only(wrap(sliderRow("Turn each", "mod.turn.1", -180, 180, 1, " deg"), sliderRow("Lean each", "mod.turn.0", -180, 180, 1, " deg"), sliderRow("Roll each", "mod.turn.2", -180, 180, 1, " deg")), is("array")),
    only(wrap(sliderRow("Levels", "mod.levels", 1, 4, 1, "")), is("subdivide")), only(checkRow("Round the shape", "mod.smooth"), is("subdivide")),
    only(wrap(sliderRow("Edge width", "mod.width", 0, 0.5, 0.005, ""), sliderRow("Edge steps", "mod.segments", 1, 8, 1, ""), sliderRow("From angle", "mod.angle", 5, 170, 1, " deg")), is("bevel")),
    only(wide(3, segGroup("mod.op", [["subtract", "Cut away"], ["union", "Join"], ["intersect", "Overlap"]].map(([v, l]) => ({ v, l })))), is("boolean")), only(el("div", { class: "row" }, [el("span", { class: "lbl2", text: "Second shape" }), second]), is("boolean")),
    only(el("div", { class: "hint", text: "The second shape shows as wires and is left out of renders. Move it and the cut follows." }), is("boolean")),
    only(el("div", { class: "hint", text: "Click picks, Shift-click adds, drag looks around. Keys: 1 2 3 points, edges, faces; X extrude, I inset, V bevel, C loop cut, Esc finish." }), on)
  ]);
  showIf(c, () => on() || live.can(k.selected())); return c;
}

// hover help for the card, in help-app.js's format
export const MODEL_HELP = {
  "tab:Model": "Edit a model by its points, edges and faces, and stack modifiers on it.", "card:Model": "Edit a model by its points, edges and faces, and stack modifiers on it.",
  "btn:Edit this model": "Opens the object's cage of points, edges and faces. Shapes become editable models of the same size.", "btn:Finish editing": "Closes the cage. The model stays editable, also after saving.",
  "medit.mode": "What a click picks: points, edges or faces. Keys 1, 2 and 3.", "medit.tool": "What the handles do with the picked parts: move, turn or size. Keys W, E and R.",
  "btn:Extrude": "Pulls the picked faces out and builds walls behind them. Distance keeps changing it afterwards. Key: X.", "btn:Inset": "Draws a smaller copy of the picked faces inside them. Inset depth also pushes it in or out. Key: I.",
  "btn:Bevel": "Turns the picked edges into flat or round corners. Key: V.", "btn:Loop cut": "Cuts a new line of edges round the model, across the picked edge. Works on four-sided faces. Key: C.",
  "btn:Split faces": "Divides every picked face into smaller ones without changing the shape.", "btn:Crease": "Keeps the picked edges sharp when the Smooth modifier rounds the model.",
  "btn:Pick loop": "Picks the whole line of edges the picked edge belongs to. Double-click an edge does the same. Key: L.", "btn:Pick all": "Picks everything, or nothing when everything is picked. Key: A.", "btn:Delete faces": "Removes the picked faces and leaves a hole. Key: Delete.",
  "medit.dist": "How far Extrude pulls. Below zero pushes in. 2 is the original model's longest side.", "medit.width": "How wide the rim is that Inset leaves.", "medit.depth": "Moves the inset faces out, or in below zero.", "medit.each": "Treats every picked face separately instead of as one piece.",
  "medit.bwidth": "How wide the bevel is.", "medit.segs": "1 gives a flat bevel; more steps make it round.", "medit.cuts": "How many lines Loop cut adds.", "medit.slide": "Moves the cut towards one side.", "medit.crease": "1 keeps the edge fully sharp, 0 removes the crease.",
  "btn:Mirror": "Adds a modifier that keeps one half and mirrors it, so you only shape one side.", "btn:Array": "Adds a modifier that repeats the model in a row, a stair or a ring.", "btn:Smooth": "Adds a modifier that rounds the model by dividing its faces.", "btn:Round edges": "Adds a modifier that bevels every sharp edge.", "btn:Cut / join": "Adds a modifier that cuts this object with another one, joins them, or keeps the overlap. The nearest shape is taken first.",
  "btn:Earlier": "Runs the picked modifier earlier.", "btn:Later": "Runs the picked modifier later.", "btn:Take off": "Takes the picked modifier off the list.", "btn:Apply all": "Makes the result the model itself and empties the list.",
  "mod.axis": "The direction the model is mirrored in.", "mod.offset": "Where the mirror stands. 0 is the middle of the original model.", "mod.cut": "Removes the half behind the mirror first. Turn off when the model is already one half.", "mod.side": "Which half stays.",
  "mod.count": "How many copies in all.", "mod.step.0": "Distance to the next copy sideways, in widths of the model.", "mod.step.1": "Distance to the next copy upwards, in heights of the model.", "mod.step.2": "Distance to the next copy backwards, in depths of the model.",
  "mod.turn.1": "Spins each copy a little more than the one before. With a step this makes rings and spirals.", "mod.turn.0": "Leans each copy a little more.", "mod.turn.2": "Rolls each copy a little more.",
  "mod.levels": "Every level makes four times as many faces.", "mod.smooth": "On rounds the shape. Off only divides its faces.",
  "mod.width": "How wide the rounded edges are.", "mod.segments": "More steps make a rounder edge.", "mod.angle": "Only edges bent more than this are rounded.", "mod.op": "Cut away removes the second shape, Join makes them one solid, Overlap keeps what they share.", "mod.with": "The object that cuts or joins. It has to be a closed shape.",
  "sel.hide": "Shows the object as wires in the view and leaves it out of renders, films and exports."
};
