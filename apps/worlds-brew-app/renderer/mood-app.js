// Pixel Scape moods in the window: the Mood tab (ready-made and own moods, strength, effects, sky colours, light shapers),
// lamps that flicker in the live view, and the mood files in Documents/Pixel Scape/Library/Moods.
// The settings and maths are engine/mood.js; renderer/moodfx.js draws them. app.js calls createMood(h) and tune() when a dial moves.
import { flicker, finishPicture } from "./moodfx.js";
import * as THREE from "three";
import { placeCamera } from "./view3d.js";

const req = window.require;
const MOOD = req("../engine/mood.js"), S = req("../engine/scene.js"), MODELS = req("../engine/models.js"), PIC = req("../engine/moodpic.js");
const PHOTO = ["png", "jpg", "jpeg", "webp"], isPhoto = (n) => PHOTO.includes(String(n).split(".").pop().toLowerCase());
const fs = () => req("fs"), path = () => req("path"), EXT = ".pxmood", FILES = [{ name: "Pixel Scape mood", extensions: ["pxmood"] }];

/* h = { scene(), selected(), select(o), commit(), changed(kind), say(text, isError), ipc, vp, root() -> library folder, playing(), busy(), time() -> playhead, mot (null in the web version),
   decode(name, bytes, largest side) -> { w, h, d } */
