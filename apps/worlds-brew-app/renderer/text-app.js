// Pixel Scape 3D text and logos in the window: the Text card, the font list, and rebuilding the model when a setting changes.
// The engine is engine/text3d.js. app.js calls createText(h), tune(false) while a dial moves, tune(true) after every change
// and settle() at the start of every commit. Desktop app only: the web build leaves the font and outline readers out.
import * as THREE from "three";

const load = window.require;   // not "req": web/build.js bundles everything a renderer file asks for by that name
const SIDES = [["face", "Face"], ["bevel", "Edge"], ["side", "Side"], ["back", "Back"]], FONT_FILE = /\.(ttf|otf|ttc|woff)$/i;

/* h = { scene(), selected(), add(model, half, name), select(o), commit(), changed(kind), say(text, isError), follow(o, was), ipc, busy() } */
export function createText(h) {
  const T = load("../engine/text3d.js"), S = load("../engine/scene.js"), ED = load("../engine/editor.js"), fs = load("fs"), path = load("path");
  const HOME = decodeURIComponent(new URL("../fonts/", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
  const own = JSON.parse(fs.readFileSync(path.join(HOME, "fonts.json"), "utf8")), faces = new Map(), svgColours = { svg: null, list: [] };
  let work = {}, from = null, installed = null;
  const is = (o) => !!o && o.type === "mesh" && !!o.text, copy = (x) => JSON.parse(JSON.stringify(x));

  /* ---------- fonts: { name, file } comes with the app, { name, path, index } is on this computer ---------- */
  function face(f) {
    f = f && (f.file || f.path) ? f : own[0]; const file = f.path || path.join(HOME, path.basename(f.file)), key = file + "|" + (f.index || 0); if (faces.has(key)) return faces.get(key);
    let data; try { data = fs.readFileSync(file); } catch (err) { throw new Error("The font " + f.name + " isn't on this computer. Pick another one to change the words."); }
    const r = T.readFont(data, f.index || 0); faces.set(key, r); return r;
  }
  function fonts() {   // font files on this computer, by name; looked up once
    if (installed) return installed; const env = window.process.env, home = env.HOME || env.USERPROFILE || "", seen = new Map();
    const dirs = window.process.platform === "darwin" ? [path.join(home, "Library/Fonts"), "/Library/Fonts", "/System/Library/Fonts"] : window.process.platform === "win32" ? [path.join(env.LOCALAPPDATA || home, "Microsoft/Windows/Fonts"), path.join(env.WINDIR || "C:/Windows", "Fonts")] : [path.join(home, ".local/share/fonts"), "/usr/share/fonts"];
    const walk = (d, deep) => { let list; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (err) { return; }   // a folder that isn't there
      for (const e of list) { const p = path.join(d, e.name); if (e.isDirectory()) { if (deep) walk(p, deep - 1); } else if (FONT_FILE.test(e.name) && e.name[0] !== "." && seen.size < 3000) { const n = e.name.replace(FONT_FILE, "").replace(/[-_]+/g, " "); if (!seen.has(n)) seen.set(n, { name: n, path: p }); } } };
    dirs.forEach((d) => walk(d, 4)); return (installed = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }

  /* ---------- building ---------- */
  function build(s, draft) { const r = T.build(draft ? Object.assign({}, s, { quality: "Draft" }) : s, s.kind === "logo" ? null : face(s.font)); r.settings.quality = s.quality; return r; }
  // parts without a colour of their own keep the material's colour, also when other parts have one
  function tinted(s, o) {
    const c = s.colours, own = Object.values(c).some(Boolean); if (!own || (s.kind === "logo" && s.logoColours)) return s;
    const m = S.MATS[o.mat] || S.MATS.Matte, hex = o.pcol && o.mat === "Custom" ? o.pcol : "#" + m.col.map((v) => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, "0")).join("");
    return Object.assign({}, s, { colours: Object.fromEntries(SIDES.map(([k]) => [k, c[k] || hex])) });
  }
  const low = (o) => { const g = Object.assign({}, o); ED.dropToGround(h.scene(), g); return g.y; };
  function put(o, s, draft) { const was = Object.assign({}, o), stands = Math.abs(low(o) - o.y) < 0.02, r = build(tinted(s, o), draft); T.refit(o, r); if (stands) o.y = low(o);   // words standing on the ground stay on it, also with another line
    if (r.model.tc && !was.mesh.tc) o.vc = true; o.text.colours = Object.assign({}, s.colours); if (o.edit) { delete o.edit; r.notes.push("The point and face edits were taken off, because the words were rebuilt"); }
    if (!from || from.o !== o) from = { o, was }; if (r.notes.length) h.say(r.notes.join(" ")); return r; }

  // the card's values: a working copy of the selected object's settings, so undo steps stay whole
  function dials() { const o = h.selected(); if (!is(o)) return T.DEFAULTS; if (work.o !== o || work.src !== o.text) { const s = T.settings(o.text); s.half = o.text.half; s.low = o.text.low; work = { o, src: o.text, m: copy(s), sig: JSON.stringify(s), rough: work.o === o && work.rough }; } return work.m; }
  function tune(done) {
    const o = h.selected(); if (!is(o) || work.o !== o || work.src !== o.text) return; const sig = JSON.stringify(work.m); if (sig === work.sig && !(done && work.rough)) return;
    const s = copy(work.m); try { put(o, s, !done); work = { o, src: o.text, m: Object.assign(work.m, { half: o.text.half, low: o.text.low }), rough: !done }; work.sig = JSON.stringify(work.m); }
    catch (err) { h.say(String(err.message || err), true); if (done) { work = {}; } else work.sig = sig; }
  }
  function settle() { if (!from) return; const { o, was } = from; from = null; if (h.scene().objs.includes(o)) h.follow(o, was); }
  function change(fn) { const o = h.selected(); if (!is(o)) return; fn(dials()); tune(true); h.commit(); h.changed("val"); }

  function add(s) {   // a new object from settings
    try { const full = T.settings(s), r = build(full), o = h.add(r.model, 2 * r.half, "Gold"); T.attach(o, r); if (s.kind === "logo" && r.model.tc) o.mat = "Glossy"; h.select(o); h.commit(); h.changed("val"); h.say((s.kind === "logo" ? "Logo added." : "Text added. Type your words in the Text card.") + (r.notes.length ? " " + r.notes.join(" ") : "")); return o; }
    catch (err) { h.say(String(err.message || err), true); return null; }
  }
  const addText = (words) => add({ kind: "text", text: words || "PIXEL", font: own[0] });
  const addLogo = (name, svg) => add({ kind: "logo", svg, name: name.replace(/\.svg$/i, "").slice(0, 60), depth: 0.12, bevelSize: 0.012, bevelHeight: 0.012 });
  async function openLogo(replace) { const p = await h.ipc.invoke("dlg:open", { title: "Open an SVG logo", filters: [{ name: "SVG logo", extensions: ["svg"] }] }); if (!p) return null; const name = path.basename(p[0]), svg = fs.readFileSync(p[0], "utf8"); if (!replace) return addLogo(name, svg); change((m) => { m.svg = svg; m.name = name.replace(/\.svg$/i, ""); m.skip = []; }); return h.selected(); }
  function useFont(f) { try { face(f); } catch (err) { h.say(f.name + ": " + String(err.message || err), true); h.changed("val"); return; } change((m) => { m.font = f; }); }
  async function openFont() { const p = await h.ipc.invoke("dlg:open", { title: "Open a font file", filters: [{ name: "Fonts", extensions: ["ttf", "otf", "ttc", "woff"] }] }); if (p) useFont({ name: path.basename(p[0]).replace(FONT_FILE, ""), path: p[0] }); }
  function styles() { const f = dials().font; if (!f || !/\.ttc$/i.test(f.path || "")) return 1; try { return T.fontCount(fs.readFileSync(f.path)); } catch (err) { return 1; } }
  const nextStyle = () => { const f = dials().font, n = styles(); if (n > 1) useFont({ name: f.name, path: f.path, index: ((f.index || 0) + 1) % n }); };
  const useLook = (name) => { change((m) => Object.assign(m, { backBevel: false }, T.LOOKS[name])); };
  function colours() { const m = dials(); if (m.kind !== "logo") return []; if (svgColours.svg !== m.svg) { svgColours.svg = m.svg; try { svgColours.list = T.logoColours(m.svg); } catch (err) { svgColours.list = []; } } return svgColours.list; }
  const skip = (c) => change((m) => { m.skip = m.skip.includes(c) ? m.skip.filter((x) => x !== c) : m.skip.concat(c); });

  // every letter (or logo layer) as its own object, in the same place
  function apart() {
    const o = h.selected(); if (!is(o)) return; let r; try { r = build(Object.assign(tinted(T.settings(o.text), o), { letters: true })); } catch (err) { h.say(String(err.message || err), true); return; }
    if (r.letters.length < 2) { h.say("There is only one piece here.", true); return; }
    const sc = h.scene(), i = sc.objs.indexOf(o), rad = Math.PI / 180, turn = new THREE.Euler((o.rx || 0) * rad, (o.ry || 0) * rad, (o.rz || 0) * rad, "YXZ"), stretch = [o.sx || 1, o.sy || 1, o.sz || 1];
    const out = r.letters.map((l) => { const n = S.meshObj(l.model, 0, 0, o.s * l.s, o.mat), id = n.id; Object.keys(o).forEach((k) => { if (k[0] !== "_" && !["id", "mesh", "s", "text", "edit", "sim", "paint"].includes(k)) n[k] = o[k]; }); n.id = id;
      const p = new THREE.Vector3(l.x * stretch[0], l.y * stretch[1], l.z * stretch[2]).multiplyScalar(o.s).applyEuler(turn); n.x = o.x + p.x; n.y = o.y + p.y; n.z = o.z + p.z; return n; });
    sc.objs.splice(i, 1, ...out); h.select(out[0]); h.commit(); h.changed("scene"); h.say(out.length + " separate objects now. Undo joins them into text again."); return out;
  }
  function fixed() { const o = h.selected(); if (!is(o)) return; delete o.text; h.commit(); h.changed("val"); h.say("This is an ordinary model now."); }

  return { T, is, own, fonts, dials, tune, settle, addText, addLogo, openLogo, useFont, openFont, styles, nextStyle, useLook, colours, skip, apart, fixed, change };
}

// the Inspector's Text card. k = { el, btn, live, selected() }
export function textCard(ui, k) {
  const { card, sliderRow, segGroup, checkRow, row, hexField, showIf, bind, clear } = ui, { el, btn, live } = k, T = live.T, on = () => live.is(k.selected()), m = () => live.dials(), words = () => on() && m().kind === "text", logo = () => on() && m().kind === "logo";
  const only = (n, fn) => { showIf(n, fn); return n; }, head = (text) => el("div", { class: "lbl3", text }), wrap = (...n) => el("div", { class: "row wrap" }, n), columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" });
  const even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); };
  const box = el("textarea", { rows: "2", spellcheck: "false", "data-key": "txt.text" }); box.addEventListener("change", () => { const v = box.value; if (v !== m().text) live.change((q) => { q.text = v; }); }); bind(() => { if (document.activeElement !== box || !on()) box.value = on() ? m().text : ""; }); ui.helpAt(box, { key: "txt.text", name: "Words", kind: "info" });
  const pick = el("select", { "data-key": "txt.font" }); let filled = false; const all = () => live.own.concat(live.fonts());
  function fill() { if (filled) return; filled = true; clear(pick); const group = (label, list, at) => { if (list.length) pick.appendChild(el("optgroup", { label }, list.map((f, i) => el("option", { value: String(at + i), text: f.name })))); }; group("Comes with Pixel Scape", live.own, 0); group("On this computer", live.fonts(), live.own.length); pick.appendChild(el("option", { value: "x", text: "" })); }
  pick.addEventListener("change", () => { const f = all()[Number(pick.value)]; if (f) live.useFont(f.path ? { name: f.name, path: f.path } : { name: f.name, file: f.file }); });
  bind(() => { if (!words()) return; fill(); const f = m().font || live.own[0], i = all().findIndex((q) => (f.path ? q.path === f.path : q.file === f.file)), other = pick.lastChild; other.textContent = i < 0 ? f.name : "Your own file"; other.hidden = i >= 0; pick.value = i < 0 ? "x" : String(i); });
  const fontRow = row("Font", pick); ui.helpAt(fontRow, { key: "txt.font", name: "Font", kind: "select" });
  const swatches = el("div", { style: columns(4) }); bind(() => { if (!logo()) return; const L = live.colours().slice(0, 24), sig = JSON.stringify([L, m().skip]); if (swatches.__sig === sig) return; swatches.__sig = sig; clear(swatches); L.forEach((c) => { const off = m().skip.includes(c.colour), b = el("button", { class: "segbtn" + (off ? "" : " on"), "aria-pressed": String(!off), text: off ? "OFF" : c.colour.toUpperCase(), style: { borderLeft: "10px solid " + c.colour } }); b.addEventListener("click", () => live.skip(c.colour)); ui.helpAt(b, { key: "txt.skip", name: c.colour, kind: "switch" }); swatches.appendChild(b); }); });
  const colour = ([key, name]) => { const n = row(name, hexField(() => m().colours[key] || "", (v) => { m().colours = Object.assign({}, m().colours, { [key]: v || null }); }, true)); ui.helpAt(n, { key: "txt.colours." + key, name, kind: "colour" }); return only(n, on); };
  const look = (n) => { const b = btn(n, () => live.useLook(n)); ui.helpAt(b, { key: "txtlook." + n, name: n, kind: "button" }); return b; };
  return card("Text", [
    only(el("div", { class: "hint", text: "Solid words in any font, or your own logo from an SVG file, with bevelled edges that catch the light." }), () => !on()),
    even(2, [btn("Add 3D text", () => live.addText()), btn("Add a logo...", () => live.openLogo())]),
    only(box, words), only(fontRow, words), only(even(2, [btn("Open a font...", live.openFont), btn("Next style", live.nextStyle)]), words),
    only(wide(3, segGroup("txt.align", ["Left", "Center", "Right"].map((v) => ({ v, l: v })))), words),
    only(wrap(sliderRow("Spacing", "txt.tracking", -200, 1000, 5, ""), sliderRow("Line gap", "txt.leading", 0.5, 3, 0.05, ""), sliderRow("Arc", "txt.arc", -340, 340, 1, " deg")), words),
    only(even(2, [btn("Swap the logo...", () => live.openLogo(true)), btn("Every colour", () => live.change((q) => { q.skip = []; }))]), logo), only(head("COLOURS IN THE LOGO"), logo), only(el("div", {}, [swatches]), logo),
    only(checkRow("Keep the logo's colours", "txt.logoColours"), logo), only(wrap(sliderRow("Stagger", "txt.raise", 0, 1, 0.01, "")), logo),
    only(head("EDGES"), on), only(even(4, Object.keys(T.LOOKS).map(look)), on), only(wide(4, segGroup("txt.bevel", T.BEVELS.map((v) => ({ v, l: v })))), on),
    only(wrap(sliderRow("Depth", "txt.depth", 0.01, 2, 0.01, ""), sliderRow("Weight", "txt.weight", -0.05, 0.1, 0.002, "")), on), only(wrap(sliderRow("Edge size", "txt.bevelSize", 0, 0.2, 0.002, ""), sliderRow("Edge height", "txt.bevelHeight", 0, 0.4, 0.002, "")), () => on() && m().bevel !== "None"),
    only(checkRow("Edges on the back too", "txt.backBevel"), () => on() && m().bevel !== "None"), only(wide(3, segGroup("txt.quality", ["Draft", "Normal", "High"].map((v) => ({ v, l: v === "Draft" ? "Rough" : v })))), on),
    only(head("PART COLOURS"), on), ...SIDES.map(colour),
    only(even(2, [btn("Separate letters", live.apart), btn("Make it a model", live.fixed)]), on)
  ]);
}

