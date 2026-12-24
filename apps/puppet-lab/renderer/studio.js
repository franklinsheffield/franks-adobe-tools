// The puppet maker: pick a shape, a coat, a face, clothes and colours and watch the puppet change while it talks to you.
import { SHAPES, COATS, NOSES, HAIR, LIDS, EXTRAS, DIALS, COLOURS, READY, KINDS, STYLES, FIRST, LOOKS, PUPILS, TEETH, EARS, GLANCES, SMILES, checkDesign, palette, wear, surprise } from "/src/soft/design.js";
import { cleanName } from "/src/puppetfile.js";
import { Animator } from "/src/animator.js";
import { RIG } from "/src/soft/pose.js";
import { NEUTRAL } from "/src/face/mapping.mjs";
import { clearBackground } from "/renderer/maker.js";

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const cap = (s) => s[0].toUpperCase() + s.slice(1), names = (keys) => Object.fromEntries(keys.map((k) => [k, cap(k)])), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** [title, sections it is for ("" = all), ...parts]; a part is ["pick", key, choices], ["dial", key], ["colour", key], ["extras"] or ["shirt"].
 * A part can end with { in: "creature" } when only some sections have it. */
const CR = { in: "creature" }, CU = { in: "cute" }, NC = { in: "puppet creature" }, LISTS = { coat: "coats", noseKind: "noses", hair: "hair" }; // LISTS: these choices differ per section, see KINDS
const CARDS = [
  ["Drawn in", "", ["pick", "style", STYLES]],
  ["Head", "", ["pick", "shape", names(Object.keys(SHAPES))], ["dial", "size"], ["dial", "chub", CU], ["dial", "snout", CR], ["dial", "mouth", NC], ["dial", "smile", NC], ["dial", "jaw", NC]],
  ["Skin and coat", "", ["pick", "coat", COATS], ["dial", "length", { not: ["skin", "toy", "cartoon"] }], ["dial", "shine", NC], ["dial", "rough", CR], ["dial", "wet", CR], ["dial", "blotch", CR], ["colour", "fur"], ["colour", "tip"]],
  ["Ears", "cute", ["pick", "ears", EARS], ["colour", "hair"]],
  ["Eyes", "", ["pick", "eyes", LOOKS, CR], ["pick", "pupilKind", PUPILS, CR], ["pick", "glance", GLANCES, CU], ["pick", "lids", names(Object.keys(LIDS))], ["dial", "eye"], ["dial", "apart"], ["dial", "high"], ["dial", "pupil", NC], ["dial", "cross", NC], ["colour", "iris", { in: "creature cute" }], ["colour", "lid", NC]],
  ["Mouth", "cute", ["pick", "mouthKind", SMILES], ["dial", "mouthSize"], ["dial", "mouth"], ["dial", "smile"], ["dial", "blush"], ["colour", "blush"]],
  ["Teeth", "creature", ["pick", "teeth", TEETH]],
  ["Nose", "", ["pick", "noseKind", NOSES], ["dial", "nose", NC], ["dial", "noseHigh", NC], ["colour", "nose", { in: "puppet cute" }]],
  ["Hair", "puppet creature", ["pick", "hair", HAIR], ["dial", "hairSize"], ["colour", "hair"]],
  ["Clothes and extras", "", ["shirt", { in: "puppet" }], ["colour", "shirt", { in: "puppet" }], ["extras"], ["colour", "accent"]],
  ["Hands and mouth", "", ["colour", "hands"], ["colour", "mouth"], ["colour", "tongue"]],
];

