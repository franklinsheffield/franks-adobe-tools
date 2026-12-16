// The Board Room: the Chamber's brand for board-game-style games (Frank, 2026-11-30). A hub room on its own home tab
// (row "board") that lists every Board Room game, live or coming soon, plus the door to 🕹️ The Arcade next door
// (arcade-style games, arcade/room.js; open 2026-12-16). A game goes live by adding its room to ROOMS (main.js) with row "board" and setting
// status "live" here. Board Room games pay no Essence.

import { rankedOn, setRankedSwitch } from "./ranked.js";

/** Every Board Room game. room: the Chamber room id once it is live. */
export const BOARD_GAMES = [
  { id: "codexclash", room: "codexclash", name: "Codex Clash", emoji: "🗂️", status: "live", players: "2–5 Houses, or you vs the Oracle", blurb: "Flashcards by category. Claim the most categories for your House." },
  { id: "alchemists-gambit", room: "gambit", name: "The Alchemist's Gambit", emoji: "♟️", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Chess, with a Mystical mode and a spellbook for each House." },
  { id: "five-pointed", room: "fivepointed", name: "Five Pointed", emoji: "✴️", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Five in a row, or close a Pentacle. Star spells in Mystical mode." },
  { id: "essence-wells", room: "essencewells", name: "Essence Wells", emoji: "🫧", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Mancala, with hidden Snares under your own wells in Mystical mode." },
  { id: "hexcraft", room: "hexcraft", name: "Hexcraft", emoji: "⬢", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Hex: link your two edges. Fog tiles and a House power in Mystical mode." },
  { id: "grimoire-grid", room: "grimoiregrid", name: "Grimoire Grid", emoji: "🔠", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Dots and boxes, with spell words hidden in the boxes in Mystical mode." },
  { id: "sigil-crossing", room: "sigilcrossing", name: "Sigil Crossing", emoji: "⛀", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Checkers, plus a Three Planes variant." },
  { id: "watchers-web", room: "watchersweb", name: "The Watcher's Web", emoji: "⚫", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Go on a cosmic board: Black Holes against Stars." },
  { id: "pilgrims-road", room: "pilgrimsroad", name: "Pilgrim's Road", emoji: "🎲", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Backgammon, with five hidden Omens on the road." },
  { id: "nine-seals", room: "nineseals", name: "The Nine Seals", emoji: "🔯", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Nine men's morris, with House powers from turn 6." },
  { id: "star-pilgrimage", room: "starpilgrimage", name: "Star Pilgrimage", emoji: "✡️", status: "live", players: "2 to 6 players in a call (The Watcher fills empty seats), or practice", blurb: "Chinese checkers, with Shifting Rings and Five-House Chaos." },
  { id: "wolf-and-coven", room: "wolfandcoven", name: "The Wolf and the Coven", emoji: "🐺", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Fox and geese: thirteen witches against one wolf." },
  { id: "passage-of-the-dead", room: "passageofthedead", name: "Passage of the Dead", emoji: "☥", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Senet, with Anubis Judgment squares." },
  { id: "hierophants-escape", room: "hierophantsescape", name: "The Hierophant's Escape", emoji: "🏛️", status: "live", players: "2 players in a call, or you vs The Watcher", blurb: "Hnefatafl: guard the Hierophant to a corner, or trap the Hierophant." },
];
/** The game channels in ⛲ The Common Grounds (the old 🌙 Proving Hall category was merged in, Frank 2026-12-01: #♟️-board-room, #⚔️-battle-grounds, 🎲 Game Night voice). Launching the
 * Activity from one of them opens straight into the Board Room (main.js enter); scripts/play-posts.js pins an Enter card in each. */
export const GAME_CHANNELS = { board: "1576822548124008529", battle: "1576822556982509608", voice: "1576822565727375362", party: "1577318705828855991" };
/** "board" | "battle" | "voice" when this launch came from a Board Room / Battle Grounds channel, else null. */
export const hallOf = (channelId) => Object.keys(GAME_CHANNELS).find((k) => GAME_CHANNELS[k] === String(channelId || "")) || null;
const HALL_LINE = {
  board: (n) => `Welcome to the Board Room, ${n}. Pull up a chair: practise against The Watcher, play pass-and-play, or study the cards.`,
  battle: (n) => `Welcome to the Board Room, ${n}. Ranked is on here: start a game in a call with someone from another House, or switch Ranked off to just play.`,
  voice: (n) => `Game night in Common Grounds, ${n}. Everyone in this call can join the same table.`,
  party: (n) => `Welcome to the Party Room, ${n}! Grab a seat: everyone who opens this table in the call plays together.`,
};
export const hallLine = (hall, name) => (HALL_LINE[hall] ? HALL_LINE[hall](name) : null);
/** 🕹️ The Arcade has its own entrance in ⛲ The Common Grounds (castle map, 2026-12-16): the Board Room and Battle Grounds
 *  show only multiplayer games (Frank 2026-11-30), so the twins' rooms carry no Arcade door. */
export const ARCADE = { name: "The Arcade", emoji: "🕹️", status: "live", blurb: "Arcade-style games: Orbit Keeper, Sigil Snap, Moth and Flame. Quick solo rounds and high scores." };

/** The last Board Room game this device opened (the hub's Play now strip starts with it). */
const LAST = "oracle-br-last";
export function lastGame() { let id = null; try { id = localStorage.getItem(LAST); } catch { id = null; } return BOARD_GAMES.find((g) => g.id === id && g.status === "live") || BOARD_GAMES.find((g) => g.id === "nine-seals"); }
const remember = (id) => { try { localStorage.setItem(LAST, id); } catch { /* storage blocked */ } };

const CSS = () => `
.table.boardroom{background:radial-gradient(ellipse at 50% 10%,#2E1E68 0%,#120c2a 55%,#07050f 100%);display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:8px;padding:12px;overflow:auto}
.br-sign{font:900 clamp(18px,3.4vw,30px)/1.1 var(--display);letter-spacing:.08em;color:var(--gold2);text-shadow:0 0 18px #E2B04A88;text-align:center}
.br-sub{font:13px var(--body);color:var(--muted);text-align:center}
.br-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:6px;width:100%;max-width:640px}
.br-g{border:1px solid var(--line);border-radius:12px;padding:6px;background:#161030e6;text-align:center;color:var(--fg)}
.br-g .e{font-size:24px}.br-g b{display:block;font:600 12px var(--display);margin-top:2px}
.br-g i{display:inline-block;margin-top:5px;font:700 10px var(--body);letter-spacing:.1em;text-transform:uppercase;padding:1px 7px;border-radius:999px;border:1px solid var(--muted);color:var(--muted)}
.br-g.live{cursor:pointer}.br-g.live:hover,.br-g.live:focus-visible{transform:translateY(-2px);outline:none}
.br-now{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;width:100%;max-width:640px}
.br-g.live{border-color:var(--gold);box-shadow:0 0 16px #E2B04A44}.br-g.live i{border-color:var(--teal);color:var(--teal)}
.br-door[data-arcade]{cursor:pointer;border-style:solid;box-shadow:0 0 18px #FF4FB344}
.br-door{border:2px dashed var(--pink);border-radius:14px;padding:6px 12px;margin-bottom:22px;color:var(--fg);text-align:center;max-width:640px;width:100%;background:#FF4FB30f}
.br-door b{font:700 15px "Orbitron",var(--display);color:var(--pink);letter-spacing:.12em}
.br-host{font:600 12px var(--body);letter-spacing:.14em;text-transform:uppercase;color:#22E5FF}
.table.boardroom.tw-battle{background:radial-gradient(ellipse at 50% 10%,#7A1F2B 0%,#2a0a14 55%,#0E0B1A 100%)}
.tw-battle .br-host{color:#FF3DB8}.tw-battle .br-g.live{box-shadow:0 0 16px #FF3DB844}.tw-battle .br-g.live i{border-color:#FF3DB8;color:#FF3DB8}
.tw-board .br-g.live i{border-color:#22E5FF;color:#22E5FF}
`;
const styleOnce = () => { if (document.getElementById("br-style")) return; const s = document.createElement("style"); s.id = "br-style"; s.textContent = CSS(); document.head.append(s); };

/** The two Common Grounds rooms as the Morrow Twins host them (hosts/hall.js). Only the multiplayer board games show there. */
const TWIN = {
  board: { sign: "♟️ THE BOARD ROOM", host: "Casual tables · hosted by Ilsa Morrow", sub: "Every board game, just for play. Practise against The Watcher or play someone in the call. Nothing here is ranked." },
  battle: { sign: "♟️ THE BOARD ROOM · ⚔️ RANKED", host: "Ranked · House against House · Kael Morrow keeps the score", sub: "Ranked is on: every game is played in a call against another House, and the result counts for your House." },
};
/** twin: who hosts ("board" | "battle" | null inside a House). ranked: the Ranked switch, which picks the sign and colours. */
export function boardHtml(esc, twin = null, ranked = twin === "battle") {
  const T = twin ? TWIN[ranked ? "battle" : "board"] : ranked ? TWIN.battle : null;
  return `<div class="br-sign">${T ? T.sign : "♟️ THE BOARD ROOM"}</div>${T ? `<div class="br-host">${esc(T.host)}</div>` : ""}<div class="br-sub">${T ? esc(T.sub) : "Board games for the Five Houses. Play in a call, on one screen, or against the Oracle."}</div>
    <div class="br-grid">${BOARD_GAMES.map((g) => `<div class="br-g ${g.status}" data-tile="${g.id}" role="button" tabindex="0"><div class="e">${g.emoji}</div><b>${esc(g.name)}</b><i>${g.status === "live" ? "Open" : "Coming soon"}</i></div>`).join("")}</div>
    ${twin ? "" : `<div class="br-door" data-arcade role="button" tabindex="0"><b>${ARCADE.emoji} ${esc(ARCADE.name.toUpperCase())}</b><div class="br-sub">${esc(ARCADE.blurb)} The lights are on.</div></div>`}`;
}

export const boardroom = {
  id: "boardroom", label: "The Board Room", emoji: "♟️", row: "board",
  blurb: "Every board game in the Chamber, and the door to the Arcade",
  open(ctx) {
    const { $, esc, say, ui, cap, clearReading, state, greet, tableEl } = ctx;
    // twin: "board" | "battle" when a Morrow twin hosts (launched in #♟️-board-room / #⚔️-battle-grounds); null inside a House.
    // One Board Room with a Ranked switch (playtest 03/12/2026, fix 15): #⚔️-battle-grounds opens it with the switch on.
    const twin = (ctx.arg && TWIN[ctx.arg.host] && ctx.arg.host) || null;
    const isRanked = () => rankedOn(twin === "battle"), setRanked = (on) => setRankedSwitch(on, twin === "battle");
    styleOnce(); clearReading(); cap(isRanked() ? "♟️ The Board Room · ⚔️ Ranked" : "♟️ The Board Room");
    const draw = () => { const r = isRanked(); tableEl.className = `table boardroom${r ? " tw-battle" : twin ? " tw-" + twin : ""}`; tableEl.innerHTML = boardHtml(esc, twin, r); };
    // How the next game opens (playtest 2026-11-30: one place to pick a game and who you play it with). "call" opens the
    // game's table for everyone in this Activity; launched from the Battle Grounds or the 🎲 Game Night voice room it starts there.
    // In the Battle Grounds every game is House against House in a call (Frank 2026-11-30: the ranked room), so "call" is fixed there.
    let how = isRanked() || (ctx.arg && (ctx.arg.hall === "battle" || ctx.arg.hall === "voice")) ? "call" : "solo";
    function hub(line) {
      const battle = isRanked(); // ranked: House against House in a call, House points staked
      // Ranked on: the Battle Grounds lives inside the Board Room, battle music and all (Frank 03/12/2026).
      try { dispatchEvent(new CustomEvent("chamber:music", { detail: { mode: battle ? "battle" : "board" } })); } catch { /* not in a page */ }
      draw();
      say(line || `Welcome to the Board Room, ${state.name}. Pull up a chair. ${BOARD_GAMES.filter((g) => g.status === "live").length} games are open tonight, and more boards are being carved.`);
      const L = lastGame();
      const open = BOARD_GAMES.filter((g) => g.status === "live").length, soon = BOARD_GAMES.length - open;
      ui(`<div class="cx-top"><b>♟️ The Board Room</b> · ${open} open${soon ? ` · ${soon} coming soon` : ""}${battle ? " · Ranked" : twin ? " · Casual" : ""}</div>
        <div class="group">Play now</div>
        <div class="choices">${battle ? "" : `<button class="c main" type="button" id="br-quick">⚡ Quick game vs The Watcher<br><small>${L.emoji} ${esc(L.name)}</small></button>`}<button class="c${battle ? " main" : ""}" type="button" id="br-callnow">⚔️ Play someone in this call<br><small>${L.emoji} ${esc(L.name)}</small></button></div>
        <div class="choices"><button class="c small${battle ? " main" : ""}" type="button" id="br-ranked" aria-pressed="${battle}">${battle ? "⚔️ Ranked: stake House points · on" : "♟️ Ranked: stake House points · off"}</button></div>
        ${ctx.quiet ? `<div class="choices"><button class="c small" type="button" id="br-quiet" aria-pressed="${ctx.quiet.on()}">${ctx.quiet.on() ? "🤫 Quiet Oracle in games: on" : "💬 Quiet Oracle in games: off"}</button></div>` : ""}
        ${battle ? `<div class="note">Ranked: play someone from another House in this call. Kael calls every result for the Houses.</div>` : `<div class="group">How do you want to play?</div>
        <div class="choices"><button class="c${how === "solo" ? " main" : ""}" type="button" data-how="solo">🕯️ ${twin ? "Practise against The Watcher" : "On my own"}</button><button class="c${how === "call" ? " main" : ""}" type="button" data-how="call">⚔️ With someone in this call</button></div>`}
        ${how === "call" && !battle ? `<div class="note">Pick a game: it opens a table everyone in this Activity can sit at or watch.${twin ? " Casual: nothing here is ranked or staked. For ranked games, turn on Ranked above." : ""}</div>` : ""}
        <div class="choices col">${BOARD_GAMES.map((g) => `<button class="c${g.status === "live" ? " main" : ""}" type="button" data-g="${g.id}"><b>${g.emoji} ${esc(g.name)}</b>${g.status === "live" ? "" : " <span class=\"note\">coming soon</span>"}<br><small>${esc(g.blurb)} ${esc(g.players)}.</small></button>`).join("")}
        ${twin ? "" : `<button class="c" type="button" id="br-arcade"><b>${ARCADE.emoji} ${esc(ARCADE.name)}</b> <span class="note">open</span><br><small>${esc(ARCADE.blurb)}</small></button>`}</div>
        <div class="note">Board Room games pay ✦ for playing. They never pay 💎 Essence.</div>
        <div class="choices">${twin ? "" : `<button class="c" type="button" id="back">✦ Back</button>`}${ctx.map ? `<button class="c" type="button" id="br-map">🏰 Castle map</button>` : ""}</div>`);
      const play = (g, arg) => { remember(g.id); return ctx.go(g.room, arg); };
      if ($("br-quick")) $("br-quick").onclick = () => play(L, { vsai: true });
      $("br-callnow").onclick = () => play(L, { mode: "call" });
      $("br-ranked").onclick = () => { const on = setRanked(!battle); if (on) how = "call"; cap(on ? "♟️ The Board Room · ⚔️ Ranked" : "♟️ The Board Room");
        hub(on ? "Ranked is on. Play someone from another House in this call: Kael keeps the score, and House points ride on it." : "Ranked is off. Just for play now: nothing is staked."); };
      if ($("br-quiet")) $("br-quiet").onclick = () => { const on = !ctx.quiet.on(); ctx.quiet.set(on); hub(on ? "Quiet it is. In the games I'll keep my thoughts to myself." : "I'll chat again while you play."); };
      tableEl.querySelectorAll(".br-g.live[data-tile]").forEach((t) => { const go = () => { const g = BOARD_GAMES.find((x) => x.id === t.dataset.tile); if (g) play(g, how === "call" ? { mode: "call" } : undefined); };
        t.onclick = go; t.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; });
      $("ui").querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { const g = BOARD_GAMES.find((x) => x.id === b.dataset.g);
        if (g.status === "live") return play(g, how === "call" ? { mode: "call" } : undefined);
        hub(`${g.name} isn't on the table yet. It's being carved now; it will open here first.`); }));
      $("ui").querySelectorAll("[data-how]").forEach((b) => (b.onclick = () => { how = b.dataset.how; hub(how === "call" ? "Choose the board, and I'll set the table for your call." : null); }));
      if ($("br-arcade")) $("br-arcade").onclick = () => ctx.go("arcade");
      tableEl.querySelectorAll("[data-arcade]").forEach((d) => { d.onclick = () => ctx.go("arcade"); d.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ctx.go("arcade"); } }; });
      if ($("back")) $("back").onclick = greet;
      if ($("br-map")) $("br-map").onclick = () => ctx.map();
    }
    hub(ctx.arg && ctx.arg.hall ? hallLine(ctx.arg.hall, state.name) : null);
  },
};

export function boardroomCodex() { return `<div class="note">♟️ The Board Room: ${BOARD_GAMES.filter((g) => g.status === "live").map((g) => g.name).join(", ")} open · ${BOARD_GAMES.filter((g) => g.status !== "live").length} games coming soon · 🕹️ the Arcade is open</div>`; }
