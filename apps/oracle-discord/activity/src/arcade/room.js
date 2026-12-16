// 🕹️ The Arcade (2026-12-16): arcade-style games with their own entrance in ⛲ The Common Grounds (castle map; not inside
// the Board Room, whose rooms show only multiplayer games). Quick solo score
// runs, each shipped as its own page (arcade/pages/, copied to games/ by build.mjs) and shown in a frame (?embed=1).
// The page reports every finished run with the arcade end-of-game contract (arcade-kit.js: window.onGameEnd, the
// 'arcade:gameend' event, and postMessage { ag: 1, t: "end", payload } here). Rewards: ✦ only, never 💎 (no Essence,
// no wagers). Your best score per game is kept in your progress, so it follows you between devices.

/** Every Arcade game. Original designs (not remakes of existing titles), drawn in the Night Arcade palette. */
export const ARCADE_GAMES = [
  { id: "orbitkeeper", page: "games/orbit-keeper", game: "orbit-keeper", name: "Orbit Keeper", emoji: "🌗", how: "One button",
    blurb: "Keep your moon circling The Watcher's eye: hop between two rings to dodge star-glass shards and gather gold motes. When The Watcher blinks, the orbit turns around." },
  { id: "sigilsnap", page: "games/sigil-snap", game: "sigil-snap", name: "Sigil Snap", emoji: "✴️", how: "Four lanes",
    blurb: "House sigils fall toward the ward line: snap each lane as its sigil crosses. Leave the cracked curses alone. Three wards." },
  { id: "mothandflame", page: "games/moth-and-flame", game: "moth-and-flame", name: "Moth and Flame", emoji: "🕯️", how: "Fly",
    blurb: "A Séance Parlour moth, lit only by the candle flames it drinks. Shadow wisps drain your light, and you only see them inside your glow." },
];
/** ✦ for a run: a little for playing, more for a new best. Paid for the first RUNS_PAID runs of each game a day. */
export const ARCADE_PAY = { run: 3, best: 6, minScore: 50 };
export const RUNS_PAID = 6;

const today = () => new Date().toISOString().slice(0, 10);
/** The Arcade's part of a member's progress: { best: { [gameId]: score }, day, runs: { [gameId]: n } }. */
export function arcadeOf(prog) {
  const a = (prog.arcade = prog.arcade && typeof prog.arcade === "object" ? prog.arcade : {});
  a.best = a.best && typeof a.best === "object" ? a.best : {};
  if (a.day !== today()) { a.day = today(); a.runs = {}; }
  a.runs = a.runs && typeof a.runs === "object" ? a.runs : {};
  return a;
}
/** Record a finished run. Returns { xp, best, newBest }. A run under ARCADE_PAY.minScore pays nothing. */
export function recordRun(prog, gameId, score) {
  const a = arcadeOf(prog), s = Math.max(0, Math.floor(+score || 0)), prev = a.best[gameId] || 0, newBest = s > prev;
  if (newBest) a.best[gameId] = s;
  a.runs[gameId] = (a.runs[gameId] || 0) + 1;
  const paid = s >= ARCADE_PAY.minScore && a.runs[gameId] <= RUNS_PAID;
  return { xp: paid ? ARCADE_PAY.run + (newBest && prev > 0 ? ARCADE_PAY.best : 0) : 0, best: a.best[gameId], newBest, prev };
}

