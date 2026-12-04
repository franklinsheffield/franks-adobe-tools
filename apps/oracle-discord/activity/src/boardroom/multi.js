// Star Pilgrimage in the Oracle Chamber: the one Board Room game with more than two seats (2, 3, 4 or 6 pilgrims, or
// Five-House Chaos with one seat per House). The page (pages/star-pilgrimage.html) is shown in a frame like the other
// framed games (framed.js); online, the call's table always referees it (activity/referee.mjs): the server deals the
// seed, keeps the wormhole exits hidden, checks every move and plays any seat nobody takes as The Watcher.
// Practice (pass-and-play with Watcher seats) runs entirely inside the frame.
// Rewards: ✦ only, never 💎 (Board Room games pay no Essence). A finished game of MIN moves or more pays.
import { joinTable } from "../net.js";
import { host } from "../hosts/index.js";
import { playCue } from "../chamber-sfx.js";
import { reportResult } from "../rivals.js";
import { gambitHouses } from "../gambit/room.js";
import { HN, payFor, inviteHtml, wireInvites, FOLD_CSS } from "./framed.js";
import { hearFrame } from "./arcade-voice.js";

const GAME = "star-pilgrimage", PAGE = "games/star-pilgrimage?embed=1", CLS = "framed-starpilgrimage", MIN = 20, WATCHER = "watcher";
export const SP_SEATS = { 2: [0, 3], 3: [0, 2, 4], 4: [1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
export const SP_CHAOS = [0, 1, 2, 4, 5];
export const SP_CHAOS_HOUSES = { 0: "oracle", 1: "alchemist", 2: "observatory", 4: "seance", 5: "scriptorium" };
const NAME = { 0: "☀️ Sol", 1: "☄️ Comet", 2: "💥 Nova", 3: "🌙 Luna", 4: "🌿 Verdant", 5: "🌌 Nebula" };

/** The seats of a variant, as seat keys ("0".."5"). */
export const seatKeys = (v) => (v.chaos ? SP_CHAOS : SP_SEATS[v.players] || SP_SEATS[2]).map(String);
/** A clean variant: 2, 3, 4 or 6 players with or without Shifting Rings, or Five-House Chaos (always with rings). */
export function cleanVariant(v) {
  const chaos = !!(v && v.chaos);
  return { chaos, players: chaos ? 5 : [2, 3, 4, 6].includes(v && v.players) ? v.players : 2, rings: chaos || !!(v && v.rings) };
}
const seatName = (k, v) => (v.chaos ? HN[SP_CHAOS_HOUSES[k]] : NAME[k]);

export const starPilgrimage = {
  id: "starpilgrimage", label: "Star Pilgrimage", emoji: "✡️", row: "board",
  blurb: "Chinese checkers for 2 to 6 pilgrims, with Shifting Rings and Five-House Chaos",
  open(ctx) {
    const { $, esc, say, ui, cap, clearReading, state, saveProgress, showStats, greet, award, tableEl } = ctx;
    if (!document.getElementById("fr-style")) { const s = document.createElement("style"); s.id = "fr-style"; s.textContent = ".table.framed{padding:0;overflow:hidden;background:#07050f}.table.framed iframe{border:0;width:100%;height:100%;min-height:560px;display:block;background:#07050f}" + FOLD_CSS; document.head.append(s); }
    clearReading(); cap("✡️ Star Pilgrimage");
    tableEl.className = `table framed ${CLS}`;
    tableEl.innerHTML = `<iframe title="Star Pilgrimage" src="${PAGE}"></iframe>`;
    const frame = tableEl.querySelector("iframe");
    hearFrame(frame);
    const alive = () => tableEl.classList.contains(CLS) && tableEl.contains(frame);
    const toFrame = (m) => { try { frame.contentWindow.postMessage({ ag: 1, ...m }, location.origin); } catch (e) { /* frame gone */ } };
    const music = (m) => dispatchEvent(new CustomEvent("chamber:music", { detail: { mode: m } }));
    let table = null, net = null;
    const paid = new Set();

    // ---- frame -> room ----
    function onMsg(e) {
      if (!alive()) return window.removeEventListener("message", onMsg);
      if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
      const d = e.data; if (!d || d.ag !== 1) return;
      if (d.t === "end") return ended(d.payload || {});
      if (!table || !net || !net.setup) return;
      if (d.t === "act") table.ref({ move: d.a });
      else if (d.t === "desync") table.ref({ sync: true });
    }
    window.addEventListener("message", onMsg);
    const watch = setInterval(() => { if (!alive()) { clearInterval(watch); window.removeEventListener("message", onMsg); if (table) { table.leave(); table = null; } } }, 1500);

    function ended(p) {
      console.info("arcade:gameend", p);
      { const fold = document.querySelector("#ui .fr-fold"); if (fold) fold.open = true; } // the game is over: show the table's buttons again
      dispatchEvent(new CustomEvent("chamber:gameover", { detail: { game: GAME } }));
      if (!p.matchId || paid.has(p.matchId)) return; paid.add(p.matchId);
      const rv = record(p);
      if ((p.moves || 0) < MIN) return say(`A short game. ${MIN} moves or more and the Board Room pays ✦.`);
      const xp = payFor(p, MIN); if (!xp) return;
      award(xp, 0); saveProgress(); showStats();
      const won = p.online ? p.winner === p.side : false;
      say((won ? `The far tip is yours. +${xp} ✦.` : `+${xp} ✦ for the pilgrimage.`) + (rv && rv.line ? " " + rv.line : ""));
    }
    function record(p) {
      if (p.online) {
        if (p.side == null || !net || !net.setup) return null;
        const opponents = Object.keys(net.seats).filter((k) => k !== p.side && net.seats[k] && net.seats[k] !== WATCHER)
          .map((k) => ({ id: net.seats[k], name: (net.setup.names || {})[k] || table?.nameOf(net.seats[k]), house: net.setup.opts.chaos ? SP_CHAOS_HOUSES[k] : null }));
        if (!opponents.length) return null;
        return reportResult(ctx, { game: GAME, matchId: p.matchId, vs: "people", result: p.winner === p.side ? "win" : "loss", opponents });
      }
      return null; // practice seats are all on one screen: no record
    }

    // ---- practice ----
    function practice(line) {
      music("board");
      if (table) { table.leave(); table = null; net = null; toFrame({ t: "offline" }); }
      say(line || `Practise Star Pilgrimage here, ${state.name}: pass-and-play, with The Watcher on any seat you like. Fill the star tip opposite yours.`);
      ui(`<div class="cx-top"><b>✡️ Star Pilgrimage</b> · practice</div>
        <div class="choices col"><button class="c main" type="button" id="sp-call"><b>⚔️ Play people in this call</b><br><small>2 to 6 pilgrims, or Five-House Chaos. The Watcher takes any empty seat; everyone else watches.</small></button></div>
        <div class="note">Choose players, Shifting Rings or Chaos beside the board. Finished games of ${MIN} moves or more pay ✦, never 💎 Essence.</div>
        <div class="choices"><button class="c" type="button" id="sp-br">♟️ The Board Room</button><button class="c" type="button" id="back">✦ Back</button></div>`);
      $("sp-call").onclick = callLobby; $("sp-br").onclick = () => ctx.go("boardroom"); $("back").onclick = () => { leave(); greet(); };
    }
    function leave() { if (table) table.leave(); table = null; net = null; }

    // ---- in a call ----
    const top = () => `<div class="cx-top">⚔️ Star Pilgrimage table · ${table ? table.members.length : 0} in the call${table && table.host ? ` · host ${esc(table.nameOf(table.host))}` : ""}</div>`;
    async function callLobby() {
      if (!table) {
        say("Setting out the star board…"); ui(`<div class="note">Joining the call's table…</div>`);
        try { table = await joinTable(GAME, state); net = { seats: {}, variant: cleanVariant({ players: 2 }), setup: null, over: false, turn: null }; wire(); }
        catch (e) { table = null; return practice(e.message || "Head-to-head games need a Discord voice call."); }
      }
      if (!alive()) return leave();
      net.setup && !net.over ? playing() : seatScreen();
    }
    const people = () => Object.values(net.seats).filter((v) => v && v !== WATCHER);
    function seatScreen() {
      if (!table || !alive()) return;
      const isHost = table.isHost(), me = table.me.id, v = net.variant, keys = seatKeys(v), mine = keys.find((k) => net.seats[k] === me), hs = gambitHouses(state.prog, host().id, state.scholar);
      say(isHost ? `You're hosting, ${state.name}. Pick the pilgrimage, then start when at least two players sit. The Watcher takes every empty seat.`
        : `Take a seat or watch. ${table.nameOf(table.host)} starts the pilgrimage.`);
      const seat = (k) => {
        const who = net.seats[k], house = v.chaos ? SP_CHAOS_HOUSES[k] : null, locked = house && !hs.includes(house);
        return `<button class="c${who === me ? " main" : ""}" type="button" data-seat="${k}"${locked && who !== me ? " disabled" : ""}><b>${seatName(k, v)}</b> <span class="note">${who ? esc(table.nameOf(who)) : locked ? "join this House to sit here" : "The Watcher"}</span></button>`;
      };
      const pick = (label, on, attr) => `<button class="c${on ? " main" : ""}" type="button" ${attr}>${label}</button>`;
      ui(`${top()}<div class="choices col">${keys.map(seat).join("")}</div>
        ${isHost ? `<div class="choices">${[2, 3, 4, 6].map((n) => pick(`${n} pilgrims`, !v.chaos && v.players === n, `data-players="${n}"`)).join("")}${pick("Five-House Chaos", v.chaos, 'data-chaos="1"')}</div>
          ${v.chaos ? "" : `<div class="choices">${pick("Still rings", !v.rings, 'data-rings="0"')}${pick("Shifting Rings", v.rings, 'data-rings="1"')}</div>`}`
          : `<div class="note">${v.chaos ? "Five-House Chaos: one seat per House, with The Watcher's drifting marbles and wormholes" : `${v.players} pilgrims${v.rings ? " · Shifting Rings" : ""}`}</div>`}
        ${v.chaos && hs.length < 5 ? `<div class="note">In Chaos you sit for a House you have joined.</div>` : ""}
        <div class="choices">${isHost ? `<button class="c main" type="button" id="sp-start" ${people().length >= 2 ? "" : "disabled"}>✡️ Start</button>` : ""}${mine ? `<button class="c" type="button" id="sp-stand">Stand up</button>` : ""}<button class="c" type="button" id="sp-leave">Leave the table</button></div>`);
      $("ui").querySelectorAll("[data-seat]").forEach((b) => (b.onclick = () => sit(b.dataset.seat)));
      $("ui").querySelectorAll("[data-players]").forEach((b) => (b.onclick = () => setVariant({ ...net.variant, chaos: false, players: +b.dataset.players })));
      $("ui").querySelectorAll("[data-chaos]").forEach((b) => (b.onclick = () => setVariant({ chaos: true })));
      $("ui").querySelectorAll("[data-rings]").forEach((b) => (b.onclick = () => setVariant({ ...net.variant, rings: b.dataset.rings === "1" })));
      if ($("sp-start")) $("sp-start").onclick = hostStart;
      if ($("sp-stand")) $("sp-stand").onclick = () => sit(null);
      $("sp-leave").onclick = () => practice();
      $("ui").insertAdjacentHTML("beforeend", inviteHtml(ctx, table, esc)); wireInvites(ctx, table, $, say, { room: starPilgrimage.id, label: "✡️ Star Pilgrimage" });
      toFrame({ t: "lobby", you: mine != null ? seatName(mine, v) : null }); // the frame puts its practice board away (playtest 03/12/2026)
    }
    function setVariant(v) { // host: a new variant keeps people in seats that still exist
      net.variant = cleanVariant(v); const keys = seatKeys(net.variant), seats = {};
      for (const k of keys) if (net.seats[k]) seats[k] = net.seats[k];
      net.seats = seats; pushLobby(); seatScreen();
    }
    function sit(k) { if (table.isHost()) { seatMember(table.me.id, k); pushLobby(); seatScreen(); } else table.up({ k: "sit", seat: k }); }
    function seatMember(id, k) {
      if (net.setup && !net.over) return;
      const keys = seatKeys(net.variant);
      if (k != null && (!keys.includes(String(k)) || (net.seats[k] && net.seats[k] !== id))) return; // gone or taken
      for (const x of Object.keys(net.seats)) if (net.seats[x] === id) delete net.seats[x];
      if (k != null) net.seats[String(k)] = id;
    }
    const pushLobby = () => { if (table && table.isHost()) table.to("*", { k: "lobby", seats: net.seats, variant: net.variant }); };
    function hostStart() {
      if (people().length < 2) return say("Two players first. The Watcher fills the other seats.");
      const v = net.variant, keys = seatKeys(v), seats = {}, names = {};
      for (const k of keys) { seats[k] = net.seats[k] || WATCHER; names[k] = net.seats[k] ? table.nameOf(net.seats[k]) : "The Watcher"; }
      const setup = { mode: v.chaos ? "mystical" : "classical", opts: v, names, matchId: "sp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) };
      table.ref({ start: { game: GAME, setup, seats } }); // the server deals
    }
    function playing() {
      if (!alive() || !net.setup) return;
      const me = table.me.id, st = net.setup, v = st.opts, mine = Object.keys(net.seats).find((k) => net.seats[k] === me);
      const line = Object.keys(net.seats).map((k) => `${seatName(k, v)} ${esc(net.seats[k] === WATCHER ? "The Watcher" : st.names[k] || table.nameOf(net.seats[k]))}`).join(" · ");
      say(mine != null ? `You play ${seatName(mine, v)}. Fill the star tip opposite yours.` : "You're watching the pilgrimage.");
      ui(`<details class="fr-fold"><summary>⚔️ Star Pilgrimage · ${mine != null ? "you play " + seatName(mine, v) : "watching"} <span class="note">· tap for the table</span></summary>${top()}<div class="note">${line}</div>
        <div class="note">${v.chaos ? "Five-House Chaos" : `${v.players} pilgrims${v.rings ? " · Shifting Rings" : ""}`}</div>
        <div class="choices">${table.isHost() ? `<button class="c" type="button" id="sp-new">New game, same table</button>` : ""}<button class="c" type="button" id="sp-leave">Leave the table</button></div></details>`);
      if ($("sp-new")) $("sp-new").onclick = () => { table.ref({ reset: true }); net.setup = null; net.over = false; pushLobby(); toFrame({ t: "offline" }); seatScreen(); };
      $("sp-leave").onclick = () => practice();
    }
    function wire() {
      table.on("members", ({ members }) => {
        if (!table.isHost()) return;
        const ids = new Set(members.map((m) => m.id));
        if (!net.setup || net.over) for (const k of Object.keys(net.seats)) if (!ids.has(net.seats[k])) delete net.seats[k];
        pushLobby(); if (alive() && !net.setup) seatScreen();
      });
      table.on("host", (sn) => { if (net.setup) say("You're the host now. The pilgrimage carries on."); else { pushLobby(); seatScreen(); } });
      table.on("msg", ({ from, m }) => {
        if (!m || typeof m !== "object" || !alive()) return;
        if (table.isHost()) { if (m.k === "sit") { seatMember(from, m.seat == null ? null : String(m.seat)); pushLobby(); if (!net.setup) seatScreen(); } return; }
        if (from !== table.host) return;
        if (m.k === "lobby") { net.seats = m.seats || net.seats; net.variant = cleanVariant(m.variant); if (!net.setup) seatScreen(); }
      });
      table.on("ref", (x) => {
        if (!alive() || !x) return;
        if (x.error) return say(x.error === "not your turn" ? "Wait for your turn." : `The table says: ${x.error}.`);
        if (x.reset) { net.setup = null; net.over = false; toFrame({ t: "offline" }); return seatScreen(); }
        if (!x.setup || !x.s) return;
        const fresh = !net.setup || net.setup.matchId !== x.setup.matchId;
        net.setup = x.setup; net.seats = x.seats || net.seats; net.variant = cleanVariant(x.setup.opts);
        if (!x.s.result && x.turn !== net.turn && x.side != null && x.turn === x.side && !fresh) playCue("turn");
        net.turn = x.turn; net.over = !!x.s.result;
        toFrame({ t: "rstate", setup: x.setup, side: x.side, s: x.s, m: x.m, seq: x.seq, you: x.side != null ? seatName(String(x.side), cleanVariant(x.setup.opts)) : null });
        if (fresh) { music("battle"); playing(); }
      });
      table.on("close", () => { table = null; net = null; if (alive()) { toFrame({ t: "offline" }); practice("The table closed. You're back in practice."); } });
    }

    practice(ctx.arg && ctx.arg.mode === "call" ? null : undefined);
    if (ctx.arg && ctx.arg.mode === "call") callLobby();
  },
};