export function createMood(h) {
  const sc = h.scene, dir = () => { const r = h.root(); if (!r) return null; const d = path().join(r, "Moods"); fs().mkdirSync(d, { recursive: true }); return d; };
  const lamp = () => { const o = h.selected(); return o && o.type === "light" ? o : null; };
  let mine = [], onList = () => {};
  const edit = (fn, msg) => { fn(); h.commit(); h.changed("val"); if (msg) h.say(msg); };
  function scan() {
    mine = []; const d = dir(); if (d) for (const f of fs().readdirSync(d).sort((a, b) => a.localeCompare(b))) { if (f[0] === "." || !f.endsWith(EXT)) continue; try { mine.push(Object.assign(MOOD.fromFile(fs().readFileSync(path().join(d, f), "utf8")), { file: path().join(d, f), name: f.slice(0, -EXT.length) })); } catch (e) { console.warn("Mood " + f + ": " + e.message); } }
    onList(); return mine;
  }
  const use = (m) => edit(() => MOOD.apply(sc(), m, 100, S.SKIES), m.name + ". Strength turns it up or down.");
  function keep(m, over) {   // into the library; a name that is taken gets a number, unless it is the same mood saved again
    const d = dir(); if (!d) throw new Error("The library folder isn't ready yet."); m = MOOD.clean(m); let n = m.name, i = 2; while (!over && fs().existsSync(path().join(d, n + EXT))) n = m.name + " " + i++;
    m.name = n; fs().writeFileSync(path().join(d, n + EXT), MOOD.toFile(m)); scan(); return m;
  }
  const attempt = async (fn) => { try { return await fn(); } catch (e) { h.say(String(e.message || e), true); return null; } };
  // sky, light and colours like the picture's: a first guess, then small test renders of this scene that each come closer to it
  async function match(name, bytes) {
    if (h.busy()) throw new Error("Wait for the render to finish first."); h.say("Matching " + name + "..."); const pic = await h.decode(name, bytes, 480), photo = PIC.read(pic), k = Math.sqrt(160 * 90 / (pic.w * pic.h)), W = Math.max(48, Math.round(pic.w * k)), H = Math.max(48, Math.round(pic.h * k));
    const G = await import("./gpurender.js"), first = PIC.guess(photo, name.replace(/\.[^.]+$/, ""), { fov: sc().cam.fov, pitch: sc().cam.pitch, aspect: pic.w / pic.h }), was = h.vp.paused; let set = first.set, best = null; h.vp.paused = true; const g = G.openGPU(W, H, { quality: "draft" });
    try { for (let i = 0; i < 8; i++) { const s = Object.assign({}, sc(), { musGlow: 0, musLight: 0, musCol: 0 }); MOOD.apply(s, { name: first.name, set }, 100, S.SKIES); g.frame(s, s.cam, h.time()); const step = PIC.closer(set, photo, PIC.read({ w: W, h: H, d: g.pixels() }), 0.7, sc().cam.pitch < sc().cam.fov * 0.35); if (!best || step.off < best.off) best = { off: step.off, set }; set = step.set; } }
    finally { g.close(); h.vp.paused = was; h.vp.dirty = true; }
    return MOOD.clean({ name: first.name, set: best.set });
  }
  const own = () => mine.find((m) => m.name === sc().moodName) || null;
  const live = {
    get mine() { return mine; }, get own() { return own(); }, lamp, scan, use, set onList(f) { onList = f; f(); },
    none: () => edit(() => MOOD.remove(sc(), S.SKIES), "Mood off"),
    photo: (name, bytes) => attempt(async () => { const q = await match(name, bytes), m = h.root() ? keep(q) : q; edit(() => MOOD.apply(sc(), m, 100, S.SKIES), "Light and colours from " + name + ". It is in your moods as " + m.name + "."); return m; }),
    pickPhoto: (file) => attempt(async () => { const p = file || await h.ipc.invoke("dlg:open", { title: "Take the mood of a photo or film still", filters: [{ name: "Pictures", extensions: PHOTO }] }); if (!p) return null; const f = Array.isArray(p) ? p[0] : p; return live.photo(path().basename(f), fs().readFileSync(f)); }),
    named: (n) => MOOD.MOODS.concat(mine).find((m) => m.name === n) || null,
    save: (name) => attempt(() => { const n = String(name || "").trim(); if (!n) throw new Error("Type a name for the mood first."); const m = keep(MOOD.capture(sc(), n)); edit(() => MOOD.apply(sc(), m, 100, S.SKIES), "Saved " + m.name + " to your moods"); return m; }),
    open: (file) => attempt(async () => { const p = file || await h.ipc.invoke("dlg:open", { title: "Add a mood", filters: FILES }); if (!p) return null; const m = keep(MOOD.fromFile(fs().readFileSync(Array.isArray(p) ? p[0] : p, "utf8"))); use(m); return m; }),
    share: (file) => attempt(async () => { const m = MOOD.capture(sc(), sc().moodName || "My mood"), p = file || await h.ipc.invoke("dlg:save", { title: "Save the mood as a file", name: m.name + EXT, filters: FILES }); if (!p) return null; fs().writeFileSync(p, MOOD.toFile(m)); h.say("Saved " + path().basename(p) + ". Anyone with Pixel Scape can add it."); return p; }),
    drop: () => attempt(() => { const m = own(); if (!m) throw new Error("Pick one of your own moods first."); const bin = path().join(dir(), "Removed"); fs().mkdirSync(bin, { recursive: true }); fs().renameSync(m.file, path().join(bin, m.name + " " + Date.now().toString(36) + EXT)); scan(); h.say(m.name + " taken off the list. Its file is in Library/Moods/Removed."); return m; }),
    // a cut-out between the sun and the subject; picking another swaps it
    shape(kind) {
      const s = sc(), was = s.objs.filter((o) => o.shaper), at = MOOD.shaperAt(s), q = MOOD.shaper(kind), mesh = MODELS.finishMesh("Light shaper: " + kind, q.P, q.I); if (s.sunAlt < 2) { h.say("The sun is too low for a shaper. Raise Sun height first.", true); return null; }
      s.objs = s.objs.filter((o) => !o.shaper); const o = S.meshObj(mesh, 0, 0, 1, "Matte", at); Object.assign(o, at, { shaper: kind }); s.objs.push(o); if (was.includes(h.selected())) h.select(null); h.commit(); h.changed("scene"); h.say(kind + " light. It stands between the sun and the view centre; pick it again after moving the sun."); return o;
    },
    clearShape: () => { const s = sc(); if (!s.objs.some((o) => o.shaper)) return; if (h.selected() && h.selected().shaper) h.select(null); s.objs = s.objs.filter((o) => !o.shaper); h.commit(); h.changed("scene"); h.say("Light shaper removed"); },
    tune: () => MOOD.tune(sc(), S.SKIES),
    // for the ray tracer: lamps as they are at t, and the effects over its finished picture
    lampsAt: (s, t) => MOOD.lampsAt(s, t),
    over: (r, s, cam, t) => { const c = new THREE.PerspectiveCamera(45, r.w / r.h, 0.1, 2000); placeCamera(c, cam, r.w / r.h); return finishPicture(r, s, c, t); },
    // the dials of the selected lamp, with settings an older scene doesn't have yet
    dials: { get kind() { const o = lamp(); return o && o.fl || "Steady"; }, set kind(v) { const o = lamp(); if (o) o.fl = v; }, get amt() { const o = lamp(); return !o || o.flAmt == null ? 100 : o.flAmt; }, set amt(v) { const o = lamp(); if (o) o.flAmt = v; }, get spd() { const o = lamp(); return !o || o.flSpd == null ? 1 : o.flSpd; }, set spd(v) { const o = lamp(); if (o) o.flSpd = v; } }
  };
  // lamps keep moving in the live view while the timeline stands still, 24 times a second
  let last = 0; const tick = (now) => { requestAnimationFrame(tick); const v = h.vp; if (now - last < 1000 / 24 || v.paused || document.hidden || h.playing() || h.busy() || !v.data || !MOOD.flickers(v.data)) return; last = now; flicker(v.world, v.data, now / 1000, true, h.time()); v.dirty = true; }; requestAnimationFrame(tick);
  return live;
}

