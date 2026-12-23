// Pixel Scape fur in the window: the Fur card, and the brush that combs, lengthens, shortens and shaves in the view.
// engine/fur.js grows the strands and renderer/furview.js draws them. app.js does five things with it:
//
//   st.furb = furBrush()                     the brush's own dials
//   fur = createFur(h)                       h = { canvas, vp, st, commit, changed, say, refresh, blocked() }
//   furCard(ui, { el, btn, live: fur, selected() })    the card
//   changed(): fur.sync() after vp.sync()    the ring, the move handles
//   keyHints(): fur.keys() while st.view.gizmo === "fur"
//
// A stroke works on its own copy of o.furMap, so undo steps stay whole.
import * as THREE from "three";

const F = window.require("../engine/fur.js"), M = window.require("../engine/models.js"), P = window.require("../engine/paint.js");
const TOOLS = [["comb", "Comb"], ["longer", "Longer"], ["shorter", "Shorter"], ["shave", "Shave"], ["reset", "Reset"]], V3 = THREE.Vector3;
export const furBrush = () => ({ tool: "comb", size: 30, power: 50, mirror: false });

export function createFur(h) {
  const { canvas, vp, st } = h, b = st.furb, active = () => st.view.gizmo === "fur", target = () => (st.scene.objs.includes(st.sel) && st.sel.fur && F.canGrow(st.sel) ? st.sel : null);
  const sizeOf = (o) => [(o.s || 1) * (o.sx || 1), (o.s || 1) * (o.sy || 1), (o.s || 1) * (o.sz || 1)], corners = (o) => (o.type === "mesh" ? M.meshVerts(o).v : P.shapeMesh(o.type).v);
  const radius = (o) => { const m = o.furMap || F.blankMap(corners(o)), z = sizeOf(o); return Math.max(1e-4, Math.max(...[0, 1, 2].map((k) => (m.hi[k] - m.lo[k]) * z[k])) / 2 * b.size / 100); };

  const circle = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 65 }, (_, i) => new V3(Math.cos(i / 32 * Math.PI), Math.sin(i / 32 * Math.PI), 0)));
  const ring = (col, op) => { const l = new THREE.Line(circle, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false, toneMapped: false })); l.renderOrder = 20; l.visible = false; l.raycast = () => {}; vp.world.scene.add(l); return l; };
  const rings = [ring(0x000000, 0.7), ring(0xffffff, 1)], Z = new V3(0, 0, 1);
  function cursor(u) {
    const o = target(), show = !!(u && o && active()); if (show) { const r = radius(o), q = new THREE.Quaternion().setFromUnitVectors(Z, u.normal); rings.forEach((l, i) => { l.position.copy(u.point).addScaledVector(u.normal, r * 0.05); l.quaternion.copy(q); l.scale.setScalar(r * (i ? 1 : 1.02)); }); }
    if (show || rings[0].visible) vp.dirty = true; rings.forEach((l) => { l.visible = show; });
  }
  // where the pointer meets the skin of the selected object
  function under(e) {
    const o = target(), n = o && vp.world.nodes.get(o); if (!n) return null; vp.pick(e.clientX, e.clientY);
    const all = []; for (const r of vp.world.nodes.values()) all.push(r.node); const hit = vp.ray.intersectObjects(all, true).find((q) => q.face); if (!hit) return null; let k = hit.object; while (k && k !== n.node) k = k.parent; if (!k) return null;
    return { point: hit.point.clone(), normal: hit.face.normal.clone().transformDirection(hit.object.matrixWorld) };
  }

  let stroke = null, raf = 0, last = null;
  function show() { raf = 0; if (!stroke) return; stroke.o.furMap = Object.assign({}, stroke.map); h.changed("drag"); }   // a new wrapper: the strands regrow
  function dabs(u) {   // evenly spaced from the last place to this one
    const { o, map, at } = stroke, node = vp.world.nodes.get(o).node, z = sizeOf(o), r = radius(o), p = node.worldToLocal(u.point.clone()), move = at ? new V3((p.x - at.x) * z[0], (p.y - at.y) * z[1], (p.z - at.z) * z[2]) : new V3(), far = move.length();
    if (at && far < r * 0.15) return; stroke.at = p; if (!at && b.tool === "comb") return;   // combing needs a direction
    const n = at ? Math.min(60, Math.ceil(far / (r * 0.25))) : 1, flow = 0.08 + 0.72 * (b.power / 100) ** 1.5;
    for (let i = 1; i <= n; i++) {
      const q = at ? at.clone().lerp(p, i / n) : p; F.dab(map, b.tool, q.toArray(), r, z, { dir: move.toArray(), flow });
      if (b.mirror) F.dab(map, b.tool, [-q.x, q.y, q.z], r, z, { dir: [-move.x, move.y, move.z], flow });
    }
    stroke.used = true; if (!raf) raf = requestAnimationFrame(show);
  }
  function start(e, u) { const o = target(); stroke = { id: e.pointerId, o, was: o.furMap, map: o.furMap ? F.copyMap(o.furMap) : F.blankMap(corners(o)), at: null, used: false }; canvas.setPointerCapture(e.pointerId); dabs(u); }
  function stop() {
    if (!stroke) return; const s = stroke; stroke = null; if (raf) { cancelAnimationFrame(raf); raf = 0; } try { canvas.releasePointerCapture(s.id); } catch (err) { /* already gone */ }
    if (!s.used) return; s.o.furMap = F.used(s.map) ? s.map : null; h.commit(); h.changed("val");
  }

  // Runs before the app's own handlers (capture). Anything that isn't brushing falls through: orbit, pan, zoom, selecting another object
  canvas.addEventListener("pointerdown", (e) => { if (!active() || stroke || e.button !== 0 || e.altKey || e.shiftKey) return; const u = under(e); if (!u) return; e.stopImmediatePropagation(); e.preventDefault(); canvas.focus(); cursor(u); start(e, u); }, true);
  canvas.addEventListener("pointermove", (e) => {
    if (!active() || (stroke && e.pointerId !== stroke.id)) return; if (!stroke && e.buttons) { cursor(null); return; }
    const u = under(e); last = u; cursor(u); if (stroke) { e.stopImmediatePropagation(); if (u) dabs(u); }
  }, true);
  const up = (e) => { if (stroke && e.pointerId === stroke.id) { e.stopImmediatePropagation(); stop(); } }; canvas.addEventListener("pointerup", up, true); canvas.addEventListener("pointercancel", up, true);
  canvas.addEventListener("pointerleave", () => { if (!stroke) { last = null; cursor(null); } });
  canvas.parentElement.addEventListener("pointerdown", (e) => { if (stroke && e.pointerId !== stroke.id) stop(); }, true);   // a second finger: finish the stroke, then pinch
  document.addEventListener("keydown", (e) => {
    if (!active() || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || "") || e.metaKey || e.ctrlKey || e.altKey || (h.blocked && h.blocked())) return; const k = String(e.key || "").toLowerCase();
    if (!stroke) { if (k === "[" || k === "]") { b.size = Math.max(3, Math.min(100, Math.round(b.size * (k === "]" ? 1.2 : 1 / 1.2)))); cursor(last); h.refresh(); } else if (k === "escape") leave(); else return; }
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);

  function enter() { if (!target()) { h.say("Grow fur on an object first.", true); return; } st.view.gizmo = "fur"; h.changed("view"); h.refresh(); }
  function leave() { stop(); if (!active()) return; st.view.gizmo = "move"; h.changed("view"); h.refresh(); }
  function sync() { if (stroke) return; if (active()) { if (vp.tc.object) vp.tc.detach(); vp.selBox.visible = false; cursor(last); } else if (rings[0].visible) cursor(null); }
  const edit = (fn, msg) => { const o = st.sel; if (!st.scene.objs.includes(o) || !F.canGrow(o)) return; fn(o); h.commit(); h.changed("val"); h.say(msg); };
  return { LOOKS: F.LOOKS, canGrow: F.canGrow, active, enter, leave, sync, brush: b, useLook: (n) => edit((o) => F.look(o, n), n), unbrush: () => edit((o) => { o.furMap = null; }, "All brushing is gone."), keys: () => [["Drag", "brush the fur"], ["[ ]", "brush size"], ["Alt-drag", "orbit"], ["Right-drag", "pan"], ["Esc", "finish"]] };
}

