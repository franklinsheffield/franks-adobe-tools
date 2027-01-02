"use strict";
// Illusion Lab - panel UI. Ten optical illusions made from the picture (js/engine.js).
const Engine = require("./js/engine.js");
const { DEFAULTS, PRESETS, merge, clone } = require("./js/state.js");
const { createToolPanel } = require("./core/toolpanel.js");
const DS = require("./core/depth.js");
const BRAND = require("./brand.js");
const HELP = require("./help.js");
const { SUITE } = require("./core/brand.js");
const APP = BRAND.NAME;
let panel = null;
const st = () => (panel ? panel._test.state : DEFAULTS);
const usesDepth = (s) => Engine.needsSubject(s.style, s) || !!(s.view && s.view.depth);

// Select Subject / the depth layer are read only when the chosen illusion needs depth
async function prepareSource(doc, r, phase) { if (usesDepth(st())) await DS.prepareSourceFor(st, APP)(doc, r, phase); }

panel = createToolPanel({
  code: "IL-18", glow: "#ffa3d7", ui3: true, glass: true, help: HELP, version: "1.1",
  appName: APP, title: APP, storeKey: APP, sub: "op art  /  false motion  /  hidden 3D", panelId: "illusionLabPanel",
  presetFile: "presets.json", sharedLooks: "illusion-lab", exportName: "illusion-lab-looks.json",
  footer: APP + " 1.1  -  " + SUITE,
  colour: false,
  Engine, DEFAULTS, PRESETS, merge, clone, prepareSource,
  lookSample: require("./look-sample.js"),   // no subject mask: its lit face on black reads well as brightness depth
  keepOnLook: ["depth.source", "depth.layerId", "depth.layerName", "depth.layerDoc"],
  cards: (ui, kit) => {
    const { card, fader, sliderRow, stepper, angle, selectRow, checkRow, segGroup, showIf } = ui;
    const s = () => kit.state;
    const when = (node, fn) => { showIf(node, fn); return node; };
    const is = (...v) => () => v.includes(s().style);
    const inks = is("stripes", "bulge", "drift", "float", "stereo");

    const style = card("Illusion", [
      segGroup("style", [{ v: "drift", l: "Flow" }, { v: "loom", l: "Lean in" }, { v: "hole", l: "Hole" }, { v: "sparkle", l: "Sparks" }], "big"),
      segGroup("style", [{ v: "stripes", l: "Swell" }, { v: "bulge", l: "Bulge" }, { v: "float", l: "Float" }], "big"),
      segGroup("style", [{ v: "grid", l: "Fill in" }, { v: "after", l: "After" }, { v: "stereo", l: "3D" }], "big"),
      when(fader("Photo mix", "photo", 0, 100, 1, "%"), is("stripes", "bulge", "drift", "float", "stereo", "hole", "loom", "sparkle")),
      when(checkRow("Keep the subject a plain photo", "clear"), is("stripes", "bulge", "drift", "loom", "sparkle"))
    ]);
    const stripes = when(card("Swelling lines", [
      segGroup("stripes.shape", [{ v: "lines", l: "Lines" }, { v: "rings", l: "Rings" }]),
      stepper("Lines across", "stripes.count", 10, 200, 1, ""),
      sliderRow("Swell", "stripes.lift", 0, 100, 1, "%"),
      sliderRow("Sway", "stripes.sway", 0, 100, 1, "%"),
      when(angle("Line angle", "stripes.angle", 0, 360, 5), () => s().stripes.shape === "lines")
    ]), is("stripes"));
    const bulge = when(card("Bulging grid", [
      stepper("Tiles across", "bulge.count", 6, 120, 1, ""),
      sliderRow("Bulge", "bulge.amount", 0, 100, 1, "%"),
      sliderRow("Disc size", "bulge.disc", 10, 100, 1, "%"),
      sliderRow("Gap", "bulge.gap", 0, 60, 1, "%")
    ]), is("bulge"));
    const waves = () => s().drift.layout === "waves", wheels = () => s().drift.layout !== "waves";
    const drift = when(card("Flowing steps", [
      segGroup("drift.layout", [{ v: "waves", l: "Waves" }, { v: "wheels", l: "Wheels" }]),
      when(stepper("Lanes across", "drift.lanes", 8, 48, 1, ""), waves),
      when(stepper("Wheels across", "drift.wheels", 1, 12, 1, ""), wheels),
      when(stepper("Steps per ring", "drift.steps", 8, 72, 2, ""), wheels),
      checkRow("Subject flows the other way", "drift.flip"),
      when(checkRow("Centre on the subject", "drift.centre"), wheels),
      when(fader("Centre X", "drift.x", 0, 100, 1, "%"), () => wheels() && !s().drift.centre),
      when(fader("Centre Y", "drift.y", 0, 100, 1, "%"), () => wheels() && !s().drift.centre)
    ]), is("drift"));
    const loom = when(card("Lean-in rings", [
      stepper("Rings", "loom.rings", 3, 12, 1, ""),
      sliderRow("Box tilt", "loom.tilt", 5, 45, 1, "°"),
      checkRow("Centre on the subject", "loom.centre"),
      when(fader("Centre X", "loom.x", 0, 100, 1, "%"), () => !s().loom.centre),
      when(fader("Centre Y", "loom.y", 0, 100, 1, "%"), () => !s().loom.centre)
    ]), is("loom"));
    const dark = () => s().hole.kind !== "glow";
    const hole = when(card("Growing hole", [
      segGroup("hole.kind", [{ v: "dark", l: "Dark hole" }, { v: "glow", l: "False glow" }]),
      sliderRow("Size", "hole.size", 15, 150, 1, "%"),
      when(stepper("Dots across", "hole.count", 8, 60, 1, ""), dark),
      when(sliderRow("Dot size", "hole.dot", 0, 60, 1, "%"), dark),
      checkRow("Put it behind the subject", "hole.behind"),
      when(fader("Centre X", "hole.x", 0, 100, 1, "%"), () => !s().hole.behind),
      when(fader("Centre Y", "hole.y", 0, 100, 1, "%"), () => !s().hole.behind)
    ]), is("hole"));
    const sparkle = when(card("Sparkling grid", [
      stepper("Squares across", "sparkle.count", 5, 30, 1, ""),
      sliderRow("Lane width", "sparkle.lane", 10, 35, 1, "%")
    ]), is("sparkle"));
    const float = when(card("Floating checks", [
      stepper("Checks across", "float.count", 12, 200, 1, ""),
      sliderRow("Check length", "float.ratio", 2, 10, 0.5, "x"),
      fader("Subject cut", "float.cut", 0, 100, 1, "%")
    ]), is("float"));
    const grid = when(card("Colour on grey", [
      segGroup("grid.pattern", [{ v: "grid", l: "Grid" }, { v: "lines", l: "Lines" }, { v: "dots", l: "Dots" }]),
      stepper("Repeats across", "grid.count", 10, 200, 1, ""),
      sliderRow("Colour width", "grid.width", 5, 80, 1, "%"),
      sliderRow("Colour boost", "grid.boost", 0, 100, 1, "%"),
      angle("Pattern angle", "grid.angle", 0, 360, 5)
    ]), is("grid"));
    const after = when(card("Afterimage", [
      segGroup("after.show", [{ v: "stare", l: "1 Stare" }, { v: "grey", l: "2 Look" }]),
      sliderRow("Colour strength", "after.strength", 0, 100, 1, "%")
    ]), is("after"));
    const stereo = when(card("Hidden 3D", [
      stepper("Strips", "stereo.strips", 5, 14, 1, ""),
      sliderRow("3D depth", "stereo.depth", 0, 100, 1, "%"),
      sliderRow("Finer grain", "stereo.grain", 0, 100, 1, "%"),
      checkRow("Guide dots at the top", "stereo.guide")
    ]), is("stereo"));
    const lined = is("stripes", "float");
    const tiles = is("bulge", "drift", "stereo");
    const lineBy = (v) => () => lined() && s().look.paint === v;
    const colour = when(card("Inks", [
      when(selectRow("Colour by", "look.paint", [{ v: "inks", l: "Two inks" }, { v: "depth", l: "Depth, far to near" }, { v: "photo", l: "Photo colours" }]), lined),
      when(kit.colourRow("Dark", "look.dark"), inks),
      when(kit.colourRow("Light", "look.light"), () => tiles() || lineBy("inks")()),
      when(kit.colourRow("Shade (far)", "look.shade"), () => tiles() || lineBy("depth")()),
      when(kit.colourRow("Tint (near)", "look.tint"), () => tiles() || lineBy("depth")())
    ], { section: "colour" }), inks);
    const source = when(DS.depthSourceCard(ui, kit), () => usesDepth(s()));
    const depth = when(card("Depth", [
      checkRow("Auto range", "depth.auto"),
      sliderRow("Smooth", "depth.smooth", 0, 40, 1, " px"),
      checkRow("Invert (far comes forward)", "depth.invert"),
      when(fader("Near", "depth.near", 1, 100, 1, "%"), () => s().depth.auto === false),
      when(fader("Far", "depth.far", 0, 99, 1, "%"), () => s().depth.auto === false)
    ]), () => usesDepth(s()));
    return [style, drift, loom, hole, sparkle, stripes, bulge, float, grid, after, stereo, source, depth, colour];
  }
});
if (typeof module !== "undefined" && module && module.exports) module.exports = panel;
