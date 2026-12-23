// Pixel Scape sculpting in the window: the clay view, the brush ring, the pointer, and the Sculpt card.
// The engine is engine/sculpt.js. While a model is being sculpted it is drawn here as clay and the scene object is left alone;
// finish() writes the result back in one go, so the app's own undo sees one step.
// app.js calls createSculptLive(vp, hooks), sync() after every vp.sync(), and undo() / redo() while active is true; it leaves the
// Sculpt tool before saving or rendering.
import * as THREE from "three";

const req = window.require;
const SCULPT = req("../engine/sculpt.js");
const RING = 64, MINT = 0x5effc8, CLAY = [0.60, 0.55, 0.50], MASKED = [0.10, 0.11, 0.15];
const SIZE = [0.02, 1.2];

// the Sculpt card's values (st.sculpt): sizes are parts of the model, where 2 is its longest side
export const sculptDefaults = () => ({ brush: "clay", size: 0.25, strength: 0.5, hardness: 0.1, invert: false, mirrorX: false, mirrorY: false, mirrorZ: false, res: 128 });

// hooks: { state, onFinish(obj), onChange(), onLeave(), status(text, isError) }   state = the object made by sculptDefaults(); onLeave = Esc was pressed
export function createSculptLive(vp, hooks) {
  const state = hooks.state, canvas = vp.canvas, scene = vp.world.scene, inv = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
  let S = null, obj = null, group = null, mesh = null, rings = [], down = null, hiddenNode = null;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0, vertexColors: true });
  const ringGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: RING * 3 }, (_, i) => [Math.cos, Math.sin, () => 0][i % 3]((i / 3 | 0) / RING * 2 * Math.PI)), 3));
  const ringMat = [1, 0.4].map((opacity) => new THREE.LineBasicMaterial({ color: MINT, transparent: true, opacity, depthTest: false, fog: false }));
  const status = (t, bad) => hooks.status && hooks.status(t, bad), count = () => S.tris.toLocaleString("en-US") + " triangles";
  const pull = () => S.set({ brush: state.brush, size: state.size, strength: state.strength, hardness: state.hardness, invert: state.invert, mirror: { x: state.mirrorX, y: state.mirrorY, z: state.mirrorZ } });

  function paint(a, from, to) { const k = S.mask; for (let i = from; i <= to; i++) for (let c = 0; c < 3; c++) a[i * 3 + c] = 255 * (k ? CLAY[c] + (MASKED[c] - CLAY[c]) * k[i] : CLAY[c]); }
  function redraw() {
    const c = S.takeChanges(); if (!c) return; vp.dirty = true;
    if (c.rebuilt) {
      const g = new THREE.BufferGeometry(), col = new Uint8Array(S.v.length); paint(col, 0, S.points - 1);
      g.setAttribute("position", new THREE.BufferAttribute(S.v, 3)); g.setAttribute("normal", new THREE.BufferAttribute(S.n, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3, true)); g.setIndex(new THREE.BufferAttribute(S.f, 1));
      if (mesh.geometry) mesh.geometry.dispose(); mesh.geometry = g; return;
    }
    const at = mesh.geometry.attributes; paint(at.color.array, c.from, c.to);
    for (const k of ["position", "normal", "color"]) { at[k].addUpdateRange(c.from * 3, (c.to - c.from + 1) * 3); at[k].needsUpdate = true; }
  }
  // a cursor position -> a ray in the model's own space
  function ray(e) {
    const r = vp.rayAt(e.clientX, e.clientY); group.updateMatrixWorld(); inv.copy(group.matrixWorld).invert();
    const o = new THREE.Vector3(r.ox, r.oy, r.oz).applyMatrix4(inv), d = new THREE.Vector3(r.dx, r.dy, r.dz).transformDirection(inv);
    return { origin: o.toArray(), dir: d.toArray(), pressure: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 1 };
  }
  const facing = () => { const d = new THREE.Vector3(); vp.camera.getWorldDirection(d); return d.transformDirection(inv).toArray(); };
  function showRing(h) {
    const signs = []; if (h) for (const x of state.mirrorX ? [1, -1] : [1]) for (const y of state.mirrorY ? [1, -1] : [1]) for (const z of state.mirrorZ ? [1, -1] : [1]) signs.push([x, y, z]);
    while (rings.length < signs.length) { const l = new THREE.LineLoop(ringGeo, ringMat[rings.length ? 1 : 0]); l.renderOrder = 12; l.frustumCulled = false; group.add(l); rings.push(l); }
    rings.forEach((l, i) => { const s = signs[i]; l.visible = !!s; if (!s) return; const n = new THREE.Vector3(...h.normal.map((q, k) => q * s[k])); l.position.set(...h.point.map((q, k) => q * s[k])).addScaledVector(n, state.size * 0.02); l.quaternion.setFromUnitVectors(Z, n); l.scale.setScalar(state.size); });
    vp.dirty = true;
  }

  function start(o) {
    if (S) finish(); if (!SCULPT.canSculpt(o)) return false;
    try { S = SCULPT.createSculpt(SCULPT.fromObject(o)); } catch (err) { S = null; status("Can't sculpt this model: " + (err.message || err), true); return false; }
    obj = o; group = new THREE.Group(); group.position.set(o.x, o.y, o.z); group.rotation.set(0, (o.ry || 0) * Math.PI / 180, 0); group.scale.setScalar(o.s);
    mesh = new THREE.Mesh(undefined, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); scene.add(group);
    redraw(); hide(); status("Sculpting: " + count() + ". Drag on the model."); return true;
  }
  // the scene's own copy steps aside while the clay one is worked on
  function hide() { const rec = vp.world.nodes.get(obj); if (rec) { hiddenNode = rec.node; hiddenNode.visible = false; } vp.selBox.visible = false; vp.setRing(null); vp.dirty = true; }
  function close() {
    if (hiddenNode) hiddenNode.visible = true; hiddenNode = null; scene.remove(group); if (mesh.geometry) mesh.geometry.dispose();
    S = null; obj = null; group = mesh = null; rings = []; down = null; vp.dirty = true;
  }
  // write the sculpted model into its scene object. Nothing changed = the object stays exactly as it was.
  function finish() {
    if (!S) return false; S.end(); const o = obj, edited = S.edited;
    if (edited) { const { model, fit } = S.toModel(); Object.assign(o, SCULPT.place(o, fit), { type: "mesh", mesh: model, smooth: true }); }
    close(); if (edited && hooks.onFinish) hooks.onFinish(o); return edited;
  }
  function cancel() { if (S) close(); }

  // after every vp.sync(): starts when the Sculpt tool meets a model, finishes when the tool, the selection or the scene moves on
  function sync(sel, gizmo, objs) {
    if (S) {
      if (!objs.includes(obj)) cancel();
      else if (gizmo !== "sculpt" || sel !== obj) finish();
      else { group.position.set(obj.x, obj.y, obj.z); group.rotation.y = (obj.ry || 0) * Math.PI / 180; hide(); }
    } else if (gizmo === "sculpt" && sel && objs.includes(sel) && SCULPT.canSculpt(sel)) start(sel);
  }

  /* ----- pointer: a press on the model sculpts; anywhere else, or with Alt or another button, goes on to the camera ----- */
  canvas.addEventListener("pointerdown", (e) => {
    if (!S || e.button !== 0 || e.altKey) return;
    const r = ray(e); pull();
    if (!S.begin(r, facing(), { brush: e.shiftKey ? "smooth" : undefined, invert: e.ctrlKey || e.metaKey ? !state.invert : undefined })) return;
    e.preventDefault(); e.stopImmediatePropagation(); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a made-up pointer in tests */ } canvas.focus(); down = e.pointerId; redraw(); showRing(S.hover(r));
  }, true);
  canvas.addEventListener("pointermove", (e) => {
    if (!S) return; if (down != null && e.pointerId !== down) return;
    const r = ray(e); if (down != null) { e.stopImmediatePropagation(); S.move(r); redraw(); }
    showRing(S.hover(r));
  }, true);
  const up = (e) => { if (!S || e.pointerId !== down) return; down = null; S.end(); redraw(); e.stopPropagation(); if (hooks.onChange) hooks.onChange(); };
  window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  canvas.addEventListener("pointerleave", () => { if (S && down == null) showRing(null); });
  window.addEventListener("keydown", (e) => {
    if (!S || e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "")) return;
    const k = e.key, size = k === "[" ? 1 / 1.15 : k === "]" ? 1.15 : 0;
    if (size) state.size = +Math.max(SIZE[0], Math.min(SIZE[1], state.size * size)).toFixed(3);
    else if (k === "x" || k === "X") state.invert = !state.invert;
    else if (k === "Escape") { e.stopImmediatePropagation(); if (hooks.onLeave) hooks.onLeave(); else finish(); return; }
    else if (!/^(Delete|Backspace|Tab|Arrow.*|Page.*|-|=|\+)$/.test(k)) return;   // these would move or remove the object under the brush
    e.preventDefault(); e.stopImmediatePropagation(); if (hooks.onChange) hooks.onChange();
  }, true);

  function run(what, fn) { if (!S) return false; try { const r = fn(); redraw(); if (what) status(what + ": " + count()); if (hooks.onChange) hooks.onChange(); return r; } catch (err) { status(String(err.message || err), true); return false; } }
  return {
    get active() { return !!S; }, get object() { return obj; }, get engine() { return S; }, get tris() { return S ? S.tris : 0; },
    start, finish, cancel, sync, canSculpt: SCULPT.canSculpt,
    undo: () => run("Undo", () => S.undo()), redo: () => run("Redo", () => S.redo()),
    addDetail: () => run("Detail added", () => S.addDetail(true)), remesh: () => run("Remeshed", () => S.remesh(state.res)),
    smoothAll: () => run("Smoothed", () => S.smoothAll(0.3)),
    clearMask: () => run("Mask cleared", () => S.clearMask()), invertMask: () => run("Mask turned round", () => S.invertMask()), softenMask: () => run("Mask softened", () => S.softenMask())
  };
}

