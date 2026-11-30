// The Chamber's branded sound effects (Frank 2026-11-30), app-wide. The cues are files (sfx-cues.js), pre-generated
// once with ElevenLabs and served beside the page, so playing them costs nothing.
//
// - One Sound FX switch and volume for everything that isn't the Oracle's voice or the music: these cues, and every
//   room's own Web Audio sounds (each room's sfx.js connects to fxOut(ctx) and checks fxMuted()).
// - Full dive (desktop): every cue, stereo, a little variety, and each House's own sting as its door opens.
// - Lite (phones, perf.js <html class="lite">): only the cues that carry meaning (clicks, buys, rewards, game moves,
//   wins and losses), mono files at half the size, and nothing fetched until it is first needed.
// - Interface sounds need no wiring: one click listener picks the cue from what was pressed. A button can choose
//   its own with data-sfx="<cue>", or stay silent with data-sfx="none".
// - Anything missing (an old browser, the single-file preview on file://) falls back to the old synth sounds.
import { CUES, filesOf, allFiles, urlOf } from "./sfx-cues.js";

const KEY = "oracle-sfx";
/** The member's Sound FX setting: on/off and a volume 0-1. Kept on that device. */
export function loadFx(raw) {
  let s = null; try { s = JSON.parse(raw === undefined ? localStorage.getItem(KEY) : raw); } catch { /* none yet */ }
  const vol = s && typeof s.vol === "number" ? Math.max(0, Math.min(1, s.vol)) : 0.7;
  return { on: !(s && s.on === false), vol };
}
let fx = loadFx();
const isLite = () => { try { return document.documentElement.classList.contains("lite"); } catch { return false; } };
/** The gain every sound effect is multiplied by (0 when switched off). */
export const fxLevel = () => (fx.on ? fx.vol : 0);
/** True when sound effects are off (rooms check this before making a sound). */
export const fxMuted = () => fxLevel() <= 0.001;
export const fxSettings = () => ({ ...fx });
const outs = new Set();
/** Save a new setting and apply it to every sound already playing. */
export function setFx(next) {
  fx = { ...fx, ...next }; fx.vol = Math.max(0, Math.min(1, Number(fx.vol) || 0));
  try { localStorage.setItem(KEY, JSON.stringify(fx)); } catch { /* storage blocked */ }
  for (const g of outs) try { g.gain.setTargetAtTime(fxLevel(), g.context.currentTime, 0.02); } catch { /* closed */ }
}
const perCtx = new WeakMap();
/** A room's audio output: connect to this instead of ctx.destination and the Sound FX volume applies to it. */
export function fxOut(ctx) {
  let g = perCtx.get(ctx); if (g) return g;
  g = ctx.createGain(); g.gain.value = fxLevel(); g.connect(ctx.destination); perCtx.set(ctx, g); outs.add(g); return g;
}

// ---- playing cues ----
let ac = null, bus = null, woke = false; // woke: a click or key has happened, so the browser lets us make sound
const buffers = new Map(), loading = new Map(), failed = new Set();
function audio() {
  try {
    if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ac = new AC(); bus = fxOut(ac); }
    if (ac.state === "suspended") ac.resume(); return ac;
  } catch { return null; }
}
function load(file) {
  if (buffers.has(file)) return Promise.resolve(buffers.get(file));
  if (failed.has(file)) return Promise.resolve(null);
  if (loading.has(file)) return loading.get(file);
  const p = fetch(urlOf(file, isLite())).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
    .then((b) => new Promise((ok, no) => ac.decodeAudioData(b, ok, no)))
    .then((buf) => { buffers.set(file, buf); return buf; })
    .catch(() => { failed.add(file); return null; })
    .finally(() => loading.delete(file));
  loading.set(file, p); return p;
}
let last = new Map();
/** Will this cue play here? (Known, sound on, allowed in this mode, and its file isn't known to be missing.) */
export function canPlay(id) {
  const c = CUES[id]; if (!c || fxMuted()) return false;
  if (isLite() && !c.lite) return false;
  return !filesOf(id).every((f) => failed.has(f));
}
/** Play a branded cue. Returns true when it will sound (so callers can skip their synth fallback).
 *  opts: vol (0-1, on top of the Sound FX volume), delay (s), gap (ms: skip if the same cue played this recently). */
export function playCue(id, { vol = 1, delay = 0, gap = 60 } = {}) {
  if (!canPlay(id) || !audio()) return false;
  if (!woke && ac.state !== "running") return false; // before any gesture: stay silent rather than play late
  const now = performance.now(); if (now - (last.get(id) || 0) < gap) return true; last.set(id, now);
  const files = filesOf(id).filter((f) => !failed.has(f)), file = files[Math.floor(Math.random() * files.length)];
  const start = (buf) => { if (!buf) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; g.gain.value = vol;
    if (!isLite() && files.length > 1) s.playbackRate.value = 0.97 + Math.random() * 0.06; // a touch of variety on repeats
    s.connect(g); g.connect(bus); s.start(ac.currentTime + delay); };
  if (buffers.has(file)) { start(buffers.get(file)); return true; }
  const asked = performance.now(); // not loaded yet: play it if it arrives in time, else let this one go
  load(file).then((buf) => { if (buf && performance.now() - asked < 350 + delay * 1000) start(buf); });
  return true;
}
/** Fetch the cues ahead of time, a few at a time (full dive: all of them; lite: none, they load on first use). */
export function preload() {
  if (isLite() || !audio()) return;
  const q = allFiles(false); const next = () => { const f = q.shift(); if (f) load(f).then(next); };
  next(); next(); next();
}

