// Decks of Fate with friends (Phases 3 and 4): two players in the same Discord call, on the Chamber's shared tables
// (../net.js, server tables.mjs). Only in the 🎭 Party Room, like every other multiplayer mode.
// - friendFestival: a Festival between two players. The host's client runs the game (logic.js friendMove/friendAdvance)
//   and plays side "you"; the first other player plays side "ai". Each gets only their own view (logic.js viewFor).
//   Both press Ready to raise the curtain, both press Flip for each slot, both press Next after the audience votes.
// - tradeTable: card-for-card trades. Each player offers 1 to 3 of their tradeable cards; when the offers are the same
//   size both accept, and each client applies its own half (trade.js). Any change to an offer clears both acceptances.
import { HOUSES, BY_ID, VENUE } from "./cards.js";
import { EVENTS, TIMES } from "./events.js";
import { newFestival, friendMove, friendAdvance, viewFor, swapSides, settleFriend, eventText, maxChanges, maxSpells, debunksLeft, ev, isPerformer, SLOT_NAMES, LENGTHS } from "./logic.js";
import { deckShapeErrors } from "./collection.js";
import { tradeList, tradesLeft, giveError, applyTrade, freshDeal, setOffer, acceptDeal, agreed, matched, MAX_GIVE, TRADES_A_DAY } from "./trade.js";
import { stageHtml, cardHtml } from "./scene.js";
import * as sfx from "./sfx.js";
import { joinTable } from "../net.js";

const otherOf = (t) => (t.members.find((m) => m.id !== t.host) || {}).id || null;

