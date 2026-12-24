"use strict";
// ASCII Lab - panel UI (spec "ASCII Lab spec", 2026-12-04).
// Photo or typed phrase -> ASCII art in any font, every character coloured by a driver.
const Engine = require("./js/engine.js");
const { DEFAULTS, PRESETS, GRADIENTS, merge, clone } = require("./js/state.js");
const Fonts = require("./js/fonts.js");
const BRAND = require("./brand.js");
const HELP = require("./help.js");
const { SUITE } = require("./core/brand.js");
const { createToolPanel } = require("./core/toolpanel.js");
const PNG = require("./core/png.js");
const DS = require("./core/depth.js");
const A3 = Engine.A3;
const APP = BRAND.NAME;
let panel = null;
const st = () => (panel ? panel._test.state : DEFAULTS);
const usesDepth = (s) => s.map && (s.map.driver === "depth" || (s.map.driver2 === "depth" && s.map.mix > 0));

// Smart depth / depth layer only when a colour driver uses depth; installed fonts load first
async function prepareSource(doc, r, phase) {
  const s = st();
  try { await Fonts.ensure(s.ascii.font); } catch (e) { console.warn("Font sheet failed: " + (e && e.message)); }
  if (s.source === "phrase") try { await Fonts.ensure(s.phrase.bigFont); } catch (e) { /* falls back to Console */ }
  if (usesDepth(s)) await DS.prepareSourceFor(st, APP)(doc, r, phase);
}

// live sample tiles for the algorithm grid (a lit sphere, like Dithers Lab)
const thumbs = {};
// short tile labels (3.0 button rule: short labels, hover help names the algorithm in full)
const SHORT = { luma: "Luma", equal: "Equal", ordered: "Order", diffuse: "Diffuse", bluenoise: "Blue", edge: "Edge", shape: "Shape", shapetone: "Shape+", contour: "Contour", box: "Box",
  half: "Half", quad: "Quad", sextant: "Sextant", braille: "Braille", adaptive: "Adapt", text: "Text", weight: "Weight", overstrike: "Strike", rain: "Rain", glitch: "Glitch", poem: "Poem" };
// a lit sphere, drawn at the tile's own 5:2 shape so the tile is never stretched
// (Frank 2026-12-04: "i dont love the skewed previews")
function sphere(W, H) {
  const data = new Uint8Array(W * H * 4), R = H * 0.44, cx = W / 2, cy = H / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - cx) / R, dy = (y - cy) / R, r2 = dx * dx + dy * dy, i = (y * W + x) * 4;
    const v = r2 > 1 ? 12 : Math.round(30 + 225 * Math.max(0, -0.5 * dx - 0.6 * dy + 0.62 * Math.sqrt(1 - r2)));
    data[i] = data[i + 1] = data[i + 2] = Math.min(255, v); data[i + 3] = 255;
  }
  return { w: W, h: H, c: 4, data };
}
function tile(id) {
  return () => {
    if (thumbs[id] == null) {
      try {
        const W = 160, H = 64, src = sphere(W, H), n = W * H, demand = new Uint8Array(n);
        for (let i = 0; i < n; i++) demand[i] = src.data[i * 4];
        const m = id === "poem" ? Engine._internal.poemRender(demand, W, H, { font: "classic", cell: 8, text: "ASCII LAB", repeat: true, fill: "size" }).mask
          : A3.render(demand, W, H, { algo: id, font: "classic", cell: 8, set: "classic", text: id === "weight" ? "O" : "FRANK", seed: 1, edgeAmt: id === "edge" ? 0.7 : 0, lum: demand });
        const rgb = new Uint8Array(n * 3);
        for (let i = 0; i < n; i++) { const on = !!m[i]; rgb[i * 3] = on ? 200 : 5; rgb[i * 3 + 1] = on ? 255 : 4; rgb[i * 3 + 2] = on ? 46 : 12; }
        thumbs[id] = PNG.dataURL(rgb, W, H, 3);
      } catch (e) { thumbs[id] = ""; }
    }
    return thumbs[id];
  };
}

const SETS = A3 && require("./core/ascii.js").ASCII_SETS.map((s) => ({ v: s.id, l: s.name }));

