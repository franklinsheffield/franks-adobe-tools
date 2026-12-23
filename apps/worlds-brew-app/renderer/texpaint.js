// Pixel Scape: painting on models, the controls (engine/paint.js does the work, engine/brush.js finds the surface).
// The Paint card, the brush in the view, the logo stamp and the keys. app.js only does four things with it:
//
//   TP = createTexPaint({ createUI, canvas, vp, st, commit, changed, select, setStatus, decodeImage, LIB, ipcRenderer });
//   uis.push(TP.ui)                          // its dials refresh with the others
//   ui.tabs([..., TP.card])                  // the Paint tab
//   changed(): after vp.sync(...) call TP.sync()    // undo / redo of paint, the ring, the move handles
//
// st.view.gizmo === "paint" is painting; any other tool leaves it. A dial here never makes an undo step; a stroke, a fill or a stamp makes one.
import * as THREE from "three";
import { touchLayer, patchLayer } from "./surfaces.js";

const req = window.require;
const P = req("../engine/paint.js"), SF = req("../engine/surface.js"), PNGX = req("../geo/png.js"), path = req("path");
const { createStroke } = req("../engine/brush.js"), { el, clear } = req("../engine/kit/ui.js");

const COLOURS = [["Red", "#D8402F"], ["Amber", "#F0A020"], ["Leaf", "#4E8F3A"], ["Teal", "#1F9C8E"], ["Blue", "#2F62C8"], ["Bone", "#E8DFC8"], ["Soil", "#5A3D28"], ["Coal", "#1B1B1E"]];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) || 0), hexOf = (c) => "#" + c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase();
const clean = (s) => String(s || "Paint").replace(/[^\w\- ]+/g, "").trim().slice(0, 40) || "Paint";

