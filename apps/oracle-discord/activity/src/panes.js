// Resizable panes (Alchemist's Gambit playtest, Frank and Devin 2026-11-30). Works in every room, not only the games.
// 1. Drag the gaps: the line between the Oracle and the table sets the column split, the line between the top row and
//    the box sets the row split (in the phone's sideways layout it splits the Oracle from the table). Double-click a
//    line to put it back. Sizes are kept per device ("oracle-panes").
// 2. Full screen per pane: the ⤢ in the top corner of the Oracle and the table fills the window with that pane; the
//    box already has its own (full-btn). Esc or the same button puts it back.
// Kept in its own module (like perf.js and polish.js) so it never collides with chamber.css edits elsewhere.

const KEY = "oracle-panes";
export const MIN = 0.2, MAX = 0.8;
/** A split fraction kept between MIN and MAX; anything unreadable is null (the stylesheet's own split). */
export const clampFrac = (f) => (typeof f === "number" && Number.isFinite(f) ? Math.min(MAX, Math.max(MIN, f)) : null);
/** grid-template value for a split: two tracks that share the space f : 1 - f. */
export const tracks = (f) => `minmax(0,${(f * 100).toFixed(1)}fr) minmax(0,${((1 - f) * 100).toFixed(1)}fr)`;

const CSS = `
.stage.pz-c{grid-template-columns:var(--pz-c)!important}
.stage.pz-r{grid-template-rows:var(--pz-r)!important}
.pz-h{position:absolute;z-index:30;touch-action:none;background:transparent;border:0;padding:0;margin:0}
.pz-h::after{content:"";position:absolute;border-radius:3px;background:rgba(226,176,74,.0);transition:background .15s}
.pz-h:hover::after,.pz-h.on::after,.pz-h:focus-visible::after{background:rgba(226,176,74,.75)}
.pz-h.v{cursor:col-resize}.pz-h.v::after{left:calc(50% - 2px);width:4px;top:30%;bottom:30%}
.pz-h.h{cursor:row-resize}.pz-h.h::after{top:calc(50% - 2px);height:4px;left:30%;right:30%}
.pz-h:focus-visible{outline:2px solid var(--teal,#66E0C8);outline-offset:-2px}
@media (pointer:coarse){.pz-h::after{background:rgba(226,176,74,.35)}}
body.pz-drag,body.pz-drag *{user-select:none!important}
body.pz-drag iframe{pointer-events:none}
.pz-max{position:absolute;top:6px;right:6px;z-index:31;min-width:30px;min-height:30px;padding:0 6px;border-radius:8px;
  border:1px solid rgba(226,176,74,.55);background:rgba(10,6,26,.7);color:var(--gold2,#FADE8C);font:600 15px/1 system-ui,sans-serif;cursor:pointer;opacity:.7}
.pz-max:hover,.pz-max:focus-visible{opacity:1}
.oracle-pane .pz-max{right:auto;left:6px}
.pane.pz-full{position:fixed!important;inset:8px;z-index:40;grid-area:auto!important}
html.dc-phone .pane.pz-full{top:calc(var(--top-clear,50px) + 4px)}
body.pz-any .pz-h,body.box-full .pz-h{display:none}
`;

function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return { c: clampFrac(v.c), r: clampFrac(v.r) }; } catch { return { c: null, r: null }; } }
function save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window: sizes last this visit */ } }

