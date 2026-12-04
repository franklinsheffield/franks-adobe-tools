// Decks of Fate: a room of the Oracle Chamber (By the cards row, every House). A Festival of 2 to 7 days against one
// of the five House hosts. Each day has a Venue and a tarot Event; each show you change gear, stage three performers
// face-down and maybe cast a Spell, then the slots flip one by one and the audience takes its seats.
// Rules live in logic.js (pure, shared with the tests and scripts/fate-sim.mjs); this file is only the screens.
import { HOUSES, HOUSE_IDS, BY_ID, VENUE, PERFORMERS, GEAR, SPELLS, TRICKS, ALL_CARDS, RARITY, RARITIES, houseCards } from "./cards.js";
import { col, owned, usable, spare, sellPrice, sell, sellSpares, openPack, welcomePacks, grantPack, collected, deckErrors, myDeck, addToDeck, removeFromDeck, starterOf, PACK_TIERS, DECK_SIZE } from "./collection.js";
import { levelOf } from "../levels.js";
import { tradeList, tradesLeft, tradeable, giveCards, giveError, receiveCards, TRADES_A_DAY } from "./trade.js";
import { friendFestival, tradeTable } from "./friend.js";
import { canJoin, soloWhy } from "../net.js";
import { api } from "../discord.js";
import { dailySeed, dailyState, finishDaily, postDaily, boardOf, boardHtml, dayNumber } from "../daily.js";
import { EVENTS, TIMES, MINOR } from "./events.js";
import { room as fateOf, newFestival, eventText, maxChanges, maxSpells, wear, stage, unstage, cast, uncast, setGuess, raiseCurtain, debunksLeft, callDebunk,
  revealNext, scoreShow, nextShow, aiBreak, aiDebunk, settle, perfect, LEVELS, LENGTHS, SLOT_NAMES, isPerformer, ev, twistOf, dailyMatch, dailyScore, DAILY } from "./logic.js";
import { SHOP, SLOTS, SHELF_TALK, DEFAULT_LOOK, shopItem, owns, lookOf, buyOrUse } from "./shop.js";
import { stageHtml, posterHtml, cardHtml, packHtml, CSS } from "./scene.js";
import * as sfx from "./sfx.js";
import { host } from "../hosts/index.js";
import { equippedBack } from "../cardbacks.js";
import { LITE } from "../perf.js";

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const styleOnce = () => { if (document.getElementById("df-style")) return; const s = document.createElement("style"); s.id = "df-style"; s.textContent = CSS(); document.head.append(s); };
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? Math.min(ms, 150) : ms));