/** o: { lab, livePose(), saved(id) } */
export function createStudio(o) {
  const $ = (id) => document.getElementById(id), box = $("studio"), S = { d: null, id: undefined, past: [], next: [], memo: {}, ready: false }; let view = null, anim = null, back = null, busy = false, job = null, full = 0, last = 0, held = null;
  const msg = (t, bad = false) => { $("stMsg").textContent = t; $("stMsg").classList.toggle("bad", bad); };

  // drawing: a light coat at once while you change things, every strand half a second after you stop
  const show = async (quick) => {
    if (job) { job = { quick, again: true }; return; } job = { quick };
    try { const { SoftView } = await import("/src/soft/view.js"); view ??= new SoftView($("stView")); while (job) { const q = job; q.again = false; await view.load(S.d, { quick: q.quick }); if (job === q) break; } S.ready = true; S.full = !quick; $("stSave").disabled = busy; } catch (e) { msg("The puppet could not be drawn: " + e.message, true); } finally { job = null; }
  };
  const redraw = () => { clearTimeout(full); show(true); full = setTimeout(() => show(false), 500); };
  const demo = (t) => { const talk = Math.sin(t * 0.9) > -0.35, b = t % 3.4 < 0.16 ? 1 : 0; return { ...NEUTRAL, yaw: 22 * Math.sin(t * 0.7), pitch: 5 * Math.sin(t * 0.55), roll: 7 * Math.sin(t * 0.43), gazeX: 0.5 * Math.sin(t * 0.7 + 0.6), blinkL: b, blinkR: b, brow: 0.5 * Math.sin(t * 0.7), jaw: talk ? Math.max(0, 0.45 + 0.5 * Math.sin(t * 13) * Math.sin(t * 3.7)) : 0 }; };
  const loop = (now) => { if (box.hidden) return; if (view?.puppet) { const c = $("stView"), r = c.parentElement.getBoundingClientRect(); c.width = Math.max(2, Math.round(r.width * devicePixelRatio)); c.height = Math.max(2, Math.round(r.height * devicePixelRatio)); const p = o.livePose() || demo(now / 1000); if (held) Object.assign(p, held); view.draw(anim.step((now - last) / 1000, p)); } last = now; requestAnimationFrame(loop); };

  // every change goes through here, so Undo knows about all of them; a dragged slider counts once
  let burst = "", burstAt = 0;
  const set = (change, key = "") => {
    const was = S.d, now = checkDesign({ ...was, ...change, colours: { ...was.colours, ...(change.colours || {}) } }); if (same(was, now)) return;
    if (!key || key !== burst || performance.now() - burstAt > 900) { S.past.push(was); if (S.past.length > 80) S.past.shift(); } burst = key; burstAt = performance.now(); S.next = []; S.d = now; fill(); redraw();
  };
  const step = (from, to) => { if (!from.length) return; to.push(S.d); S.d = from.pop(); burst = ""; $("stName").value = S.d.name; fill(); redraw(); };

  // the controls
  const paint = []; // each one puts the design's value back on its control
  const pick = (key, choices) => { const g = el("div", { className: "st-pick", role: "group" }); g.setAttribute("aria-label", key); for (const [v, t] of Object.entries(choices)) { const b = el("button", { textContent: t }); b.dataset[key] = v; b.onclick = () => set({ [key]: v }); g.append(b); paint.push(() => { const on = S.d[key] === v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); if (LISTS[key]) b.hidden = !KINDS[S.d.kind][LISTS[key]].includes(v); }); } return g; };
  const dial = (key) => { const [t, a, b, s] = DIALS[key], r = el("input", { type: "range", min: a, max: b, step: s }), n = el("output"), pct = () => Math.round(((S.d[key] - a) / (b - a)) * 100); r.dataset.dial = key; r.oninput = () => set({ [key]: +r.value }, key); r.addEventListener("wheel", () => r.blur(), { passive: true }); paint.push(() => { r.value = S.d[key]; n.textContent = pct() + "%"; r.style.setProperty("--p", pct() + "%"); }); return el("label", { className: "field" }, el("span", { textContent: t }), r, n); };
  const colour = (key) => { const c = el("input", { type: "color" }), n = el("input", { type: "text", maxLength: 7, spellcheck: false }); c.dataset.colour = key; n.setAttribute("aria-label", COLOURS[key] + " colour code"); const to = (v) => set({ colours: { [key]: v } }, "c-" + key); c.oninput = () => to(c.value); n.onchange = () => { const v = (n.value[0] === "#" ? n.value : "#" + n.value).trim(); if (/^#[0-9a-f]{6}$/i.test(v)) to(v); else n.value = S.d.colours[key]; }; paint.push(() => { c.value = n.value = S.d.colours[key]; }); return el("label", { className: "field st-colour" }, el("span", { textContent: COLOURS[key] }), c, n); };
  const toggle = (t, on, flip) => { const b = el("button", { textContent: t }); b.onclick = flip; paint.push(() => { b.classList.toggle("on", on()); b.setAttribute("aria-pressed", on()); }); return b; };
  const extras = () => el("div", { className: "st-pick" }, ...Object.entries(EXTRAS).map(([k, t]) => { const b = toggle(t, () => S.d.extras.includes(k), () => set({ extras: S.d.extras.includes(k) ? S.d.extras.filter((x) => x !== k) : [...S.d.extras, k] })); b.dataset.extra = k; paint.push(() => { b.hidden = !KINDS[S.d.kind].extras.includes(k); }); return b; }));
  const shirt = () => { const add = el("button", { textContent: "Print a picture", id: "stPrint" }), wearing = toggle("Shirt", () => S.d.shirt, () => set({ shirt: !S.d.shirt })); wearing.id = "stShirt"; add.onclick = () => { if (S.d.picture) set({ picture: "" }); else { asked = "print"; $("stFile").click(); } }; paint.push(() => { add.textContent = S.d.picture ? "Remove picture" : "Print a picture"; }); return el("div", { className: "row" }, wearing, add); };
  const make = { pick, dial, colour, extras, shirt }; const only = (node, list, not) => { if (list || not) paint.push(() => { node.hidden = list ? !list.split(" ").includes(S.d.kind) : not.includes(S.d.coat); }); return node; };
  $("stCards").append(...CARDS.map(([t, list, ...parts]) => only(el("div", { className: "card" }, el("h2", { textContent: t }), ...parts.map(([kind, ...a]) => only(make[kind](...a), a.at(-1)?.in, a.at(-1)?.not))), list)));
  // the three sections; each one remembers what you were making in it
  $("stKinds").append(...Object.entries(KINDS).map(([k, x]) => { const b = toggle(x.name, () => S.d.kind === k, () => { if (S.d.kind === k) return; S.memo[S.d.kind] = S.d; const d = S.memo[k] || { ...READY[FIRST[k]], style: S.d.style }; $("stName").value = d.name; set(d); msg(""); }); b.dataset.kind = k; return b; }));
  const fill = () => { for (const f of paint) f(); $("stUndo").disabled = !S.past.length; $("stRedo").disabled = !S.next.length; };

  // a picture or a logo: its colours dress the puppet, its outline picks the head, and it can go on the shirt
  let asked = "look";
  async function takePicture(file, how = "look") {
    try {
      if (!/^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/.test(file.type)) throw new Error("Use a PNG, JPG, WebP or SVG picture."); if (file.size > 60e6) throw new Error("That picture is over 60 MB. Use a smaller one.");
      const url = URL.createObjectURL(file), img = new Image(); img.src = url; try { await img.decode(); } catch { throw new Error("That picture can't be read."); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
      const iw = img.naturalWidth || 512, ih = img.naturalHeight || 512, k = Math.min(1, 512 / Math.max(iw, ih)), c = el("canvas", { width: Math.max(8, Math.round(iw * k)), height: Math.max(8, Math.round(ih * k)) }), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height).data, colours = palette(px, c.width, c.height); if (!colours.length) throw new Error("That picture is empty."); clearBackground(c);
      const [x, y, w, h] = bounds(c), cut = el("canvas", { width: w, height: h }); cut.getContext("2d").drawImage(c, -x, -y); const change = {};
      if (how === "look") { const d = wear(S.d, colours), wide = w / h; change.colours = d.colours; change.shape = wide > 1.35 ? "wide" : wide < 0.7 ? "tall" : S.d.shape; }
      const wears = S.d.kind === "puppet"; if (wears) { change.picture = cut.toDataURL("image/png"); change.shirt = true; } set(change); msg(!wears ? "Dressed in the colours of your picture." : how === "look" ? "Dressed in the colours of your picture. It is on the shirt too." : "Your picture is on the shirt.");
    } catch (e) { msg(e.message, true); }
  }
  const bounds = (c) => { const { width: w, height: h } = c, d = c.getContext("2d").getImageData(0, 0, w, h).data; let a = w, b = h, x2 = 0, y2 = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { a = Math.min(a, x); b = Math.min(b, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); } return x2 >= a ? [a, b, x2 - a + 1, y2 - b + 1] : [0, 0, w, h]; };
  $("stFile").onchange = () => { const f = $("stFile").files[0]; $("stFile").value = ""; if (f) takePicture(f, asked); };
  $("stPicture").onclick = () => { asked = "look"; $("stFile").click(); };
  let seed = (Date.now() % 100000) + 1; $("stSurprise").onclick = () => { const d = surprise(seed++, S.d.kind); $("stName").value = d.name; set({ ...d, style: S.d.style, picture: "" }); msg(""); };
  $("stUndo").onclick = () => step(S.past, S.next); $("stRedo").onclick = () => step(S.next, S.past);
  $("stView").addEventListener("pointerdown", (e) => { const c = $("stView"), X = e.clientX; c.setPointerCapture(e.pointerId); held = { yaw: 0, pitch: 0, roll: 0 }; c.onpointermove = (v) => { held.yaw = Math.max(-60, Math.min(60, (v.clientX - X) / 3)); }; c.onpointerup = c.onpointercancel = () => { held = null; c.onpointermove = null; }; });

  /** design: what to start from; id: the user's own puppet to save over. */
  function open(design = READY["soft-moxie"], id) {
    if (!box.hidden) return; back = document.activeElement; box.hidden = false; document.body.classList.add("making"); anim = new Animator(RIG); Object.assign(S, { d: checkDesign(design), id, past: [], next: [], memo: {}, ready: false }); if (!id) S.d.name = "My puppet"; $("stName").value = S.d.name; $("stSave").disabled = true; msg(""); fill(); show(false); last = performance.now(); requestAnimationFrame(loop); $("stSurprise").focus();
  }
  function close() { box.hidden = true; document.body.classList.remove("making"); clearTimeout(full); held = null; back?.focus?.(); }
  /** The picture on the shelf: straight at you, mouth a little open. */
  const thumb = async () => { const { Stage } = await import("/src/soft/stage.js"), { makeSoft } = await import("/src/soft/view.js"), { toPose } = await import("/src/soft/pose.js"), c = el("canvas"), st = new Stage(c, { preserve: true, shadow: 1024 }), p = await makeSoft(S.d, Math.min(0.5, view.density)); st.flat(p.flat); st.size(440, 420, 1); st.look([0, -0.35, 0], 9.6); st.scene.add(p.group); const a = new Animator(RIG); a.nextBlink = 9; let F; for (let i = 0; i < 30; i++) F = a.step(0.03, { ...NEUTRAL, yaw: 10, jaw: 0.35 }); p.pose(toPose(F)); st.draw(); const t = el("canvas", { width: 220, height: 210 }), g = t.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, 220, 210); const b = await new Promise((r) => t.toBlob(r, "image/png")); p.dispose(); st.renderer.dispose(); st.renderer.forceContextLoss(); return new Uint8Array(await b.arrayBuffer()); };
  async function save() {
    if (busy || !S.ready) return; busy = true; $("stSave").disabled = true; msg("Saving...");
    try { S.d.name = cleanName($("stName").value) || "My puppet"; const r = await o.lab?.savePuppet({ id: S.id, rig: S.d, files: { "thumb.png": await thumb() } }); if (!r || r.error) throw new Error(r?.error || "Puppets can only be saved in the app."); close(); await o.saved(r.ok); } catch (e) { msg(e.message, true); } finally { busy = false; $("stSave").disabled = false; }
  }
  $("stSave").onclick = save; $("stCancel").onclick = close;
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && e.target.type !== "text") { e.preventDefault(); if (e.shiftKey) step(S.next, S.past); else step(S.past, S.next); } });
  return { open, close, set, takePicture, thumb, state: S, isOpen: () => !box.hidden, view: () => view };
}