const FXD = [["fxRays", "Sun rays"], ["fxGlow", "Soft glow"], ["fxHalo", "Red halo"], ["fxLeak", "Light leak"], ["fxVig", "Dark edges"], ["fxGrain", "Film grain"], ["fxFringe", "Colour fringe"]], LENSD = [["fxFlare", "Lens flare"], ["fxStar", "Star bursts"], ["fxWide", "Wide streaks"], ["fxBokeh", "Soft backdrop"]], AIRD = [["fxBeams", "Lamp beams"], ["fxShafts", "Sun shafts"]], GRADE = [["fxWarm", "Warmth"], ["fxTint", "Tint"], ["fxContrast", "Contrast"], ["fxSat", "Colour"], ["fxFade", "Faded blacks"]];
export function moodCard(ui, k) {
  const { card, sliderRow, segGroup, row, hexField, showIf, bind, clear } = ui, { el, btn, live, scene, mot } = k, head = (text) => el("div", { class: "lbl3", text }), wrap = (n) => el("div", { class: "row wrap" }, n), only = (n, fn) => { showIf(n, fn); return n; };
  const grid = (n, list) => el("div", { style: { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" } }, list), even = (n, list) => el("div", {}, [grid(n, list)]);
  const dial = ([key, name]) => { const p = MOOD.FX[key]; return sliderRow(name, "scene." + key, p.lo, p.hi, 1, p.lo ? "" : "%"); };
  const colour = (name, key, empty) => { const n = row(name, hexField(() => scene()[key] || "", (v) => { scene()[key] = v; }, empty)); ui.helpAt(n, { key: "scene." + key, name, kind: "colour" }); return n; };
  // a mood's button carries its own sky: top colour, horizon, and the sun
  function chip(m, key) {
    const sky = S.skyOf(m.set, S.SKIES), c = (h, d) => (MOOD.isHex(h) ? h : MOOD.hex(d)), sun = MOOD.isHex(m.set.sunCol) ? m.set.sunCol : "#FFFFFF";
    const b = el("button", { class: "btn small moodchip" }, [el("span", { class: "moodsky", style: { background: "radial-gradient(circle at 72% 62%, " + sun + " 0 9%, transparent 26%), linear-gradient(" + c(m.set.skyZen, sky.zen) + ", " + c(m.set.skyHor, sky.hor) + " 78%, " + c(m.set.skyAmb, sky.amb) + " 80%)", filter: "saturate(" + Math.max(0, 1 + (m.set.fxSat || 0) / 100) + ")" } }), el("span", { text: m.name })]);
    b.__mood = m.name; if (mot) { b.draggable = true; b.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/wb-mood", m.name); e.dataTransfer.effectAllowed = "copy"; }); } b.addEventListener("click", () => live.use(m)); ui.helpAt(b, { key, name: m.name, kind: "button" }); return b;
  }
  const ready = MOOD.MOODS.map((m) => chip(m, "mood.ready")), own = grid(3, []); let chips = [];
  const mark = () => ready.concat(chips).forEach((b) => b.classList.toggle("on", b.__mood === scene().moodName)); bind(mark);
  live.onList = () => { clear(own); chips = live.mine.map((m) => chip(m, "mood.mine")); chips.forEach((b) => own.appendChild(b)); mark(); };
  const name = el("input", { type: "text", class: "hex", style: { width: "100%" }, placeholder: "Name", maxlength: "40", "data-key": "mood.name" }), state = el("div", { class: "lbl3" }), on = () => !!scene().moodName, lit = () => !!live.lamp();
  bind(() => { state.textContent = "MOOD: " + (scene().moodName || "none").toUpperCase(); }); ui.helpAt(name, { key: "mood.name", name: "Name", kind: "text" });
  const lamps = Object.keys(MOOD.LAMPS).filter((v) => mot || v !== "Music"), cue = () => !!(mot && mot.cue()), three = (path, list) => { const s = segGroup(path, list.map((v) => ({ v, l: v }))); Object.assign(s.style, { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px", width: "100%" }); return el("div", {}, [s]); };
  const film = mot ? [head("MOODS ALONG THE FILM"), only(el("div", { class: "hint", text: "Drag a mood onto the timeline. Drop another further along and one fades into the next." }), () => !(scene().motion && scene().motion.moods)), even(2, [btn("Add at playhead", () => mot.addMood(null)), btn("Take out", () => { if (!mot.dropCue()) mot.show(true); })]), only(wrap([sliderRow("Fade", "mot.fade", 0, 20, 0.1, " s")]), cue)] : [];
  const c = card("Mood", [
    state, only(wrap([sliderRow("Strength", "scene.moodAmt", 0, 100, 1, "%")]), () => on() && !!scene().moodBase), even(3, ready), only(even(1, [btn("No mood", live.none)]), on),
    even(1, [btn("Mood from a photo...", () => live.pickPhoto())]), ...film, head("MY MOODS"), el("div", {}, [own]), el("div", { style: { display: "grid", gridTemplateColumns: "2fr 1fr", gap: "4px" } }, [name, btn("Save mood", async () => { if (await live.save(name.value)) name.value = ""; })]), even(3, [btn("Add mood...", () => live.open()), btn("Share mood...", () => live.share()), btn("Remove mood", live.drop)]),
    head("LIGHT AND LENS EFFECTS"), wrap(FXD.map(dial)), head("LENS KIT"), wrap(LENSD.map(dial)), only(three("scene.fxBokShape", MOOD.FX.fxBokShape.of), () => scene().fxBokeh > 0), head("LIGHT IN THE AIR"), wrap(AIRD.map(dial)), head("COLOUR"), wrap(GRADE.map(dial)),
    head("TONING"), colour("Shadows", "fxShadow", true), colour("Highlights", "fxHigh", true), wrap([sliderRow("Toning", "scene.fxSplit", 0, 100, 1, "%")]),
    head("SKY COLOURS"), colour("Sky top", "skyZen", true), colour("Horizon", "skyHor", true), colour("Shade", "skyAmb", true),
    head("SHAPE THE SUNLIGHT"), even(3, Object.keys(MOOD.SHAPERS).map((n) => { const b = btn(n, () => live.shape(n)); ui.helpAt(b, { key: "shaper." + n, name: n, kind: "button" }); return b; }).concat(btn("No shaper", live.clearShape))),
    head("LAMP OVER TIME"), only(el("div", { class: "hint", text: "Select a lamp to make it flicker, pulse or flash." }), () => !lit()),
    only(three("lamp.kind", lamps), lit),
    only(wrap([sliderRow("Amount", "lamp.amt", 0, 100, 1, "%")]), () => lit() && live.dials.kind !== "Steady"), only(wrap([sliderRow("Speed", "lamp.spd", 0.1, 3, 0.1, "x")]), () => lit() && !["Steady", "Music"].includes(live.dials.kind))
  ]);
  // a photo dropped anywhere on the card
  c.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
  c.addEventListener("drop", async (e) => { const f = [...e.dataTransfer.files].find((q) => isPhoto(q.name)); if (!f) return; e.preventDefault(); e.stopPropagation(); live.photo(f.name, new Uint8Array(await f.arrayBuffer())); }); return c;
}

// hover help for the card, in help-app.js's format
export const MOOD_HELP = Object.assign({
  "tab:Mood": "Ready-made and own moods: sky, light, colour and lens effects in one click.", "card:Mood": "Ready-made and own moods: sky, light, colour and lens effects in one click.",
  "mood.ready": "Sets the sky, sun, colours and effects together. Your objects, lamps and camera stay as they are.", "mood.mine": "One of your own moods, from Documents/Pixel Scape/Library/Moods.", "mood.name": "The name for the mood you are about to save.",
  "scene.moodAmt": "How much of the mood you get: 0 is the scene as it was, 100 the full mood. Dials you moved yourself stay put.", "btn:No mood": "Back to the light the scene had before. Dials you moved yourself stay.",
  "btn:Mood from a photo...": "Pick a photo or film still, or drop one on this tab. The sky, sun, contrast and colours are matched to it and saved as a mood of yours.",
  "btn:Add at playhead": "The look you see now starts at the playhead. The look before it fades into it.", "btn:Take out": "Takes the mood picked in the timeline out of the film.", "mot.fade": "How long the picked mood takes to come in.",
  "scene.fxFlare": "Coloured spots and a thin rainbow ring from bright lights, as inside a film lens.", "scene.fxStar": "Six-pointed stars on small bright lights.", "scene.fxWide": "Long blue lines through bright lights, like wide-screen film lenses.", "scene.fxBokeh": "Blurs what is away from the focus, and turns lights there into discs. Set the focus in the Camera tab. Cinema uses the camera's own Lens blur when that is on.", "scene.fxBokShape": "The shape of lights that are out of focus.",
  "scene.fxBeams": "Makes the light of lamps visible in the air, as in a dusty club. Spot lamps give beams; things in the way cut them. The four strongest lamps show.", "scene.fxShafts": "Sunlight you can see in the air, through trees, windows and light shapers.",
  "btn:Save mood": "Saves the scene's sky, sun, colours and effects as a mood you can use in any scene.", "btn:Add mood...": "Adds a mood file (.pxmood) someone gave you.", "btn:Share mood...": "Saves the current mood as a small file for someone else.", "btn:Remove mood": "Takes the chosen mood of yours off the list. The file moves to a Removed folder.",
  "scene.fxRays": "Beams from the sun around whatever stands in front of it. The sun has to be in or near the picture.", "scene.fxGlow": "Bright parts spread softly, like a mist filter on the lens.", "scene.fxHalo": "A red edge around bright lights, as on cinema film.", "scene.fxLeak": "Orange light creeping in from the sides, like an old camera.", "scene.fxVig": "Darkens the corners.", "scene.fxGrain": "Film grain. It moves in videos.", "scene.fxFringe": "Red and blue edges towards the corners, like a cheap lens.",
  "scene.fxWarm": "Below 0 is cooler and bluer, above 0 warmer.", "scene.fxTint": "Below 0 is greener, above 0 pinker.", "scene.fxContrast": "Below 0 is flatter, above 0 stronger.", "scene.fxSat": "How strong the colours are. -100 is black and white.", "scene.fxFade": "Lifts the blacks to grey, like an old print.",
  "scene.fxShadow": "The colour mixed into the dark parts. Set Toning above 0 to see it.", "scene.fxHigh": "The colour mixed into the bright parts. Set Toning above 0 to see it.", "scene.fxSplit": "How much of the two toning colours goes in.",
  "scene.skyZen": "Your own colour for the top of the sky. Empty uses the sky's own.", "scene.skyHor": "Your own colour for the horizon, haze and fog. Empty uses the sky's own.", "scene.skyAmb": "The colour of the light in the shadows. Empty uses the sky's own.",
  "btn:No shaper": "Takes the light shaper away.", "lamp.kind": "How the selected lamp behaves over time. " + Object.entries(MOOD.LAMPS).map(([n, t]) => n + ": " + t).join(" ") + " Flashing light can trigger seizures in some viewers: warn them, and keep Speed low.", "lamp.amt": "How far the light moves away from steady.", "lamp.spd": "How fast it changes."
}, Object.fromEntries(Object.entries(MOOD.SHAPERS).map(([n, t]) => ["shaper." + n, t + " A cut-out stands between the sun and the point the camera looks at."])));