/** A Festival against a friend. deck: { house, cards } (the player's chosen deck). */
export async function friendFestival(ctx, { look, deck, back }) {
  const { $, esc, say, ui, cap, state, saveProgress, showStats, award, tableEl, clearReading } = ctx;
  let T = null, G = null, V = null, sel = null, days = 3, theirDeck = null, n = 0, settled = -1, log = [];
  const gone = () => state.inRoom !== "fate" || !T;
  const foe = () => { if (!T) return "your friend"; const id = T.isHost() ? otherOf(T) : T.host; return id ? T.nameOf(id) : "your friend"; };
  const amPlayer = () => T && (T.isHost() || T.me.id === otherOf(T));
  function quit() { if (T) { const t = T; T = null; t.leave(); } G = null; V = null; back(); }

  cap("👥 A Festival with a friend"); say("Setting up the Festival grounds for two…");
  try { T = await joinTable("fate", state); } catch (e) { T = null; back(); return say(`The table won't set: ${e.message}`); }
  T.on("msg", ({ from, m }) => { if (gone()) return quit(); onMsg(from, m); });
  T.on("members", () => { if (gone()) return quit();
    if (T.isHost() && !otherOf(T)) { if (G) say(`${foe()} left. The Festival is off.`); G = null; V = null; theirDeck = null; }
    if (!T.isHost()) T.up({ k: "deck", deck });
    paint(); });
  T.on("host", () => { if (gone()) return quit(); G = null; V = null; theirDeck = null; say("The host left, so the table is yours now."); paint(); });
  T.on("close", () => { if (state.inRoom === "fate") say("The table connection closed."); T = null; back(); });
  if (!T.isHost()) T.up({ k: "deck", deck });
  say(T.isHost() ? "You've set the Festival grounds. When a friend in the call opens Decks of Fate and presses Festival with a friend, pick a length." : `You join ${foe()}'s Festival.`);
  paint();

  // ---- host ----
  function start() {
    if (!T?.isHost() || !otherOf(T) || !theirDeck) return; n++; log = [];
    G = newFestival({ you: deck.house, youCards: deck.cards, ai: theirDeck.house, aiCards: theirDeck.cards, level: 2, days });
    sfx.shuffle(); send({ step: "start" });
  }
  function send(a) {
    if (!T?.isHost() || !G) return; const opp = otherOf(T);
    if (opp) T.to([opp], { k: "st", v: viewFor(G, "ai"), a: a ? swapSides(a) : null, n });
    show(viewFor(G, "you"), a);
  }
  function hostMove(s, m, from) {
    const r = friendMove(G, s, m);
    if (r !== "ok") { if (from) T.to([from], { k: "err", e: r }); else { say(`Not now: ${r}.`); paint(); } return; }
    const a = friendAdvance(G); send(a || { step: "move", side: s, a: m.a });
  }
  function onMsg(from, m) {
    if (!m || typeof m !== "object") return;
    if (T.isHost()) {
      if (from !== otherOf(T)) return;
      if (m.k === "deck" && m.deck && !G) { const bad = deckShapeErrors(m.deck.cards || []); theirDeck = bad.length || !HOUSES[m.deck.house] ? null : { house: m.deck.house, cards: m.deck.cards.slice(0, 20) }; paint(); }
      if (m.k === "mv" && G) hostMove("ai", m.m, from);
      return;
    }
    if (from !== T.host) return;
    if (m.k === "st") { if (m.n !== n) { n = m.n; log = []; } show(m.v, m.a); }
    else if (m.k === "err") { say(`Not now: ${m.e}.`); paint(); }
  }
  const move = (m) => { if (!T) return; if (T.isHost()) hostMove("you", m); else T.up({ k: "mv", m }); };

  // ---- drawing ----
  function show(v, a) {
    V = v; const step = a?.step, who = (s) => (s === "you" ? "You" : foe());
    if (step === "start") { sfx.bell(); sfx.curtain(); log.push({ text: `☀ Day 1: ${VENUE[V.venue].name}. The Event is ${EVENTS[V.event].num} ${EVENTS[V.event].name}.` }); }
    if (step === "curtain") { sfx.curtain(); }
    if (step === "day") { sfx.bell(); log.push({ text: `☀ Day ${V.day + 1}: ${VENUE[V.venue].name}. The Event is ${EVENTS[V.event].num} ${EVENTS[V.event].name}.` }); }
    if (step === "move" && a.side === "ai" && a.a === "debunk") { sfx.call(); log.push({ side: "ai", text: `🔍 ${foe()} calls a Debunk!` }); }
    if (step === "move" && a.side === "you" && a.a === "debunk") sfx.call();
    if (step === "flip" && a.out) { sfx.flip(); for (const e of a.out.events) { log.push({ side: e.side, text: `${e.side ? who(e.side) + ": " : ""}${e.text}` });
      if (e.kind === "exposed") sfx.exposed(); else if (e.kind === "accident") sfx.accident(); else if (e.kind === "spell") sfx.spell(); } }
    if (a?.res) { const r = a.res; sfx.applause(r.final.you); setTimeout(() => sfx.laurel(r.winner === "you"), 800);
      log.push({ text: `🏅 ${TIMES[r.show].name}: ${r.final.you}–${r.final.ai} seats. ${r.winner ? (r.winner === "you" ? "You win the show" : foe() + " wins the show") : "Tie"}.` }); }
    draw(a?.res ? { seatWin: a.res.seatWin } : a?.out ? { fx: { slot: a.out.slot } } : {});
    if (V.over) return end();
    paint();
  }
  function draw(o = {}) { if (!V) return; tableEl.className = "table fate"; tableEl.innerHTML = stageHtml(V, { look: look(), hostName: foe(), hostEmoji: HOUSES[V.ai.house].emoji, ...o }); }
  const logHtml = () => (log.length ? `<div class="df-log" id="df-log">${log.slice(-12).map((l) => `<div class="${l.side || ""}">${esc(l.text)}</div>`).join("")}</div>` : "");
  const leave = `<div class="choices"><button class="c small" type="button" id="df-fleave">Leave the table</button></div>`;
  function paint() {
    if (!T) return; clearReading();
    const wire = () => { $("df-fleave").onclick = quit; const el = $("df-log"); if (el) el.scrollTop = el.scrollHeight; };
    if (!amPlayer()) { ui(`<div class="note">Two players already hold this Festival (${esc(T.nameOf(T.host))} and ${esc(T.nameOf(otherOf(T)))}). Decks of Fate is for two.</div>${leave}`); return wire(); }
    if (!V) {
      if (T.isHost()) {
        const opp = otherOf(T);
        ui(!opp ? `<div class="note">⏳ Waiting for a friend. In the same call they open the Chamber's 🎭 Party Room, then Decks of Fate, then 👥 Festival with a friend.</div>${leave}`
          : `<div class="note">${esc(T.nameOf(opp))} is here${theirDeck ? ` with the ${HOUSES[theirDeck.house].emoji} ${esc(HOUSES[theirDeck.house].name)} deck` : ", choosing a deck"}. You play ${HOUSES[deck.house].emoji} ${esc(HOUSES[deck.house].name)}.</div>
            <div class="group">Festival length</div><div class="choices">${LENGTHS.map((d) => `<button class="c${d === days ? " on main" : ""}" type="button" data-fd="${d}">${d} days</button>`).join("")}</div>
            <div class="choices"><button class="c main" type="button" id="df-fgo" ${theirDeck ? "" : "disabled"}>🎪 Open the Festival</button></div>${leave}`);
        $("ui").querySelectorAll("[data-fd]").forEach((b) => (b.onclick = () => { days = +b.dataset.fd; sfx.click(); paint(); }));
        const go = $("df-fgo"); if (go) go.onclick = start;
      } else ui(`<div class="note">⏳ Waiting for ${esc(T.nameOf(T.host))} to open the Festival. You bring the ${HOUSES[deck.house].emoji} ${esc(HOUSES[deck.house].name)} deck.</div>${leave}`);
      return wire();
    }
    const Y = V.you, rd = V.rd || {}, top = `<div class="cx-top">🎴 Day ${V.day + 1} of ${V.days} · ${TIMES[V.show].emoji} ${TIMES[V.show].name} · 🏅 You ${Y.laurels} – ${V.ai.laurels} ${esc(foe())}</div>`;
    if (V.phase === "break") {
      cap(`🎴 ${TIMES[V.show].emoji} ${TIMES[V.show].name} show`);
      if (rd.you) { ui(`${top}<div class="note">✓ You're ready. ${rd.ai ? "" : `⏳ Waiting for ${esc(foe())}…`}</div><div class="choices"><button class="c" type="button" id="df-unready">✋ Wait, I want to change something</button></div>${logHtml()}${leave}`);
        $("df-unready").onclick = () => move({ a: "unready" }); return wire(); }
      const chg = maxChanges(V) - Y.changes, spl = maxSpells(V) - Y.spells.length;
      const hand = Y.hand.map((id, i) => `<button class="df-pick${sel === i ? " sel" : ""}" type="button" data-i="${i}">${cardHtml(id, { small: true })}</button>`).join("");
      let act = ""; const k = sel != null && BY_ID[Y.hand[sel]];
      if (k?.type === "performer") act = `<div class="choices">${SLOT_NAMES.map((nm, s) => `<button class="c" type="button" data-st="${s}">${nm}</button>`).join("")}</div>`;
      if (k?.type === "gear") act = `<div class="choices"><button class="c" type="button" id="df-wear" ${chg > 0 ? "" : "disabled"}>🧥 Wear ${esc(k.name)} · ${chg} left</button></div>`;
      if (k?.type === "spell") act = `<div class="choices">${SLOT_NAMES.map((nm, s) => `<button class="c" type="button" data-sp="${s}" ${spl > 0 ? "" : "disabled"}>✨ ${nm}</button>`).join("")}</div>`;
      const staged = [0, 1, 2].map((s) => (Y.stage[s] ? `<button class="c small" type="button" data-un="${s}">↩ ${SLOT_NAMES[s]}: ${esc(BY_ID[Y.stage[s].id].name)}</button>` : "")).join("")
        + Y.spells.map((x, j) => `<button class="c small" type="button" data-us="${j}">↩ ✨ ${esc(BY_ID[x.id].name)}</button>`).join("");
      const pred = [0, 1, 2].filter((s) => Y.stage[s] && BY_ID[Y.stage[s].id].trick === "predict").map((s) => `<div class="choices"><span class="note">🔭 ${esc(foe())}'s Finale a hoax?</span><button class="c${Y.stage[s].guess === true ? " on main" : ""}" type="button" data-pg="${s}:1">Yes</button><button class="c${Y.stage[s].guess === false ? " on main" : ""}" type="button" data-pg="${s}:0">No</button></div>`).join("");
      const full = Y.stage.every(Boolean) || !Y.hand.some(isPerformer);
      say(`${TIMES[V.show].name} at ${VENUE[V.venue].name}. ${eventText(V)}.${rd.ai ? ` ${foe()} is ready.` : ""}`);
      ui(`${top}<div class="df-hand">${hand}</div>${act}${staged ? `<div class="choices">${staged}</div>` : ""}${pred}
        <div class="choices"><button class="c main" type="button" id="df-ready" ${full ? "" : "disabled"}>🎭 Ready</button><button class="c" type="button" id="df-auto">🪄 Stage it for me</button></div>${logHtml()}${leave}`);
      $("ui").querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { sel = sel === +b.dataset.i ? null : +b.dataset.i; sfx.click(); paint(); }));
      $("ui").querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => { const i = sel; sel = null; sfx.place(+b.dataset.st); move({ a: "stage", i, slot: +b.dataset.st }); }));
      $("ui").querySelectorAll("[data-sp]").forEach((b) => (b.onclick = () => { const i = sel; sel = null; sfx.spell(); move({ a: "cast", i, slot: +b.dataset.sp }); }));
      $("ui").querySelectorAll("[data-un]").forEach((b) => (b.onclick = () => { sel = null; sfx.unplace(); move({ a: "unstage", slot: +b.dataset.un }); }));
      $("ui").querySelectorAll("[data-us]").forEach((b) => (b.onclick = () => { sel = null; sfx.unplace(); move({ a: "uncast", k: +b.dataset.us }); }));
      $("ui").querySelectorAll("[data-pg]").forEach((b) => (b.onclick = () => { const [s, v] = b.dataset.pg.split(":"); move({ a: "guess", slot: +s, v: v === "1" }); }));
      const w = $("df-wear"); if (w) w.onclick = () => { const i = sel; sel = null; sfx.wear(); move({ a: "wear", i }); };
      $("df-auto").onclick = () => { sel = null; sfx.shuffle(); move({ a: "auto" }); };
      $("df-ready").onclick = () => { sfx.click(); move({ a: "ready" }); };
      return wire();
    }
    if (V.phase === "reveal") {
      cap("🎴 The show"); const slot = V.order[V.turn], left = debunksLeft(V, "you"), A = V.ai.stage;
      const deb = left > 0 ? [0, 1, 2].filter((s) => A[s] && !A[s].shown && !Y.debunks.includes(s)).map((s) => `<button class="c" type="button" data-db="${s}">🔍 Debunk their ${SLOT_NAMES[s]}</button>`).join("") : "";
      ui(`${top}<div class="note">Both press Flip to turn the ${SLOT_NAMES[slot]}. A Debunk exposes a hoax (Wonder ${ev(V).gap || 3}+ above Proof); on a genuine card you lose a seat.</div>
        ${deb ? `<div class="choices">${deb}</div>` : ""}<div class="choices"><button class="c main" type="button" id="df-flip" ${rd.you ? "disabled" : ""}>${rd.you ? `⏳ Waiting for ${esc(foe())}` : `🃏 Flip the ${SLOT_NAMES[slot]}`}</button></div>${logHtml()}${leave}`);
      $("ui").querySelectorAll("[data-db]").forEach((b) => (b.onclick = () => move({ a: "debunk", slot: +b.dataset.db })));
      $("df-flip").onclick = () => move({ a: "ready" });
      return wire();
    }
    if (V.phase === "scored") {
      const r = V.last; cap("🎴 The audience");
      ui(`${top}<div class="in-card"><p>✨ Wonder: you ${r.totals.you.w}, ${esc(foe())} ${r.totals.ai.w} · 🔬 Proof: you ${r.totals.you.p}, ${esc(foe())} ${r.totals.ai.p}</p><p>Seats: you <b>${r.final.you}</b>, ${esc(foe())} <b>${r.final.ai}</b>. ${r.winner ? (r.winner === "you" ? "The show is yours!" : `${esc(foe())} takes the show.`) : "A tie."}</p></div>
        <div class="choices"><button class="c main" type="button" id="df-next" ${rd.you ? "disabled" : ""}>${rd.you ? `⏳ Waiting for ${esc(foe())}` : "➡ Next"}</button></div>${logHtml()}${leave}`);
      $("df-next").onclick = () => move({ a: "ready" });
      return wire();
    }
    ui(`${top}${logHtml()}${leave}`); wire();
  }
  function end() {
    const won = V.over.winner === "you"; sfx.finale(won);
    let line = "";
    if (settled !== n) { settled = n; const r = settleFriend(state.prog, V); award(r.xp, r.essence); saveProgress(); showStats();
      ctx.trophy?.("fate", 2, { won: r.won, perfect: won && V.ai.laurels === 0 });
      line = `+${r.xp} ✦${r.essence ? ` · +${r.essence} 💎` : ""}${r.fresh ? ` · 🎴 ${r.fresh} new performer${r.fresh > 1 ? "s" : ""} met` : ""}`; }
    say(V.over.winner ? (won ? `You win the Festival against ${foe()}!` : `${foe()} wins the Festival.`) : "A drawn Festival between friends.");
    ui(`<div class="reward">${line ? `<div><b>${line}</b></div>` : ""}<div>Laurels ${V.over.laurels.you}–${V.over.laurels.ai} · seats ${V.over.seats.you}–${V.over.seats.ai}</div><div class="note">Festivals between friends pay half the usual points and give no packs.</div></div>
      <div class="choices">${T?.isHost() ? `<button class="c main" type="button" id="df-fagain">🎪 Another Festival</button>` : `<span class="note">⏳ ${esc(foe())} can start another.</span>`}</div>${leave}`);
    const ag = $("df-fagain"); if (ag) ag.onclick = () => { G = null; V = null; paint(); };
    $("df-fleave").onclick = quit;
  }
}

