// Pixel Scape footprints in the window: the Footprints card. The engine is engine/footsteps.js, the drawing is footsteps3d.js.
// The settings live on a character in o.steps, replaced, never changed. Desktop app only.

/* h = { scene(), selected(), commit(), changed(kind), say(text, isError), chars } */
export function createFootsteps(h) {
  const FS = window.require("../engine/footsteps.js"); let work = {};
  const me = () => { const o = h.selected(); return o && h.chars.is(o) ? o : null; }, is = () => !!(me() && me().steps);
  const walks = () => { const o = me(), m = h.scene().motion, c = o && h.chars.character(o); return !!(o && c && m && FS.steps(o, c, m).length); };
  function on() { const o = me(); if (!o) { h.say("Select a character first.", true); return; } o.steps = FS.make(); work = {}; h.commit(); h.changed("val"); h.say(walks() ? "Footprints on" : "Footprints on. Give the character a move that walks to see them."); }
  function off() { const o = me(); if (!o || !o.steps) return; delete o.steps; work = {}; h.commit(); h.changed("val"); h.say("Footprints removed"); }
  function dials() { const o = me(), e = o && o.steps; if (!e) return FS.make(); if (work.src !== e) work = { src: e, m: Object.assign({}, e) }; return work.m; }
  function tune() { const o = me(); if (!o || !o.steps || work.src !== o.steps) return; const n = FS.clean(work.m); if (JSON.stringify(n) !== JSON.stringify(o.steps)) { const m = work.m; o.steps = n; work = { src: n, m }; } }
  return { FS, me, is, walks, on, off, dials, tune };
}

// the Inspector's Footprints card. k = { el, btn, live }
export function footstepsCard(ui, k) {
  const { card, sliderRow, segGroup, row, hexField, showIf } = ui, { el, btn, live } = k, on = () => live.is(), only = (n, fn) => { showIf(n, fn); return n; };
  const columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); }, wrap = (...n) => el("div", { class: "row wrap" }, n);
  const soil = row("Soil colour", hexField(() => live.dials().col, (v) => { live.dials().col = v; }, false)); ui.helpAt(soil, { key: "steps.col", name: "Soil colour", kind: "colour" });
  return card("Footprints", [
    only(el("div", { class: "hint", text: "Characters and creatures can press marks into the ground and kick up dust where they step. Select one that has a move." }), () => !on()),
    only(el("div", {}, [el("div", { style: columns(1) }, [btn("Leave footprints", live.on)])]), () => !on()), only(el("div", { class: "hint", text: "No steps yet. Add a move that walks, in the Moves card." }), () => on() && !live.walks()),
    only(wide(5, segGroup("steps.shape", live.FS.SHAPES.map((v) => ({ v, l: v })))), on), only(wrap(sliderRow("Print depth", "steps.depth", 0, 3, 0.05, "x"), sliderRow("Print size", "steps.size", 0.4, 3, 0.05, "x")), on),
    only(wrap(sliderRow("Step dust", "steps.dust", 0, 3, 0.05, "x"), soil), on), only(el("div", {}, [el("div", { style: columns(1) }, [btn("Remove footprints", live.off)])]), on)
  ]);
}

export const FOOTSTEPS_HELP = {
  "tab:Footprints": "Marks in the ground and dust where a character steps.", "card:Footprints": "Marks in the ground and dust where a character steps.", "btn:Leave footprints": "Every step on the timeline leaves a mark. The marks follow the ground they are on. In settled snow they are pressed in, with a bank around them.", "btn:Remove footprints": "Takes this character's marks and step dust away.",
  "steps.shape": "The kind of mark. Auto picks a boot for people, and a claw or a point for creatures.", "steps.depth": "How deep the marks look. In settled snow: how high the bank around them is. 0 leaves only the dust.", "steps.size": "How large the marks are, next to the foot.", "steps.dust": "How much dust each step kicks up. 0 for hard or wet ground.", "steps.col": "The colour of the soil that was pushed. Pick one a little darker than your ground. The dust is a paler shade of it. In settled snow both are white."
};
