// A Board Room game that ships as its own page (built in the game-suite project) and is shown in a frame (?embed=1).
// The same pattern as The Alchemist's Gambit (gambit/room.js), shared by every two-seat board game:
//   - Practice: pass-and-play, or against The Watcher, entirely inside the frame.
//   - In a call: two players sit as Sol (moves first) and Luna; everyone else watches. The host's client keeps the move
//     list and relays each move (net.js / tables.mjs). Engines are deterministic and every online game shares a seed, so
//     every frame replays the same list. The page side of this protocol is Arcade.embed (games/kit/arcade-core.js).
// Houses (arcade-wide rule, Frank 2026-11-29): play as a House you have joined; with all five joined, any House.
// Refereed games (cfg.referee: Essence Wells, Hexcraft, Grimoire Grid, the games with hidden information): the table
// server holds the real game (activity/referee.mjs) and sends each member only their own view, so no screen, the host's
// included, can read the other side's Snares, fog or spell words. Seating still goes through the host as above.
// Rewards: ✦ only, never 💎 (Board Room games pay no Essence). Every finished game is reported (window.onGameEnd
// contract) and recorded in Your Grimoire (rivals.js).
import { joinTable } from "../net.js";
import { joinPost } from "../live/post-table.js";
import { host } from "../hosts/index.js";
import { playCue } from "../chamber-sfx.js";
import { reportResult } from "../rivals.js";
import { gambitHouses } from "../gambit/room.js";
import { hearFrame } from "./arcade-voice.js";
import { isRanked, wagerView, wagerJoin, wagerResult, dealHtml, settledLine } from "./wager-client.js";
import { api } from "../discord.js";
import { BALANCE_GAMES } from "./balance.js";
import { freshDeal, offer as dealOffer, accept as dealAccept, clearSeat, agreed, agreedStake, waitingOn } from "./deal.js";

export const HN = { oracle: "🔮 Oracle Chamber", alchemist: "⚗️ Alchemist's House", observatory: "🔭 Observatory", seance: "🕯️ Séance Parlour", scriptorium: "🪶 Scriptorium" };
export const SIDE = { w: "☀️ Sol", b: "🌙 Luna" };
export const PAY = { win: 20, played: 8, practice: 5, watcherWin: 10 }; // ✦; a game must last MIN_MOVES to pay

/** The ✦ a finished game pays, or 0. p is the page's end payload (plus online, side, you). */
export function payFor(p, minMoves) {
  if (!p || (p.moves || 0) < minMoves) return 0;
  if (p.online) return p.side ? (p.winner === p.side ? PAY.win : PAY.played) : 0;
  if (p.vsAI) return p.you && p.winner === p.you ? PAY.watcherWin : PAY.practice;
  return PAY.practice;
}
/** May this player send this move? Only the player to move acts; anyone seated may resign their own side. */
export function mayAct(a, side, turn) {
  if (!side || !a || typeof a !== "object") return false;
  return a.type === "resign" ? a.c === side : side === turn;
}
/** Host: the options a game is set up with (each one limited to its listed choices). */
export function cleanOpts(options, picked) {
  const o = {};
  for (const opt of options || []) { const v = picked && picked[opt.key]; o[opt.key] = opt.choices.some(([x]) => x === v) ? v : opt.def; }
  return o;
}

/** Invite people to this table (playtest 03/12/2026): everyone in the call with the Chamber open who is not at the table,
 *  one tap each, plus Discord's own invite window for anyone else. Shared by framed.js and multi.js. */
export function inviteHtml(ctx, table, esc) {
  if (!ctx.invite) return "";
  const at = new Set((table.members || []).map((m) => m.id)), out = ctx.invite.people().filter((p) => !at.has(p.id)).slice(0, 8);
  return `<div class="group">Invite to this table</div><div class="choices">${out.map((p) => `<button class="c small" type="button" data-inv="${esc(p.id)}">📨 ${esc(p.name)}</button>`).join("")}<button class="c small" type="button" id="inv-discord">➕ Invite from Discord</button></div>${out.length ? "" : `<div class="note">Everyone in the Chamber in this call is already at the table.</div>`}`;
}
export function wireInvites(ctx, table, $, say, game) {
  if (!ctx.invite) return;
  $("ui").querySelectorAll("[data-inv]").forEach((b) => (b.onclick = () => { const ok = ctx.invite.send(b.dataset.inv, game); b.disabled = true; b.textContent = ok ? "✓ Invited" : "Not sent";
    if (ok) say(`Invitation sent. When they tap it, they come straight to this table.`); }));
  if ($("inv-discord")) $("inv-discord").onclick = () => ctx.invite.discord();
}