// hover help for the card, in help-app.js's format
export const TEXT_HELP = {
  "tab:Text": "Solid 3D words and logos.", "card:Text": "Solid 3D words and logos.", "btn:Add 3D text": "Puts new 3D words in front of the camera. You can change them at any time.", "btn:Add a logo...": "Turns an SVG file into a solid 3D logo. Only vector shapes are used, not pictures or live text.",
  "txt.text": "The words. Press Enter for a new line, and click outside the box to rebuild them.", "txt.font": "The typeface: eight free ones come with the app, and the fonts on this computer are listed below them.", "btn:Open a font...": "Uses a .ttf, .otf, .ttc or .woff file that isn't in the list.", "btn:Next style": "Some font files hold several styles, such as bold and italic. This goes to the next one.",
  "txt.align": "How lines of different length line up.", "txt.tracking": "Space between the letters, in thousandths of the letter size.", "txt.leading": "Distance between lines.", "txt.arc": "Bends the words into an arch, or downwards below zero.",
  "btn:Swap the logo...": "Loads another SVG and keeps the edge settings.", "btn:Every colour": "Switches all parts of the logo on again.", "txt.skip": "Switches the parts of the logo with this colour off or on.", "txt.logoColours": "Uses the colours from the SVG file. Off gives the whole logo this object's material.", "txt.raise": "Makes every layer of the logo thicker than the one below it.",
  "txt.bevel": "The shape of the edge between the front and the sides.", "txt.depth": "How thick the letters are. 1 is as deep as the font size.", "txt.weight": "Makes the letters fatter, or thinner below zero.", "txt.bevelSize": "How far the edge eats into the front.", "txt.bevelHeight": "How deep the edge goes.", "txt.backBevel": "Gives the back the same edge as the front.", "txt.quality": "How many steps the curves get. High is for close-ups.",
  "txt.colours.face": "Colour of the front. Empty uses the material's own colour.", "txt.colours.bevel": "Colour of the edge. Empty uses the material's own colour.", "txt.colours.side": "Colour of the sides. Empty uses the material's own colour.", "txt.colours.back": "Colour of the back. Empty uses the material's own colour.",
  "btn:Separate letters": "Turns every letter or logo layer into its own object, to move or animate one by one.", "btn:Make it a model": "Forgets the words and settings, so it is a plain model.",
  "txtlook.Block": "Sharp edges, no bevel.", "txtlook.Soft": "Small round edges.", "txtlook.Cut metal": "A thin flat bevel that catches a bright line of light.", "txtlook.Chiselled": "Edges that rise to a ridge, like carved stone.", "txtlook.Framed": "A raised rim round every letter.", "txtlook.Stepped": "Edges in steps.", "txtlook.Pillow": "Full, puffy edges on both sides.", "txtlook.Badge": "Thin with a hollow edge, for signs and badges."
};