export function createTexPaint(ctx) {
  const { canvas, vp, st, setStatus } = ctx, V3 = THREE.Vector3;
  const tp = { tool: "paint", size: 14, soft: 50, opacity: 100, flow: 60, colour: "#D8402F", rough: 0.55, metal: 0, mat: "", repeat: 3, useColour: true, useShine: true, useRelief: true,
    amount: 30, grain: 0, grainSize: 6, mirror: false, pen: true, px: 2048, region: "part", logoSize: 40, logoTurn: 0, logoInk: false, logoRelief: 0 };
  const ui = ctx.createUI({ getState: () => ({ tp }), onChange: () => refresh(), onLive: () => refresh() }), { card, segGroup, sliderRow, selectRow, row, bind, showIf } = ui;
  const only = (n, fn) => { showIf(n, fn); return n; };
  const btn = (l, fn, title) => { const b = el("button", { class: "btn small", text: l, title: title || "" }); b.addEventListener("click", () => run(fn)); return ui.helpAt(b, { key: "btn:" + l, name: l, kind: "button" }); };
  const run = async (fn) => { try { await fn(); } catch (err) { console.warn(err); setStatus(String(err.message || err), true); } };

  const active = () => st.view.gizmo === "paint";
  const target = () => (st.scene.objs.includes(st.sel) && P.canPaint(st.sel) ? st.sel : null);
  const span = (o) => { const b = bounds(o); return Math.max(b[0], b[1], b[2]) / 2; };   // half the model's longest side, in metres
  const BOX = new WeakMap();
  function bounds(o) {
    const k = [o.s || 1, o.sx || 1, o.sy || 1, o.sz || 1]; let d = [2, 2, 2];
    if (o.type === "torus") d = [2, 0.56, 2];
    else if (o.mesh) { d = BOX.get(o.mesh); if (!d) { const v = o.mesh.v, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < v.length; i++) { const a = i % 3; if (v[i] < lo[a]) lo[a] = v[i]; if (v[i] > hi[a]) hi[a] = v[i]; } d = hi.map((h, a) => h - lo[a]); BOX.set(o.mesh, d); } }
    return [d[0] * k[0] * k[1], d[1] * k[0] * k[2], d[2] * k[0] * k[3]];
  }
  const radius = (o) => Math.max(1e-4, span(o) * tp.size / 100);

  // ---- the layer being painted: the selected one when it is a paint layer, else the top paint layer
  function layerOf(o) { const Ls = (o && o.layers) || [], s = Ls[st.view.layI]; if (s && s.paint) return s; for (let i = Ls.length - 1; i >= 0; i--) if (Ls[i].paint) return Ls[i]; return null; }
  let painter = null;
  // everything ready to paint on o: model, unwrapping, layer. Runs on the first stroke, so nothing changes until you really paint
  function ready(o, fresh) {
    if (!o) throw new Error("Select a model or a shape to paint on.");
    if (o.layers && st.scene.objs.some((q) => q !== o && q.layers && (q.layers === o.layers || q.layers.some((K) => o.layers.includes(K))))) o.layers = o.layers.map((K) => Object.assign({}, K, { id: SF.layer().id }));   // Duplicate shares the list itself
    const r = P.prepare(o, { size: tp.px }); let L = fresh ? null : layerOf(o);
    if (!L) { L = P.addLayer(o, { size: tp.px }); st.view.layI = o.layers.indexOf(L); }
    if (st.scene.objs.some((q) => (q.layers || []).some((K) => K !== L && K.img === L.img))) P.ownPictures(L);   // a copy still shares the picture
    L.on = true; if (L.wrap !== "UV") L.wrap = "UV";
    if (!painter || painter.o !== o || painter.stale() || !painter.relink(L)) painter = P.createPainter(o, L);
    if (r.unwrapped) setStatus("Unwrapped into " + r.patches + " patches. Paint away.");
    return painter;
  }
  function done(msg) { touchLayer(painter.layer); painter.takeDirty(); ctx.commit(); ctx.changed("val"); if (msg) setStatus(msg); }

  // ---- materials: the built-in surfaces, My library pictures and Material Lab folders
  let mats = [], loaded = { id: "", m: null };
  function listMats() {
    const out = SF.presetNames().map((n) => ({ id: "b:" + n, name: n, get: () => { const L = SF.preset(n).find((q) => q.img && q.blend !== "Relief"); if (!L) throw new Error("That surface has no picture."); return P.material(n, { colour: L.img, height: L.bump ? L.img : null, rough: L.shine ? L.rough : 0.6, metal: L.shine ? L.metal : 0 }); } }));
    const lib = ctx.LIB, pic = (p) => lib.picture(p, ctx.decodeImage, 1024);
    if (lib && lib.root()) {
      lib.list("Shaders").filter((e) => e.type === "pbr").forEach((e) => out.push({ id: "p:" + e.name, name: "My " + e.name, get: async () => { const m = {}; for (const k of ["colour", "height", "rough", "metal"]) if (e.maps[k]) m[k] = await pic(e.maps[k]); return P.material(e.name, m); } }));
      lib.list("Textures").forEach((e) => out.push({ id: "t:" + e.name, name: "My " + e.name, get: async () => P.material(e.name, { colour: await pic(e.path), rough: 0.6, metal: 0 }) }));
    }
    return out;
  }
  const matSel = el("select", { "data-key": "tp.mat" });
  function fillMats() { mats = listMats(); clear(matSel); matSel.appendChild(el("option", { value: "", text: "Plain colour" })); mats.forEach((m) => matSel.appendChild(el("option", { value: m.id, text: m.name }))); matSel.value = mats.some((m) => m.id === tp.mat) ? tp.mat : ""; }
  async function useMat(id) {
    tp.mat = id; if (id && loaded.id !== id) { const e = mats.find((m) => m.id === id); if (!e) throw new Error("That material is gone from the library."); const m = await e.get(); if (tp.mat === id) { loaded = { id, m }; setStatus("Painting with " + e.name + "."); } }
    ui.refreshAll();
  }
  matSel.addEventListener("change", () => run(async () => { try { await useMat(matSel.value); } catch (err) { tp.mat = ""; matSel.value = ""; ui.refreshAll(); throw err; } }));
  matSel.addEventListener("pointerdown", fillMats);

  const brush = (o) => ({ mode: P.MODES.includes(tp.tool) ? tp.tool : "paint", radius: radius(o), hardness: 1 - tp.soft / 100, opacity: tp.opacity / 100, flow: Math.max(0.02, (tp.flow / 100) ** 1.5), colour: rgb(tp.colour), rough: tp.rough, metal: tp.metal,
    material: tp.mat && loaded.id === tp.mat ? loaded.m : null, tile: span(o) * 2 / tp.repeat, grain: tp.grain / 100, grainSize: Math.max(1e-4, span(o) * tp.grainSize / 100), amount: tp.amount / 100,
    useColour: tp.useColour, useShine: tp.useShine, useRelief: tp.useRelief, sizeByPressure: tp.pen });

  // ---- the logo stamp
  let logo = null; const ghost = el("canvas", { class: "wbstamp" }); Object.assign(ghost.style, { position: "absolute", pointerEvents: "none", display: "none", opacity: "0.75", left: "0", top: "0", zIndex: 4 }); canvas.parentElement.appendChild(ghost);
  function setLogo(pic) { logo = pic; ghost.width = pic.w; ghost.height = pic.h; ghost.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pic.d), pic.w, pic.h), 0, 0); tp.tool = "logo"; enter(); ui.refreshAll(); setStatus("Click on the model to print " + (pic.name || "the picture") + "."); }
  async function loadLogo() { const f = await ctx.ipcRenderer.invoke("dlg:open", { title: "Logo or picture", filters: [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp"] }] }), p = Array.isArray(f) ? f[0] : f; if (!p) return; const u = new Uint8Array(await ctx.ipcRenderer.invoke("fs:read", p)); setLogo(await ctx.decodeImage(path.basename(p), u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), 2048)); }
  function logoPx(point) { const c = vp.camera, d = new V3(...point).sub(c.position).dot(c.getWorldDirection(new V3())), o = target(); return span(o) * 2 * tp.logoSize / 100 * canvas.clientHeight / (2 * Math.tan(c.fov * Math.PI / 360) * Math.max(0.01, d)); }

  // ---- the view: rays in the model's own metres (turned and moved back), and back again for the ring
  const M4 = new THREE.Matrix4(), I4 = new THREE.Matrix4(), one = new V3(1, 1, 1);
  function frame(o) { const n = vp.world.nodes.get(o); if (n) { n.node.updateMatrixWorld(true); const p = new V3(), q = new THREE.Quaternion(); n.node.matrixWorld.decompose(p, q, new V3()); M4.compose(p, q, one); } else M4.makeRotationY((o.ry || 0) * Math.PI / 180).setPosition(o.x, o.y, o.z); I4.copy(M4).invert(); }
  function ray(e, o) { const r = vp.rayAt(e.clientX, e.clientY); frame(o); return { origin: new V3(r.ox, r.oy, r.oz).applyMatrix4(I4).toArray(), dir: new V3(r.dx, r.dy, r.dz).transformDirection(I4).toArray(), pressure: e.pointerType === "pen" && e.pressure ? e.pressure : 1 }; }
  const circle = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 65 }, (_, i) => new V3(Math.cos(i / 32 * Math.PI), Math.sin(i / 32 * Math.PI), 0)));
  const ringOf = (col, op) => { const l = new THREE.Line(circle, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false, toneMapped: false })); l.renderOrder = 20; l.visible = false; l.raycast = () => {}; vp.world.scene.add(l); return l; };
  const rings = [ringOf(0x000000, 0.7), ringOf(0xffffff, 1), ringOf(0x5cf2ff, 0.7)], Z = new V3(0, 0, 1);
  function cursor(point, normal) {   // world place; null hides everything
    const o = target(), show = !!(point && o && active()), stampIt = show && tp.tool === "logo" && !!logo, circ = show && tp.tool !== "logo", r = o ? radius(o) : 1;
    if (circ) { const q = new THREE.Quaternion().setFromUnitVectors(Z, normal), at = point.clone().addScaledVector(normal, r * 0.02); rings.forEach((l, i) => { l.position.copy(at); l.quaternion.copy(q); l.scale.setScalar(Math.max(1e-5, r * (i === 0 ? 1.02 : i === 1 ? 1 : 1 - tp.soft / 100))); }); }
    rings.forEach((l, i) => { l.visible = circ && (i < 2 || (tp.soft > 2 && tp.soft < 98)); });
    if (stampIt) { const w = logoPx(point.toArray()), h = w * logo.h / logo.w, p = vp.project(point.x, point.y, point.z), b = canvas.parentElement.getBoundingClientRect(); Object.assign(ghost.style, { display: "block", width: w + "px", height: h + "px", transform: "translate(" + (p.x - b.left - w / 2) + "px," + (p.y - b.top - h / 2) + "px) rotate(" + tp.logoTurn + "deg)", mixBlendMode: tp.logoInk ? "multiply" : "normal" }); }
    else ghost.style.display = "none";
    vp.dirty = true;
  }
  // where the pointer meets the selected model: the painter's own picker once there is one, the view's before that
  function under(e) {
    const o = target(); if (!o) return null;
    if (painter && painter.o === o && !painter.stale()) { const r = ray(e, o), h = painter.picker.hit(r.origin, r.dir), v = vp.pick(e.clientX, e.clientY); if (!h || (v && v.obj !== o)) return null; return { hit: h, point: new V3(...h.point).applyMatrix4(M4), normal: new V3(...h.normal).transformDirection(M4) }; }
    vp.pick(e.clientX, e.clientY); const n = vp.world.nodes.get(o), all = []; for (const r of vp.world.nodes.values()) all.push(r.node); const h = n && vp.ray.intersectObjects(all, true).find((q) => q.face); if (!h) return null;
    let k = h.object; while (k && k !== n.node) k = k.parent; if (!k) return null;
    return { hit: null, point: h.point.clone(), normal: h.face.normal.clone().transformDirection(h.object.matrixWorld) };
  }

  // ---- strokes
  let stroke = null, raf = 0, last = null;
  function show() { raf = 0; if (!stroke || !painter) return; const d = painter.takeDirty(); if (d && !patchLayer(painter.layer, vp.renderer, d)) touchLayer(painter.layer); vp.dirty = true; }
  function dab(d) { painter.dab(d); if (tp.mirror) painter.dab({ point: [-d.point[0], d.point[1], d.point[2]], normal: [-d.normal[0], d.normal[1], d.normal[2]], pressure: d.pressure }); }
  function start(e) {
    const o = target(), made = !painter || painter.o !== o || painter.stale() || !layerOf(o); ready(o); if (made) ctx.changed("view");
    const b = brush(o); painter.begin(b); stroke = { id: e.pointerId, s: createStroke(painter.picker, { radius: b.radius, spacing: b.mode === "soften" ? 0.3 : 0.18 }, dab) }; more(e);
  }
  function more(e) { const o = painter.o, list = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (list.length ? list : [e]).forEach((c) => stroke.s.move(ray(c, o))); if (!raf) raf = requestAnimationFrame(show); }
  function stop() { if (!stroke) return; const s = stroke; stroke = null; if (raf) { cancelAnimationFrame(raf); raf = 0; } try { canvas.releasePointerCapture(s.id); } catch (err) { /* already gone */ } if (painter.end()) done(); }

  function stampAt(u) {
    if (!logo) return run(loadLogo); const o = target(); ready(o); ctx.changed("view"); frame(o); const c = vp.camera; c.updateMatrixWorld(true);
    const clip = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(M4), p = vp.project(u.point.x, u.point.y, u.point.z), b = canvas.getBoundingClientRect(), br = brush(o);
    const ok = painter.stamp({ pic: logo, clip: clip.elements, eye: c.position.clone().applyMatrix4(I4).toArray(), W: canvas.clientWidth, H: canvas.clientHeight, x: p.x - b.left, y: p.y - b.top, w: logoPx(u.point.toArray()), turn: tp.logoTurn, ink: tp.logoInk }, Object.assign(br, { mode: "paint", material: null, amount: tp.logoRelief / 100 }));
    if (ok) done("Printed on the model.");
  }
  function pickAt(u) {
    const L = layerOf(target()); if (!L || !u.hit) { setStatus("There is no paint here yet.", true); return; } const c = painter.pick(u.hit); if (c.amount < 0.02) { setStatus("There is no paint here yet.", true); return; }
    tp.colour = hexOf(c.colour); tp.rough = +c.rough.toFixed(2); tp.metal = +c.metal.toFixed(2); tp.mat = ""; matSel.value = ""; tp.tool = "paint"; ui.refreshAll(); setStatus("Picked " + tp.colour + ".");
  }
  function fillAt(u) {
    const o = target(); ready(o); let h = u && u.hit; if (u && !h) { frame(o); h = painter.picker.nearest(u.point.clone().applyMatrix4(I4).toArray()); }
    if (painter.fill(brush(o), painter.region(tp.region, h ? h.tri : null))) done("Filled.");
  }

  // Runs before the app's own handlers (capture). Anything that isn't paint falls through: orbit, pan, zoom, selecting another model.
  const mine = (e) => active() && e.button === 0 && !e.altKey && !e.shiftKey;
  canvas.addEventListener("pointerdown", (e) => {
    if (!mine(e) || stroke) return; const u = under(e); if (!u) return;
    e.stopImmediatePropagation(); e.preventDefault(); canvas.focus(); last = u; cursor(u.point, u.normal);
    run(() => { if (tp.tool === "logo") stampAt(u); else if (tp.tool === "pick") pickAt(u); else if (tp.tool === "fill") fillAt(u); else { canvas.setPointerCapture(e.pointerId); start(e); } });
  }, true);
  canvas.addEventListener("pointermove", (e) => {
    if (!active()) return; if (stroke && e.pointerId !== stroke.id) return;
    if (!stroke && e.buttons) { cursor(null); return; }   // orbiting
    const u = under(e); last = u; cursor(u && u.point, u && u.normal); if (stroke) { e.stopImmediatePropagation(); more(e); }
  }, true);
  const up = (e) => { if (stroke && e.pointerId === stroke.id) { e.stopImmediatePropagation(); stop(); } };
  canvas.addEventListener("pointerup", up, true); canvas.addEventListener("pointercancel", up, true);
  canvas.addEventListener("dblclick", (e) => { if (active() && under(e)) e.stopImmediatePropagation(); }, true);
  canvas.addEventListener("pointerleave", () => { if (!stroke) { last = null; cursor(null); } });
  canvas.parentElement.addEventListener("pointerdown", (e) => { if (stroke && e.pointerId !== stroke.id) stop(); }, true);   // a second finger: finish the stroke, then pinch
  document.addEventListener("keydown", (e) => {
    const t = e.target && e.target.tagName; if (/INPUT|SELECT|TEXTAREA/.test(t || "") || e.metaKey || e.ctrlKey || e.altKey || ctx.blocked && ctx.blocked()) return; const k = String(e.key || "").toLowerCase();
    if (stroke) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (k === "p") { if (active()) leave(); else run(enter); } else if (!active()) return;
    else if (k === "[" || k === "]") { const f = k === "]" ? 1.2 : 1 / 1.2, key = tp.tool === "logo" ? "logoSize" : "size"; tp[key] = Math.max(1, Math.min(key === "size" ? 100 : 200, +(tp[key] * f).toFixed(1))); refresh(); ui.refreshAll(); } else if (k === "escape") leave(); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);

  function refresh() { cursor(last && last.point, last && last.normal); }
  function enter() { if (!active()) { st.view.gizmo = "paint"; ctx.changed("view"); } if (!target()) setStatus("Click a model or a shape to paint on.", true); }
  function leave() { st.view.gizmo = "move"; ctx.changed("view"); }
  // after every change in the app: bring the pictures to the state undo / redo went to, and tidy the view
  function sync() {
    if (stroke) return; let back = false;
    for (const o of st.scene.objs) for (const L of o.layers || []) if (L.paint && L.img && P.restore(L)) { touchLayer(L); back = true; }
    if (painter && !st.scene.objs.includes(painter.o)) painter = null;
    if (active()) { if (vp.tc.object) vp.tc.detach(); vp.selBox.visible = false; } else { last = null; cursor(null); }
    if (back) vp.dirty = true; ui.refreshAll();
  }

  // ---- pictures out: colour, height (16-bit), roughness, metal
  async function exportTo(dir) {
    const o = target(), L = layerOf(o); if (!L) throw new Error("There is no paint to export yet."); const m = P.exportMaps(L), n = clean(o.name || (o.mesh && o.mesh.name)) + " " + clean(L.name), grey = (a) => { const d = new Uint8Array(a.length * 4); for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = a[i]; d[i * 4 + 3] = 255; } return d; };
    const out = [["colour", PNGX.encodeRGBA(m.w, m.h, m.colour)], ["height", PNGX.encodeGray16(m.w, m.h, m.height)], ["roughness", PNGX.encodeRGBA(m.w, m.h, grey(m.rough))], ["metal", PNGX.encodeRGBA(m.w, m.h, grey(m.metal))]], files = [];
    for (const [k, b] of out) { const f = path.join(dir, n + " " + k + ".png"); await ctx.ipcRenderer.invoke("fs:write", f, b); files.push(f); } setStatus("Saved 4 pictures: colour, height, roughness and metal."); return files;
  }
  async function exportMaps() { if (!layerOf(target())) throw new Error("There is no paint to export yet."); const d = await ctx.ipcRenderer.invoke("dlg:open", { title: "Folder for the pictures", dirs: true }), p = Array.isArray(d) ? d[0] : d; if (p) await exportTo(p); }
  function newLayer() { ready(target(), true); done("New paint layer: " + painter.layer.name); }
  function clearPaint() { const o = target(); if (!layerOf(o)) return; ready(o); if (painter.fill({ mode: "erase", opacity: 1, useColour: true, useShine: true, useRelief: true }, painter.region("all"))) done("Paint cleared."); }
  function unwrapAgain() { const o = target(); if (!o) return; const r = P.prepare(o, { size: tp.px, force: true }); painter = null; ctx.commit(); ctx.changed("val"); setStatus("Unwrapped into " + r.patches + " patches."); }

  // ---- the card
  const isBrush = () => P.MODES.includes(tp.tool), lays = () => tp.tool === "paint" || tp.tool === "fill", has = () => !!target();
  const info = el("div", { class: "hint" });
  bind(() => { const o = target(), L = o && layerOf(o); info.textContent = !o ? "Select a model or a shape, then press Paint. Terrain, water and lights can't be painted." : L ? "Painting on " + L.name + ", " + L.img.w + " px. [ ] brush size, Alt-drag to look around, Esc to stop." : "Ready. The first stroke unwraps the model and adds a paint layer."; });
  const go = btn("Start painting", () => (active() ? leave() : enter()), "Key: P"); bind(() => { go.classList.toggle("on", active()); go.textContent = active() ? "Stop painting" : "Start painting"; });
  const toolSeg = (list) => { const s = segGroup("tp.tool", list.map(([v, l, t]) => ({ v, l, t })), "tptools"); s.addEventListener("click", () => run(enter)); return s; };
  const sw = COLOURS.map(([l, h]) => { const b = el("button", { class: "btn small wbsw", title: h }, [el("span", { class: "wbdot", style: { backgroundColor: h } }), el("span", { text: l })]); b.addEventListener("click", () => { tp.colour = h; tp.mat = ""; matSel.value = ""; ui.refreshAll(); }); return ui.helpAt(b, { key: "tp.swatch", name: l, kind: "swatch" }); });
  const four = (list) => el("div", { class: "row tpgrid" }, list);
  const touch = (l, k) => ui.brand.toggle(l, k);
  const paintCard = card("Paint", [
    info, el("div", { class: "row tpgrid one" }, [go]),
    el("div", { class: "lbl3", text: "BRUSH" }), toolSeg([["paint", "Paint", "Lay down colour or a material"], ["erase", "Erase", "Take paint away"], ["soften", "Soften", "Blend what is there"], ["raise", "Raise", "Build up relief"], ["lower", "Lower", "Press relief in"], ["fill", "Fill", "Fill what you click"], ["pick", "Pick", "Take a colour from the model"], ["logo", "Logo", "Print a picture"]]),
    el("div", { class: "row wrap" }, [only(sliderRow("Size", "tp.size", 1, 100, 0.5, "%"), isBrush), only(sliderRow("Softness", "tp.soft", 0, 100, 1, "%"), isBrush), only(sliderRow("Flow", "tp.flow", 1, 100, 1, "%"), isBrush),
      only(sliderRow("Strength", "tp.opacity", 1, 100, 1, "%"), () => tp.tool !== "pick"), only(sliderRow("Height", "tp.amount", 1, 100, 1, "%"), () => tp.tool === "raise" || tp.tool === "lower")]),
    only(row("", segGroup("tp.region", [{ v: "side", l: "Side", t: "The flat side you click" }, { v: "part", l: "Part", t: "The connected piece you click" }, { v: "all", l: "Everything", t: "The whole model" }])), () => tp.tool === "fill"),
    only(el("div", { class: "row tpgrid one" }, [btn("Choose logo...", () => loadLogo(), "PNG, JPG or WebP. Clear parts stay clear")]), () => tp.tool === "logo"),
    only(el("div", { class: "row wrap" }, [sliderRow("Logo size", "tp.logoSize", 2, 200, 1, "%"), sliderRow("Logo turn", "tp.logoTurn", -180, 180, 1, " deg"), sliderRow("Emboss", "tp.logoRelief", -100, 100, 1, "%")]), () => tp.tool === "logo"),
    only(touch("White is clear", "tp.logoInk"), () => tp.tool === "logo"),
    only(el("div", { class: "lbl3", text: "PAINT WITH" }), lays),
    only(row("Material", matSel), lays), only(el("div", { class: "row wrap" }, [sliderRow("Repeat", "tp.repeat", 0.5, 20, 0.1, "x")]), () => lays() && !!tp.mat),
    only(row("Colour", ui.hexField(() => tp.colour, (v) => { tp.colour = v; })), () => lays() && !tp.mat), only(four(sw), () => lays() && !tp.mat),
    only(el("div", { class: "row wrap" }, [sliderRow("Roughness", "tp.rough", 0, 1, 0.01, ""), sliderRow("Metal", "tp.metal", 0, 1, 0.01, "")]), () => (lays() && !tp.mat) || tp.tool === "logo"),
    el("div", { class: "lbl3", text: "LAYER" }), only(four([btn("New layer", newLayer), btn("Clear", clearPaint), btn("Unwrap", unwrapAgain), btn("Export...", exportMaps)]), has)
  ], { advanced: [
    selectRow("New picture size", "tp.px", [1024, 2048, 4096].map((v) => ({ v, l: v + " px" }))),
    only(el("div", { class: "row wrap" }, [sliderRow("Dry brush", "tp.grain", 0, 100, 1, "%"), sliderRow("Grain size", "tp.grainSize", 1, 40, 1, "%")]), isBrush),
    touch("Mirror left / right", "tp.mirror"), touch("Pen pressure sets size", "tp.pen"), touch("Change colour", "tp.useColour"), touch("Change shine", "tp.useShine"), touch("Change relief", "tp.useRelief")
  ] });
  fillMats(); ui.refreshAll();

  return { ui, card: paintCard, sync, enter, leave, active, exportTo, setLogo, useMat, fillMats, tp, painter: () => painter, layerOf: () => layerOf(target()), keys: () => [["Drag", "paint"], ["[ ]", "brush size"], ["Alt-drag", "orbit"], ["Right-drag", "pan"], ["Esc", "stop painting"]] };
}
