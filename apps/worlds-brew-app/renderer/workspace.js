// Pixel Scape desktop: the seven-step workspace. It arranges what app.js has already built, it adds no scene logic of its own.
//   top    Scene | Build | Surface | Light | Animate | Render | Play
//   left   ready-made things for the step (they run the same commands as Find) and, always, the objects in the scene
//   right  the step's cards for the selection; every card has one fixed step, so nothing jumps when the selection changes
//   below  the timeline, opened by the Animate step
// The browser / Discord build doesn't start this and keeps its own layout.
const { el } = window.require("../engine/kit/ui.js");

// a new Inspector card belongs in one of these lists (a test fails when a card has no step)
export const STEPS = [
  { id: "Scene", tip: "Fill the scene and put things in place", cards: ["Object", "Scale", "Plants", "Mesh"], say: "Scene: add things from the left, then place and size them on the right." },
  { id: "Build", tip: "Change the form of things: edit, sculpt, 3D text, pictures, mountains", cards: ["Model", "Sculpt", "Shape", "Text", "Picture to 3D"], say: "Build: change the form of the selected object." },
  { id: "Surface", tip: "Finish, picture layers and paint", cards: ["Material", "Surfaces", "Fur", "Paint"], say: "Surface: pick a finish, add layers, paint on top." },
  { id: "Light", tip: "Sky, sun, lamps, weather, water, fire and smoke", cards: ["Mood", "Light", "Sky", "Weather", "Water", "Particles"], say: "Light: pick a mood or a sky, then the sun, lamps, weather and water." },
  { id: "Animate", tip: "Camera moves, object moves, characters, creatures, physics and the timeline", cards: ["Motion", "Camera path", "Moves", "Footprints", "Creature", "Physics", "Music"], say: "Animate: pick a ready-made move, or set keys on the timeline." },
  { id: "Render", tip: "Camera, picture size, renderer, files and Photoshop", cards: ["Camera", "Picture", "Send it out"], say: "Render: set the lens and the size, then press Render PNG." },
  { id: "Play", tip: "Walk around in the scene, and make a game of it", cards: ["Role", "Game"], say: "Play: press Play in the Game card, or give things a role." }
];
const TOOL_STEP = { sculpt: "Build", edit: "Build", paint: "Surface", fur: "Surface" };
const SOURCES = [["Add", "Add"], ["3D library", "Free 3D"], ["My library", "Mine"], ["Scenes", "Scenes"]];
const stepOf = (title) => STEPS.find((s) => s.cards.includes(title));

