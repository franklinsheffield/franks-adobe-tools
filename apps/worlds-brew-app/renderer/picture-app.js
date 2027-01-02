// Pixel Scape pictures to 3D in the window: the Picture card, and rebuilding the model when a setting changes. Two ways, one object:
//   Hard lines   - engine/trace.js draws the picture's areas as clean outlines, engine/text3d.js makes them solid. The Text card's edge controls work on it too
//   Shaded depth - engine/relief.js sculpts the front from the picture's shape, its light and dark, or the depth model (depth/, runs in main.js)
// app.js calls createPicture(h) and tune() after every change. Desktop app only.
const load = window.require;   // not "req": web/build.js bundles everything a renderer file asks for by that name
export const MODES = ["Hard lines", "Shaded depth"];
const PICTURE_FILE = /\.(png|jpe?g|webp)$/i, SOURCE = 1024;   // longer side of the picture kept with the object

/* h = { scene(), selected(), add(model, half, name), select(o), commit(), changed(kind), say(text, isError), follow(o, was), ipc, decode(name, buf, max), place(o, at) } */
export function createPicture(h) {
  const X = load("../engine/trace.js"), R = load("../engine/relief.js"), T = load("../engine/text3d.js"), S = load("../engine/scene.js"), SF = load("../engine/surface.js"), ED = load("../engine/editor.js"), M = load("../engine/models.js"), fs = load("fs"), path = load("path");
  const seen = new Map(), empty = { mode: MODES[0], lines: X.settings(), depth: R.settings(), paint: true };
  let work = {}, ready = false, thinking = null; h.ipc.invoke("depth:has").then((v) => { ready = !!v; }).catch(() => {});
  const is = (o) => !!o && o.type === "mesh" && !!o.pic, copy = (x) => JSON.parse(JSON.stringify(x)), bare = (p) => ({ mode: p.mode, lines: p.lines, depth: p.depth, paint: p.paint });
  const low = (o) => { const g = Object.assign({}, o); ED.dropToGround(h.scene(), g); return g.y; };

  /* ---------- the picture itself travels with the object, as a small file ---------- */
  async function open(url) { if (seen.has(url)) return seen.get(url); const im = await h.decode("picture", await (await fetch(url)).arrayBuffer(), SOURCE); seen.set(url, im); if (seen.size > 12) seen.delete(seen.keys().next().value); return im; }
  function shrink(im) { const c = document.createElement("canvas"); c.width = im.w; c.height = im.h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(im.d), im.w, im.h), 0, 0); const png = c.toDataURL("image/png"); return png.length < 1.5e6 ? png : c.toDataURL("image/webp", 0.95); }
  // depth is kept in 256 x 256 steps
  function pack(q) { let lo = Infinity, hi = -Infinity; for (const v of q.data) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const d = new Uint16Array(q.data.length), k = 65535 / (hi - lo || 1); for (let i = 0; i < d.length; i++) d[i] = (q.data[i] - lo) * k; return { w: q.w, h: q.h, d: M.b64(new Uint8Array(d.buffer)) }; }
  const unpack = (q) => q && { w: q.w, h: q.h, data: Float32Array.from(new Uint16Array(M.unb64(q.d)), (v) => v / 65535) };

  /* ---------- building ---------- */
  function lines(im, p, text) { const r = X.trace(im, p.lines), look = text ? Object.assign({}, text, { svg: r.svg, skip: [] }) : { depth: 0.12, bevelSize: 0.012, bevelHeight: 0.012 }; const b = T.build(Object.assign(look, { kind: "logo", svg: r.svg, name: p.name })); b.notes = r.notes.concat(b.notes); return b; }
  function sculpt(im, p) { return R.relief(im, p.depth, p.depth.from === "AI" || (p.depth.from === "Auto" && p.dep) ? unpack(p.dep) : null, p.name); }
  const paint = (o, r, on) => { const rest = (o.layers || []).filter((L) => !L.picture3d); if (on) rest.unshift(Object.assign(SF.layer({ name: "Picture", img: Object.assign({ name: "Picture" }, r.img), wrap: "UV" }), { picture3d: true })); if (rest.length) o.layers = rest; else delete o.layers; };
  const across = (o) => { const v = o.mesh.v, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], v[i + k]); hi[k] = Math.max(hi[k], v[i + k]); } return Math.max(hi[0] - lo[0], hi[1] - lo[1]) * o.s; };
  function put(o, im, p) {   // the object keeps its place and size, and keeps standing on the ground if it did
    const was = Object.assign({}, o), old = o.pic, deep = p.mode === MODES[1], r = deep ? sculpt(im, p) : lines(im, p, o.text && old.mode === p.mode ? o.text : null), stands = Math.abs(low(o) - o.y) < 0.02;
    if (deep) { const unit = old.mode === p.mode && old.half ? o.s / old.half : 0, size = across(o); o.mesh = r.model; o.s = 1; o.s = unit ? unit * r.half : size / across(o); delete o.text; delete o.vc; }
    else if (o.text) T.refit(o, r); else { const size = across(o); o.mesh = r.model; o.s = 1; o.s = size / across(o); T.attach(o, r); }
    if (deep) paint(o, r, p.paint); else { paint(o, null, false); o.text.logoColours = p.paint; if (r.model.tc) o.vc = p.paint; }
    if (stands) o.y = low(o); if (o.edit) { delete o.edit; r.notes.push("The point and face edits were taken off, because the picture was rebuilt."); }
    o.pic = Object.assign({}, p, { half: r.half, used: deep ? r.from : null }); h.follow(o, was); return r;
  }

  // the card's values: a working copy of the selected object's settings, so undo steps stay whole
  function dials() { const o = h.selected(); if (!is(o)) return empty; if (work.o !== o || work.src !== o.pic) { const p = o.pic, m = copy({ mode: p.mode, lines: X.settings(p.lines), depth: R.settings(p.depth), paint: p.paint !== false }); work = { o, src: p, m, sig: JSON.stringify(m) }; open(p.url).catch(() => {}); } return work.m; }
  // after every change. A picture that hasn't been read yet, or needs the depth model first, is finished a moment later as its own undo step
  function tune() {
    const o = h.selected(); if (!is(o) || work.o !== o || work.src !== o.pic) return; const sig = JSON.stringify(work.m); if (sig === work.sig) return;
    const p = Object.assign({}, o.pic, copy(work.m)), im = seen.get(p.url), think = p.mode === MODES[1] && p.depth.from === "AI" && !p.dep;
    if (im && !think) { finish(o, im, p); return; } work.sig = sig;
    (async () => { const pic = await open(p.url); if (think) p.dep = await depth(pic); if (!h.scene().objs.includes(o) || o.pic.url !== p.url) return; if (finish(o, pic, p)) { h.commit(); h.changed("val"); } })().catch((err) => { work = {}; h.say(String(err.message || err), true); h.changed("val"); });
  }
  function finish(o, im, p) { try { const t = performance.now(), r = put(o, im, p); work = {}; h.say(r.notes.length ? r.notes.join(" ") : p.mode + ": " + o.mesh.tris.toLocaleString() + " triangles, " + ((performance.now() - t) / 1000).toFixed(1) + " s."); return true; } catch (err) { work = {}; h.say(String(err.message || err), true); return false; } }
  function change(fn) { if (!is(h.selected())) return; fn(dials()); tune(); h.commit(); h.changed("val"); }

  // how near every part of a photo is, from the depth model on this computer. The first time it is downloaded (50 MB)
  async function depth(im) {
    if (thinking) throw new Error("The depth model is still busy with another picture."); const show = (e, f) => h.say("Downloading the depth model, once: " + Math.round(f * 100) + "% of 50 MB..."); h.say(ready ? "Working out the depth of this photo..." : "Downloading the depth model, once..."); h.ipc.on("depth:progress", show);
    try { thinking = h.ipc.invoke("depth:run", { w: im.w, h: im.h, d: im.d, quality: "fine" }); const q = await thinking; ready = true; return pack(q); } catch (err) { throw new Error(String(err.message || err).replace(/^Error invoking remote method '[^']*': (Error: )?/, "")); } finally { thinking = null; h.ipc.removeListener("depth:progress", show); }
  }

  /* ---------- adding ---------- */
  async function add(name, buf, mode, at) {
    try {
      const im = await h.decode(name, buf, SOURCE), p = { mode: mode || MODES[0], name: name.replace(PICTURE_FILE, "").slice(0, 60) || "Picture", url: shrink(im), lines: X.settings(), depth: R.settings(), paint: true }; seen.set(p.url, im);
      const deep = p.mode === MODES[1]; if (deep && ready && !X.background(...ground(im), "Auto").kind) p.dep = await depth(im);   // a photo: use the depth model if it is already here
      const r = deep ? sculpt(im, p) : lines(im, p), o = h.add(r.model, deep ? 1.5 * r.half : 2 * r.half, deep ? "Matte" : "Glossy"); if (deep) paint(o, r, true); else T.attach(o, r);
      o.pic = Object.assign(p, { half: r.half, used: deep ? r.from : null }); if (at) h.place(o, at); h.select(o); h.commit(); h.changed("val"); h.say(["Picture added in 3D.", deep && r.from === "Light" ? "For a photo, set Depth from to AI photo." : "", ...r.notes].filter(Boolean).join(" ")); return o;
    } catch (err) { h.say(String(err.message || err), true); return null; }
  }
  const ground = (im) => { const s = X.resize(im, 200); return [s, X.labs(s)]; };
  async function pick(mode) { const p = await h.ipc.invoke("dlg:open", { title: "Open a picture", filters: [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp"] }] }); if (!p) return null; const b = fs.readFileSync(p[0]); return add(path.basename(p[0]), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), mode); }
  function fixed() { const o = h.selected(); if (!is(o)) return; delete o.pic; delete o.text; if (o.layers) o.layers = o.layers.map((L) => { const c = Object.assign({}, L); delete c.picture3d; return c; }); h.commit(); h.changed("val"); h.say("This is an ordinary model now."); }

  return { X, R, is, dials, tune, change, add, pick, fixed, hasModel: () => ready };
}

// the Inspector's Picture card. k = { el, btn, live, selected() }
export function pictureCard(ui, k) {
  const { card, sliderRow, segGroup, checkRow, row, showIf } = ui, { el, btn, live } = k, { X, R } = live, on = () => live.is(k.selected()), m = () => live.dials(), hard = () => on() && m().mode === MODES[0], deep = () => on() && !hard(), from = () => (m().depth.from === "Auto" ? k.selected().pic.used : m().depth.from);
  const only = (n, fn) => { showIf(n, fn); return n; }, head = (text) => el("div", { class: "lbl3", text }), wrap = (...n) => el("div", { class: "row wrap" }, n), columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" });
  const even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, key, list, names = {}) => { const seg = segGroup(key, list.map((v) => ({ v, l: names[v] || v }))); Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); };
  const hint = (text, fn) => only(el("div", { class: "hint", text }), fn), quality = { Draft: "Rough" };
  return card("Picture to 3D", [
    hint("Turns any picture into a solid 3D object: a drawing, a logo, a sticker or a photo.", () => !on()),
    even(2, [btn("Hard lines...", () => live.pick(MODES[0])), btn("Shaded depth...", () => live.pick(MODES[1]))]),
    only(head("THIS PICTURE AS"), on), only(wide(2, "pic.mode", MODES), on), only(checkRow("Picture colours", "pic.paint"), on),
    only(head("WHAT TO TRACE"), hard), only(wide(4, "pic.lines.style", X.STYLES), hard), only(wide(3, "pic.lines.detail", ["Draft", "Normal", "High"], quality), hard),
    only(wrap(only(sliderRow("Colours", "pic.lines.colours", 2, 16, 1, ""), () => hard() && !["Ink lines", "Cut-out"].includes(m().lines.style)), only(sliderRow("Line weight", "pic.lines.ink", -1, 1, 0.05, ""), () => hard() && m().lines.style === "Ink lines"),
      sliderRow("Corners", "pic.lines.corners", 10, 120, 5, ""), sliderRow("Smooth", "pic.lines.smooth", 0, 1, 0.05, ""), sliderRow("Ignore specks", "pic.lines.specks", 0, 1, 0.01, "")), hard),
    only(head("BACKGROUND"), hard), only(wide(3, "pic.lines.back", X.BACKS, { Auto: "Cut away" }), hard), hint("Thickness, edge style and single colours are in the Text tab.", hard),
    only(head("DEPTH FROM"), deep), only(wide(4, "pic.depth.from", R.FROM, { AI: "AI photo" }), deep), hint("AI photo works on this computer. The first time it downloads 50 MB.", () => deep() && !live.hasModel()),
    only(wrap(sliderRow("Height", "pic.depth.height", 0.01, 1, 0.01, ""), sliderRow("Thickness", "pic.depth.base", 0.01, 0.6, 0.01, ""), sliderRow("Smooth", "pic.depth.smooth", 0, 1, 0.05, ""),
      ...[["Roundness", "round"], ["Inner parts", "parts"], ["Follow shading", "shading"]].map(([l, key]) => only(sliderRow(l, "pic.depth." + key, 0, 1, 0.05, ""), () => deep() && from() === "Shape")),
      only(sliderRow("Fine detail", "pic.depth.fine", 0, 1, 0.05, ""), () => deep() && from() !== "Light"), only(sliderRow("Drop far part", "pic.depth.drop", 0, 0.9, 0.01, ""), () => deep() && from() === "AI")), deep),
    only(checkRow("Swap high and low", "pic.depth.invert"), deep),
    only(head("BACK"), deep), only(wide(2, "pic.depth.back", R.BACK), deep), only(head("BACKGROUND"), deep), only(wide(3, "pic.depth.cut", R.CUT, { Auto: "Cut away" }), deep), only(wide(3, "pic.depth.quality", ["Draft", "Normal", "High"], quality), deep),
    only(even(1, [btn("Make it a model", live.fixed)]), on)
  ]);
}

// hover help for the card, in help-app.js's format
export const PICTURE_HELP = {
  "tab:Picture to 3D": "Any 2D picture as a 3D object.", "card:Picture to 3D": "Any 2D picture as a 3D object.", "btn:Hard lines...": "Opens a picture and traces it into crisp solid shapes with bevelled edges. Best for logos, icons, stickers and line drawings.", "btn:Shaded depth...": "Opens a picture and sculpts a rounded surface from it. Best for cartoons, paintings and photos.",
  "btn:Picture, lines...": "Turns a picture into crisp solid shapes with bevelled edges.", "btn:Picture, depth...": "Turns a picture into a sculpted, rounded surface.",
  "pic.mode": "Hard lines gives flat, crisp shapes with bevelled edges. Shaded depth gives a sculpted, rounded surface. You can switch at any time.", "pic.paint": "Shows the picture's own colours. Off gives the whole object its material, such as gold or stone.",
  "pic.lines.style": "Colours makes one solid shape for each area. Ink lines keeps only the dark lines. Cut-out makes one shape from the outline. Auto picks one of them.", "pic.lines.detail": "How closely the picture is followed. High keeps small things and takes longer.", "pic.lines.colours": "How many different colours to keep.", "pic.lines.ink": "Makes traced lines fatter, or thinner below zero.",
  "pic.lines.corners": "Turns sharper than this angle, in degrees, stay sharp corners; softer ones become curves.", "pic.lines.smooth": "Evens out wobbly outlines.", "pic.lines.specks": "Areas smaller than this join the area around them.", "pic.lines.back": "Cut away removes a plain background around the picture. Everywhere also removes it inside the picture. Keep leaves it in.",
  "pic.depth.from": "Shape puffs up the outline and follows the drawn light. Light makes bright parts high. AI photo works out what is near and far in a photo. Auto picks one of them.", "pic.depth.height": "How far the front stands out.", "pic.depth.base": "How thick the edge is.", "pic.depth.round": "How much the whole shape puffs up.", "pic.depth.parts": "How much each area between drawn lines puffs up by itself.",
  "pic.depth.shading": "How much the drawn light and shadow shape the surface.", "pic.depth.drop": "Cuts away everything farther than this, such as the wall behind a person.", "pic.depth.fine": "Adds the small light and dark marks as texture you can feel.", "pic.depth.smooth": "Smooths the surface but keeps its steps.", "pic.depth.invert": "Turns hills into hollows, like a mould.",
  "pic.depth.back": "Flat closes the back like a medal. Both sides mirrors the front, for a full round object.", "pic.depth.cut": "Cut away removes a plain background around the picture. Everywhere also removes it inside the picture. Keep leaves it in.", "pic.depth.quality": "How fine the surface is. High is for close-ups."
};