// the Inspector's Sculpt card. ui = the shared kit, k = { el, btn, live, enter(), leave(), selected() }
export function sculptCard(ui, k) {
  const { card, sliderRow, segGroup, checkRow, showIf, bind } = ui, { el, btn, live } = k, on = () => live.active, wrap = (...n) => el("div", { class: "row wrap" }, n), even = (n, box) => { Object.assign(box.style, { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }); [...box.children].forEach((b) => { b.style.width = "auto"; b.style.minWidth = "0"; }); return el("div", {}, [box]); },   // buttons of one size, evenly spaced
    head = (text) => el("div", { class: "lbl3", text });
  const only = (n, fn) => { showIf(n, fn); return n; }, info = el("div", { class: "lbl3" }); bind(() => { info.textContent = on() ? live.tris.toLocaleString("en-US") + " TRIANGLES" : ""; });
  const c = card("Sculpt", [
    only(el("div", { class: "hint", text: "Shapes and models can be sculpted by hand. Terrains have their own brush in the Shape card." }), () => !on()),
    only(wrap(btn("Start sculpting", k.enter)), () => !on()),
    only(info, on),
    only(even(4, segGroup("sculpt.brush", SCULPT.BRUSHES.map(([v, l, t]) => ({ v, l, t })))), on),
    only(wrap(sliderRow("Size", "sculpt.size", SIZE[0], SIZE[1], 0.01, ""), sliderRow("Strength", "sculpt.strength", 0.05, 1, 0.05, ""), sliderRow("Hardness", "sculpt.hardness", 0, 0.9, 0.05, "")), on),
    only(checkRow("Invert", "sculpt.invert"), on),
    only(head("MIRROR"), on), only(wrap(checkRow("Left/right", "sculpt.mirrorX"), checkRow("Top/bottom", "sculpt.mirrorY"), checkRow("Front/back", "sculpt.mirrorZ")), on),
    only(head("DETAIL"), on), only(wrap(sliderRow("Remesh detail", "sculpt.res", 32, 256, 8, "")), on),
    only(even(3, wrap(btn("Remesh", live.remesh), btn("Add detail", live.addDetail), btn("Smooth all", live.smoothAll))), on),
    only(head("MASK"), on), only(even(3, wrap(btn("Clear mask", live.clearMask), btn("Swap mask", live.invertMask), btn("Soften mask", live.softenMask))), on),
    only(wrap(btn("Finish sculpting", k.leave)), on),
    only(el("div", { class: "hint", text: "Shift smooths, Ctrl turns the brush round, [ ] change its size, X keeps it inverted. Alt-drag or drag beside the model to look around." }), on)
  ]);
  showIf(c, () => on() || live.canSculpt(k.selected())); return c;
}