function start() {
  const stage = document.getElementById("stage");
  if (!stage || stage.dataset.pz) return;
  stage.dataset.pz = "1";
  const st = document.createElement("style"); st.id = "pz-style"; st.textContent = CSS; document.head.append(st);
  const oracle = stage.querySelector(".oracle-pane"), tableP = document.getElementById("table-pane"), box = document.getElementById("box");
  const panes = [oracle, tableP, box].filter(Boolean);
  const size = load();

  const apply = () => {
    stage.classList.toggle("pz-c", size.c != null); stage.classList.toggle("pz-r", size.r != null);
    if (size.c != null) stage.style.setProperty("--pz-c", tracks(size.c)); else stage.style.removeProperty("--pz-c");
    if (size.r != null) stage.style.setProperty("--pz-r", tracks(size.r)); else stage.style.removeProperty("--pz-r");
    place();
  };

  // ---- the two handles, laid in the gaps between the panes ----
  const mk = (dir) => { const b = document.createElement("button"); b.type = "button"; b.className = "pz-h " + dir;
    b.setAttribute("aria-label", dir === "v" ? "Drag to resize the panes side to side. Double-click to reset." : "Drag to resize the panes up and down. Double-click to reset.");
    stage.append(b); return b; };
  const hv = mk("v"), hh = mk("h");

  /** Where a grid line runs, and how far: only alongside panes that sit on either side of it (never across a pane
   *  that spans it, such as the box under the two top panes). */
  function line(axis) {
    const s = stage.getBoundingClientRect(), R = panes.map((p) => p.getBoundingClientRect()).filter((r) => r.width && r.height);
    const lo = axis === "x" ? "left" : "top", hi = axis === "x" ? "right" : "bottom";
    const firsts = R.filter((r) => R.some((q) => q !== r && q[lo] >= r[hi] - 1));
    if (!firsts.length) return null;
    const edge = Math.min(...firsts.map((r) => r[hi])), next = Math.min(...R.filter((r) => r[lo] >= edge - 1).map((r) => r[lo]));
    const side = R.filter((r) => r[hi] <= edge + 1 || r[lo] >= next - 1);
    const a = axis === "x" ? "top" : "left", b = axis === "x" ? "bottom" : "right";
    return { at: (edge + next) / 2 - (axis === "x" ? s.left : s.top), from: Math.min(...side.map((r) => r[a])) - (axis === "x" ? s.top : s.left),
      to: Math.max(...side.map((r) => r[b])) - (axis === "x" ? s.top : s.left), gap: Math.max(8, next - edge) };
  }
  function place() {
    for (const [h, axis] of [[hv, "x"], [hh, "y"]]) {
      const L = line(axis); h.hidden = !L; if (!L) continue;
      const w = L.gap + 6;
      Object.assign(h.style, axis === "x" ? { left: L.at - w / 2 + "px", width: w + "px", top: L.from + "px", height: L.to - L.from + "px" }
        : { top: L.at - w / 2 + "px", height: w + "px", left: L.from + "px", width: L.to - L.from + "px" });
    }
  }

  // ---- dragging ----
  function drag(h, axis) {
    const k = axis === "x" ? "c" : "r";
    h.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add("on"); document.body.classList.add("pz-drag");
      const pad = parseFloat(getComputedStyle(stage)[axis === "x" ? "paddingLeft" : "paddingTop"]) || 0;
      const move = (ev) => {
        const s = stage.getBoundingClientRect(), len = (axis === "x" ? s.width : s.height) - 2 * pad;
        const pos = (axis === "x" ? ev.clientX - s.left : ev.clientY - s.top) - pad;
        size[k] = clampFrac(pos / len); apply();
      };
      const up = () => { h.classList.remove("on"); document.body.classList.remove("pz-drag"); h.removeEventListener("pointermove", move); save(size); window.dispatchEvent(new Event("resize")); };
      h.addEventListener("pointermove", move); h.addEventListener("pointerup", up, { once: true }); h.addEventListener("pointercancel", up, { once: true });
    });
    h.addEventListener("dblclick", () => { size[k] = null; save(size); apply(); window.dispatchEvent(new Event("resize")); });
    h.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return;
      e.preventDefault(); size[k] = clampFrac((size[k] == null ? 0.5 : size[k]) + d * 0.04); save(size); apply();
    });
  }
  drag(hv, "x"); drag(hh, "y");

  // ---- full screen per pane ----
  let full = null;
  const setFull = (p) => {
    if (full) { full.classList.remove("pz-full"); const b = full.querySelector(":scope>.pz-max"); if (b) { b.textContent = "⤢"; b.setAttribute("aria-pressed", "false"); } }
    full = p && p !== full ? p : null;
    if (full) { full.classList.add("pz-full"); const b = full.querySelector(":scope>.pz-max"); if (b) { b.textContent = "✕"; b.setAttribute("aria-pressed", "true"); } }
    document.body.classList.toggle("pz-any", !!full); place(); window.dispatchEvent(new Event("resize"));
  };
  for (const p of [oracle, tableP].filter(Boolean)) {
    const b = document.createElement("button"); b.type = "button"; b.className = "pz-max"; b.textContent = "⤢";
    b.setAttribute("aria-pressed", "false"); b.title = "Full screen"; b.setAttribute("aria-label", "Show this pane full screen");
    b.onclick = (e) => { e.stopPropagation(); setFull(p); };
    p.append(b);
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && full) setFull(null); });

  apply();
  if (typeof ResizeObserver === "function") new ResizeObserver(place).observe(stage); else window.addEventListener("resize", place);
  // The box's own full-screen and the phone layouts move the lines; re-lay the handles when classes change.
  new MutationObserver(() => requestAnimationFrame(place)).observe(document.body, { attributes: true, attributeFilter: ["class", "data-room"] });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
}