// ---- interface sounds, picked from what was pressed ----
/** Which cue a pressed element should make, or null for none. Pure enough to test with plain objects. */
export function cueFor(el) {
  if (!el) return null;
  const d = (el.dataset && el.dataset.sfx) || null; if (d) return d === "none" ? null : d;
  const id = el.id || "", cls = typeof el.className === "string" ? el.className : "", attr = (n) => (el.getAttribute ? el.getAttribute(n) : null);
  if (el.disabled || attr("aria-disabled") === "true") return "ui-deny";
  if (id === "enter") return "enter";
  if (/\bbk-tab\b/.test(cls) || (el.closest && el.closest(".book, #book"))) return null; // the Grimoire turns its own pages
  if (id === "store-btn") return "shop-open";
  if (el.dataset && (el.dataset.try || el.dataset.tryset)) return "shop-try";
  if (id === "menu-btn" || id === "full-btn") return attr("aria-expanded") === "true" || attr("aria-pressed") === "true" ? "ui-close" : "ui-open";
  if (el.closest && el.closest("#table")) return null; // game boards make their own sounds
  if (attr("role") === "tab" || (el.dataset && (el.dataset.tab || el.dataset.bsec)) || (el.closest && el.closest(".seg, .tabs, [role=tablist]"))) return "ui-tab";
  const label = `${attr("aria-label") || ""} ${el.textContent || ""}`.trim();
  if (/^(✕|×|✖)$/.test(label) || /\b(close|back|leave|cancel)\b/i.test(label) || /-(x|close)$/.test(id)) return "ui-close";
  return "ui-click";
}
const PRESSABLE = "button, [role=button], [role=tab], a.c, summary, [data-sfx]";
function onPress(e) {
  const el = e.target && e.target.closest ? e.target.closest(PRESSABLE) : null; if (!el) return;
  const cue = cueFor(el); if (!cue) return;
  if (cue === "enter") { playCue("enter"); const h = document.body.dataset.house; if (h) playCue("house-" + h, { delay: 1.3, vol: 0.8 }); return; }
  playCue(cue, { gap: 80 });
}
/** The loading door: a candle as each step lights, a bell when the Enter button wakes. */
function watchGate() {
  const b = document.getElementById("enter"), l = b && b.querySelector(".gate-load"); if (!b) return;
  let steps = 0, rang = false;
  const mo = new MutationObserver(() => {
    if (!b.disabled && !rang) { rang = true; playCue("gate-ready", { vol: 0.8 }); }
    if (b.disabled && l && steps < 6) { steps++; playCue("gate-candle", { vol: 0.6, gap: 400 }); }
    if (!document.getElementById("gate") || document.getElementById("gate").classList.contains("open")) mo.disconnect();
  });
  mo.observe(b, { attributes: true, attributeFilter: ["disabled"], childList: true, subtree: true, characterData: true });
}

// ---- the Sound FX control, beside the music in the menu ----
const CSS = `
.sfx-ctl{gap:2px;padding-right:6px}
.sfx-ctl input{width:64px;accent-color:var(--house-accent,#22E5FF);margin:0 2px;vertical-align:middle}
.sfx-ctl input:disabled{opacity:.35}
html.lite .sfx-ctl input{width:52px}
`;
function drawControl() {
  const host = document.getElementById("head-btns"); if (!host || document.getElementById("sfx-ctl")) return;
  if (!document.getElementById("sfx-style")) { const st = document.createElement("style"); st.id = "sfx-style"; st.textContent = CSS; document.head.append(st); }
  const box = document.createElement("span"); box.id = "sfx-ctl"; box.className = "seg sfx-ctl"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Sound effects");
  const paint = () => { const s = fxSettings();
    box.innerHTML = `<button type="button" data-sfx="none" class="${s.on ? "on" : ""}" aria-pressed="${s.on}" title="Sound effects ${s.on ? "on" : "off"}" aria-label="Sound effects ${s.on ? "on" : "off"}">${s.on ? "✨" : "🔕"}</button>`
      + `<input type="range" min="0" max="100" step="5" value="${Math.round(s.vol * 100)}" ${s.on ? "" : "disabled"} title="Sound effects volume" aria-label="Sound effects volume">`;
    box.querySelector("button").onclick = () => { setFx({ on: !fxSettings().on }); paint(); playCue("ui-click"); };
    const r = box.querySelector("input");
    r.oninput = () => setFx({ vol: Number(r.value) / 100 });
    r.onchange = () => playCue("reward-small", { gap: 0 }); };
  paint();
  // Keep it beside the music, which main.js moves between the menu bar and the hall's "Your things" door.
  const place = () => { const m = document.getElementById("music-bar"); if (m && m.parentNode) { if (m.nextSibling !== box) m.after(box); } else if (!box.parentNode) host.append(box); };
  place();
  const mo = new MutationObserver(place); mo.observe(host, { childList: true });
  const ui = document.getElementById("ui"); if (ui) mo.observe(ui, { childList: true, subtree: true });
}

/** Start the branded sound: call once from main.js. */
export function startSfx() {
  if (typeof document === "undefined") return;
  document.addEventListener("click", onPress, true);
  const unlock = () => { woke = true; if (audio()) { preload(); removeEventListener("pointerdown", unlock, true); removeEventListener("keydown", unlock, true); } };
  addEventListener("pointerdown", unlock, true); addEventListener("keydown", unlock, true);
  watchGate(); drawControl();
}
