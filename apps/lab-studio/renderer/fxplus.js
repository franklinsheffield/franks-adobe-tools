"use strict";
// Effects mode extras (2.2): masks, tone and colour, Surprise me and variations, motion and clips, zoom / split view, export formats.
// app.js owns the picture and the render loop; this file owns these panels. Everything here reads and writes c.st.
const { ipcRenderer } = require("electron");
const path = require("path"), SRC = path.join(__dirname, "..", "src");
const Tone = require(path.join(SRC, "tone.js")), Mask = require(path.join(SRC, "mask.js")), Motion = require(path.join(SRC, "motion.js")), Vary = require(path.join(SRC, "vary.js")), Moves = require(path.join(SRC, "moves.js"));
const Schema = require(path.join(SRC, "schema.js"));
const Stack = require(path.join(SRC, "stack.js")), Raster = require(path.join(SRC, "raster.js")), Tools = require(path.join(SRC, "tools.js")), Formats = require(path.join(SRC, "formats.js")), Clip = require(path.join(SRC, "clip.js"));
const { el, dial, card, choice } = require(path.join(__dirname, "dials.js"));
const Render = require(path.join(__dirname, "render.js"));
const $ = (id) => document.getElementById(id);
const FULL_MAX = 10000, PLAY_MAX = 480, PLAY_FRAMES = 300, HAND = 384;

// the parts of the app's state this file adds
function state() { return { tone: { pre: Tone.defaults(), post: Tone.defaults() }, motion: { secs: 3, fps: 24 }, clip: null, pos: 0, out: { format: "png", clear: true, quality: 92, scale: 1, dpi: 300, max: 1080, sound: true, from: 0, to: 0, span: 0 }, view: { zoom: 0, split: false, at: 0.5, quality: 1100, mask: false }, vary: { what: "dials", amount: 50, colours: true } }; }

