// The Alchemist's Gambit: a room of the Oracle Chamber, in The Board Room (row "board"). Chess with a Mystical mode:
// The Great Work for everyone, plus three once-a-game spells for each House.
// The game is its own page, games/alchemists-gambit.html. It is built in the game-suite project from its own perft-tested
// engine, and this room shows it in a frame (?embed=1).
//   - Practice: pass-and-play, or against The Watcher, entirely inside the frame.
//   - In a call: two players sit as Sol (gold, moves first) and Luna (silver); everyone else watches. The host's client
//     keeps the list of actions and relays each one (net.js / tables.mjs). The engine is deterministic, so every frame
//     replays the same list.
// Houses (arcade-wide rule, Frank 2026-11-29): play as your own House (any House you have joined); all five at Magus
// (Scholar's Path rank 4, MAGUS_POINTS) or once you have joined all five. No House yet: the Chamber's House, with a note.
// Rewards: ✦ only, never 💎 (Board Room games pay no Essence). House bets settle elsewhere once they exist; the frame
// reports every finished game (window.onGameEnd contract) and this room logs it.
import { joinTable } from "../net.js";
import { host } from "../hosts/index.js";
import { pathOf, homeOf, MAGUS_POINTS } from "../levels.js";
import { playCue } from "../chamber-sfx.js";
import { reportResult, recordOf, gameKey } from "../rivals.js";
import { gambitStats, unlocks, tableLook, PIECE_SETS, BOARDS } from "./looks.js";

const GAME = "alchemists-gambit", PAGE = "games/alchemists-gambit?embed=1";
// Chamber House ids -> the game's House ids (the game calls the Parlour "seance").
const TO_AG = { oracle: "oracle", alchemist: "alchemist", observatory: "observatory", parlour: "seance", scriptorium: "scriptorium" };
const HN = { oracle: "🔮 Oracle Chamber", alchemist: "⚗️ Alchemist's House", observatory: "🔭 Observatory", seance: "🕯️ Séance Parlour", scriptorium: "🪶 Scriptorium" };
const SIDE = { w: "☀️ Sol", b: "🌙 Luna" };
/** Clock choices for a table (minutes + seconds added per move). */
export const CLOCKS = [["off", "⏱ No clock"], ["3+2", "3 + 2"], ["5+3", "5 + 3"], ["10+5", "10 + 5"], ["15+10", "15 + 10"]];
const PAY = { win: 20, played: 8, practice: 5, watcherWin: 10 }; // ✦; a game must last 10 moves to pay

/** The Houses this member may play as: every House they have joined; all five at Magus or once they have joined all five.
 *  `scholar` = Scholar's Path points (from /api/level). */
export function gambitHouses(prog, current, scholar = 0) {
  const joined = pathOf(prog || {}).map((h) => TO_AG[h]).filter(Boolean);
  if (joined.length >= 5 || (Number(scholar) || 0) >= MAGUS_POINTS) return Object.values(TO_AG);
  const cur = TO_AG[current];
  return [...new Set(joined.length ? joined : cur ? [cur] : ["oracle"])];
}

const CSS = () => `
.table.gambit{padding:0;overflow:hidden;background:#07050f}
.table.gambit iframe{border:0;width:100%;height:100%;min-height:0;display:block;background:#07050f}
`;
const styleOnce = () => { if (document.getElementById("ag-style")) return; const s = document.createElement("style"); s.id = "ag-style"; s.textContent = CSS(); document.head.append(s); };