const CSS = () => `
.table.arcade{background:radial-gradient(ellipse at 50% 0%,#3a1460 0%,#120c2a 55%,#07050f 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px;overflow:auto}
.ac-sign{font:900 clamp(22px,5vw,38px) Cinzel,Georgia,serif;letter-spacing:.14em;color:#FF3DB8;text-shadow:0 0 6px #FF3DB8,0 0 22px #FF3DB8aa,0 0 44px #22E5FF55;animation:ac-buzz 5s steps(1) infinite}
@keyframes ac-buzz{0%,100%{opacity:1}91%{opacity:.55}93%{opacity:1}95%{opacity:.7}}
.ac-sub{color:#A79CC9;font-style:italic;text-align:center;max-width:520px}
.ac-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;width:min(640px,100%)}
.ac-cab{border:1px solid #3A2766;border-radius:14px;padding:12px 10px;text-align:center;background:linear-gradient(#1b1236,#0c0820);cursor:pointer;box-shadow:inset 0 0 0 1px #22E5FF22}
.ac-cab:hover,.ac-cab:focus-visible{outline:none;border-color:#22E5FF;box-shadow:0 0 18px #22E5FF44,inset 0 0 0 1px #22E5FF66}
.ac-cab .e{font-size:34px}.ac-cab b{display:block;font:700 15px Cinzel,Georgia,serif;color:#F4F1FF;margin-top:4px}.ac-cab i{display:block;font-style:normal;color:#F2B63C;font-size:12px;margin-top:4px}
.table.arcadegame{padding:0;overflow:hidden;background:#07050f}.table.arcadegame iframe{border:0;width:100%;height:100%;min-height:560px;display:block;background:#07050f}
.ac-whisper{color:#7CFFB2;font-style:italic;text-align:center;max-width:520px;text-shadow:0 0 8px #2bd67b88}.ac-scratch{opacity:.7}
@media (prefers-reduced-motion: reduce){.ac-sign{animation:none}}
`;
const styleOnce = () => { if (document.getElementById("ac-style")) return; const s = document.createElement("style"); s.id = "ac-style"; s.textContent = CSS(); document.head.append(s); };
const bestLine = (prog, g) => { const b = arcadeOf(prog).best[g.id]; return b ? `Your best ${b.toLocaleString()}` : "No score yet"; };

/** The Arcade hub: a cabinet for each game. */
export const arcade = {
  id: "arcade", label: "The Arcade", emoji: "🕹️", row: "board",
  blurb: "Arcade-style games: quick solo rounds and high scores",
  open(ctx) {
    const { $, esc, say, ui, cap, clearReading, state, tableEl } = ctx;
    styleOnce(); clearReading(); cap("🕹️ The Arcade");
    try { dispatchEvent(new CustomEvent("chamber:music", { detail: { mode: "board" } })); } catch { /* not in a page */ }
    tableEl.className = "table arcade";
    tableEl.innerHTML = `<div class="ac-sign">THE ARCADE</div><div class="ac-sub">In the Common Grounds. Quick rounds, one player, high scores. Every run pays ✦, never 💎.</div>
      <div class="ac-row">${ARCADE_GAMES.map((g) => `<div class="ac-cab" data-cab="${g.id}" role="button" tabindex="0" aria-label="${esc(g.name)}"><div class="e">${g.emoji}</div><b>${esc(g.name)}</b><i>${esc(bestLine(state.prog, g))}</i></div>`).join("")}</div>`;
    say(`The lights are on in the Arcade, ${state.name}. Three cabinets tonight. Beat your own best and I'll notice.`);
    ui(`<div class="cx-top"><b>🕹️ The Arcade</b> · ${ARCADE_GAMES.length} cabinets</div>
      <div class="choices col">${ARCADE_GAMES.map((g) => `<button class="c main" type="button" data-ag="${g.id}"><b>${g.emoji} ${esc(g.name)}</b> <span class="note">${esc(g.how)} · ${esc(bestLine(state.prog, g))}</span><br><small>${esc(g.blurb)}</small></button>`).join("")}</div>
      <div class="note">The first ${RUNS_PAID} runs of each game a day pay ✦ (${ARCADE_PAY.run}, plus ${ARCADE_PAY.best} for beating your best). The Arcade never pays 💎 Essence.</div>
      <div class="choices"><button class="c" type="button" id="ac-board">✦ Back</button>${ctx.map ? `<button class="c" type="button" id="ac-map">🏰 Castle map</button>` : ""}</div>`);
    const go = (id) => { const g = ARCADE_GAMES.find((x) => x.id === id); if (g) ctx.go(g.id); };
    $("ui").querySelectorAll("[data-ag]").forEach((b) => (b.onclick = () => go(b.dataset.ag)));
    tableEl.querySelectorAll("[data-cab]").forEach((t) => { t.onclick = () => go(t.dataset.cab); t.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(t.dataset.cab); } }; });
    // Secret spot (level 11 only): tap the neon sign three times and a line flickers out of it.
    const sign = tableEl.querySelector(".ac-sign"); let taps = 0, tapT = 0;
    if (sign && ctx.gclue) sign.onclick = () => { clearTimeout(tapT); tapT = setTimeout(() => (taps = 0), 1500);
      if (++taps < 3) return; taps = 0; const c = ctx.gclue(); if (!c) return;
      let el = tableEl.querySelector(".ac-whisper"); if (!el) { el = document.createElement("div"); el.className = "ac-whisper"; sign.after(el); } el.textContent = "🜂 " + c; };
    $("ac-board").onclick = () => ctx.greet();
    if ($("ac-map")) $("ac-map").onclick = () => ctx.map();
  },
};