// the Inspector's Fur card. k = { el, btn, live, selected() }
export function furCard(ui, k) {
  const { card, sliderRow, segGroup, row, hexField, showIf, bind } = ui, { el, btn, live } = k, can = () => live.canGrow(k.selected()), on = () => can() && !!k.selected().fur, own = () => on() && k.selected().furSurf === false;
  const only = (n, fn) => { showIf(n, fn); return n; }, head = (text) => el("div", { class: "lbl3", text }), wrap = (...n) => el("div", { class: "row wrap" }, n), columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" });
  const even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); };
  const look = (n) => { const b = btn(n, () => live.useLook(n)); ui.helpAt(b, { key: "furlook." + n, name: n, kind: "button" }); return b; };
  const go = btn("Brush the fur", () => (live.active() ? live.leave() : live.enter())); ui.helpAt(go, { key: "btn:Brush the fur", name: "Brush the fur", kind: "button" }); bind(() => { go.classList.toggle("on", live.active()); go.textContent = live.active() ? "Stop brushing" : "Brush the fur"; });
  const colour = (name, key, d) => { const n = row(name, hexField(() => (on() ? k.selected()[key] : d) || d, (v) => { if (on()) k.selected()[key] = v; })); ui.helpAt(n, { key: "sel." + key, name, kind: "colour" }); return n; };
  return card("Fur", [
    only(el("div", { class: "hint", text: "Select a shape or a model to grow fur, wool or grass on it." }), () => !can()),
    only(even(4, Object.keys(live.LOOKS).map(look)), can), only(ui.brand.toggle("Fur on", "sel.fur"), can),
    only(wrap(sliderRow("Length", "sel.furLen", 0.5, 100, 0.5, "%"), sliderRow("Density", "sel.furN", 1, 100, 1, "k"), sliderRow("Thickness", "sel.furW", 0, 100, 1, "%"), sliderRow("Curl", "sel.furCurl", 0, 100, 1, "%"), sliderRow("Clumping", "sel.furClump", 0, 100, 1, "%"), sliderRow("Lie flat", "sel.furLie", 0, 100, 1, "%")), on),
    only(head("BRUSH"), on), only(even(1, [go]), on), only(wide(5, segGroup("furb.tool", TOOLS.map(([v, l]) => ({ v, l })))), on),
    only(wrap(sliderRow("Brush size", "furb.size", 3, 100, 1, "%"), sliderRow("Strength", "furb.power", 1, 100, 1, "%")), on)
  ], { advanced: [
    only(wrap(sliderRow("Uneven", "sel.furVary", 0, 100, 1, "%"), sliderRow("Sway", "sel.furSway", 0, 100, 1, "%"), sliderRow("Tip colour", "sel.furTipK", 0, 100, 1, "%")), on),
    only(colour("Tips", "furTip", "#D9B78A"), on), only(ui.brand.toggle("Colour from surface", "sel.furSurf"), on), only(colour("Roots", "furCol", "#6B4428"), own),
    only(ui.brand.toggle("Mirror the brush", "furb.mirror"), on), only(even(1, [btn("Undo all brushing", live.unbrush)]), () => on() && !!k.selected().furMap)
  ] });
}