/** Trade cards at a table: card for card, both accept. */
export async function tradeTable(ctx, { back }) {
  const { $, esc, say, ui, cap, state, saveProgress, tableEl } = ctx;
  let T = null, D = freshDeal(), theirs = { list: [], left: 0 }, mine = [], done = 0;
  const P = () => state.prog, me = () => (T?.isHost() ? "h" : "g"), them = () => (T?.isHost() ? "g" : "h");
  const gone = () => state.inRoom !== "fate" || !T;
  const foe = () => { if (!T) return "your friend"; const id = T.isHost() ? otherOf(T) : T.host; return id ? T.nameOf(id) : "your friend"; };
  const amPlayer = () => T && (T.isHost() || T.me.id === otherOf(T));
  function quit() { if (T) { const t = T; T = null; t.leave(); } back(); }
  const shelf = () => ({ list: tradeList(P()), left: tradesLeft(P()) });

  cap("🤝 Trading table"); say("Laying out the trading cloth…");
  try { T = await joinTable("fate-trade", state); } catch (e) { T = null; back(); return say(`The table won't set: ${e.message}`); }
  T.on("msg", ({ from, m }) => { if (gone()) return quit(); onMsg(from, m); });
  T.on("members", () => { if (gone()) return quit(); if (T.isHost() && !otherOf(T)) { D = freshDeal(); theirs = { list: [], left: 0 }; } sendShelf(); paint(); });
  T.on("host", () => { if (gone()) return quit(); D = freshDeal(); mine = []; paint(); });
  T.on("close", () => { if (state.inRoom === "fate") say("The table connection closed."); T = null; back(); });
  sendShelf();
  say(T.isHost() ? "The trading cloth is down. When a friend in the call opens Decks of Fate and presses Trade at a table, you can swap cards." : `You sit down to trade with ${foe()}.`);
  paint();

  function sendShelf() { if (!T) return; const s = shelf(); if (T.isHost()) { const o = otherOf(T); if (o) T.to([o], { k: "shelf", s, d: D }); } else T.up({ k: "shelf", s }); }
  function setDeal(d) { D = d; if (T.isHost()) { const o = otherOf(T); if (o) T.to([o], { k: "deal", d: D }); paint(); if (agreed(D)) finish(); } }
  function act(m) { if (!T) return; if (T.isHost()) hostAct("h", m); else T.up({ k: "act", m }); }
  function hostAct(s, m) {
    if (m.a === "offer") setDeal(setOffer(D, s, m.ids));
    if (m.a === "accept") setDeal(acceptDeal(D, s));
  }
  function onMsg(from, m) {
    if (!m || typeof m !== "object") return;
    if (T.isHost()) { if (from !== otherOf(T)) return; if (m.k === "shelf") { theirs = m.s; paint(); } if (m.k === "act") hostAct("g", m.m); return; }
    if (from !== T.host) return;
    if (m.k === "shelf") { theirs = m.s; if (m.d) D = m.d; paint(); }
    if (m.k === "deal") { D = m.d; paint(); if (agreed(D)) finish(); }
  }
  function finish() {
    const give = D.offer[me()], get = D.offer[them()], r = applyTrade(P(), give, get); done++;
    if (r.error) say(`The trade couldn't go through on your side: ${r.error}.`);
    else { saveProgress(); sfx.coins(); say(`Done! You gave ${give.map((id) => BY_ID[id].name).join(", ")} and got ${get.map((id) => BY_ID[id].name).join(", ")}. New cards are held for 24 hours before you can trade them on.${r.removed ? " Your deck lost a card you no longer have: check it in the collection." : ""}`); }
    D = freshDeal(); mine = []; sendShelf(); paint();
  }
  function paint() {
    if (!T) return;
    const wire = () => { $("df-fleave").onclick = quit; };
    const leave = `<div class="choices"><button class="c small" type="button" id="df-fleave">Leave the table</button></div>`;
    tableEl.className = "table fate"; tableEl.innerHTML = `<div class="df-stage df-colbg"><div class="df-deckline"><b>🤝 ${esc(foe())} offers</b> <small>${D.offer[them()].length ? "" : "nothing yet"}</small></div><div class="df-deckrow">${D.offer[them()].map((id) => `<div class="df-mini">${cardHtml(id, { small: true })}</div>`).join("")}</div>
      <div class="df-deckline"><b>🎓 You offer</b></div><div class="df-deckrow">${D.offer[me()].map((id) => `<div class="df-mini">${cardHtml(id, { small: true })}</div>`).join("")}</div></div>`;
    if (!amPlayer()) { ui(`<div class="note">Two people are already trading here. The trading table is for two.</div>${leave}`); return wire(); }
    if (T.isHost() && !otherOf(T)) { ui(`<div class="note">⏳ Waiting for a trading partner. In the same call they open Decks of Fate in the 🎭 Party Room and press 🤝 Trade at a table.</div>${leave}`); return wire(); }
    const list = tradeList(P()), left = tradesLeft(P()), err = mine.length ? giveError(P(), mine) : null;
    const status = !matched(D) ? `Card for card: both offer the same number (1 to ${MAX_GIVE}).` : D.ok[me()] ? `✓ You accepted. ${D.ok[them()] ? "" : `⏳ Waiting for ${esc(foe())}.`}` : D.ok[them()] ? `${esc(foe())} accepted. Your turn.` : "Both offers are in. Accept when you're happy.";
    ui(`<div class="cx-top">🤝 Trading with ${esc(foe())} · ${left} of ${TRADES_A_DAY} trades left today${done ? ` · ${done} done` : ""}</div>
      <div class="note">Only cards found in packs or trades can be traded (you keep your starter copies). New cards are held 24 hours.</div>
      <div class="group">Your tradeable cards (tap to offer)</div>
      <div class="df-hand">${list.length ? list.map((x) => `<button class="df-pick${mine.includes(x.id) ? " sel" : ""}" type="button" data-tc="${x.id}">${cardHtml(x.id, { small: true, extra: `<span class="df-own-n">×${x.n}</span>` })}</button>`).join("") : `<div class="note">Nothing to trade yet. Open packs to find cards you can trade.</div>`}</div>
      <div class="choices"><button class="c" type="button" id="df-offer" ${err || (!mine.length && !D.offer[me()].length) || !left ? "disabled" : ""}>📤 ${mine.length ? `Offer ${mine.length} card${mine.length > 1 ? "s" : ""}` : "Take back my offer"}</button><button class="c main" type="button" id="df-accept" ${!matched(D) || D.ok[me()] || giveError(P(), D.offer[me()]) || !left ? "disabled" : ""}>🤝 Accept the trade</button></div>
      ${err ? `<div class="note">${esc(err)}</div>` : ""}<div class="note">${status}</div>
      <div class="group">${esc(foe())} could trade (${theirs.list.length} cards)</div><div class="chips">${theirs.list.slice(0, 60).map((x) => `<span title="${esc(BY_ID[x.id]?.fact || "")}">${esc(BY_ID[x.id]?.name || "?")} ×${x.n}</span>`).join("") || "<span>nothing yet</span>"}</div>${leave}`);
    $("ui").querySelectorAll("[data-tc]").forEach((b) => (b.onclick = () => { const id = b.dataset.tc, i = mine.indexOf(id); if (i >= 0) mine.splice(i, 1); else if (mine.length < MAX_GIVE) mine.push(id); sfx.click(); paint(); }));
    $("df-offer").onclick = () => { sfx.place(0); act({ a: "offer", ids: [...mine] }); };
    $("df-accept").onclick = () => { sfx.click(); act({ a: "accept" }); };
    wire();
  }
}