/** One framed Arcade game room. */
export function arcadeRoom(g) {
  return {
    id: g.id, label: g.name, emoji: g.emoji, row: "board", blurb: g.blurb,
    open(ctx) {
      const { $, esc, say, ui, cap, clearReading, state, saveProgress, showStats, award, tableEl } = ctx;
      styleOnce(); clearReading(); cap(`${g.emoji} ${g.name}`);
      tableEl.className = `table arcadegame ac-${g.id}`;
      tableEl.innerHTML = `<iframe title="${esc(g.name)}" src="${g.page}.html?embed=1"></iframe>`;
      const frame = tableEl.querySelector("iframe"), seen = new Set();
      const alive = () => tableEl.classList.contains(`ac-${g.id}`) && tableEl.contains(frame);
      function onMsg(e) {
        if (!alive()) return window.removeEventListener("message", onMsg);
        if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
        const d = e.data; if (!d || d.ag !== 1 || d.t !== "end") return;
        const p = d.payload || {}; if (!p.matchId || seen.has(p.matchId)) return; seen.add(p.matchId);
        console.info("arcade:gameend", p); // the arcade end-of-game contract
        dispatchEvent(new CustomEvent("chamber:gameover", { detail: { game: g.game } }));
        const r = recordRun(state.prog, g.id, p.score);
        if (r.xp) award(r.xp, 0);
        saveProgress(); showStats(); menu();
        say(r.newBest && r.prev ? `A new best: ${r.best.toLocaleString()}, up from ${r.prev.toLocaleString()}.${r.xp ? ` +${r.xp} ✦.` : ""}`
          : r.newBest ? `Your first score on the board: ${r.best.toLocaleString()}.${r.xp ? ` +${r.xp} ✦.` : ""}`
          : `${Math.floor(p.score || 0).toLocaleString()}. Your best is still ${r.best.toLocaleString()}.${r.xp ? ` +${r.xp} ✦.` : ""}`);
      }
      window.addEventListener("message", onMsg);
      function menu() {
        const clue = ctx.gclue ? ctx.gclue() : null; // secret spot (level 11 only)
        ui(`<div class="cx-top"><b>${g.emoji} ${esc(g.name)}</b> · ${esc(bestLine(state.prog, g))}</div>
          <details class="fr-fold"><summary>How to play</summary><div class="note">${esc(g.blurb)}</div>${clue ? `<div class="note ac-scratch">Scratched inside the cabinet: <i>${esc(clue)}</i></div>` : ""}</details>
          <div class="choices"><button class="c" type="button" id="ac-back">🕹️ The Arcade</button></div>`);
        $("ac-back").onclick = () => ctx.go("arcade");
      }
      menu();
      say(`${g.name}. ${g.how}. Press Play when you're ready.`);
    },
  };
}
export const ARCADE_ROOMS = [arcade, ...ARCADE_GAMES.map(arcadeRoom)];
export const arcadeCodex = () => `<div class="note">🕹️ The Arcade: ${ARCADE_GAMES.map((g) => g.name).join(", ")}. Solo score runs that pay ✦, never 💎.</div>`;