// c: { st, cur, status, tick, schedule, whenIdle, touch, showStep, draw, setImage, decode, fxName, fxSlug }
function createPlus(c) {
  const { st, status, schedule } = c;
  const button = (text, help, fn) => { const b = el("button", "", text); b.title = help; b.onclick = fn; return b; };
  const row = (...b) => { const d = el("div", "row"); d.append(...b); return d; };
  const field = (label, help, ...kids) => { const f = el("label", "field"); f.title = help; f.append(el("span", "", label), ...kids); return f; };

  // ---------- time ----------
  const moving = () => Motion.moving(st.fx), animated = () => !!st.clip || moving();
  const fps = () => (st.clip ? st.clip.fps : st.motion.fps), loop = () => Math.max(1, Math.round(st.motion.secs * fps()));
  const total = () => (st.clip ? st.clip.frames : moving() ? loop() : 1);
  const steps = (i) => (moving() ? Motion.at(st.fx, (i % loop()) / loop()) : st.fx);
  const options = () => ({ tone: st.tone });

  // ---------- mask ----------
  let tool = null, brush = 12;   // tool = what a click on the picture does: "colour", "place", "paint" or "erase"
  const setTool = (t) => { tool = tool === t ? null : t; $("view").style.cursor = tool ? "crosshair" : ""; for (const b of document.querySelectorAll("[data-pick]")) b.classList.toggle("on", b.dataset.pick === tool); };
  function buildMask() {
    const s = c.cur(), box = $("maskCard"), was = box.querySelector("details"); if (tool) setTool(tool);
    const k = card("maskBox", "Mask" + (s.mask ? " (on)" : ""), "Limits this effect to a part of the picture.", was ? was.open : false); box.innerHTML = ""; box.append(k.d);
    const change = (m) => { s.mask = m || undefined; if (!m) delete s.mask; schedule(); };
    const put = (key, v) => change(Object.assign({}, s.mask, { [key]: v }));
    k.body.append(field("Works on", "Which part of the picture this effect changes. Masks read the original picture, so other effects never move them.", choice(s.mask ? s.mask.kind : "none", Mask.KINDS, "Mask", (v) => {
      if (v === "none") change(null); else change(Mask.clean(Object.assign({}, s.mask, { kind: v, picture: (s.mask && s.mask.picture) || { w: 1, h: 1, b64: "AA==", name: "" } })));
      buildMask(); buildTime();
    })));
    if (!s.mask) return;
    const pick = (id, text, help) => { const b = button(text, help, () => setTool(id)); b.dataset.pick = id; return b; };
    if (s.mask.kind === "colour") k.body.append(field("Colour", "The colour the effect works on.", Object.assign(el("input"), { type: "color", value: s.mask.colour.toLowerCase(), oninput: (e) => put("colour", e.target.value.toUpperCase()) })), row(pick("colour", "Pick from picture", "Then click a colour in the picture.")));
    if (["oval", "box", "linear"].includes(s.mask.kind)) k.body.append(row(pick("place", "Place on picture", "Then click or drag in the picture to move the mask.")));
    if (s.mask.kind === "picture") {
      k.body.append(row(button("Load picture", "Use a black and white picture: white = effect, black = no effect.", loadMask), button("Clear", "Empty the mask, to paint a new one.", () => { change(Object.assign({}, s.mask, { picture: blank() })); buildMask(); })),
        row(pick("paint", "Paint", "Then drag over the picture where the effect should work."), pick("erase", "Erase", "Then drag over the picture to take the effect away.")),
        dial({ label: "Brush size", help: "Size of the Paint and Erase brush.", min: 1, max: 60, get: () => brush, set: (v) => { brush = v; }, def: 12 }));
      if (s.mask.picture.name) k.body.append(el("div", "hint-line", s.mask.picture.name));
    }
    for (const d of Mask.DIALS[s.mask.kind]) k.body.append(dial({ label: d.label, help: d.help, min: d.min, max: d.max, def: d.def, get: () => s.mask[d.k], set: (v) => put(d.k, v), anim: animOf(s, "@mask." + d.k) }));
    k.body.append(dial({ label: "Swap sides", help: "Works everywhere except the masked part.", kind: "bool", def: false, get: () => !!s.mask.invert, set: (v) => put("invert", v) }),
      dial({ label: "Show mask", help: "Tints the parts this effect leaves alone in red. Only on screen, never in exports.", kind: "bool", get: () => st.view.mask, set: (v) => { st.view.mask = v; redraw(); } }));
  }
  function blank() { const f = st.img ? st.img.full : { w: 4, h: 3 }, k = HAND / Math.max(f.w, f.h), w = Math.max(1, Math.round(f.w * k)), h = Math.max(1, Math.round(f.h * k)); return { w, h, b64: Buffer.alloc(w * h).toString("base64"), name: "" }; }
  async function loadMask() {
    const f = await ipcRenderer.invoke("dlg:open", { title: "Open a mask picture" }); if (!f) return;
    try { await useMask(f[0]); } catch (e) { status("Could not use that mask: " + e.message, "err"); }
  }
  async function useMask(file) {
    const s = c.cur(), p = Raster.fit(await c.decode(file), HAND), g = Buffer.alloc(p.w * p.h);
    for (let i = 0; i < g.length; i++) g[i] = Math.round((p.data[i * 4] * 0.2126 + p.data[i * 4 + 1] * 0.7152 + p.data[i * 4 + 2] * 0.0722) * p.data[i * 4 + 3] / 255);
    s.mask = Mask.clean(Object.assign({}, s.mask, { kind: "picture", picture: { w: p.w, h: p.h, b64: g.toString("base64"), name: path.basename(file) } })); buildMask(); schedule();
  }
  // a moving dial of one step: kept in the step, so it moves, copies, saves and undoes with it
  function animOf(s, key) {
    return { get: () => s.anim && s.anim[key], set(a) { const still = !animated(), next = Object.assign({}, s.anim); if (a) next[key] = a; else delete next[key]; s.anim = next; if (!Object.keys(next).length) delete s.anim; if (still && animated() && !isMoving(st.out.format)) st.out.format = "mp4"; buildTime(); schedule(); } };
  }

  // one click: this effect moves, with a dial that really changes this look
  let moveSize = "bold";
  async function moveIt(kind) {
    if (!st.img) return status("Open an image first.", "err");
    stop(); await c.whenIdle(); const s = c.cur(), src = Raster.fit(st.img.prev, 200), name = Moves.KINDS.find((k) => k[0] === kind)[1]; status("Finding what moves best in this look...", "busy"); await c.tick();
    const own = (x) => (x === s && s.mask && s.mask.auto ? Object.assign({}, s, { mask: undefined }) : x), m = await Moves.pick(st.fx.map(own), st.fx.indexOf(s), kind, async (fx) => (await Stack.render(fx, src, st.img.full, options())).rgb, moveSize);
    if (c.cur() !== s) return;
    if (!m) return status(kind === "sweep" ? "This effect already has a mask. Take it off first, or press ~ beside one of its dials." : "That does not show in this look. Try another one, or press ~ beside a dial.", "err");
    // takes the place of the last one-click move; dials you set moving yourself stay, and Build in goes together with the others
    const keep = Object.assign({}, s.anim); for (const k of Object.keys(keep)) if (keep[k].auto && (keep[k].wave === "arrive") === (kind === "build")) delete keep[k];
    if (!Object.keys(keep).some((k) => k.startsWith("@mask.")) && s.mask && s.mask.auto) delete s.mask;
    for (const k of Object.keys(m.anim)) m.anim[k].auto = true;
    if (m.mask) s.mask = Object.assign(m.mask, { auto: true });
    s.on = true; s.anim = Object.assign(keep, m.anim); if (!isMoving(st.out.format)) st.out.format = "mp4";
    c.showStep(); buildTime(); schedule(); status(name + " is on: " + Object.keys(m.anim).map((k) => (k === "@mix" ? "Mix" : k[0] === "@" ? "its mask" : Schema.label(k.split(".")))).join(", ") + " moves. Press Play under the picture.", "ok");
  }

  // ---------- tone and colour ----------
  function buildTone() {
    for (const [slot, title, help] of [["pre", "Prepare: tone and colour", "Changes the picture before the first effect sees it."], ["post", "Finish: tone and colour", "Changes the result after the last effect."]]) {
      const box = $("tone-" + slot), was = box.querySelector("details"), T = st.tone[slot], k = card("toneBox-" + slot, "", help, was && was.open); box.innerHTML = ""; box.append(k.d);
      const name = () => { k.title.textContent = title + (Tone.active(st.tone[slot]) ? " (on)" : ""); }; name();
      const put = (key, v) => { st.tone[slot] = Object.assign({}, st.tone[slot], { [key]: v }); name(); schedule(); };
      for (const d of Tone.DIALS) k.body.append(dial(Object.assign({ label: d.label, help: d.help, def: 0, get: () => T[d.k], set: (v) => put(d.k, v) }, Tone.range(d))));
      for (const d of Tone.SWITCHES) k.body.append(dial({ label: d.label, help: d.help, kind: "bool", def: false, get: () => T[d.k], set: (v) => put(d.k, v) }));
      k.body.append(row(button("Reset", "Sets every dial in this card back to 0.", () => { st.tone[slot] = Tone.defaults(); buildTone(); schedule(); })));
    }
  }

  // ---------- Surprise me and variations ----------
  let tiles = [], varyRun = 0;
  const seed = () => 1 + Math.floor(Math.random() * 999999);
  const varied = (n) => Vary.vary(st.fx, Stack.step, n, Object.assign({ max: Stack.MAX }, st.vary));
  function useSteps(fx) { st.fx = JSON.parse(JSON.stringify(fx)); st.cur = Math.min(st.cur, st.fx.length - 1); closeGrid(); c.showStep(); schedule(); }
  function buildVary() {
    const k = card("varyBox", "Surprise me", "New versions of what you have, made from settings the looks themselves use.", true), v = st.vary; $("varyCard").append(k.d);
    k.body.append(field("Change", "How far the surprise may go.", choice(v.what, [["dials", "Settings of these effects"], ["looks", "Looks of these effects"], ["stack", "Everything: new effects"]], "What Surprise me changes", (x) => { v.what = x; })),
      dial({ label: "Wildness", help: "Low stays close to what you have, high goes far.", min: 1, max: 100, def: 50, get: () => v.amount, set: (x) => { v.amount = x; } }),
      dial({ label: "Change colours", help: "Off keeps your colours when only settings change.", kind: "bool", def: true, get: () => v.colours, set: (x) => { v.colours = x; } }),
      row(button("Surprise me", "One new version. Undo brings the old one back.", () => useSteps(varied(seed()))), button("9 variations", "Shows nine versions to choose from.", () => grid().catch((e) => status("Variations failed: " + e.message, "err")))));
  }
  function closeGrid() { varyRun++; $("grid").hidden = true; $("grid").innerHTML = ""; tiles = []; }
  async function grid() {
    if (!st.img) return status("Open an image first.", "err");
    closeGrid(); stop(); await c.whenIdle();
    const run = ++varyRun, box = $("grid"), src = Raster.fit(st.img.prev, 420); box.hidden = false;
    const head = el("div", "gridhead"); head.append(row(button("Close", "Keep what you have.", closeGrid), button("9 more", "Nine other versions.", () => grid()))); box.append(head);
    const list = [st.fx].concat(Array.from({ length: 9 }, () => varied(seed())));
    for (let i = 0; i < list.length; i++) {
      status("Variation " + i + " of 9...", "busy"); await c.tick(); if (run !== varyRun) return;
      const r = await Stack.render(moving() ? Motion.at(list[i], 0) : list[i], src, st.img.full, options()); if (run !== varyRun) return;
      const b = el("button", "tile"), cv = el("canvas"), names = list[i].filter((s) => s.on).map((s) => Tools.tool(s.tool).name.replace(" Lab", "") + " - " + Stack.lookName(s)).join(" + ") || "Original"; cv.width = src.w; cv.height = src.h;
      cv.getContext("2d").putImageData(new ImageData(Raster.rgbToRgba(r.rgb, src.w, src.h), src.w, src.h), 0, 0);
      b.append(cv, el("span", "", i ? i + ". " + names : "What you have")); b.title = i ? "Use this one" : "Keep what you have"; b.onclick = () => (i ? useSteps(list[i]) : closeGrid()); box.append(b); tiles.push(b);
    }
    status("Click the version you like.", "ok");
  }

  // ---------- motion, clips and playback ----------
  let play = null, run = 0, films = null;   // play = the running preview loop, films = its ready frames (dropped on any change)
  function changed() { stop(); films = null; }
  // stopping keeps the frame that was on screen and renders it properly, so an export of it matches what you saw
  function halt() { run++; $("playBtn").textContent = "Play"; const at = play ? play.at : -1; if (play) cancelAnimationFrame(play.raf); play = null; return at; }
  function stop() { const at = halt(); if (at >= 0) setPos(at); }
  async function setPos(i) { st.pos = Math.max(0, Math.min(total() - 1, i)); showPos(); schedule("position"); }
  function showPos() { $("pos").max = total() - 1; $("pos").value = st.pos; $("posOut").textContent = (st.pos + 1) + " / " + total(); }
  // the picture for st.pos, when a clip is open (called by the render loop)
  async function frameIn() {
    const k = st.clip; if (!k || k.shown === st.pos) return;
    const i = st.pos, full = Raster.fit(await k.src.frame(i), FULL_MAX); k.shown = i;
    st.img = Object.assign({}, st.img, { full, prev: Raster.fit(full, st.view.quality) });
  }
  async function toggle() {
    if (play || $("playBtn").textContent === "Stop") return stop();
    if (!st.img || !animated()) return;
    await c.whenIdle(); stop(); const me = ++run, n = Math.min(PLAY_FRAMES, total()); $("playBtn").textContent = "Stop";
    try {
      if (!films) {
        const got = [], cache = [], still = st.clip ? null : Raster.fit(st.img.prev, PLAY_MAX), full = st.img.full; let i = 0;
        const add = async (img) => {
          const r = await Stack.render(steps(i), img, full, Object.assign({ cache }, options()));
          got.push(await createImageBitmap(new ImageData(Raster.rgbToRgba(r.rgb, img.w, img.h), img.w, img.h))); i++;
          status("Preparing preview " + i + "/" + n + "...", "busy"); await c.tick(); return me === run;
        };
        if (still) { while (i < n) if (!(await add(still))) return; } else for await (const f of st.clip.src.each(0, n, PLAY_MAX)) if (!(await add(f))) return;
        films = got;
      }
      const cv = $("view"), p = (play = { raf: 0, at: 0 }), t0 = performance.now(), rate = fps(); cv.width = films[0].width; cv.height = films[0].height;
      const show = () => { const i = Math.floor((performance.now() - t0) / 1000 * rate) % films.length; p.at = i; cv.getContext("2d").drawImage(films[i], 0, 0); $("pos").value = i; $("posOut").textContent = (i + 1) + " / " + total(); p.raf = requestAnimationFrame(show); }; show(); zoom();
      status("Playing a small preview" + (n < total() ? " of the first " + n + " frames" : "") + ". Export renders every frame at full quality.", "ok");
    } catch (e) { console.error(e); stop(); status("Preview failed: " + e.message, "err"); }
  }
  // the bar under the picture and the Motion card follow what is open and what moves
  function buildTime() {
    const on = st.mode === "effects" && animated(); $("timebar").hidden = !on; if (st.pos >= total()) st.pos = total() - 1; showPos();
    const box = $("motionCard"), was = box.querySelector("details"), k = card("motionBox", "Motion" + (animated() ? " (on)" : ""), "Moving dials and video clips.", was ? was.open : false); box.innerHTML = ""; box.append(k.d);
    k.body.append(el("div", "hint-line", "Move this effect for me:"), ...[0, 3].map((i) => row(...Moves.KINDS.slice(i, i + 3).map(([id, name, help]) => button(name, help, () => moveIt(id).catch((e) => status("Could not move it: " + e.message, "err")))))));
    k.body.append(field("How strong", "How far the one-click moves go. Bold moves two dials together where the look has them. Press the move again after changing this. Flow in a full circle and Sweep always cross the whole picture.", choice(moveSize, Moves.SIZES, "How strong", (v) => { moveSize = v; })));
    k.body.append(dial({ label: "Loop length", help: "Seconds until moving dials are back where they began.", min: 0.5, max: 20, step: 0.1, def: 3, get: () => st.motion.secs, set: (v) => { st.motion = Object.assign({}, st.motion, { secs: v }); if (st.pos >= total()) st.pos = total() - 1; showPos(); buildExport(); schedule(); } }));
    if (!st.clip) k.body.append(field("Frames / sec", "More is smoother and takes longer to export.", choice(String(st.motion.fps), ["8", "12", "15", "24", "25", "30", "50", "60"], "Frames per second", (v) => { st.motion = Object.assign({}, st.motion, { fps: +v }); showPos(); buildExport(); schedule(); })));
    k.body.append(el("div", "hint-line", st.clip ? st.clip.info : moving() ? "Press Play under the picture." : "Press one of these, or ~ beside any dial. Or open a video or GIF."), row(button("Stop all dials", "Takes the movement off every dial of every effect.", () => { for (const s of st.fx) delete s.anim; c.showStep(); schedule(); })));
    buildExport();
  }
  async function openClip(file) {
    const name = path.basename(file).replace(/\.[^.]+$/, ""); status("Opening " + path.basename(file) + "...", "busy");
    try {
      const src = await Clip.open(new Uint8Array(await ipcRenderer.invoke("fs:read", file)), file), first = Raster.fit(await src.frame(0), FULL_MAX); st.pos = 0;
      c.setImage(first, name, file, { src, fps: src.fps, frames: src.frames, shown: 0, info: src.frames + " frames, " + src.duration.toFixed(1) + " s, " + src.fps + " fps, " + src.w + " x " + src.h + (src.hasAudio ? ", with sound" : "") });
    } catch (e) { console.error(e); status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
  }
  // called by app.js whenever another picture or clip is opened
  function opened(clip) {
    halt();
    if (st.clip && st.clip !== clip) st.clip.src.close();
    st.clip = clip || null; st.pos = 0; st.out.from = 0; st.out.to = st.out.span = total(); changed(); closeGrid();
    if (clip && !isMoving(st.out.format)) st.out.format = "mp4"; if (!animated() && isMoving(st.out.format)) st.out.format = "png";
    buildTime();
  }

  // ---------- view: zoom, split, preview quality, mask overlay ----------
  let maskSeen = null;
  function redraw() { if (st.mode === "effects" && st.last && st.last.rgb && st.img && !play) paint(st.last.rgb, st.img.prev); }
  function paint(rgb, prev) {
    const w = prev.w, h = prev.h; let px = rgb; const v = st.view, s = c.cur();
    if (v.mask && s.mask) { const m = steps(st.pos)[st.cur].mask, key = JSON.stringify(m); if (!maskSeen || maskSeen.img !== prev || maskSeen.key !== key) maskSeen = { img: prev, key, M: Mask.make(prev, m) }; const M = maskSeen.M; if (M) { px = new Uint8Array(rgb); for (let i = 0; i < M.length; i++) { const k = (1 - M[i]) * 0.65; px[i * 3] += (255 - px[i * 3]) * k; px[i * 3 + 1] *= 1 - k; px[i * 3 + 2] *= 1 - k; } } }
    c.draw(px, w, h, keepsClear() ? prev : null);
    if (v.split) {
      const x = Math.round(v.at * w), g = $("view").getContext("2d"), d = new ImageData(new Uint8ClampedArray(prev.data), w, h);
      if (x > 0) g.putImageData(d, 0, 0, 0, 0, x, h);
      const t = Math.max(1, Math.round(w / 500)); g.fillStyle = "#8fd8ff"; g.fillRect(x - t / 2, 0, t, h); g.beginPath(); g.arc(x, h / 2, t * 6, 0, 7); g.fill();
    }
    zoom();
  }
  function zoom() { const cv = $("view"), z = st.mode === "effects" ? st.view.zoom : 0; cv.classList.toggle("zoomed", !!z); if (st.mode !== "pixel") { const w = st.img && z ? st.img.prev.w * z : 0; cv.style.width = w ? w + "px" : ""; cv.style.height = w ? st.img.prev.h * z + "px" : ""; } }
  function buildView() {
    const v = st.view, z = el("div", "row"), zs = [[0, "Fit"], [1, "100%"], [2, "200%"], [4, "400%"]].map(([k, t]) => { const b = button(t, k ? "Shows the preview at " + t + ". Scroll to move around." : "Fits the picture in the window.", () => { v.zoom = k; zs.forEach((x) => x.classList.toggle("on", x === b)); zoom(); }); z.append(b); b.classList.toggle("on", v.zoom === k); return b; });
    const sp = button("Split", "Before on the left, after on the right. Drag the line in the picture.", () => { v.split = !v.split; sp.classList.toggle("on", v.split); redraw(); });
    z.append(sp);
    $("viewbar").append(z, field("Preview", "Size of the picture on screen. Bigger shows finer detail and renders slower. Exports are always full size.", choice(String(v.quality), [["700", "Fast"], ["1100", "Normal"], ["1800", "Sharp"], ["2800", "Very sharp"]], "Preview quality", (q) => { v.quality = +q; if (st.img) st.img = Object.assign({}, st.img, { prev: Raster.fit(st.img.full, v.quality) }); zoom(); schedule(); })));
  }
  function at(e) { const r = $("view").getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; }
  function wirePicture() {
    const cv = $("view"); let drag = null, stroke = null;
    const dab = (p, from) => {
      const { w, h, d, add } = stroke, R = brush / 100 * Math.max(w, h) / 2, n = Math.max(1, Math.ceil(Math.hypot((p.x - from.x) * w, (p.y - from.y) * h) / Math.max(1, R / 3)));
      for (let k = 1; k <= n; k++) { const cx = (from.x + (p.x - from.x) * k / n) * w, cy = (from.y + (p.y - from.y) * k / n) * h;
        for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, cx + R); x++) { const a = Math.max(0, Math.min(1, (R - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)) / Math.max(1, R * 0.35))) * 255, i = y * w + x; d[i] = add ? Math.max(d[i], a) : Math.min(d[i], 255 - a); } }
      const g = cv.getContext("2d"), q = (v, m) => v * m; g.strokeStyle = add ? "rgba(143,216,255,0.6)" : "rgba(255,122,107,0.6)"; g.lineCap = "round"; g.lineWidth = Math.max(1, brush / 100 * Math.max(cv.width, cv.height)); g.beginPath(); g.moveTo(q(from.x, cv.width), q(from.y, cv.height)); g.lineTo(q(p.x, cv.width) + 0.01, q(p.y, cv.height)); g.stroke();
    };
    const move = (e) => {
      const p = at(e), s = c.cur();
      if (drag === "split") { st.view.at = p.x; redraw(); }
      else if (drag === "place") { s.mask = Object.assign({}, s.mask, { x: Math.round(p.x * 100), y: Math.round(p.y * 100) }); schedule(); }
      else if (stroke) { dab(p, stroke.last); stroke.last = p; }
    };
    cv.addEventListener("pointerdown", (e) => {
      if (st.mode !== "effects" || !st.img || e.button) return; const p = at(e), s = c.cur();
      if (tool === "colour") { const f = st.img.prev, i = (Math.min(f.h - 1, Math.floor(p.y * f.h)) * f.w + Math.min(f.w - 1, Math.floor(p.x * f.w))) * 4; s.mask = Object.assign({}, s.mask, { colour: "#" + [0, 1, 2].map((k) => f.data[i + k].toString(16).padStart(2, "0")).join("").toUpperCase() }); setTool(tool); buildMask(); return schedule(); }
      if (tool === "place") drag = "place";
      else if (tool === "paint" || tool === "erase") {
        stop(); let m = s.mask.picture; if (m.w * m.h < 100) m = blank();
        stroke = { w: m.w, h: m.h, d: Buffer.from(m.b64, "base64"), add: tool === "paint", last: p, s }; drag = "paint";
      } else if (st.view.split) drag = "split"; else return;
      cv.setPointerCapture(e.pointerId); move(e);
    });
    cv.addEventListener("pointermove", (e) => { if (drag) move(e); });
    const end = () => {
      if (stroke) { const q = stroke; stroke = null; q.s.mask = Object.assign({}, q.s.mask, { picture: { w: q.w, h: q.h, b64: q.d.toString("base64"), name: "Painted by hand" } }); schedule(); }
      else if (drag === "place") { const keep = tool; buildMask(); setTool(keep); }
      drag = null;
    };
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  }

  // ---------- export ----------
  // transparent artwork stays transparent in the files that can hold it
  const holdsClear = (f) => ["png", "webp", "tiff", "pngs", "sheet"].includes(f), keepsClear = () => !!(st.img && st.img.clear && st.out.clear && holdsClear(st.out.format));
  const isMoving = (f) => Clip.MOVING.some((m) => m[0] === f);
  let busy = null;
  function buildExport() {
    const o = st.out, box = $("exportCard"), was = box.querySelector("details"), can = animated(); if (!can && isMoving(o.format)) o.format = "png";
    const k = card("exportBox", "Export settings", "What the Export button makes.", was ? was.open : false); box.innerHTML = ""; box.append(k.d);
    const sel = el("select"); for (const [title, list, off] of [["Picture", Formats.STILL, false], ["Animation" + (can ? "" : " (needs a clip or a moving dial)"), Clip.MOVING, !can]]) { const g = el("optgroup"); g.label = title; for (const [v, n] of list) { const x = new Option(n, v); x.disabled = off; g.append(x); } sel.append(g); }
    sel.id = "outFormat"; sel.value = o.format; sel.onchange = () => { o.format = sel.value; buildExport(); redraw(); };
    k.body.append(field("Format", "The kind of file to save.", sel));
    if (st.img && st.img.clear) {
      if (holdsClear(o.format)) k.body.append(dial({ label: "Transparent", help: "Keeps the empty parts of your artwork empty. An effect that reaches past the edge, like a glow, is cut off there. Off puts it on white.", kind: "bool", def: true, get: () => o.clear, set: (v) => { o.clear = v; redraw(); } }));
      else k.body.append(el("div", "hint-line", "This format can't be transparent: the artwork is saved on white."));
    }
    if (isMoving(o.format)) {
      if (o.span !== total()) { if (o.to === o.span || o.to > total()) o.to = total(); if (o.from >= o.to) o.from = 0; o.span = total(); }   // a whole-length export stays whole when the length changes
      k.body.append(field("Longest side", "Pixels on the longer side. It never makes a clip larger than it is.", choice(String(o.max), [["320", "320"], ["480", "480"], ["720", "720"], ["1080", "1080"], ["1920", "1920"], ["3840", "3840"], ["10000", "Full size"]], "Longest side", (v) => { o.max = +v; })));
      k.body.append(dial({ label: "First frame", help: "Where the export starts.", min: 1, max: total(), def: 1, get: () => o.from + 1, set: (v) => { o.from = Math.min(v - 1, o.to - 1); } }), dial({ label: "Last frame", help: "Where the export ends.", min: 1, max: total(), def: total(), get: () => o.to, set: (v) => { o.to = Math.max(v, o.from + 1); } }));
      if (st.clip && st.clip.src.hasAudio && (o.format === "mp4" || o.format === "webm")) k.body.append(dial({ label: "Keep sound", help: "Keeps the clip's own sound.", kind: "bool", def: true, get: () => o.sound, set: (v) => { o.sound = v; } }));
    } else {
      k.body.append(field("Size", "Renders the effects again at this size, so screens and lines stay sharp.", choice(String(o.scale), [["0.25", "25%"], ["0.5", "50%"], ["1", "100%"], ["2", "200%"], ["3", "300%"], ["4", "400%"]], "Export size", (v) => { o.scale = +v; })));
      if (o.format === "jpg" || o.format === "webp") k.body.append(dial({ label: "Quality", help: "Lower makes a smaller file.", min: 10, max: 100, def: 92, get: () => o.quality, set: (v) => { o.quality = v; } }));
      if (o.format !== "webp") k.body.append(field("Print DPI", "Written into the file, so other apps know the print size.", choice(String(o.dpi), ["72", "150", "300", "600", "1200"], "Print DPI", (v) => { o.dpi = +v; })));
    }
  }
  const ext = () => ({ pngs: "png", sheet: "png" }[st.out.format] || st.out.format), stillExt = () => (isMoving(st.out.format) ? "png" : st.out.format);
  // one picture through the whole stack at the chosen size. src: a full-size image
  async function still(src, file, onStep) {
    const o = st.out, k = Math.min(o.scale, FULL_MAX / Math.max(src.w, src.h)), work = k === 1 ? src : Raster.resize(src, Math.max(1, Math.round(src.w * k)), Math.max(1, Math.round(src.h * k)));
    const cut = o.clear && holdsClear(stillExt()) && !st.clip && Raster.clear(src), r = await Render.render({ steps: steps(st.pos), src: work, full: src, tone: options().tone }, onStep);
    await ipcRenderer.invoke("fs:write", file, Buffer.from(await Formats.encode(r.rgb, work.w, work.h, { format: stillExt(), quality: o.quality, dpi: o.dpi, cut: cut ? work : null })));
    return { w: work.w, h: work.h };
  }
  async function animation(file) {
    const o = st.out, cache = [], full = st.img.full, clear = keepsClear(), me = busy, t0 = performance.now(); let last = 0;
      return await Clip.save({
        clip: st.clip && st.clip.src, still: st.clip ? null : full, format: o.format, from: o.from, to: o.to, fps: fps(), max: o.max, sound: o.sound, file, write: (f, b) => ipcRenderer.invoke("fs:write", f, b),
        render: async (img, i) => { const { rgb } = await Stack.render(steps(o.from + i), img, full, Object.assign({ cache }, options())); return clear ? Raster.cutOut(rgb, img) : Raster.rgbToRgba(rgb, img.w, img.h); },
        stopped: () => me.stop,
        onFrame: async (i, n) => { const now = performance.now(); if (now - last > 150 || i === n) { last = now; const left = Math.round((now - t0) / i * (n - i) / 1000); status("Exporting frame " + i + "/" + n + (left > 2 ? ", about " + left + " s left" : "") + "...", "busy"); await c.tick(); } }
      });
  }
  // one long export at a time: the Export button stops it, and closing the window asks first
  async function job(work) {
    if (busy) throw new Error("an export is still running"); busy = { stop: false }; $("exportBtn").textContent = "Stop export"; ipcRenderer.invoke("app:working", "An export");
    try { return await work(); } finally { busy = null; $("exportBtn").textContent = "Export"; ipcRenderer.invoke("app:working", ""); }
  }
  async function doExport(given) {
    if (busy) { busy.stop = true; Render.stop(); return; }
    const o = st.out, move = isMoving(o.format); stop(); await c.whenIdle();
    const file = given || await ipcRenderer.invoke("dlg:save", { title: move ? "Export animation" : "Export image", name: st.img.name + "-" + c.fxSlug() + "." + ext(), filters: [{ name: (Clip.MOVING.concat(Formats.STILL).find((f) => f[0] === o.format) || [])[1], extensions: [ext()] }] });
    if (!file) return;
    try {
      if (move) { const r = await job(() => animation(file)); status("Saved " + path.basename(file) + ": " + r.frames + " frames, " + r.w + " x " + r.h + (r.sound ? ", with sound" : ""), "ok"); }
      else { status("Rendering full size...", "busy"); const { full } = st.img, r = await job(() => still(full, file, c.onStep)); status("Saved " + path.basename(file) + " (" + r.w + " x " + r.h + ")", "ok"); }
      const made = o.format === "pngs" ? file.replace(/\.png$/i, "") + "-0001.png" : file; if (!given) ipcRenderer.invoke("shell:show", made);
      return made;
    } catch (e) { if (e.message === "stopped") return status(o.format === "pngs" ? "Export stopped. The pictures made so far were kept." : "Export stopped. Nothing was saved.", ""); throw e; }
  }

  // after an undo, a saved look or a tab change: every panel shows the state again
  function sync() { buildMask(); buildTone(); buildTime(); $("viewbar").hidden = st.mode !== "effects"; if (st.mode !== "effects") { stop(); closeGrid(); } zoom(); }
  buildVary(); buildView(); wirePicture();
  $("playBtn").onclick = toggle; $("pos").oninput = () => { stop(); setPos(+$("pos").value); };
  return { moveIt, job, steps, options, frameIn, paint, redraw, changed, stop, opened, openClip, animOf, buildMask, buildTime, sync, still, stillExt, doExport, useMask, grid, varied, useSteps, toggle, setTool, animated, total, get tiles() { return tiles; }, get playing() { return !!play; }, get exporting() { return !!busy; } };
}
module.exports = { state, createPlus };