panel = createToolPanel({
  licence: require("./licence/gate.js").create("ascii"),
  code: "AL-11", glow: "#c8ff2e", ui3: true, glass: true, help: HELP, version: "1.0",
  appName: APP, title: APP, storeKey: APP, sub: "any font  /  phrase as image  /  colour per glyph", panelId: "asciiLabPanel",
  presetFile: "presets.json", sharedLooks: "ascii-lab", exportName: "ascii-lab-looks.json",
  footer: APP + " 1.0  -  " + SUITE,
  colour: false, viewDefaultBg: "black",
  autoTone: { on: true },
  Engine, DEFAULTS, PRESETS, merge, clone, prepareSource,
  lookSample: require("./look-sample.js"),
  docEventsPaused: () => Fonts.busy(),
  keepOnLook: ["depth.source", "depth.layerId", "depth.layerName", "depth.layerDoc"],
  cards: (ui, kit) => {
    const { card, fader, stepper, angle, selectRow, checkRow, segGroup, el, showIf, row, textRow, bind } = ui;
    const s = () => kit.state;
    const when = (node, fn) => { showIf(node, fn); return node; };
    const algoIs = (...v) => () => v.includes(s().ascii.algo);
    const phraseUsed = () => s().source === "phrase" || ["poem", "text", "weight"].includes(s().ascii.algo);

    // --- Characters: source, algorithm (20 + Poem), font, size
    const groups = A3.GROUPS.map((g) => el("div", { class: "agroup" }, [el("div", { class: "lbl3", text: g }),
      ui.grid("ascii.algo", A3.ALGOS.filter((a) => a.g === g).map((a) => ({ v: a.id, l: SHORT[a.id] || a.n, t: a.n, img: tile(a.id) })), { cls: "ascii20" })]));
    groups.push(el("div", { class: "agroup" }, [el("div", { class: "lbl3", text: "Phrase" }),
      ui.grid("ascii.algo", [{ v: "poem", l: "Poem", img: tile("poem") }], { cls: "ascii20" })]));
    const fontSel = Fonts.fontSelect(ui, kit, "Font", "ascii.font");
    const fontHint = el("div", { class: "hint" });
    bind(() => { const f = Fonts.status(s().ascii.font); fontHint.textContent = f || ""; fontHint.style.display = f ? "" : "none"; });
    const characters = card("Characters", [
      el("div", { class: "row" }, [el("span", { class: "lbl", text: "Source" }), segGroup("source", [{ v: "photo", l: "Photo" }, { v: "phrase", l: "Phrase" }])]),
      ...groups,
      fontSel, fontHint,
      Fonts.pickerRow(ui, kit),
      stepper("Size", "ascii.size", 4, 96, 1, " px"),
      stepper("Spacing", "ascii.spacing", 0, 24, 1, " px"),
      when(selectRow("Character set", "ascii.set", SETS), () => !["poem", "text", "weight"].includes(s().ascii.algo)),
      when(textRow("My characters", "ascii.custom", "e.g. FRANK 01"), () => s().ascii.set === "custom"),
      fader("Contrast", "ascii.contrast", -100, 100, 1, "%"),
      fader("Density", "ascii.density", -100, 100, 1, "%"),
      fader("Headroom", "ascii.headroom", 0, 50, 1, "%"),
      when(fader("Edge glyphs", "ascii.edge", 0, 100, 1, "%"), algoIs("luma", "equal", "ordered", "bluenoise", "glitch", "edge")),
      when(stepper("Seed", "ascii.seed", 1, 9999, 1, ""), algoIs("bluenoise", "glitch", "rain")),
      checkRow("Invert (negative cells)", "ascii.invert")
    ]);

    // --- Phrase: the typed phrase or poem
    const textBox = el("textarea", { class: "phrase", rows: "4", placeholder: "Type a phrase or poem" });
    textBox.addEventListener("input", () => { s().phrase.text = textBox.value; kit.touch(); });
    bind(() => { if (textBox.value !== s().phrase.text) textBox.value = s().phrase.text || ""; });
    const phraseText = ui.helpAt ? ui.helpAt(el("div", { class: "row col" }, [el("span", { class: "lbl", text: "Phrase" }), textBox]), { key: "phrase.text", name: "Phrase" }) : textBox;
    const isPoem = algoIs("poem"), isBig = () => s().source === "phrase";
    const phrase = when(card("Phrase", [
      phraseText,
      when(checkRow("Repeat to fill the picture", "phrase.repeat"), isPoem),
      when(checkRow("Keep line breaks", "phrase.keepBreaks"), () => isPoem() && s().phrase.repeat !== false),
      when(el("div", { class: "row" }, [el("span", { class: "lbl", text: "Letters" }), segGroup("phrase.fill", [{ v: "size", l: "Size" }, { v: "bright", l: "Bright" }])]), isPoem),
      when(Fonts.fontSelect(ui, kit, "Big type font", "phrase.bigFont"), isBig),
      when(el("div", { class: "row" }, [el("span", { class: "lbl", text: "Align" }), segGroup("phrase.align", [{ v: "left", l: "Left" }, { v: "center", l: "Centre" }, { v: "right", l: "Right" }])]), isBig),
      when(fader("Soften", "phrase.soften", 0, 100, 1, "%"), isBig),
      when(fader("Photo behind", "phrase.photo", 0, 100, 1, "%"), isBig)
    ]), phraseUsed);

    // --- Colour map: one colour per character
    const DRV = Engine.DRIVERS;
    const drv = (...v) => () => [s().map.driver, s().map.mix > 0 ? s().map.driver2 : ""].some((d) => v.includes(d));
    const gradNames = Object.keys(GRADIENTS);
    const gradPick = selectRow("Gradient preset", "map.preset", [{ v: "", l: "Pick a gradient..." }].concat(gradNames.map((g) => ({ v: g, l: g[0].toUpperCase() + g.slice(1) }))),
      () => { const g = s().map.preset; if (GRADIENTS[g]) { s().map.stops = clone(GRADIENTS[g]); } s().map.preset = ""; kit.touch(); });
    const map = card("Colour map", [
      el("div", { class: "lbl3", text: "Colour by" }),
      segGroup("map.driver", DRV.slice(0, 4)), segGroup("map.driver", DRV.slice(4)),
      when(kit.gradientEditor("map.stops"), () => s().map.driver !== "photo"),
      when(gradPick, () => s().map.driver !== "photo"),
      selectRow("Mix in", "map.driver2", [{ v: "none", l: "Nothing" }].concat(DRV.filter((d) => d.v !== "photo" && d.v !== "match"))),
      when(fader("Mix", "map.mix", 0, 100, 1, "%"), () => s().map.driver2 !== "none"),
      when(fader("Centre X", "map.cx", 0, 100, 1, "%"), drv("radial")),
      when(fader("Centre Y", "map.cy", 0, 100, 1, "%"), drv("radial")),
      when(angle("Angle", "map.angle", 0, 360, 1), drv("across")),
      when(stepper("Colour seed", "map.seed", 1, 9999, 1, ""), drv("random")),
      when(fader("Colour boost", "map.boost", 0, 100, 1, "%"), () => s().map.driver === "photo"),
      when(fader("Map contrast", "map.contrast", -100, 100, 1, "%"), () => !["photo", "match"].includes(s().map.driver)),
      when(stepper("Steps (0 = smooth)", "map.steps", 0, 12, 1, ""), () => !["photo", "match"].includes(s().map.driver)),
      when(checkRow("Overlap bands", "map.overlap"), () => s().map.driver !== "photo" && s().map.driver !== "match" && s().map.steps >= 2),
      when(checkRow("Reverse", "map.reverse"), () => !["photo", "match"].includes(s().map.driver)),
      fader("Glow", "map.glow", 0, 100, 1, "%"),
      when(fader("Background characters", "map.fill", 0, 100, 1, "%"), () => s().ascii.algo !== "poem"),
      el("div", { class: "row" }, [el("span", { class: "lbl", text: "Paper" }), segGroup("map.paper", [{ v: "black", l: "Black" }, { v: "white", l: "White" }, { v: "colour", l: "Colour" }, { v: "none", l: "None" }, { v: "photo", l: "Photo" }])]),
      when(kit.colourRow("Paper colour", "map.paperColor"), () => s().map.paper === "colour")
    ], { section: "colour" });
    const depth = when(DS.depthSourceCard(ui, kit), () => usesDepth(s()));
    return [characters, phrase, map, depth];
  }
});
if (typeof module !== "undefined" && module && module.exports) module.exports = panel;