// hover help for the card, in help-app.js's format
export const FUR_HELP = {
  "tab:Fur": "Real strands of fur, wool or grass on any shape or model.", "card:Fur": "Real strands of fur, wool or grass on any shape or model.", "sel.fur": "Shows the fur. Off keeps all its settings.",
  "sel.furLen": "How long the strands are, as a share of the object's size.", "sel.furN": "How many strands grow, in thousands. More looks softer and takes longer to draw.", "sel.furW": "How thick each strand is.", "sel.furCurl": "Straight at 0, tight curls at 100.",
  "sel.furClump": "How much the strands gather into locks.", "sel.furLie": "0 stands straight up, 100 lies flat along the body.", "sel.furVary": "How different the lengths are.", "sel.furSway": "How much the fur moves by itself, like in a light wind.",
  "sel.furTipK": "How much of the tip colour shows.", "sel.furTip": "The colour at the ends of the strands.", "sel.furCol": "The colour at the skin.", "sel.furSurf": "Each strand takes the colour of the surface under it, with its paint and pictures. Off uses the Roots colour.",
  "btn:Brush the fur": "Drag over the fur in the view to style it. Esc finishes.", "furb.tool": "Comb lays the fur the way you drag. Longer, Shorter and Shave change the length. Reset brings back the unbrushed coat.", "furb.size": "How wide the brush is. Keys: [ and ].", "furb.power": "How quickly the brush works.",
  "furb.mirror": "Brushes the left and right side together.", "btn:Undo all brushing": "Takes away all combing, trimming and shaving.",
  "furlook.Short coat": "Short, sleek hair, like a horse.", "furlook.Soft fur": "A soft medium coat, like a cat.", "furlook.Teddy": "Short curly plush.", "furlook.Shaggy": "Long hair in heavy locks.", "furlook.Wool": "Tight curls, like a sheep.", "furlook.Velour": "A very short, dense pile, like velvet.", "furlook.Grass": "Green blades with a light sway. Good on hills and balls of turf.", "furlook.Quills": "A few long, thick spines."
};