/**
 * Make a Chamber room for one framed game.
 * cfg: { id (room id), game (Board Room id), page ("games/<file>" without .html), label, emoji, blurb, prefix (matchId), referee,
 *        seats ({ w, b }: names of the two seats when they are not Sol and Luna, e.g. the Coven and the Wolf; w moves first),
 *        minMoves, options: [{ key, label, choices: [[value, label]], def }], practice (line), call (button note) }
 */
/** The folding table panel while a game is on (framed.js and multi.js share it). */
export const FOLD_CSS = `.fr-fold>summary{cursor:pointer;list-style:none;padding:6px 2px;font:600 13px var(--body);color:var(--gold2,#E2B04A)}.fr-fold>summary::-webkit-details-marker{display:none}.fr-fold[open]>summary .note{display:none}`;

/** Print edition Phase 1: one balance report per finished game (balance.js; summed at /api/balance?game=). Best effort. */
export function balanceBody(game, p) {
  if (!BALANCE_GAMES.includes(game) || !p || !p.matchId) return null;
  return { game, matchId: String(p.matchId), mode: p.mode || "classical", vs: p.online ? "people" : p.vsAI ? "ai" : "local",
    winner: p.winner || null, winnerHouse: p.winnerHouse || null, loserHouse: p.loserHouse || null, draw: !!p.draw, moves: p.moves || 0 };
}
function sendBalance(state, game, p) {
  const body = balanceBody(game, p);
  if (!body || !state.token) return;
  try { fetch(api("/api/balance"), { method: "POST", headers: { authorization: "Bearer " + state.token, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {}); } catch { /* offline */ }
}

export function framedRoom(cfg) {
  const PAGE = `${cfg.page}?embed=1`, cls = `framed-${cfg.id}`, min = cfg.minMoves || 10, SEAT = cfg.seats || SIDE;
  const CSS = () => `
.table.framed{padding:0;overflow:hidden;background:#07050f}
.table.framed iframe{border:0;width:100%;height:100%;min-height:560px;display:block;background:#07050f}
${FOLD_CSS}
`;
  const styleOnce = () => { if (document.getElementById("fr-style")) return; const s = document.createElement("style"); s.id = "fr-style"; s.textContent = CSS(); document.head.append(s); };
  return {
    id: cfg.id, label: cfg.label, emoji: cfg.emoji, row: "board", blurb: cfg.blurb,
    open(ctx) {
      const { $, esc, say, ui, cap, clearReading, state, saveProgress, showStats, greet, award, tableEl } = ctx;
      styleOnce(); clearReading(); cap(`${cfg.emoji} ${cfg.label}`);
      tableEl.className = `table framed ${cls}`;
      tableEl.innerHTML = `<iframe title="${esc(cfg.label)}" src="${PAGE}"></iframe>`;
      const frame = tableEl.querySelector("iframe");
      hearFrame(frame); // the game's own chatter is spoken (arcade-voice.js)
      if (ctx.arg && ctx.arg.vsai) frame.addEventListener("load", () => toFrameSoon({ t: "vsai" }), { once: true }); // Quick game: straight into a game against The Watcher
      const toFrameSoon = (m) => setTimeout(() => toFrame(m), 60);
      const alive = () => tableEl.classList.contains(cls) && tableEl.contains(frame);
      const toFrame = (m) => { try { frame.contentWindow.postMessage({ ag: 1, ...m }, location.origin); } catch (e) { /* frame gone */ } };
      const houses = () => gambitHouses(state.prog, host().id, state.scholar);
      let table = null, net = null, myHouse = houses()[0], mode = "mystical", opts = cleanOpts(cfg.options, {});
      const paid = new Set(), joined = new Set();
      // Ranked: launched in #⚔️-battle-grounds (Kael). The table carries the stake; the Worker keeps the House points (wagers.js).
      const post = cfg.referee && ctx.arg && ctx.arg.post && ctx.livePost ? ctx.arg.post : null; // play by post (src/live/bypost.js)
      const ranked = !post && isRanked(); let wv = null;
      const music = (m) => dispatchEvent(new CustomEvent("chamber:music", { detail: { mode: m } })); // Battle Grounds vs Board Room music

      // ---- frame -> room ----
      function onMsg(e) {
        if (!alive()) return window.removeEventListener("message", onMsg);
        if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
        const d = e.data; if (!d || d.ag !== 1) return;
        if (d.t === "end") return ended(d.payload || {});
        if (!table || !net || !net.setup) return;
        if (d.t === "turn") { if (!d.over && d.turn !== net.turn && net.seats && net.seats[d.turn] === table.me.id) playCue("turn");
          net.turn = d.turn; net.over = !!d.over; return; }
        if (cfg.referee) { if (d.t === "act") table.ref({ move: d.a }); else if (d.t === "desync") table.ref({ sync: true }); return; }
        if (d.t === "act") { if (table.isHost()) hostAct(table.me.id, d.a, true); else table.up({ k: "act", a: d.a }); net.turn = d.turn; net.over = !!d.over; return; }
        if (d.t === "desync") { if (table.isHost()) syncFrame(); else table.up({ k: "sync?" }); }
      }
      window.addEventListener("message", onMsg);
      const watch = setInterval(() => { if (!alive()) { clearInterval(watch); window.removeEventListener("message", onMsg); if (table) { table.leave(); table = null; } } }, 1500);

      function ended(p) {
        console.info("arcade:gameend", p); // the arcade end-of-game contract
        { const fold = document.querySelector("#ui .fr-fold"); if (fold) fold.open = true; } // the game is over: show the table's buttons again
        dispatchEvent(new CustomEvent("chamber:gameover", { detail: { game: cfg.game } }));
        if (!p.matchId || paid.has(p.matchId)) return; paid.add(p.matchId);
        if (String(p.matchId).startsWith("post-")) { const had = (state.prog.postPaid ||= []); if (had.includes(p.matchId)) return; state.prog.postPaid = [...had, p.matchId].slice(-40); } // a finished post game can be opened again: it pays once
        if (p.online && p.side && net && net.setup && net.setup.ranked && joined.has(net.setup.matchId)) wagerResult(state, { matchId: net.setup.matchId, result: p.draw ? "draw" : p.winner === p.side ? "win" : "loss" })
          .then((r) => { const l = settledLine(r); if (l && alive()) setTimeout(() => say(l), 2500); if (r && !r.error) wv = r; });
        const rv = record(p);
        if ((p.moves || 0) >= min) sendBalance(state, cfg.game, p);
        if ((p.moves || 0) < min) return say(`A short game. ${min} moves or more and the Board Room pays ✦.`);
        const xp = payFor(p, min); if (!xp) return;
        award(xp, 0); saveProgress(); showStats();
        const won = p.online ? p.winner === p.side : p.vsAI && p.you && p.winner === p.you;
        say((won ? `A win for the ${p.online ? "table" : "practice book"}. +${xp} ✦.` : p.draw ? `A draw. +${xp} ✦ for the game.` : `+${xp} ✦ for the game.`) + (rv && rv.line ? " " + rv.line : ""));
      }
      /** Wins and losses for Your Grimoire (rivals.js): people in a call, practice against The Watcher, or one screen. */
      function record(p) {
        const res = p.draw ? "draw" : null;
        if (p.online) {
          if (!p.side || !net || !net.setup) return null; // watchers keep no record
          const other = p.side === "w" ? "b" : "w", id = net.seats[other];
          if (!id) return null;
          return reportResult(ctx, { game: cfg.game, matchId: p.matchId, vs: "people", result: res || (p.winner === p.side ? "win" : "loss"),
            opponents: [{ id, name: net.setup.names[other] || table?.nameOf(id), house: net.setup.mode === "mystical" ? net.setup.houses[other] : null }] });
        }
        if (p.vsAI) return reportResult(ctx, { game: cfg.game, matchId: p.matchId, vs: "ai", result: res || (p.you && p.winner === p.you ? "win" : "loss") });
        return reportResult(ctx, { game: cfg.game, matchId: p.matchId, vs: "local", result: "draw" });
      }

      // ---- practice ----
      function practice(line) { music("board");
        if (table) { table.leave(); table = null; net = null; toFrame({ t: "offline" }); }
        say(line || cfg.practice || `Practice here as long as you like, ${state.name}: pass-and-play on one screen, or take on The Watcher.`);
        ui(`<div class="cx-top"><b>${cfg.emoji} ${esc(cfg.label)}</b> · practice</div>
          <div class="choices col"><button class="c main" type="button" id="fr-call"><b>⚔️ Play someone in this call</b><br><small>Two players sit as ${SEAT.w.replace(/^\S+ /, "")} and ${SEAT.b.replace(/^\S+ /, "")}; everyone else in the call watches.</small></button></div>
          <div class="note">Choose Classic or Mystical, pass-and-play or The Watcher, beside the board. Finished games of ${min} moves or more pay ✦, never 💎 Essence.</div>
          <div class="choices"><button class="c" type="button" id="fr-br">♟️ The Board Room</button><button class="c" type="button" id="back">✦ Back</button></div>`);
        $("fr-call").onclick = callLobby; $("fr-br").onclick = () => ctx.go("boardroom"); $("back").onclick = () => { leave(); greet(); };
      }
      function leave() { if (table) table.leave(); table = null; net = null; }

      // ---- in a call ----
      /** The ribbon over the board: your seat, and your House in Mystical games. */
      const youLabel = (side, m, house) => SEAT[side] + (m === "mystical" && HN[house] ? " · " + HN[house] : "");
      const top = () => `<div class="cx-top">⚔️ ${esc(cfg.label)} table · ${table ? table.members.length : 0} in the call${table && table.host ? ` · host ${esc(table.nameOf(table.host))}` : ""}</div>`;
      async function callLobby() {
        if (!table) {
          say("Setting out the board…"); ui(`<div class="note">Joining the call's table…</div>`);
          try { table = post ? await joinPost(post, ctx.livePost) : await joinTable(cfg.game, state); net = { seats: { w: null, b: null }, houses: { w: null, b: null }, mode, opts, stake: 0, deal: freshDeal(), setup: null, acts: [], known: new Set(), turn: "w", over: false }; wire(); }
          catch (e) { table = null; return practice(e.message || "Head-to-head games need a Discord voice call."); }
          if (ranked) wagerView(state).then((v) => { wv = v; if (alive() && net && !net.setup) seatScreen(); });
          net.known = new Set(table.members.map((m) => m.id));
        }
        if (!alive()) return leave();
        if (table.post) return void table.ref({ sync: true });
        net.setup && !net.over ? playing() : seatScreen();
      }
      const optLine = () => (cfg.options || []).map((o) => `${o.label}: ${(o.choices.find(([v]) => v === net.opts[o.key]) || [, ""])[1]}`).join(" · ");
      function seatScreen() {
        if (!table || !alive()) return;
        const isHost = table.isHost(), me = table.me.id, mine = ["w", "b"].find((s) => net.seats[s] === me), hs = houses();
        if (!hs.includes(myHouse)) myHouse = hs[0];
        if (ranked) music("battle"); // Ranked on: the Battle Grounds plays inside the Board Room (Frank 03/12/2026)
        const seatNames = { w: net.seats.w ? table.nameOf(net.seats.w) : SEAT.w, b: net.seats.b ? table.nameOf(net.seats.b) : SEAT.b }, ready = net.seats.w && net.seats.b && (!ranked || agreed(net.deal));
        say(isHost ? `You're hosting, ${state.name}. Two seats: ${SEAT.w} moves first. Start when both are taken.` : `Take a seat or watch. ${table.nameOf(table.host)} starts the game.`);
        const seat = (s) => { const who = net.seats[s]; return `<button class="c${who === me ? " main" : ""}" type="button" data-seat="${s}"><b>${SEAT[s]}</b> <span class="note">${who ? esc(table.nameOf(who)) + (net.mode === "mystical" && net.houses[s] ? " · " + HN[net.houses[s]] : "") : "empty"}</span></button>`; };
        const optsUi = isHost ? (cfg.options || []).map((o) => `<div class="choices">${o.choices.map(([v, l]) => `<button class="c${net.opts[o.key] === v ? " main" : ""}" type="button" data-opt="${o.key}" data-v="${esc(JSON.stringify(v))}">${esc(l)}</button>`).join("")}</div>`).join("")
          : (cfg.options || []).length ? `<div class="note">${esc(optLine())}</div>` : "";
        ui(`${top()}<div class="choices col">${seat("w")}${seat("b")}</div>
          <label>Your House for Mystical games<select id="fr-house">${hs.map((h) => `<option value="${h}"${h === myHouse ? " selected" : ""}>${HN[h]}</option>`).join("")}</select></label>
          ${hs.length < 5 ? `<div class="note">You play as a House you have joined. Join all five and every House opens.</div>` : ""}
          ${isHost ? `<div class="choices"><button class="c${net.mode === "classical" ? " main" : ""}" type="button" data-mode="classical">Classic</button><button class="c${net.mode === "mystical" ? " main" : ""}" type="button" data-mode="mystical">Mystical</button></div>` : `<div class="note">Mode: ${net.mode === "mystical" ? "Mystical (House powers)" : "Classic (standard rules)"}</div>`}
          ${optsUi}
          ${ranked ? dealHtml({ deal: net.deal, mine, view: wv, esc, names: seatNames, sameHouse: !!(net.houses.w && net.houses.w === net.houses.b) }) : ""}
          <div class="choices">${isHost ? `<button class="c main" type="button" id="fr-start" ${ready ? "" : "disabled"}>${cfg.emoji} Start</button>` : ""}${mine ? `<button class="c" type="button" id="fr-stand">Stand up</button>` : ""}<button class="c" type="button" id="fr-leave">Leave the table</button></div>
          ${inviteHtml(ctx, table, esc)}`);
        wireInvites(ctx, table, $, say, { room: cfg.id, label: `${cfg.emoji} ${cfg.label}` });
        $("fr-house").onchange = (e) => { myHouse = e.target.value; if (mine) sit(mine); };
        $("ui").querySelectorAll("[data-seat]").forEach((b) => (b.onclick = () => sit(b.dataset.seat)));
        $("ui").querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { net.mode = mode = b.dataset.mode; pushLobby(); seatScreen(); }));
        $("ui").querySelectorAll("[data-opt]").forEach((b) => (b.onclick = () => { net.opts = opts = cleanOpts(cfg.options, { ...net.opts, [b.dataset.opt]: JSON.parse(b.dataset.v) }); pushLobby(); seatScreen(); }));
        $("ui").querySelectorAll("[data-offer]").forEach((b) => (b.onclick = () => wager({ k: "offer", amount: +b.dataset.offer || 0 })));
        if ($("fr-accept")) $("fr-accept").onclick = () => wager({ k: "accept" });
        if ($("fr-start")) $("fr-start").onclick = hostStart;
        if ($("fr-stand")) $("fr-stand").onclick = () => sit(null);
        $("fr-leave").onclick = () => practice();
        toFrame({ t: "lobby", you: mine ? youLabel(mine, net.mode, net.houses[mine] || myHouse) : null }); // the frame puts its practice board away (playtest 03/12/2026)
      }
      /** Your side of the wager: the host applies it, everyone else sends it to the host. */
      function wager(m) {
        if (table.isHost()) { hostWager(table.me.id, m); pushLobby(); seatScreen(); } else table.up(m);
      }
      function hostWager(from, m) {
        const s = ["w", "b"].find((x) => net.seats[x] === from); if (!s || (net.setup && !net.over)) return;
        net.deal = m.k === "offer" ? dealOffer(net.deal, s, m.amount) : m.k === "accept" ? dealAccept(net.deal, s) : net.deal;
      }
      function sit(side) {
        if (table.isHost()) { seatMember(table.me.id, side, myHouse); pushLobby(); seatScreen(); }
        else table.up({ k: "sit", side, house: myHouse });
      }
      function seatMember(id, side, house) {
        if (net.setup && !net.over) return;
        if (side && net.seats[side] && net.seats[side] !== id) return; // taken
        for (const s of ["w", "b"]) if (net.seats[s] === id) { net.seats[s] = null; net.houses[s] = null; net.deal = clearSeat(net.deal, s); }
        if (side === "w" || side === "b") { net.seats[side] = id; net.houses[side] = HN[house] ? house : "oracle"; net.deal = clearSeat(net.deal, side); }
      }
      const pushLobby = () => { if (table && table.isHost()) table.to("*", { k: "lobby", seats: net.seats, houses: net.houses, mode: net.mode, opts: net.opts, deal: net.deal }); };
      const snap = () => table.snap({ seats: net.seats, houses: net.houses, mode: net.mode, opts: net.opts, setup: net.setup, acts: net.acts });
      function hostStart() {
        if (!net.seats.w || !net.seats.b) return say("Two players first.");
        if (ranked && !agreed(net.deal)) return say(waitingOn(net.deal, { w: table.nameOf(net.seats.w), b: table.nameOf(net.seats.b) }));
        if (ranked && net.houses.w === net.houses.b) return say("Ranked games are House against House: the two seats need different Houses. Turn Ranked off in the Board Room to play anyone.");
        net.setup = { mode: net.mode, houses: { ...net.houses }, opts: cleanOpts(cfg.options, net.opts), seed: Math.floor(Math.random() * 2 ** 31),
          names: { w: table.nameOf(net.seats.w), b: table.nameOf(net.seats.b) }, matchId: `${cfg.prefix}-` + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8), ...(ranked ? { ranked: true, stake: agreedStake(net.deal) || 0 } : {}) };
        net.acts = []; net.turn = "w"; net.over = false;
        if (cfg.referee) { const { seed, ...setup } = net.setup; net.setup = null; return table.ref({ start: { game: cfg.game, setup, seats: net.seats } }); } // the server deals
        table.to("*", { k: "start", setup: net.setup, seats: net.seats }); snap(); syncFrame(); playing();
      }
      /** Host: take a move from a player, relay it to everyone, and save the game. */
      function hostAct(from, a, mine) {
        if (!net.setup || net.over) return;
        const side = ["w", "b"].find((s) => net.seats[s] === from);
        if (!mayAct(a, side, net.turn)) return;
        const seq = net.acts.length; net.acts.push(a);
        table.to("*", { k: "act", a, seq }); snap();
        if (!mine) toFrame({ t: "act", a, seq });
      }
      function syncFrame() { music("battle"); const s = ["w", "b"].find((x) => net.seats[x] === table.me.id) || null; toFrame({ t: "setup", setup: net.setup, side: s, acts: net.acts, you: s ? youLabel(s, net.setup.mode, net.setup.houses[s]) : null }); }
      function playing() {
        if (!alive()) return;
        const me = table.me.id, side = ["w", "b"].find((s) => net.seats[s] === me), st = net.setup, myst = st.mode === "mystical";
        if (st.ranked && side && !joined.has(st.matchId)) { joined.add(st.matchId); const other = side === "w" ? "b" : "w";
          wagerJoin(state, { matchId: st.matchId, game: cfg.game, amount: st.stake || 0, house: st.houses[side], opp: net.seats[other] })
            .then(async (r) => { if (r && r.error && st.stake) { const why = r.error; r = await wagerJoin(state, { matchId: st.matchId, game: cfg.game, amount: 0, house: st.houses[side], opp: net.seats[other] }); // can't cover it: play on the books unstaked, and the match is void for stakes
                if (r && !r.error && alive()) say(`Kael: you can't stake ${st.stake} (${why}). You play unstaked, so neither stake is taken.`); }
              if (r && r.error) { joined.delete(st.matchId); if (alive()) say(`Kael: this match is not on the books for you (${r.error}). It plays unranked.`); } else if (r) wv = r; }); }
        say(side ? `You play ${SEAT[side]}${myst ? " for the " + HN[st.houses[side]] : ""}. Play on the board.` : `You're watching ${esc(st.names.w)} (${SEAT.w}) against ${esc(st.names.b)} (${SEAT.b}).`);
        // The panel folds to one line once the game starts (playtest 03/12/2026: the board needs the room); tap it to open.
        ui(`<details class="fr-fold"><summary>⚔️ ${esc(cfg.label)} · ${SEAT.w} ${esc(st.names.w)} vs ${SEAT.b} ${esc(st.names.b)} <span class="note">· tap for the table</span></summary>${top()}<div class="note">${SEAT.w} ${esc(st.names.w)}${myst ? " · " + HN[st.houses.w] : ""} vs ${SEAT.b} ${esc(st.names.b)}${myst ? " · " + HN[st.houses.b] : ""}</div>
          ${(cfg.options || []).length ? `<div class="note">${esc(optLine())}</div>` : ""}
          <div class="choices">${table.isHost() ? `<button class="c" type="button" id="fr-new">New game, same table</button>` : ""}<button class="c" type="button" id="fr-leave">Leave the table</button></div></details>`);
        if ($("fr-new")) $("fr-new").onclick = () => { if (cfg.referee) table.ref({ reset: true }); net.setup = null; net.acts = []; net.over = false; net.deal = freshDeal(); pushLobby(); table.to("*", { k: "reset" }); toFrame({ t: "offline" }); seatScreen(); };
        $("fr-leave").onclick = () => practice();
      }
      function wire() {
        table.on("members", ({ members }) => {
          if (!table.isHost()) return;
          const ids = new Set(members.map((m) => m.id));
          if (!net.setup || net.over) for (const s of ["w", "b"]) if (net.seats[s] && !ids.has(net.seats[s])) { net.seats[s] = null; net.houses[s] = null; net.deal = clearSeat(net.deal, s); }
          const fresh = members.filter((m) => !net.known.has(m.id)).map((m) => m.id); net.known = ids;
          pushLobby();
          if (net.setup && fresh.length && !cfg.referee) table.to(fresh, { k: "sync", setup: net.setup, seats: net.seats, acts: net.acts });
          if (alive() && !net.setup) seatScreen();
        });
        table.on("host", (sn) => { // the old host left: this client keeps the game now
          if (sn) Object.assign(net, { seats: sn.seats || net.seats, houses: sn.houses || net.houses, mode: sn.mode || net.mode, opts: sn.opts || net.opts, setup: sn.setup || null, acts: sn.acts || [] });
          net.known = new Set(table.members.map((m) => m.id));
          if (cfg.referee) { if (net.setup) say("You're the host now. The game carries on."); else { pushLobby(); seatScreen(); } return; }
          if (net.setup) { syncFrame(); say("You're the host now. The game carries on."); playing(); } else { pushLobby(); seatScreen(); }
        });
        table.on("msg", ({ from, m }) => {
          if (!m || typeof m !== "object" || !alive()) return;
          if (table.isHost()) {
            if (m.k === "sit") { seatMember(from, m.side === "w" || m.side === "b" ? m.side : null, String(m.house || "")); pushLobby(); if (!net.setup) seatScreen(); }
            else if (m.k === "act") hostAct(from, m.a, false);
            else if (m.k === "offer" || m.k === "accept") { hostWager(from, m); pushLobby(); if (!net.setup) seatScreen(); }
            else if (m.k === "sync?" && net.setup) table.to(from, { k: "sync", setup: net.setup, seats: net.seats, acts: net.acts });
            return;
          }
          if (from !== table.host) return;
          if (m.k === "lobby") { net.seats = m.seats || net.seats; net.houses = m.houses || net.houses; net.mode = m.mode || net.mode; net.opts = m.opts || net.opts; net.deal = m.deal || freshDeal(); if (!net.setup) seatScreen(); }
          else if (m.k === "start" || m.k === "sync") { net.setup = m.setup; net.seats = m.seats || net.seats; net.acts = m.acts || []; net.over = false; syncFrame(); playing(); }
          else if (m.k === "act") { if (net.setup) { if (m.seq === net.acts.length) net.acts.push(m.a); toFrame({ t: "act", a: m.a, seq: m.seq }); } }
          else if (m.k === "reset") { net.setup = null; net.acts = []; net.deal = freshDeal(); toFrame({ t: "offline" }); seatScreen(); }
        });
        if (cfg.referee) table.on("ref", (x) => {
          if (!alive() || !x) return;
          if (x.error) return say(x.error === "not your turn" ? "Wait for your turn." : `The table says: ${x.error}.`);
          if (x.reset) { net.setup = null; net.over = false; toFrame({ t: "offline" }); return seatScreen(); }
          if (!x.setup || !x.s) return;
          const fresh = !net.setup || net.setup.matchId !== x.setup.matchId;
          net.setup = x.setup; net.seats = x.seats || net.seats;
          const turn = x.turn || x.s.turn;
          if (!x.s.result && turn !== net.turn && x.side && turn === x.side && !fresh) playCue("turn");
          net.turn = turn; net.over = !!x.s.result;
          toFrame({ t: "rstate", setup: x.setup, side: x.side, s: x.s, m: x.m, seq: x.seq, you: x.side ? youLabel(x.side, x.setup.mode, (x.setup.houses || {})[x.side]) : null });
          if (fresh) { music("battle"); playing(); }
        });
        table.on("close", () => { table = null; net = null; if (alive()) { toFrame({ t: "offline" }); practice("The table closed. You're back in practice."); } });
      }

      practice(ctx.arg && ctx.arg.mode === "call" ? null : undefined);
      if (post) { // the first message carries the whole game, so the page must be there to hear it
        say("Setting out the board…"); frame.addEventListener("load", () => { if (alive()) callLobby(); }, { once: true });
      } else if (ctx.arg && ctx.arg.mode === "call") callLobby();
    },
  };
}