export const gambit = {
  id: "gambit", label: "The Alchemist's Gambit", emoji: "♟️", row: "board",
  blurb: "Chess with a Mystical mode and a spellbook for each House, practice or head to head in a call",
  open(ctx) {
    const { $, esc, say, ui, cap, clearReading, state, saveProgress, showStats, greet, award, tableEl } = ctx;
    styleOnce(); clearReading(); cap("♟️ The Alchemist's Gambit");
    tableEl.className = "table gambit";
    tableEl.innerHTML = `<iframe title="The Alchemist's Gambit" src="${PAGE}"></iframe>`;
    const frame = tableEl.querySelector("iframe");
    const alive = () => tableEl.classList.contains("gambit") && tableEl.contains(frame);
    const toFrame = (m) => { try { frame.contentWindow.postMessage({ ag: 1, ...m }, location.origin); } catch (e) { /* frame gone */ } };
    const houses = () => gambitHouses(state.prog, host().id, state.scholar);
    // Unlockable pieces and boards (looks.js): what this member has earned, sent to the frame; the host picks for a table.
    const myHouse0 = () => TO_AG[homeOf(state.prog || {})] || null;
    const myLooks = () => unlocks(gambitStats(recordOf(state.prog).g[gameKey(GAME)], myHouse0()));
    const sendLooks = () => toFrame({ t: "looks", u: myLooks(), house: myHouse0() });
    frame.addEventListener("load", sendLooks);
    let table = null, net = null, myHouse = houses()[0], mode = "mystical";
    const paid = new Set();
    const music = (mode) => dispatchEvent(new CustomEvent("chamber:music", { detail: { mode } })); // Battle Grounds vs Board Room music

    // ---- frame -> room ----
    function onMsg(e) {
      if (!alive()) return window.removeEventListener("message", onMsg);
      if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
      const d = e.data; if (!d || d.ag !== 1) return;
      if (d.t === "end") return ended(d.payload || {});
      if (!table || !net || !net.setup) return;
      if (d.t === "turn") { if (!d.over && d.turn !== net.turn && net.seats && net.seats[d.turn] === table.me.id) playCue("turn"); // your move
        net.turn = d.turn; net.over = d.over; return; }
      if (d.t === "act") { if (table.isHost()) hostAct(table.me.id, d.a, true); else table.up({ k: "act", a: d.a }); net.turn = d.turn; net.over = !!d.over; return; }
      if (d.t === "desync") { if (table.isHost()) syncFrame(); else table.up({ k: "sync?" }); }
    }
    window.addEventListener("message", onMsg);
    const watch = setInterval(() => { if (!alive()) { clearInterval(watch); window.removeEventListener("message", onMsg); if (table) { table.leave(); table = null; } } }, 1500);

    function ended(p) {
      console.info("arcade:gameend", p); // the arcade end-of-game contract; house bets will settle from here
      if (!p.matchId || paid.has(p.matchId)) return; paid.add(p.matchId);
      const was = myLooks(), rv = record(p), now = myLooks();
      const fresh = [...now.pieces, ...now.boards].filter((x) => x.open && ![...was.pieces, ...was.boards].some((y) => y.id === x.id && y.open));
      if (fresh.length) { sendLooks(); setTimeout(() => ctx.bubble && ctx.bubble(`Unlocked for the Gambit: ${fresh.map((x) => x.name).join(" and ")}. Pick it above the board.`, 5200, "♟️"), 1800); }
      if ((p.moves || 0) < 10) return say("A short game. Ten moves or more and the Board Room pays ✦.");
      let xp = 0;
      if (p.online) { if (!p.side) return; xp = p.winner === p.side ? PAY.win : PAY.played; }
      else xp = p.vsAI ? (p.winner === "w" ? PAY.watcherWin : PAY.practice) : PAY.practice;
      award(xp, 0); saveProgress(); showStats();
      say((p.online ? (p.winner === p.side ? `Checkmate is a kind of transmutation. +${xp} ✦.` : p.draw ? `A draw. +${xp} ✦ for the game.` : `Lead today, gold tomorrow. +${xp} ✦ for the game.`) : `+${xp} ✦ for the game.`) + (rv && rv.line ? " " + rv.line : ""));
    }
    /** Wins and losses for Your Grimoire (rivals.js): people in a call, practice against The Watcher, or one screen. */
    function record(p) {
      const res = p.draw ? "draw" : p.winner ? null : "draw";
      if (p.online) {
        if (!p.side || !net || !net.setup) return null; // watchers keep no record
        const other = p.side === "w" ? "b" : "w", id = net.seats[other];
        if (!id) return null;
        return reportResult(ctx, { game: GAME, matchId: p.matchId, vs: "people", result: res || (p.winner === p.side ? "win" : "loss"),
          opponents: [{ id, name: net.setup.names[other] || table?.nameOf(id), house: net.setup.mode === "mystical" ? net.setup.houses[other] : null }] });
      }
      if (p.vsAI) return reportResult(ctx, { game: GAME, matchId: p.matchId, vs: "ai", result: res || (p.winner === "w" ? "win" : "loss") }); // you play Sol against The Watcher
      return reportResult(ctx, { game: GAME, matchId: p.matchId, vs: "local", result: "draw" });
    }

    // ---- practice ----
    function practice(line) { music("board");
      if (table) { table.leave(); table = null; net = null; toFrame({ t: "offline" }); }
      say(line || `Practice here as long as you like, ${state.name}: pass-and-play on one screen, or take on The Watcher. Spells wake on your sixth move.`);
      ui(`<div class="cx-top"><b>♟️ The Alchemist's Gambit</b> · practice</div>
        <div class="choices col"><button class="c main" type="button" id="ag-call"><b>⚔️ Play someone in this call</b><br><small>Two players sit as Sol and Luna; everyone else in the call watches.</small></button></div>
        <div class="note">Choose Classical or Mystical, pass-and-play or The Watcher, above the board. Finished games of ten moves or more pay ✦, never 💎 Essence.</div>
        <div class="choices"><button class="c" type="button" id="ag-br">♟️ The Board Room</button><button class="c" type="button" id="back">✦ Back</button></div>`);
      $("ag-call").onclick = callLobby; $("ag-br").onclick = () => ctx.go("boardroom"); $("back").onclick = () => { leave(); greet(); };
    }
    function leave() { if (table) table.leave(); table = null; net = null; }

    // ---- in a call ----
    const top = () => `<div class="cx-top">⚔️ Gambit table · ${table ? table.members.length : 0} in the call${table && table.host ? ` · host ${esc(table.nameOf(table.host))}` : ""}</div>`;
    async function callLobby() {
      if (!table) {
        say("Setting out the board…"); ui(`<div class="note">Joining the call's table…</div>`);
        try { table = await joinTable(GAME, state); net = { seats: { w: null, b: null }, houses: { w: null, b: null }, mode, setup: null, acts: [], known: new Set(), turn: "w", over: false }; wire(); }
        catch (e) { table = null; return practice(e.message || "Head-to-head games need a Discord voice call."); }
        net.known = new Set(table.members.map((m) => m.id));
      }
      if (!alive()) return leave();
      net.setup && !net.over ? playing() : seatScreen();
    }
    function seatScreen() {
      if (!table || !alive()) return;
      const isHost = table.isHost(), me = table.me.id, mine = ["w", "b"].find((s) => net.seats[s] === me), hs = houses();
      if (!hs.includes(myHouse)) myHouse = hs[0];
      say(isHost ? `You're hosting, ${state.name}. Two seats: Sol moves first. Start when both are taken.` : `Take a seat or watch. ${table.nameOf(table.host)} starts the game.`);
      const seat = (s) => { const who = net.seats[s]; return `<button class="c${who === me ? " main" : ""}" type="button" data-seat="${s}"><b>${SIDE[s]}</b> <span class="note">${who ? esc(table.nameOf(who)) + (net.mode === "mystical" && net.houses[s] ? " · " + HN[net.houses[s]] : "") : "empty"}</span></button>`; };
      ui(`${top()}<div class="choices col">${seat("w")}${seat("b")}</div>
        <label>Your House for Mystical games<select id="ag-house">${hs.map((h) => `<option value="${h}"${h === myHouse ? " selected" : ""}>${HN[h]}</option>`).join("")}</select></label>
        ${hs.length < 5 ? `<div class="note">${pathOf(state.prog || {}).length ? "You play as a House you have joined." : `You haven't joined a House yet, so you play for the ${HN[hs[0]]} for now.`} Reach Magus on the Scholar's Path, or join all five, and every House opens.</div>` : ""}
        ${isHost ? `<div class="choices"><button class="c${net.mode === "classical" ? " main" : ""}" type="button" data-mode="classical">Classical</button><button class="c${net.mode === "mystical" ? " main" : ""}" type="button" data-mode="mystical">Mystical</button></div>` : `<div class="note">Mode: ${net.mode === "mystical" ? "Mystical (spells)" : "Classical (standard rules)"}</div>`}
        ${isHost ? lookPicker() : net.look ? `<div class="note">Table look: ${esc(nameOf(PIECE_SETS, net.look.pieces))} pieces on ${esc(nameOf(BOARDS, net.look.board))}</div>` : ""}
        ${isHost ? `<div class="choices">${CLOCKS.map(([k, l]) => `<button class="c small${(net.clock || "off") === k ? " main" : ""}" type="button" data-clock="${k}">${l}</button>`).join("")}</div>` : `<div class="note">Clock: ${(CLOCKS.find(([k]) => k === (net.clock || "off")) || CLOCKS[0])[1]}</div>`}
        <div class="choices">${isHost ? `<button class="c main" type="button" id="ag-start" ${net.seats.w && net.seats.b ? "" : "disabled"}>♟️ Start</button>` : ""}${mine ? `<button class="c" type="button" id="ag-stand">Stand up</button>` : ""}<button class="c" type="button" id="ag-leave">Leave the table</button></div>`);
      $("ag-house").onchange = (e) => { myHouse = e.target.value; if (mine) sit(mine); };
      $("ui").querySelectorAll("[data-seat]").forEach((b) => (b.onclick = () => sit(b.dataset.seat)));
      $("ui").querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { net.mode = mode = b.dataset.mode; pushLobby(); seatScreen(); }));
      $("ui").querySelectorAll("[data-clock]").forEach((b) => (b.onclick = () => { net.clock = b.dataset.clock; pushLobby(); seatScreen(); }));
      $("ui").querySelectorAll("[data-look]").forEach((b) => (b.onclick = () => { const [k, v] = b.dataset.look.split(":"); net.look = tableLook({ ...(net.look || {}), [k]: v }, myLooks()); pushLobby(); seatScreen(); }));
      if ($("ag-start")) $("ag-start").onclick = hostStart;
      if ($("ag-stand")) $("ag-stand").onclick = () => sit(null);
      $("ag-leave").onclick = () => practice();
    }
    function sit(side) {
      if (table.isHost()) { seatMember(table.me.id, side, myHouse); pushLobby(); seatScreen(); }
      else table.up({ k: "sit", side, house: myHouse });
    }
    function seatMember(id, side, house) {
      if (net.setup && !net.over) return;
      if (side && net.seats[side] && net.seats[side] !== id) return; // taken
      for (const s of ["w", "b"]) if (net.seats[s] === id) { net.seats[s] = null; net.houses[s] = null; }
      if (side === "w" || side === "b") { net.seats[side] = id; net.houses[side] = HN[house] ? house : "oracle"; }
    }
    const pushLobby = () => { if (table && table.isHost()) table.to("*", { k: "lobby", seats: net.seats, houses: net.houses, mode: net.mode, clock: net.clock, look: net.look }); };
    const snap = () => table.snap({ seats: net.seats, houses: net.houses, mode: net.mode, clock: net.clock, look: net.look, setup: net.setup, acts: net.acts });
    const nameOf = (list, id) => (list.find((x) => x.id === id) || list[0]).name;
    /** Host only: the table's piece set and board, from the host's own unlocks (locked ones show what opens them). */
    function lookPicker() {
      const u = myLooks(), cur = tableLook(net.look, u), row = (k, list) => `<div class="choices">${list.map((x) => `<button class="c small${cur[k] === x.id ? " main" : ""}" type="button" data-look="${k}:${x.id}"${x.open ? "" : ` disabled title="${esc("Unlock: " + x.need)}"`}>${x.open ? "" : "🔒 "}${esc(x.name)}</button>`).join("")}</div>`;
      return `<div class="note">Table look (you're the host): pieces, then board</div>${row("pieces", u.pieces)}${row("board", u.boards)}`;
    }
    function hostStart() {
      if (!net.seats.w || !net.seats.b) return say("Two players first.");
      net.setup = { mode: net.mode, clock: net.clock || "off", look: { ...tableLook(net.look, myLooks()), house: myHouse0() }, t0: Date.now(), houses: { ...net.houses }, names: { w: table.nameOf(net.seats.w), b: table.nameOf(net.seats.b) }, matchId: "ag-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) };
      net.acts = []; net.turn = "w"; net.over = false;
      table.to("*", { k: "start", setup: net.setup, seats: net.seats }); snap(); syncFrame(); playing();
    }
    /** Host: take an action from a player, relay it to everyone, and save the game. */
    /** Who may send what: the player to move moves and casts; anyone resigns, asks a takeback or gives time for their own
     *  side; only the other player answers a takeback; only the host's clock calls a flag. */
    function rightful(a, side) {
      if (a.k === "mv" || a.k === "sp") return side === net.turn;
      if (a.k === "rs" || a.k === "tb?" || a.k === "+t") return a.c === side;
      if (a.k === "tb" || a.k === "tbx") return (a.c === "w" || a.c === "b") && a.c !== side;
      return false;
    }
    function hostAct(from, a, mine) {
      if (!net.setup || net.over || !a || typeof a !== "object") return;
      if (a.k === "flag") { if (from !== table.me.id || !table.isHost() || !(a.c === "w" || a.c === "b")) return; a = { ...a, at: Date.now() }; const seq = net.acts.length; net.acts.push(a); table.to("*", { k: "act", a, seq }); snap(); return; }
      const side = ["w", "b"].find((s) => net.seats[s] === from); if (!side) return;
      if (!rightful(a, side)) return;
      a = { ...a, at: Date.now() }; // the host's clock is the referee (chess clock, playtest 2026-11-30)
      const seq = net.acts.length; net.acts.push(a);
      table.to("*", { k: "act", a, seq }); snap();
      if (!mine) toFrame({ t: "act", a, seq });
    }
    function syncFrame() { music("battle"); const s = ["w", "b"].find((x) => net.seats[x] === table.me.id) || null; toFrame({ t: "setup", setup: net.setup, side: s, host: table.isHost(), acts: net.acts }); }
    function playing() {
      if (!alive()) return;
      const me = table.me.id, side = ["w", "b"].find((s) => net.seats[s] === me);
      say(side ? `You play ${SIDE[side]}${net.setup.mode === "mystical" ? " for the " + HN[net.setup.houses[side]] : ""}. Move on the board.` : `You're watching ${esc(net.setup.names.w)} (Sol) against ${esc(net.setup.names.b)} (Luna).`);
      ui(`${top()}<div class="note">${SIDE.w} ${esc(net.setup.names.w)}${net.setup.mode === "mystical" ? " · " + HN[net.setup.houses.w] : ""} vs ${SIDE.b} ${esc(net.setup.names.b)}${net.setup.mode === "mystical" ? " · " + HN[net.setup.houses.b] : ""}</div>
        <div class="choices">${table.isHost() ? `<button class="c" type="button" id="ag-new">New game, same table</button>` : ""}<button class="c" type="button" id="ag-leave">Leave the table</button></div>`);
      if ($("ag-new")) $("ag-new").onclick = () => { net.setup = null; net.acts = []; net.over = false; pushLobby(); table.to("*", { k: "reset" }); toFrame({ t: "offline" }); seatScreen(); };
      $("ag-leave").onclick = () => practice();
    }
    function wire() {
      table.on("members", ({ members }) => {
        if (!table.isHost()) return;
        const ids = new Set(members.map((m) => m.id));
        if (!net.setup || net.over) for (const s of ["w", "b"]) if (net.seats[s] && !ids.has(net.seats[s])) { net.seats[s] = null; net.houses[s] = null; }
        const fresh = members.filter((m) => !net.known.has(m.id)).map((m) => m.id); net.known = ids;
        pushLobby();
        if (net.setup && fresh.length) table.to(fresh, { k: "sync", setup: net.setup, seats: net.seats, acts: net.acts });
        if (alive() && !net.setup) seatScreen();
      });
      table.on("host", (sn) => { // the old host left: this client keeps the game now
        if (sn) Object.assign(net, { seats: sn.seats || net.seats, houses: sn.houses || net.houses, mode: sn.mode || net.mode, clock: sn.clock || net.clock, look: sn.look || net.look, setup: sn.setup || null, acts: sn.acts || [] });
        net.known = new Set(table.members.map((m) => m.id));
        if (net.setup) { syncFrame(); say("You're the host now. The game carries on."); playing(); } else { pushLobby(); seatScreen(); }
      });
      table.on("msg", ({ from, m }) => {
        if (!m || typeof m !== "object" || !alive()) return;
        if (table.isHost()) {
          if (m.k === "sit") { seatMember(from, m.side === "w" || m.side === "b" ? m.side : null, String(m.house || "")); pushLobby(); if (!net.setup) seatScreen(); }
          else if (m.k === "act") hostAct(from, m.a, false);
          else if (m.k === "sync?" && net.setup) table.to(from, { k: "sync", setup: net.setup, seats: net.seats, acts: net.acts });
          return;
        }
        if (from !== table.host) return;
        if (m.k === "lobby") { net.seats = m.seats || net.seats; net.houses = m.houses || net.houses; net.mode = m.mode || net.mode; net.clock = m.clock || net.clock; net.look = m.look || net.look; if (!net.setup) seatScreen(); }
        else if (m.k === "start" || m.k === "sync") { net.setup = m.setup; net.seats = m.seats || net.seats; net.acts = m.acts || []; net.over = false; syncFrame(); playing(); }
        else if (m.k === "act") { if (net.setup) { if (m.seq === net.acts.length) net.acts.push(m.a); toFrame({ t: "act", a: m.a, seq: m.seq }); } }
        else if (m.k === "reset") { net.setup = null; net.acts = []; toFrame({ t: "offline" }); seatScreen(); }
      });
      table.on("close", () => { table = null; net = null; if (alive()) { toFrame({ t: "offline" }); practice("The table closed. You're back in practice."); } });
    }

    practice(ctx.arg && ctx.arg.mode === "call" ? null : undefined);
    if (ctx.arg && ctx.arg.mode === "call") callLobby();
  },
};

/** Codex page line. */
export function gambitCodex() { return `<div class="note">♟️ The Alchemist's Gambit: chess with a Mystical mode, in The Board Room</div>`; }