/* h = { st, ui, lui, refs, btn, cards [nodes], commands(), say(text, err), changed(kind), leaveTool(), timeline(on), openTimeline() } */
export function createWorkspace(h) {
  const { st, lui, refs } = h, $ = (id) => document.getElementById(id), app = $("app"), lib = $("lib"), insp = $("insp");
  app.classList.add("ws"); let step = null, source = "Add", ownTimeline = false;
  const title = (n) => n.__card.title, items = h.cards.map((card) => ({ title: title(card), card, step: (stepOf(title(card)) || {}).id }));
  const seen = (n) => n.style.display !== "none";

  // ---- steps
  const stepBtns = STEPS.map((s) => { const b = h.btn(s.id, () => go(s.id), "", "btn wsstep"); lui.helpAt(b, { key: "step." + s.id, name: s.id, kind: "seg" }); return b; });
  const bar = el("div", { class: "wssteps", role: "tablist" }, stepBtns); $("top").appendChild(bar);

  // ---- File menu: the buttons that used to fill the top row
  const menu = el("div", { class: "wsmenu", hidden: "" }), fileB = h.btn("File", () => { menu.hidden = !menu.hidden; }, "Open, save, import and Photoshop");
  const row = app.querySelector("#top .menu"), keep = ["btn:Save", "btn:Undo", "btn:Redo"];
  const label = (n) => (n.getAttribute("data-help") || "btn:" + (n.textContent || "").trim());
  const mainRow = [...row.children].filter((n) => n !== refs.docName), stay = mainRow.filter((n) => keep.includes(label(n)));
  mainRow.filter((n) => !stay.includes(n)).forEach((n) => menu.appendChild(n));
  const holder = el("div", { class: "wsfile" }, [fileB, menu]); row.insertBefore(holder, stay[0] || null);
  row.appendChild(h.btn("Find", () => h.find(), "Find any control, tool or model by name (Cmd/Ctrl+K)"));
  menu.addEventListener("click", (e) => { if (e.target.closest(".btn, button")) menu.hidden = true; });
  document.addEventListener("pointerdown", (e) => { if (!menu.hidden && !holder.contains(e.target)) menu.hidden = true; }, true);

  // ---- left: ready-made things. A shelf button runs the command of the same group and name.
  const run = (group, name) => () => { const c = h.commands().find((x) => x.group === group && x.label === name); if (c) { c.run(); h.say(name); } else h.say("Select an object first.", true); };
  const shelf = (id, name, help, group, list) => {
    const c = lui.card(name, [el("div", { class: "wsgrid" }, list.map((x) => { const [text, cmd] = Array.isArray(x) ? x : [x, x], b = h.btn(text, run(group, cmd)); lui.helpAt(b, { key: help, name: text, kind: "grid" }); return b; }))], { help });
    c.__step = id; lib.appendChild(c); return c;
  };
  h.shelves.forEach((s) => shelf(s.step, s.name, s.help, s.group, s.list));
  const cards = [...lib.children].filter((n) => n.__card), objects = cards.find((c) => title(c) === "Objects"); objects.classList.add("wsobjects");
  const srcBtns = SOURCES.map(([k, l]) => { const b = h.btn(l, () => { source = k; draw(); }); lui.helpAt(b, { key: "shelf.source", name: l, kind: "seg" }); b.__src = k; return b; });
  const srcRow = el("div", { class: "wssrc" }, srcBtns); lib.insertBefore(srcRow, lib.firstChild);
  const scroll = el("div", { class: "wsshelf" }); [...lib.childNodes].filter((n) => n !== objects).forEach((n) => scroll.appendChild(n)); lib.appendChild(scroll); lib.appendChild(objects);
  function drawShelf() {
    srcRow.style.display = step === "Scene" ? "" : "none"; srcBtns.forEach((b) => b.classList.toggle("on", b.__src === source));
    cards.forEach((c) => { if (c === objects) return; const t = title(c); c.style.display = (c.__step ? c.__step === step : (step === "Scene" && t === source) || (step === "Surface" && t === "My library")) ? "" : "none"; });
  }

  // ---- right: one pane per step, cards fold one by one
  const none = el("div", { class: "hint wsnone" }), panes = STEPS.map((s) => {
    const p = el("div", { class: "wspane" }); s.cards.forEach((t) => { const it = items.find((x) => x.title === t); if (it) p.appendChild(it.card); }); insp.appendChild(p); return p;
  });
  const lost = items.filter((it) => !it.step); lost.forEach((it) => panes[0].appendChild(it.card));   // still reachable; the test reports it
  insp.insertBefore(none, insp.firstChild);
  // a row whose every button is on the left shelf now would be a second copy
  const onShelf = new Set(h.shelves.filter((s) => s.replaces).flatMap((s) => s.list.map((x) => "btn:" + (Array.isArray(x) ? x[0] : x))));
  insp.querySelectorAll(".row").forEach((r) => { const k = [...r.children]; if (k.length > 1 && k.every((n) => onShelf.has(label(n)))) { r.classList.add("wsdup"); const l = r.previousElementSibling; if (l && l.classList.contains("lbl3")) l.classList.add("wsdup"); } });

  // the first card that applies is open, unless the user already opened one here
  const open = (it) => items.forEach((x) => { if (x.step === it.step) x.card.__card.setOpen(x === it, false); });
  function settle() {
    const here = items.filter((it) => it.step === step && seen(it.card));
    const first = here[0], auto = here.find((it) => it.__auto);
    if (auto && auto !== first) { auto.__auto = false; auto.card.__card.setOpen(false, false); }   // opened for want of a better one: give way
    if (first && !first.__shut && !here.some((it) => it.card.__card.isOpen())) { first.card.__card.setOpen(true, false); first.__auto = true; }
    const what = h.selected(); none.textContent = what ? what : "Nothing selected. Click an object in the view.";
  }
  items.forEach((it) => { it.card.__card.setOpen(false, false); it.card.__card.head.addEventListener("click", () => { it.__shut = !it.card.__card.isOpen(); items.forEach((x) => { x.__auto = false; }); }); });

  // ---- step changes
  function draw() {
    stepBtns.forEach((b, i) => { b.classList.toggle("on", STEPS[i].id === step); b.setAttribute("aria-selected", String(STEPS[i].id === step)); });
    panes.forEach((p, i) => { p.style.display = STEPS[i].id === step ? "" : "none"; }); app.dataset.step = step; drawShelf(); settle();
  }
  function go(id, quiet) {
    if (id === step) return; const was = step; step = id; insp.scrollTop = 0; scroll.scrollTop = 0;
    const home = TOOL_STEP[st.view.gizmo]; if (was && home && home !== id) h.leaveTool();   // a brush never stays on behind another step
    if (id === "Animate") { if (!h.timelineOpen()) { h.timeline(true); ownTimeline = true; } } else if (ownTimeline) { h.timeline(false); ownTimeline = false; }
    draw(); if (h.onStep) h.onStep(id); if (!quiet) h.say(STEPS.find((s) => s.id === id).say);
  }
  let lastTool = st.view.gizmo;
  function sync() { const g = st.view.gizmo; if (g !== lastTool) { lastTool = g; if (TOOL_STEP[g] && TOOL_STEP[g] !== step) go(TOOL_STEP[g], true); } settle(); }

  // same shape as the kit's tabs, so app.js and the tests choose a card by its name
  let current = null;
  const api = { items, get current() { return current; }, choose(t) { const it = items.find((x) => x.title === t && seen(x.card)) || items.find((x) => x.step === step && seen(x.card)); if (!it) return; current = it.title; it.__shut = false; items.forEach((x) => { x.__auto = false; }); go(it.step || "Scene", true); open(it); insp.scrollTop = 0; } };

  // ---- Find: every control in every card
  function controls() {
    const out = [], had = new Set();
    items.forEach((it) => { it.card.querySelectorAll("[data-help]").forEach((n) => {
      const i = n.__help; if (!i || /^card:|^help\./.test(i.key) || !i.name || i.name.length < 2 || n.closest(".wsdup")) return;
      const id = it.title + "|" + i.name; if (had.has(id)) return; had.add(id);
      out.push({ group: it.step || "Scene", label: i.name + "  (" + it.title + ")", run: () => reveal(it, n) });
    }); });
    return out;
  }
  function reveal(it, n) {
    if (!seen(it.card)) { go(it.step, true); h.say("The " + it.title + " card shows when you select something it works on.", true); return; }
    api.choose(it.title);
    for (let p = n.parentNode; p && p !== it.card; p = p.parentNode) if (p.__card && p.__card.setOpen) p.__card.setOpen(true, false);
    if (!n.offsetParent) { h.say(n.__help.name + " shows when you select something it works on.", true); return; }
    n.scrollIntoView({ block: "center" }); n.classList.add("wsfound"); setTimeout(() => n.classList.remove("wsfound"), 1600);
  }

  // ---- the nudge pads open on request
  const pad = $("pad"); let pads = false; const padB = h.btn("Nudge pads", () => showPads(!pads)); lui.helpAt(padB, { key: "view.pads", name: "Nudge pads", kind: "switch" });
  function showPads(on) { pads = !!on; pad.style.display = pads ? "" : "none"; padB.classList.toggle("on", pads); h.changed("view"); }
  $("toolbar").appendChild(padB); pad.style.display = "none";

  go("Scene", true);
  return { go, sync, controls, tabs: api, showPads, items, get step() { return step; }, get lost() { return lost.map((x) => x.title); }, onKey(e) { const i = +e.key - 1; if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && STEPS[i]) { go(STEPS[i].id); return true; } return false; } };
}