// hover help for the card, in help-app.js's format
export const SCULPT_HELP = {
  "tab:Sculpt": "Shape a model by hand with brushes.", "card:Sculpt": "Shape a model by hand with brushes.",
  "btn:Start sculpting": "Opens this object as clay. Drag on it to shape it. The object itself changes when you finish.",
  "btn:Finish sculpting": "Puts the sculpted model back into the scene with its own material. One Undo then takes back the whole session.",
  "sculpt.brush": "What the brush does. " + SCULPT.BRUSHES.map(([, l, t]) => l + ": " + t).join(" "),
  "sculpt.size": "How wide the brush is, as part of the model. Keys: [ and ].",
  "sculpt.strength": "How much each stroke does. A pen's pressure lowers it further.",
  "sculpt.hardness": "0 fades softly to the edge of the brush. Higher keeps full strength closer to the edge.",
  "sculpt.invert": "Turns the brush round: Draw presses in, Carve raises a ridge, Mask wipes. Hold Ctrl to do it for one stroke, or press X.",
  "sculpt.mirrorX": "Repeats every stroke on the other side, left to right.", "sculpt.mirrorY": "Repeats every stroke top to bottom.", "sculpt.mirrorZ": "Repeats every stroke front to back.",
  "sculpt.res": "How fine Remesh works: the number of steps along the longest side.",
  "btn:Remesh": "Rebuilds the model with even triangles and joins parts that overlap. Use it after pulling out limbs. The model's own texture picture can't follow.",
  "btn:Add detail": "Splits every triangle into four for finer strokes, up to 600,000 triangles.",
  "btn:Smooth all": "Softens the whole model a little. Masked areas stay as they are.",
  "btn:Clear mask": "Removes the mask.", "btn:Swap mask": "Protects what was free and frees what was protected.", "btn:Soften mask": "Fades the edge of the mask."
};