export const fate = {
  id: "fate", label: "Decks of Fate", emoji: "🎴", row: "cards",
  blurb: "A Festival of science and showmanship: stage real performers, Debunk the hoaxes, win the crowd",
  shop: { kind: "fate", label: "🎴 Decks of Fate", items: SHOP.map(({ id, name, note, price }) => ({ id, name, note, price })), talk: SHELF_TALK,
    preview(id, { tableEl, cap }) { const it = shopItem(id); if (!it) return; styleOnce(); tableEl.className = "table fate";
      tableEl.innerHTML = posterHtml({ ...DEFAULT_LOOK, [it.slot]: id }); cap && cap("👁 " + it.name); } },
  open(ctx) {
    const { $, esc, say, ui, cap, clearReading, state, saveProgress, showStats, chime, greet, award, tableEl } = ctx;
    styleOnce();
    const P = () => state.prog, R = () => fateOf(P());
    const hereHouse = () => (HOUSE_IDS.includes(host().id) ? host().id : "oracle");
    const choice = () => { const r = R(); r.pick = { house: hereHouse(), deck: "starter", foe: hereHouse(), level: 1, days: 3, ...(r.pick || {}) }; return r.pick; };
    const foeOf = (g) => HOUSES[g.ai.house];
    const look = () => ({ ...lookOf(P()), back: equippedBack(P()), lite: LITE });
    let sel = null, busy = false, log = [];
    if (typeof window !== "undefined" && window.ORACLE_PREVIEW) window.__fatePacks = (n = 3) => { for (let i = 0; i < n; i++) grantPack(P(), null, "gift"); lobby(false); }; // preview only: test the pack screens
    const draw = (g, o = {}) => { tableEl.className = "table fate"; tableEl.innerHTML = stageHtml(g, { look: look(), hostName: foeOf(g).host, hostEmoji: foeOf(g).emoji, ...o }); };
    const poster = (t) => { tableEl.className = "table fate"; tableEl.innerHTML = posterHtml(look(), t); };
    const clap = (seats) => { const a = look().applause; sfx.applause(a === "df-a-roar" ? seats + 2 : a === "df-a-polite" ? Math.max(1, seats - 1) : seats); if (a === "df-a-bells") sfx.bell(); };
    const logHtml = () => (log.length ? `<div class="df-log" id="df-log">${log.slice(-14).map((l) => `<div class="${l.side || ""}">${esc(l.text)}</div>`).join("")}</div>` : "");
    const top = (g) => `<div class="cx-top">🎴 Day ${g.day + 1} of ${g.days} · ${TIMES[g.show].emoji} ${TIMES[g.show].name} · 🏅 You ${g.you.laurels} – ${g.ai.laurels} ${esc(foeOf(g).host)} · Level ${g.level}</div>`;

    // ---- the lobby ----
    function lobby(first) {
      busy = false; clearReading(); cap("🎴 Decks of Fate"); poster("Decks of Fate"); const r = R(), c = choice();
      say(first && !r.plays
        ? `Welcome to the Festival, ${state.name}. Real scientists, showmen and frauds, one stage, one crowd. Wonder wins the dreamers, Proof wins the sceptics, and a hoax that's caught costs you dearly.`
        : pick([`Another Festival, ${state.name}? The posters are up.`, "The crowd is restless. Choose your deck.", "Who will you take on this time?"]));
      const row = (label, items) => `<div class="group">${label}</div><div class="choices">${items}</div>`;
      const btn = (k, v, on, text, title = "") => `<button class="c${on ? " on main" : ""}" type="button" data-${k}="${v}" ${title ? `title="${esc(title)}"` : ""}>${text}</button>`;
      const gift = welcomePacks(P(), levelOf(P())); if (gift) { saveProgress(); say(`You've reached Level 3, ${state.name}: ${gift} welcome packs are waiting. Choose a House for each when you open it.`); }
      const k = col(P()), bad = deckErrors(P(), myDeck(P()));
      ui(`<div class="cx-top"><b>🎴 Decks of Fate</b> · ${r.plays} Festival${r.plays === 1 ? "" : "s"} · 📚 ${collected(P())} / ${ALL_CARDS.length} cards</div>
        ${row("Your House deck", HOUSE_IDS.map((h) => btn("h", h, c.house === h, `${HOUSES[h].emoji} ${esc(HOUSES[h].name)}`)).join(""))}
        ${row("Which deck", btn("d", "starter", c.deck !== "mine", `📦 ${esc(HOUSES[c.house].name)} starter deck`) + btn("d", "mine", c.deck === "mine", `🎴 My deck${bad.length ? " (not ready)" : ""}`, bad.join(", ")))}
        ${row("Challenge a host", HOUSE_IDS.map((h) => btn("f", h, c.foe === h, `${HOUSES[h].emoji} ${esc(HOUSES[h].host)}${r.beaten[h] ? " " + "🏅".repeat(r.beaten[h]) : ""}`)).join(""))}
        ${row("Level", LEVELS.map((L) => btn("l", L.n, c.level === L.n, `${"🎴".repeat(L.n)} ${esc(L.name)}`, L.what)).join(""))}
        ${row("Festival length", LENGTHS.map((n) => btn("n", n, c.days === n, `${n} days`, `${n * 3} shows`)).join(""))}
        <div class="note">${esc(LEVELS[c.level - 1].what)}. ${c.days} days, 3 shows a day: most Laurels wins.</div>
        <div class="choices"><button class="c main" type="button" id="df-go">🎪 Open the Festival</button><button class="c" type="button" id="df-demo">👀 Show me</button><button class="c" type="button" id="df-how">📖 How to play</button></div>
        ${(() => { const d = dailyState(P(), "fate"), m = dailyMatch(dailySeed("fate"));
          return `<div class="group">📅 Daily Festival #${dayNumber()}</div><div class="choices"><button class="c" type="button" id="df-daily">${d.played ? "🔁 Replay" : "📅 Play"}: ${HOUSES[m.you].emoji} ${esc(HOUSES[m.you].name)} starter vs ${HOUSES[m.ai].emoji} ${esc(HOUSES[m.ai].host)} · ${DAILY.days} days, Showman${d.played ? ` · today ${d.today.score} pts` : ""}${d.streak ? ` · 🔥 ${d.streak}` : ""}</button></div>`; })()}
        <div class="group">Together</div><div class="choices"><button class="c" type="button" id="df-friend">👥 Festival with a friend</button><button class="c" type="button" id="df-trade">🤝 Trade at a table</button><button class="c" type="button" id="df-ex">🏛 The Exchange</button></div>
        <div class="choices"><button class="c${k.packs.length ? " main" : ""}" type="button" id="df-packs">🎁 Packs${k.packs.length ? ` (${k.packs.length})` : ""}</button><button class="c" type="button" id="df-col">📚 Collection and deck</button></div>
        <div class="note">Win at Showman or Master level for a pack of that host's House.</div>
        <div class="choices"><button class="c" type="button" id="df-shop">🎭 Festival stores</button><button class="c" type="button" id="back">✦ Back</button></div>`);
      const set = (k, v) => { choice()[k] = v; saveProgress(); sfx.click(); lobby(false); };
      $("ui").querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => set("house", b.dataset.h)));
      $("ui").querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => set("deck", b.dataset.d)));
      $("ui").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => set("foe", b.dataset.f)));
      $("ui").querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => set("level", +b.dataset.l)));
      $("ui").querySelectorAll("[data-n]").forEach((b) => (b.onclick = () => set("days", +b.dataset.n)));
      $("df-go").onclick = () => { const c2 = choice(); if (c2.deck === "mine" && deckErrors(P(), myDeck(P())).length) return collection(c2.house, "Your deck isn't ready yet: " + deckErrors(P(), myDeck(P())).join(", ") + ".");
        const g = start(); sfx.shuffle(); setTimeout(() => sfx.sting(c2.foe), 350); dayStart(g); };
      $("df-packs").onclick = () => packs(); $("df-col").onclick = () => collection(c.house);
      $("df-daily").onclick = () => { const seed = dailySeed("fate"), m = dailyMatch(seed); log = []; const g = newFestival({ you: m.you, ai: m.ai, level: DAILY.level, days: DAILY.days, seed }); g.daily = true; sfx.shuffle(); setTimeout(() => sfx.sting(m.ai), 350); dayStart(g); };
      const myDeckChoice = () => { const c2 = choice(); return c2.deck === "mine" && !deckErrors(P(), myDeck(P())).length ? { house: c2.house, cards: [...myDeck(P())] } : { house: c2.house, cards: starterOf(c2.house) }; };
      $("df-friend").onclick = () => { if (!canJoin(state)) return say(soloWhy("A Festival with a friend works inside a Discord voice call: you both open Decks of Fate and press Festival with a friend.")); friendFestival(ctx, { look, deck: myDeckChoice(), back: () => lobby(false) }); };
      $("df-trade").onclick = () => { if (!canJoin(state)) return say(soloWhy("Trading at a table works inside a Discord voice call: you both open Decks of Fate and press Trade at a table.")); tradeTable(ctx, { back: () => lobby(false) }); };
      $("df-ex").onclick = () => exchange();
      $("df-demo").onclick = demo; $("df-how").onclick = how; $("df-shop").onclick = shop; $("back").onclick = greet;
    }

    function start() { const c = choice(); log = [];
      return newFestival({ you: c.house, youDeck: "starter", youCards: c.deck === "mine" ? [...myDeck(P())] : null, ai: c.foe, level: c.level, days: c.days }); }
    function dayStart(g) {
      const E = EVENTS[g.event], V = VENUE[g.venue]; sfx.bell(); sfx.curtain();
      log.push({ text: `☀ Day ${g.day + 1}: ${V.name}. The Event is ${E.num} ${E.name}.` });
      breakScreen(g, `Day ${g.day + 1}: ${V.name}. ${V.fact} Today's Event is ${E.num} ${E.name}. ${TIMES[g.show].name}: ${eventText(g)}.`);
    }

    // ---- the break: gear, staging, Spells ----
    function breakScreen(g, line) {
      clearReading(); cap(`🎴 ${TIMES[g.show].emoji} ${TIMES[g.show].name} show`); draw(g);
      const Y = g.you, chg = maxChanges(g) - Y.changes, spl = maxSpells(g) - Y.spells.length;
      const tw = twistOf(g), quiet = line === " "; // " " = a small update: keep the last line short
      say(quiet ? line : (line || `${TIMES[g.show].name} at ${VENUE[g.venue].name}. ${eventText(g)}.`) + (tw ? ` Twist, the ${tw.name}: ${tw.text}.` : ""));
      const hand = Y.hand.map((id, i) => `<button class="df-pick${sel === i ? " sel" : ""}" type="button" data-i="${i}">${cardHtml(id, { small: true })}</button>`).join("");
      let act = "";
      if (sel != null && Y.hand[sel]) { const k = BY_ID[Y.hand[sel]];
        if (k.type === "performer") act = `<div class="group">Stage ${esc(k.name)} in…</div><div class="choices">${SLOT_NAMES.map((n, s) => `<button class="c" type="button" data-st="${s}">${n}${Y.stage[s] ? " (swap)" : ""}</button>`).join("")}</div>`;
        if (k.type === "gear") act = `<div class="group">Wear ${esc(k.name)} (${k.slot})</div><div class="choices"><button class="c" type="button" id="df-wear" ${chg > 0 ? "" : "disabled"}>🧥 Put it on${Y.gear[k.slot] ? ` instead of ${esc(BY_ID[Y.gear[k.slot].id].name)}` : ""} · ${chg} change${chg === 1 ? "" : "s"} left</button></div>`;
        if (k.type === "spell") act = `<div class="group">Cast ${esc(k.name)} on…</div><div class="choices">${SLOT_NAMES.map((n, s) => `<button class="c" type="button" data-sp="${s}" ${spl > 0 ? "" : "disabled"}>✨ ${n}</button>`).join("")}</div>${spl > 0 ? "" : `<div class="note">You've cast all your Spells for this show.</div>`}`; }
      const staged = [0, 1, 2].map((s) => (Y.stage[s] ? `<button class="c small" type="button" data-un="${s}">↩ ${SLOT_NAMES[s]}: ${esc(BY_ID[Y.stage[s].id].name)}</button>` : "")).join("")
        + Y.spells.map((x, k) => `<button class="c small" type="button" data-us="${k}">↩ ✨ ${esc(BY_ID[x.id].name)} (${SLOT_NAMES[x.slot]})</button>`).join("");
      const pred = [0, 1, 2].filter((s) => Y.stage[s] && BY_ID[Y.stage[s].id].trick === "predict").map((s) => { const c = Y.stage[s];
        return `<div class="note">🔭 ${esc(BY_ID[c.id].name)} predicts: will ${esc(foeOf(g).host)}'s Finale be a hoax?</div><div class="choices"><button class="c${c.guess === true ? " on main" : ""}" type="button" data-pg="${s}:1">Yes, a hoax</button><button class="c${c.guess === false ? " on main" : ""}" type="button" data-pg="${s}:0">No, genuine</button></div>`; }).join("");
      const full = Y.stage.every(Boolean) || !Y.hand.some(isPerformer);
      ui(`${top(g)}<div class="note">Tap a card. Performers go face-down in a slot; gear goes on you (${chg} change${chg === 1 ? "" : "s"} left this break); ${maxSpells(g) > 1 ? `up to ${maxSpells(g)} Spells` : "1 Spell"} on a slot.</div>
        <div class="df-hand">${hand || `<div class="note">Your hand is empty.</div>`}</div>${act}
        ${staged ? `<div class="choices">${staged}</div>` : ""}${pred}
        <div class="choices"><button class="c main" type="button" id="df-raise" ${full ? "" : "disabled"}>🎭 Raise the curtain</button><button class="c" type="button" id="df-auto">🪄 Stage it for me</button></div>
        ${logHtml()}<div class="choices"><button class="c small" type="button" id="df-leave">Leave the Festival</button></div>`);
      $("ui").querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { sel = sel === +b.dataset.i ? null : +b.dataset.i; sfx.click(); breakScreen(g, " "); }));
      $("ui").querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => { const s = +b.dataset.st; if (stage(g, "you", sel, s)) { sfx.place(s); sel = null; } breakScreen(g, " "); }));
      $("ui").querySelectorAll("[data-sp]").forEach((b) => (b.onclick = () => { const s = +b.dataset.sp; if (cast(g, "you", sel, s)) { sfx.spell(); sel = null; } breakScreen(g, " "); }));
      $("ui").querySelectorAll("[data-un]").forEach((b) => (b.onclick = () => { unstage(g, "you", +b.dataset.un); sfx.unplace(); sel = null; breakScreen(g, " "); }));
      $("ui").querySelectorAll("[data-us]").forEach((b) => (b.onclick = () => { uncast(g, "you", +b.dataset.us); sfx.unplace(); sel = null; breakScreen(g, " "); }));
      $("ui").querySelectorAll("[data-pg]").forEach((b) => (b.onclick = () => { const [s, v] = b.dataset.pg.split(":"); setGuess(g, "you", +s, v === "1"); sfx.click(); breakScreen(g, " "); }));
      const w = $("df-wear"); if (w) w.onclick = () => { const r = wear(g, "you", sel); if (r === "ok") { sfx.wear(); sel = null; breakScreen(g, " "); } else breakScreen(g, `Not now: ${r}.`); };
      $("df-auto").onclick = () => { for (let s = 0; s < 3; s++) unstage(g, "you", s); while (g.you.spells.length) uncast(g, "you", 0); aiBreak(g, "you"); sel = null; sfx.shuffle(); breakScreen(g, "There. Change anything you like."); };
      $("df-raise").onclick = () => { sel = null; raiseCurtain(g); sfx.curtain(); ctx.banter?.("mid"); reveal(g, `The curtain rises. ${(ev(g).peek || []).length ? "The High Priestess lets you peek. " : ""}You may Debunk any card of theirs before it flips.`); };
      $("df-leave").onclick = () => lobby(false);
    }

    // ---- the reveal ----
    function reveal(g, line) {
      clearReading(); cap("🎴 The show"); draw(g);
      if (g.phase === "score") return score(g);
      const slot = g.order[g.turn], left = debunksLeft(g, "you"), A = g.ai.stage;
      say(line || `Next: the ${SLOT_NAMES[slot]}.`);
      const deb = left > 0 ? [0, 1, 2].filter((s) => A[s] && !A[s].shown && !g.you.debunks.includes(s)).map((s) => `<button class="c" type="button" data-db="${s}">🔍 Debunk their ${SLOT_NAMES[s]}</button>`).join("") : "";
      ui(`${top(g)}<div class="note">A Debunk exposes a hoax (Wonder ${ev(g).gap || 3}+ above Proof). If the card is genuine, you lose a seat. ${left > 0 ? `You have ${left} Debunk${left > 1 ? "s" : ""}.` : ev(g).debunkOff || g.nodebunk ? "No Debunks this show." : "Your Debunk is spent."}</div>
        ${deb ? `<div class="choices">${deb}</div>` : ""}<div class="choices"><button class="c main" type="button" id="df-flip">🃏 Flip the ${SLOT_NAMES[slot]}</button></div>${logHtml()}`);
      $("ui").querySelectorAll("[data-db]").forEach((b) => (b.onclick = () => { if (callDebunk(g, "you", +b.dataset.db)) { sfx.call(); log.push({ side: "you", text: `🔍 You call a Debunk on their ${SLOT_NAMES[+b.dataset.db]}.` }); } reveal(g, "The crowd leans in…"); }));
      $("df-flip").onclick = () => flip(g);
      const el = $("df-log"); if (el) el.scrollTop = el.scrollHeight;
    }
    async function flip(g) {
      if (busy) return; busy = true; const slot = g.order[g.turn];
      if (aiDebunk(g, slot)) { sfx.call(); log.push({ side: "ai", text: `🔍 ${foeOf(g).host} calls a Debunk on your ${SLOT_NAMES[slot]}!` }); draw(g); ctx.emote?.("wow", { quiet: true }); await wait(700); }
      const out = revealNext(g); sfx.flip(); draw(g, { fx: { slot } }); await wait(450);
      const who = (s) => (s === "you" ? "You" : s === "ai" ? foeOf(g).host : "");
      for (const e of out.events) {
        log.push({ side: e.side, text: `${e.side ? who(e.side) + ": " : ""}${e.text}` });
        const fx = { exposed: "exposed", accident: "accident", spell: "spell", gear: "gear", omen: "spell" }[e.kind];
        if (e.kind === "exposed") sfx.exposed(); else if (e.kind === "accident") sfx.accident(); else if (e.kind === "spell" || e.kind === "omen") sfx.spell(); else if (e.kind === "gear") sfx.gear();
        else if (e.kind === "debunk" && !e.ok) sfx.miss(); else if (e.kind === "predict") sfx.click();
        if (fx) { draw(g, { fx: { slot, kind: fx } }); await wait(fx === "gear" ? 250 : 550); }
      }
      busy = false;
      const big = out.events.find((e) => ["exposed", "accident"].includes(e.kind) || (e.kind === "debunk" && !e.ok));
      reveal(g, big ? big.text + "." : out.events.length ? " " : `The ${SLOT_NAMES[slot]} is out.`);
    }

    // ---- the audience ----
    function score(g) {
      const res = scoreShow(g); const mine = res.winner === "you";
      draw(g, { seatWin: res.seatWin }); clap(res.final.you); setTimeout(() => sfx.laurel(mine), 900);
      if (res.winner) ctx.emote?.(mine ? "cheer" : "think", { quiet: true });
      const line = res.winner ? (mine ? pick(["The crowd is yours!", "A standing ovation.", "They'll talk about that show for weeks."]) : pick([`${foeOf(g).host} takes the show.`, "The crowd goes the other way.", "Polite applause, for you. Thunder, for them."])) : "A tie: nobody takes the Laurel.";
      log.push({ text: `🏅 ${TIMES[res.show].name}: ${res.final.you}–${res.final.ai} seats. ${res.winner ? (mine ? "You win the show" : foeOf(g).host + " wins the show") : "Tie"}${res.laurels > 1 && res.winner ? " (2 Laurels)" : ""}.` });
      const ln = (s) => { const b = res.bonus[s], p = res.penalty[s]; return `${res.won[s]} from the crowd${b ? ` +${b} bonus` : ""}${p ? ` −${p} penalty` : ""} = <b>${res.final[s]}</b>`; };
      say(line);
      ui(`${top(g)}<div class="in-card"><p>✨ Wonder: you ${res.totals.you.w}, ${esc(foeOf(g).host)} ${res.totals.ai.w} · 🔬 Proof: you ${res.totals.you.p}, ${esc(foeOf(g).host)} ${res.totals.ai.p}</p>
        <p>🎓 You: ${ln("you")}<br>${foeOf(g).emoji} ${esc(foeOf(g).host)}: ${ln("ai")}</p>
        ${[...res.extras.you.map((x) => "You: " + x), ...res.extras.ai.map((x) => foeOf(g).host + ": " + x)].map((x) => `<p class="note">${esc(x)}</p>`).join("")}
        <p><b>${esc(line)}</b>${res.winner && res.laurels > 1 ? " Judgement: 2 Laurels." : ""}</p></div>
        <div class="choices"><button class="c main" type="button" id="df-next">${g.show < 2 ? `➡ On to the ${TIMES[g.show + 1].name} show` : g.day + 1 < g.days ? "🌄 On to the next day" : "🏁 The Festival ends"}</button></div>${logHtml()}`);
      $("df-next").onclick = () => { const d = g.day; nextShow(g); if (g.over) return done(g); if (g.day !== d) return dayStart(g); breakScreen(g); };
    }

    // ---- the end ----
    function done(g) {
      const F = foeOf(g), r = settle(P(), g, g.ai.house), aw = award(r.xp, r.essence); saveProgress(); showStats();
      ctx.trophy?.("fate", g.level, { won: r.won, perfect: perfect(g) }); // Trophy Case (trophies.js)
      poster(r.won ? "Champion of the Festival" : g.over.winner ? `${F.host} wins` : "A drawn Festival");
      sfx.finale(r.won); if (r.won) { chime(perfect(g) ? 3 : 1); ctx.banter?.("win"); } else ctx.banter?.("lose");
      say(r.won ? pick(["The Festival is yours. They'll be printing your name on the posters.", "Champion! Wonder and Proof, perfectly balanced.", `${F.host} tips their hat to you.`])
        : g.over.winner ? pick(["Not this time. The crowd is fickle; come back tomorrow.", `${F.host} takes the Festival. Study their deck.`]) : "Level on Laurels and seats. A rematch, surely?");
      const o = g.over; let dl = "";
      if (g.daily) { const sc = dailyScore(g), dr = finishDaily(P(), "fate", { score: sc, won: r.won, detail: `Laurels ${o.laurels.you}–${o.laurels.ai}` }); saveProgress();
        if (dr.first) postDaily(state, "fate", { score: sc, won: r.won, detail: `Laurels ${o.laurels.you}–${o.laurels.ai}` }).then((b) => { const el = $("df-board"); if (el && b) el.innerHTML = boardHtml(b, esc, { unit: "pts" }); });
        else boardOf(state, "fate").then((b) => { const el = $("df-board"); if (el) el.innerHTML = boardHtml(b, esc, { unit: "pts", local: dailyState(P(), "fate").today }); });
        dl = `<div class="in-card"><p>📅 <b>Daily Festival #${dayNumber()}</b>: ${sc} points (100 a Laurel, 10 a seat, 50 for the win)${dr.first ? ` · 🔥 ${dr.streak}-day streak` : " · replays don't count"}</p><div id="df-board">${boardHtml(null, esc, { unit: "pts", local: { score: sc } })}</div></div>`; }
      ui(`${dl}<div class="reward"><div><b>+${r.xp} ✦ · +${r.essence} 💎</b> · Laurels ${o.laurels.you}–${o.laurels.ai} · seats ${o.seats.you}–${o.seats.ai}${perfect(g) ? " · ✨ a clean sweep" : ""}</div>
        ${r.fresh ? `<div class="up">🎴 ${r.fresh} new performer${r.fresh > 1 ? "s" : ""} met (see the Codex)</div>` : ""}${r.firstBeat ? `<div class="up">🏅 First win over ${esc(F.host)} at ${esc(LEVELS[g.level - 1].name)}</div>` : ""}${aw.rankUp ? `<div class="up">🏅 You are now <b>${esc(aw.rankUp)}</b></div>` : ""}</div>
        ${r.pack ? `<div class="in-card"><p>🎁 <b>${esc(PACK_TIERS[r.pack.tier].name)}</b> of the ${HOUSES[r.pack.house].emoji} ${esc(HOUSES[r.pack.house].name)} House, for beating ${esc(F.host)}!</p><div class="choices"><button class="c main" type="button" id="df-open">🎁 Open it</button></div></div>` : ""}
        <div class="in-card">${g.history.map((h) => `<p>Day ${h.day + 1} ${TIMES[h.show].emoji} ${esc(VENUE[h.venue].name)} · ${esc(EVENTS[h.event].name)}: ${h.final.you}–${h.final.ai} ${h.winner === "you" ? "🏅" : h.winner ? F.emoji : "="}</p>`).join("")}</div>
        <div class="choices"><button class="c main" type="button" id="df-again">🎪 Another Festival</button><button class="c" type="button" id="df-lobby">🗂 Change decks</button></div>`);
      $("df-again").onclick = () => { const c = choice(); if (c.deck === "mine" && deckErrors(P(), myDeck(P())).length) return lobby(false); sfx.shuffle(); dayStart(start()); };
      const op = $("df-open"); if (op) op.onclick = () => packs();
      $("df-lobby").onclick = () => lobby(false);
    }

    // ---- Show me: the host plays one show for you, with a running commentary ----
    async function demo() {
      if (busy) return; busy = true; const c = choice();
      const g = newFestival({ you: c.house, ai: c.foe, level: 2, days: 2, seed: 20261204 }); log = [];
      const step = async (text, ms = 2600, o = {}) => { draw(g, o); say(text); ui(`<div class="note">👀 Show me</div>${logHtml()}<div class="choices"><button class="c small" type="button" id="df-stop">Stop the demo</button></div>`);
        $("df-stop").onclick = () => { busy = false; lobby(false); }; await wait(ms); return busy; };
      if (!await step(`Each day has a Venue. ${VENUE[g.venue].name} has ${g.seats.length} seats: ✨ seats go to the higher Wonder, 🔬 seats to the higher Proof.`)) return;
      if (!await step(`And a tarot Event, all day. ${EVENTS[g.event].name} at Morning: ${eventText(g)}. It changes at Midday and Night.`)) return;
      aiBreak(g, "you"); sfx.place(0);
      if (!await step("In the break you put on gear (2 changes), stage 3 performers face-down and may cast a Spell on a slot.", 3000)) return;
      raiseCurtain(g); sfx.curtain();
      if (!await step("Now the slots flip, one per turn. Before a card flips you may Debunk it: a hoax is exposed, but if it is genuine you lose a seat.", 3200)) return;
      for (let t = 0; t < 3; t++) { const slot = g.order[g.turn]; if (t === 1 && debunksLeft(g, "you") > 0 && g.ai.stage[slot]) { callDebunk(g, "you", slot); sfx.call(); log.push({ side: "you", text: `🔍 Debunk on their ${SLOT_NAMES[slot]}` }); }
        const out = revealNext(g); sfx.flip(); for (const e of out.events) log.push({ side: e.side, text: e.text });
        const big = out.events.find((e) => ["exposed", "accident", "debunk"].includes(e.kind));
        if (big?.kind === "exposed") sfx.exposed(); if (big?.kind === "accident") sfx.accident();
        if (!await step(big ? big.text : `The ${SLOT_NAMES[slot]} flips. Gear and tricks add their bonuses.`, 2600, { fx: { slot, kind: big?.kind === "accident" ? "accident" : big?.kind === "exposed" ? "exposed" : null } })) return; }
      const res = scoreShow(g); clap(res.final.you);
      if (!await step(`The audience picks: ${res.final.you} seats to ${res.final.ai}. Most seats wins the show and a Laurel. Three shows a day; most Laurels after the Festival wins.`, 3800, { seatWin: res.seatWin })) return;
      busy = false; lobby(false);
    }

    function how() {
      clearReading(); cap("📖 How to play"); poster("How to play");
      say("Here's the whole game on one card.");
      const T = Object.values(TRICKS).map((t) => `<li>${t.icon} <b>${esc(t.name)}</b>: ${esc(t.text)}</li>`).join("");
      ui(`<div class="in-card">
        <p><b>The Festival.</b> 2 to 7 days, 3 shows a day (Morning, Midday, Night). Win a show to earn a Laurel. Most Laurels wins; seats break a tie.</p>
        <p><b>Each day</b> brings a Venue (5 seats: ✨ Wonder or 🔬 Proof) and a tarot Event (one of the 22 trumps) that works differently at each show.</p>
        <p><b>The break.</b> Draw to 6. Change up to 2 pieces of gear (Head, Chest, Hands, Charm). Stage 3 performers face-down: Opening, Demonstration, Finale. Cast up to 1 Spell on a slot.</p>
        <p><b>The show.</b> Slots flip one per turn. Gear pays out on its schedule (Steady, Warm-up, Alternating, Countdown).</p>
        <p><b>Hoax and Debunk.</b> A card whose Wonder beats its Proof by 3 or more is a hoax. Once a show, Debunk an opposing card before it flips: a hoax is exposed (0 Wonder), a genuine card costs you a seat.</p>
        <p><b>⚠ Danger.</b> When both cards in a slot carry Danger, it's an Accident: both are out of the show. Same hazard on both? Each side also loses a seat. Safety gear stops one.</p>
        <p><b>The audience.</b> Each ✨ seat goes to the higher total Wonder, each 🔬 seat to the higher Proof. Ties go to whoever has more cards from the Venue's House.</p>
        <p><b>Cards and packs.</b> 250 cards, 50 a House: ● Common, ◆ Uncommon, ★ Rare, ✦ Legendary. Every House's starter deck is yours. Win at Showman or Master level for a pack of that host's House (5 cards); reach server Level 3 for 3 free packs. A 2nd copy of a card lets you use it twice in your deck; copies past that sell for Essence.</p>
        <p><b>Trading.</b> Card for card, never Essence: 1 to 3 cards each way, ${TRADES_A_DAY} trades a day. Only cards from packs or trades can go (your starter copies stay). A card you receive is held for 24 hours. Trade at a table with a friend in a call (🎭 Party Room), or post on 🏛 the Exchange.</p>
        <p><b>Together and daily.</b> 👥 A Festival with a friend in a call (🎭 Party Room) pays half and gives no packs. 📅 The Daily Festival is the same matchup and deal for everyone today: 100 points a Laurel, 10 a seat, 50 for the win; your first run counts on the shared board.</p>
        <p><b>Tricks</b></p><ul>${T}</ul></div>
        <div class="choices"><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
      $("df-lobby").onclick = () => lobby(false);
    }

    function shop(msg) {
      clearReading(); cap("🎭 Festival stores"); const lk = lookOf(P()); poster("Festival stores");
      say(typeof msg === "string" ? msg : `Stages, curtains and a crowd, ${state.name}. Paid in Essence. Card backs are on the Cards shelf in the store.`);
      ui(`<div class="cx-top">💎 ${P().essence || 0} Essence</div>${SLOTS.map(([k, label]) => `<div class="group">${label}</div><div class="choices col">${SHOP.filter((s) => s.slot === k).map((s) => {
        const have = owns(P(), s.id), on = lk[k] === s.id;
        return `<button class="c al-buy${on ? " on" : ""}" type="button" data-b="${s.id}" ${on ? "disabled" : ""}><b>${esc(s.name)}</b> <span class="note">${on ? "✓ in use" : have ? "owned · use it" : `💎 ${s.price}`}</span><br><small>${esc(s.note)}</small></button>`; }).join("")}</div>`).join("")}
        <div class="choices"><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
      $("ui").querySelectorAll("[data-b]").forEach((b) => (b.onclick = () => { const r = buyOrUse(P(), b.dataset.b);
        if (r === "poor") return shop("Not enough Essence yet. Win a Festival or two.");
        if (r) { saveProgress(); showStats(); r === "bought" ? sfx.coins() : sfx.click(); shop(r === "bought" ? "It's yours." : "Swapped in."); } }));
      $("df-lobby").onclick = () => lobby(false);
    }

    // ---- packs ----
    async function packs(msg, chosen = null) {
      if (busy) return; const k = col(P()); clearReading(); cap("🎁 Packs"); poster("Packs");
      if (!k.packs.length) { say(msg || "No packs waiting. Win a Festival at Showman or Master level for a pack of that host's House."); }
      else say(msg || `${k.packs.length} pack${k.packs.length > 1 ? "s" : ""} waiting. 5 cards each: 3 Common, 1 Uncommon and 1 Rare, or a Legendary if the stars are kind.`);
      const pk = k.packs[0];
      if (pk && !pk.house && !chosen) {
        ui(`<div class="cx-top">🎁 ${esc(PACK_TIERS[pk.tier].name)} · ${k.packs.length} waiting</div><div class="group">Choose this pack's House</div>
          <div class="choices">${HOUSE_IDS.map((h) => `<button class="c" type="button" data-ph="${h}">${HOUSES[h].emoji} ${esc(HOUSES[h].name)} <small>${collected(P(), h)}/50</small></button>`).join("")}</div>
          <div class="choices"><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
        $("ui").querySelectorAll("[data-ph]").forEach((b) => (b.onclick = () => packs(" ", b.dataset.ph)));
        $("df-lobby").onclick = () => lobby(false); return;
      }
      ui(`<div class="cx-top">🎁 ${k.packs.length} pack${k.packs.length === 1 ? "" : "s"} · 📚 ${collected(P())} / ${ALL_CARDS.length} cards</div>
        ${pk ? `<div class="choices"><button class="c main" type="button" id="df-rip">🎁 Open the ${esc(PACK_TIERS[pk.tier].name)}${pk.house || chosen ? ` (${HOUSES[pk.house || chosen].emoji} ${esc(HOUSES[pk.house || chosen].name)})` : ""}</button></div>` : ""}
        <div class="choices"><button class="c" type="button" id="df-col">📚 Collection and deck</button><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
      const rip = $("df-rip"); if (rip) rip.onclick = async () => {
        if (busy) return; busy = true; const h = pk.house || chosen, got = openPack(P(), 0, { house: h }); saveProgress();
        tableEl.className = "table fate"; tableEl.innerHTML = packHtml(h, got, -1); sfx.shuffle(); await wait(700);
        for (let i = 0; i < got.length; i++) { tableEl.innerHTML = packHtml(h, got, i); const rr = BY_ID[got[i].id].rarity; sfx.flip();
          if (rr === "legendary") { sfx.finale(true); chime(3); } else if (rr === "rare") sfx.laurel(true); else if (got[i].isNew) sfx.place(i); await wait(rr === "legendary" ? 1300 : rr === "rare" ? 900 : 550); }
        busy = false;
        const best = got.map((x) => BY_ID[x.id]).sort((a, b) => RARITIES.findIndex((r) => r.id === b.rarity) - RARITIES.findIndex((r) => r.id === a.rarity))[0];
        const lines = got.map((x) => { const c = BY_ID[x.id], R2 = RARITY[c.rarity];
          return `<p><span style="color:${R2.color}">${R2.icon} ${R2.name}</span> · <b>${esc(c.name)}</b> · ${x.isNew ? "🆕 new" : x.unlocked ? "✌️ 2nd copy: now usable twice in your deck" : `spare copy, sells for 💎 ${sellPrice(x.id)}`}</p>`; }).join("");
        if (best.rarity === "legendary") ctx.emote?.("cheer", { quiet: true });
        say(best.rarity === "legendary" ? `A Legendary! ${best.name}. ${best.fact}` : `${best.name}: ${best.fact}`);
        ui(`<div class="in-card">${lines}</div>
          <div class="choices">${col(P()).packs.length ? `<button class="c main" type="button" id="df-more">🎁 Next pack (${col(P()).packs.length})</button>` : ""}<button class="c" type="button" id="df-col">📚 Collection and deck</button><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
        const m = $("df-more"); if (m) m.onclick = () => packs(" ");
        $("df-col").onclick = () => collection(h); $("df-lobby").onclick = () => lobby(false);
      };
      const cl = $("df-col"); if (cl) cl.onclick = () => collection(chosen || pk?.house || choice().house); $("df-lobby").onclick = () => lobby(false);
    }

    // ---- the Exchange board (exchange.js on the Worker): give X for Y, asynchronously ----
    const exOpen = () => !state.gate || levelOf(P()) >= 4;
    async function xCall(body) {
      try { const r = await fetch(api("/api/fate/exchange"), body ? { method: "POST", headers: { authorization: "Bearer " + state.token, "content-type": "application/json" }, body: JSON.stringify(body) } : { headers: { authorization: "Bearer " + state.token } });
        const j = await r.json().catch(() => ({})); return r.ok ? j : { error: j.error || "the Exchange is closed right now" }; } catch { return { error: "couldn't reach the Exchange" }; }
    }
    async function exchange(msg) {
      clearReading(); cap("🏛 The Exchange"); poster("The Exchange");
      if (!exOpen()) { say("The Exchange is in the Common Grounds, which open at Level 4. Until then, trade at a table with a friend in a call."); return lobby(false); }
      if (!state.token) { say("The Exchange works inside Discord, where your cards and trades are saved."); return lobby(false); }
      ui(`<div class="note">Opening the ledger…</div>`);
      const mail = await xCall({ op: "collect" });
      let got = [];
      if (mail.mail?.length) { for (const m of mail.mail) { if (!BY_ID[m.id]) continue; if (m.why === "traded") receiveCards(P(), [m.id]); else col(P()).cards[m.id] = (col(P()).cards[m.id] || 0) + 1; got.push(m); } saveProgress(); sfx.coins(); }
      const v = await xCall(null); if (v.error) { say(`The Exchange: ${v.error}.`); return lobby(false); }
      const mine = tradeList(P()), left = tradesLeft(P());
      say(typeof msg === "string" ? msg : got.length ? `Post for you: ${got.map((m) => `${BY_ID[m.id].name}${m.why === "traded" ? ` (from ${m.from || "a collector"})` : " (back from your listing)"}`).join(", ")}.` : `The Exchange, ${state.name}. Post a card you'd give and the card you want; anyone holding it can take the deal. ${left} of ${TRADES_A_DAY} trades left today.`);
      const nm = (id) => esc(BY_ID[id]?.name || "?"), ic = (id) => { const c = BY_ID[id]; return c ? `${HOUSES[c.house].emoji}${RARITY[c.rarity].icon}` : ""; };
      const rows = v.list.map((x) => { const can = !x.mine && tradeable(P(), x.want) > 0 && left > 0;
        return `<div class="df-xrow"><span>${ic(x.give)} <b>${nm(x.give)}</b> for ${ic(x.want)} <b>${nm(x.want)}</b> <small>· ${esc(x.name)}</small></span>${x.mine ? `<button class="c small" type="button" data-xc="${x.lid}">✖ Cancel</button>` : `<button class="c small${can ? " main" : ""}" type="button" data-xt="${x.lid}" ${can ? "" : "disabled"} title="${can ? "Give your " + nm(x.want) : tradeable(P(), x.want) ? "No trades left today" : "You have no tradeable " + nm(x.want)}">🤝 Take</button>`}</div>`; }).join("");
      const opts = (list) => list.map((c) => `<option value="${c.id}">${HOUSES[c.house].emoji} ${RARITY[c.rarity].icon} ${esc(c.name)}</option>`).join("");
      ui(`<div class="cx-top">🏛 The Exchange · ${v.list.length} listing${v.list.length === 1 ? "" : "s"} · ${left} of ${TRADES_A_DAY} trades left today</div>
        <div class="df-xlist">${rows || `<div class="note">No listings yet. Be the first.</div>`}</div>
        <div class="group">Post a listing (${v.mine} of 3 open)</div>
        ${mine.length ? `<div class="choices col"><label class="note">I give <select id="df-xg">${opts(mine.map((x) => BY_ID[x.id]))}</select></label><label class="note">I want <select id="df-xw">${HOUSE_IDS.map((h) => `<optgroup label="${esc(HOUSES[h].name)}">${opts(houseCards(h))}</optgroup>`).join("")}</select></label></div>
          <div class="choices"><button class="c main" type="button" id="df-xpost" ${left && v.mine < 3 ? "" : "disabled"}>📜 Post it</button></div>` : `<div class="note">You have nothing tradeable yet: open packs to find cards you can trade (starter copies stay with you).</div>`}
        <div class="note">Your card leaves your collection while it's listed. A taken listing sends your new card by post; open the Exchange to collect it. Listings last 14 days.</div>
        <div class="choices"><button class="c" type="button" id="df-col">📚 Collection and deck</button><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
      $("ui").querySelectorAll("[data-xt]").forEach((b) => (b.onclick = async () => { const x = v.list.find((y) => y.lid === +b.dataset.xt); if (!x) return;
        const e = giveError(P(), [x.want]); if (e) return exchange(`Not possible: ${e}.`);
        const r = await xCall({ op: "take", lid: x.lid, give: x.want }); if (r.error) return exchange(`Not possible: ${r.error}.`);
        const gv = giveCards(P(), [x.want]); receiveCards(P(), [x.give]); saveProgress(); sfx.coins(); ctx.emote?.("cheer", { quiet: true });
        exchange(`Done! You gave ${BY_ID[x.want].name} and got ${BY_ID[x.give].name}. ${BY_ID[x.give].fact}${gv.removed ? " (Your deck lost a card you traded away.)" : ""}`); }));
      $("ui").querySelectorAll("[data-xc]").forEach((b) => (b.onclick = async () => { const r = await xCall({ op: "cancel", lid: +b.dataset.xc }); if (r.error) return exchange(`Not possible: ${r.error}.`);
        const id = r.listing.give; col(P()).cards[id] = (col(P()).cards[id] || 0) + 1; saveProgress(); sfx.unplace(); exchange(`${BY_ID[id].name} is back in your collection.`); }));
      const ps = $("df-xpost"); if (ps) ps.onclick = async () => { const give = $("df-xg").value, want = $("df-xw").value;
        if (give === want) return exchange("Pick a different card to want.");
        const gv = giveCards(P(), [give]); if (gv.error) return exchange(`Not possible: ${gv.error}.`); saveProgress();
        const r = await xCall({ op: "post", give, want });
        if (r.error) { col(P()).cards[give] = (col(P()).cards[give] || 0) + 1; col(P()).trade.n = Math.max(0, col(P()).trade.n - 1); saveProgress(); return exchange(`Not posted: ${r.error}.`); }
        sfx.place(0); exchange(`Posted: your ${BY_ID[give].name} for a ${BY_ID[want].name}.`); };
      $("df-col").onclick = () => collection(choice().house); $("df-lobby").onclick = () => lobby(false);
    }

    // ---- the collection and your deck ----
    function collection(house = choice().house, msg) {
      clearReading(); cap("📚 Collection"); const deck = myDeck(P()), bad = deckErrors(P(), deck), cards = houseCards(house);
      const inDeck = (id) => deck.filter((x) => x === id).length, extra = ALL_CARDS.reduce((a, c) => a + spare(P(), c.id) * sellPrice(c.id), 0);
      tableEl.className = "table fate"; tableEl.innerHTML = `<div class="df-stage df-colbg"><div class="df-deckline"><b>🎴 My deck · ${deck.length}/${DECK_SIZE}</b>${bad.length ? ` <small>${esc(bad.join(" · "))}</small>` : " <small>✓ ready to play</small>"}</div>
        <div class="df-deckrow">${[...new Set(deck)].map((id) => `<button class="df-mini" type="button" data-rm="${id}" title="Take out">${cardHtml(id, { small: true })}${inDeck(id) > 1 ? `<i>×${inDeck(id)}</i>` : ""}</button>`).join("")}</div></div>`;
      say(typeof msg === "string" ? msg : `${HOUSES[house].emoji} ${HOUSES[house].name}: ${collected(P(), house)} of 50 collected. Tap a card to put it in your deck; tap one in the deck above to take it out.`);
      const grid = cards.map((c) => { const n = owned(P(), c.id), R2 = RARITY[c.rarity];
        if (!n) return `<div class="df-pick df-unk" title="${esc(R2.name)}: not found yet"><div class="df-card sm" style="--hc:${R2.color}"><b class="df-h">? ? ?</b><span class="df-tx" style="color:${R2.color}">${R2.icon} ${R2.name}</span></div></div>`;
        return `<button class="df-pick${inDeck(c.id) ? " sel" : ""}" type="button" data-add="${c.id}" title="${esc(c.fact)}">${cardHtml(c.id, { small: true, extra: `<span class="df-own-n">${R2.icon} ×${n}${inDeck(c.id) ? ` · ${inDeck(c.id)} in deck` : ""}${n > 2 ? ` · 💎${sellPrice(c.id)} each spare` : ""}</span>` })}</button>`; }).join("");
      ui(`<div class="cx-top">📚 ${collected(P())} / ${ALL_CARDS.length} cards · 🎁 ${col(P()).packs.length} packs · 💎 ${P().essence || 0}</div>
        <div class="choices">${HOUSE_IDS.map((h) => `<button class="c${h === house ? " on main" : ""}" type="button" data-hc="${h}">${HOUSES[h].emoji} ${collected(P(), h)}/50</button>`).join("")}</div>
        <div class="note">A 2nd copy lets you use a card twice in your deck. Copies past the 2nd sell for Essence: ${RARITIES.map((r) => `${r.icon} ${r.name} 💎${r.sell}`).join(", ")}.</div>
        <div class="df-hand">${grid}</div>
        <div class="choices"><button class="c" type="button" id="df-reset">📦 Start my deck from the ${esc(HOUSES[house].name)} starter</button><button class="c" type="button" id="df-sell" ${extra ? "" : "disabled"}>💎 Sell all spares (+${extra})</button></div>
        <div class="choices"><button class="c main" type="button" id="df-use" ${bad.length ? "disabled" : ""}>🎪 Play with my deck</button><button class="c" type="button" id="df-packs">🎁 Packs (${col(P()).packs.length})</button><button class="c" type="button" id="df-lobby">🎴 Back to the posters</button></div>`);
      $("ui").querySelectorAll("[data-hc]").forEach((b) => (b.onclick = () => { sfx.click(); collection(b.dataset.hc); }));
      $("ui").querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => { const id = b.dataset.add;
        if (addToDeck(P(), id)) { sfx.place(0); saveProgress(); return collection(house, " "); }
        sfx.unplace(); collection(house, myDeck(P()).length >= DECK_SIZE ? "Your deck is full at 20. Tap a card in the deck to take it out first." : `You may use ${usable(P(), id)} cop${usable(P(), id) > 1 ? "ies" : "y"} of ${BY_ID[id].name}.${usable(P(), id) < 2 ? " Find a 2nd copy in a pack to use it twice." : ""}`); }));
      tableEl.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { removeFromDeck(P(), b.dataset.rm); sfx.unplace(); saveProgress(); collection(house, " "); }));
      $("df-reset").onclick = () => { col(P()).deck = [...starterOf(house)]; saveProgress(); sfx.shuffle(); collection(house, `Your deck is now the ${HOUSES[house].name} starter. Swap in what you've found.`); };
      $("df-sell").onclick = () => { const r = sellSpares(P()); saveProgress(); showStats(); if (r.cards) sfx.coins(); collection(house, r.cards ? `Sold ${r.cards} spare card${r.cards > 1 ? "s" : ""} for 💎 ${r.essence}.` : "Nothing spare to sell."); };
      $("df-use").onclick = () => { choice().deck = "mine"; saveProgress(); lobby(false); };
      $("df-packs").onclick = () => packs(); $("df-lobby").onclick = () => lobby(false);
    }

    lobby(true);
  },
};

/** Codex page: performers met, Festivals won per level and hosts beaten. */
export function fateCodex(p, esc) {
  const r = fateOf(p), seen = new Set(r.seen), have = collected(p);
  return `<div class="note">🎴 Decks of Fate: ${r.plays} Festival${r.plays === 1 ? "" : "s"} · wins ${LEVELS.map((L) => `${L.name} ${r.wins[L.n] || 0}`).join(", ")} · ${seen.size} / ${PERFORMERS.length} performers met · 📚 ${have} / ${ALL_CARDS.length} cards collected · 🎁 ${(r.packs || []).length} packs waiting${r.friendPlays ? ` · 👥 ${r.friendPlays} with friends (${r.friendWins || 0} won)` : ""}${r.trade?.done ? ` · 🤝 ${r.trade.done} trades` : ""}</div>
    <div class="note">Hosts beaten: ${HOUSE_IDS.map((h) => `${HOUSES[h].emoji} ${esc(HOUSES[h].host)} ${r.beaten[h] ? "🏅".repeat(r.beaten[h]) : "·"}`).join(" · ")}</div>
    ${HOUSE_IDS.map((h) => `<div class="group">${HOUSES[h].emoji} ${esc(HOUSES[h].name)}</div><div class="chips">${PERFORMERS.filter((c) => c.house === h).map((c) => `<span title="${seen.has(c.id) ? esc(c.fact) : "Not met yet"}">${seen.has(c.id) ? "✓ " + esc(c.name) : "· ?"}</span>`).join("")}</div>`).join("")}`;
}
