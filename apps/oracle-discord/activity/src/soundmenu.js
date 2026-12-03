// One Sound & Speech menu (Alchemist's Gambit playtest P3, Frank 2026-11-30): "slow speech exists but is hard to find".
// A 🔊 button in the box header, on every screen, opens one panel with every sound control the Chamber has: the Oracle's
// speech (slow / normal / fast / off), music, sound effects and speak-to-type. The controls themselves are the existing
// ones (main.js, music, chamber-sfx.js), moved into the panel while it is open and put back when it closes.
// Any game page framed from this origin can open it: parent.postMessage({ oracleSound: 1 }, origin).

const ROWS = [
  { ids: ["speech-ctl"], title: "🗣️ The Oracle's speech", hint: "🐢 slow, 🗣️ normal, 🐇 fast, or 🔇 off: her words appear at once, with no voice." },
  { ids: ["music-bar", "sfx-ctl"], title: "🎵 Music and ✨ sound effects", hint: "Sound effects cover clicks, moves, spells and wins in every game, the Gambit included." },
  { ids: ["mic-btn"], title: "🎤 Speak to type", hint: "Talk instead of typing your questions." },
];
const CSS = `
.snd-btn{min-width:34px}
.snd-back{position:fixed;inset:0;z-index:60;background:rgba(5,3,14,.55);display:grid;place-items:center;padding:16px}
.snd-back[hidden]{display:none}
.snd-panel{width:min(440px,100%);max-height:calc(100% - 32px);overflow:auto;border-radius:14px;padding:14px 16px 16px;
  background:linear-gradient(160deg,#1a1030,#0d0820);border:1px solid rgba(226,176,74,.55);box-shadow:0 18px 50px rgba(0,0,0,.6);color:var(--ink,#F4F1FF)}
.snd-panel h2{margin:0 0 10px;font-size:17px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.snd-row{padding:10px 0;border-top:1px solid rgba(244,241,255,.12)}
.snd-row h3{margin:0 0 6px;font-size:14px}
.snd-row p{margin:6px 0 0;font-size:12.5px;opacity:.75}
.snd-slot{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.snd-slot>[hidden]{display:none}
`;

/** Open the menu with `home()` putting the controls back where they belong when it closes. Returns { open, close }. */
export function startSoundMenu({ home = () => {} } = {}) {
  if (typeof document === "undefined") return null;
  const head = document.querySelector(".box-head"), menuBtn = document.getElementById("menu-btn");
  if (!head || document.getElementById("snd-btn")) return null;
  const st = document.createElement("style"); st.id = "snd-style"; st.textContent = CSS; document.head.append(st);
  const btn = document.createElement("button"); btn.id = "snd-btn"; btn.type = "button"; btn.className = "c small snd-btn";
  btn.textContent = "🔊"; btn.title = "Sound & Speech"; btn.setAttribute("aria-label", "Sound and speech settings"); btn.setAttribute("aria-haspopup", "dialog");
  if (menuBtn) menuBtn.before(btn); else head.append(btn);
  const back = document.createElement("div"); back.className = "snd-back"; back.hidden = true;
  back.innerHTML = `<div class="snd-panel" role="dialog" aria-modal="true" aria-labelledby="snd-h"><h2 id="snd-h"><span>🔊 Sound &amp; Speech</span><button type="button" class="c small" id="snd-close" aria-label="Close sound settings">✕</button></h2>`
    + ROWS.map((r, i) => `<section class="snd-row" data-row="${i}"><h3>${r.title}</h3><div class="snd-slot"></div><p>${r.hint}</p></section>`).join("") + `</div>`;
  document.body.append(back);
  let last = null;
  function open() {
    if (!back.hidden) return;
    document.body.classList.add("snd-open"); last = document.activeElement;
    ROWS.forEach((r, i) => { const slot = back.querySelector(`[data-row="${i}"] .snd-slot`); let any = false;
      for (const id of r.ids) { const el = document.getElementById(id); if (el) { slot.append(el); if (!el.hidden) any = true; } }
      back.querySelector(`[data-row="${i}"]`).hidden = !any; });
    back.hidden = false; btn.setAttribute("aria-expanded", "true"); back.querySelector("#snd-close").focus();
  }
  function close() {
    if (back.hidden) return;
    back.hidden = true; btn.setAttribute("aria-expanded", "false"); document.body.classList.remove("snd-open");
    const bar = document.getElementById("head-btns");
    for (const r of ROWS) for (const id of r.ids) { const el = document.getElementById(id); if (el && bar && back.contains(el)) bar.append(el); }
    try { home(); } catch { /* the hall puts them in its own door */ }
    if (last && last.focus) try { last.focus(); } catch { /* gone */ }
  }
  btn.onclick = () => (back.hidden ? open() : close());
  back.addEventListener("click", (e) => { if (e.target === back || e.target.id === "snd-close") close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !back.hidden) { e.stopPropagation(); close(); } }, true);
  window.addEventListener("message", (e) => { if (e.origin === location.origin && e.data && e.data.oracleSound) open(); });
  return { open, close };
}
