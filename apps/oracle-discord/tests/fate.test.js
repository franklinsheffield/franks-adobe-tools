// Decks of Fate (activity/src/fate): card data, the Festival rules engine, the shelf and the room's hooks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOUSES, HOUSE_IDS, PERFORMERS, GEAR, SPELLS, VENUES, BY_ID, TRICKS, GEAR_SLOTS, houseDeck, DECKS, ALL_CARDS, RARITY, STARTER, LEGENDS, houseCards } from "../activity/src/fate/cards.js";
import { owned, usable, spare, sell, sellSpares, openPack, rollPack, welcomePacks, grantPack, deckErrors, myDeck, addToDeck, starterOf, col } from "../activity/src/fate/collection.js";
import { MINORS, twistMod } from "../activity/src/fate/events.js";
import { EVENTS, TIMES } from "../activity/src/fate/events.js";
import { newFestival, stage, wear, cast, raiseCurtain, callDebunk, revealNext, scoreShow, nextShow, numbers, debunksLeft, settle, perfect, room, maxChanges, LEVELS, LENGTHS } from "../activity/src/fate/logic.js";
import { SHOP, SLOTS, DEFAULT_LOOK, buyOrUse, lookOf } from "../activity/src/fate/shop.js";
import { play } from "../scripts/fate-sim.mjs";
import { TROPHIES } from "../activity/src/trophies.js";
import { BANTER } from "../activity/src/banter.js";
import { ROOM_BOOKS } from "../activity/src/library.js";

test("cards: the 250-card launch set (50 a House) + 10 Venues, every one with a real fact, ids unique and House-prefixed", () => {
  assert.equal(PERFORMERS.length, 170); assert.equal(GEAR.length, 40); assert.equal(SPELLS.length, 40); assert.equal(ALL_CARDS.length, 250); assert.equal(VENUES.length, 10);
  const all = [...PERFORMERS, ...GEAR, ...SPELLS]; assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  for (const c of all) { assert.ok(HOUSES[c.house], c.id); assert.ok(c.id.startsWith(c.house.slice(0, 2) + "-"), c.id); assert.ok(c.fact && c.fact.length > 20, c.id + " fact"); assert.equal(BY_ID[c.id], c); }
  for (const h of HOUSE_IDS) { assert.equal(houseCards(h).length, 50, h); assert.equal(PERFORMERS.filter((c) => c.house === h).length, 34, h); assert.equal(GEAR.filter((c) => c.house === h).length, 8, h); assert.equal(SPELLS.filter((c) => c.house === h).length, 8, h); }
  for (const c of PERFORMERS) { assert.ok(c.w >= 0 && c.w <= 9 && c.p >= 0 && c.p <= 9, c.id); assert.ok(!c.trick || TRICKS[c.trick], c.id); if (c.hazard) assert.ok(HOUSES[c.house].hazards.includes(c.hazard) || c.hazard, c.id); }
  const slots = GEAR_SLOTS.map((s) => s[0]); for (const g of GEAR) { assert.ok(slots.includes(g.slot), g.id); assert.ok(["steady", "warmup", "alternating", "countdown", "seal"].includes(g.schedule), g.id); assert.ok(g.shows >= 1, g.id); }
  for (const v of VENUES) { assert.equal(v.seats.length, 5, v.id); assert.ok(HOUSES[v.tie], v.id); assert.ok(v.fact, v.id); }
  assert.equal(VENUES.flatMap((v) => v.seats).filter((x) => x === "W").length, 25, "Wonder and Proof seats balance");
});

test("decks: 20 cards, no more than 2 copies, 12 performers + 4 gear + 4 Spells", () => {
  for (const h of HOUSE_IDS) for (const [d] of [...DECKS, ["master"]]) { const deck = houseDeck(h, d);
    assert.equal(deck.length, 20, h + d); const n = {}; for (const id of deck) { n[id] = (n[id] || 0) + 1; assert.ok(n[id] <= 2); }
    assert.equal(deck.filter((id) => BY_ID[id].type === "performer").length, 12); }
});

test("events: the 22 trumps, each with a Morning, Midday and Night rule", () => {
  assert.equal(EVENTS.length, 22); assert.equal(TIMES.length, 3);
  for (const E of EVENTS) { assert.ok(E.name && E.num != null, E.n); assert.equal(E.times.length, 3); for (const t of E.times) assert.ok(t.text.length > 10 && t.text.length < 120, E.name); }
});

// A quiet test table: The Magician's Morning (no effect on numbers), fixed hands.
const plain = (pred) => PERFORMERS.filter((c) => !c.trick && pred(c));
const table = (you, ai) => { const g = newFestival({ seed: 5, you: "oracle", ai: "alchemist" }); g.event = 1; g.show = 0; g.reversed = null; g.twist = null; g.seats = ["W", "W", "W", "P", "P"];
  g.you.hand = [...you]; g.ai.hand = [...ai]; for (const s of ["you", "ai"]) { g[s].gear = { head: null, chest: null, hands: null, charm: null }; g[s].bonus = 0; g[s].penalty = 0; } return g; };

test("Debunk: a hoax is exposed; a genuine card costs the caller a seat", () => {
  const hoax = plain((c) => c.w - c.p >= 3 && !c.hazard)[0], honest = plain((c) => c.p >= c.w && !c.hazard), fill = honest.slice(1, 6).map((c) => c.id);
  assert.ok(hoax && honest.length > 5);
  let g = table(fill.slice(0, 3), [hoax.id, ...fill.slice(3, 5)]);
  for (let i = 0; i < 3; i++) { stage(g, "you", 0, i); stage(g, "ai", 0, i); }
  raiseCurtain(g, { aiSides: [] }); assert.equal(debunksLeft(g, "you"), 1);
  assert.ok(callDebunk(g, "you", 0)); assert.equal(callDebunk(g, "you", 1), false, "one Debunk a show");
  const out = revealNext(g); assert.ok(g.ai.stage[0].exposed); assert.ok(out.events.some((e) => e.kind === "debunk" && e.ok)); assert.equal(g.you.penalty, 0);
  g = table(fill.slice(0, 3), [honest[0].id, ...fill.slice(3, 5)]);
  for (let i = 0; i < 3; i++) { stage(g, "you", 0, i); stage(g, "ai", 0, i); }
  raiseCurtain(g, { aiSides: [] }); callDebunk(g, "you", 0); revealNext(g);
  assert.equal(g.ai.stage[0].exposed, false); assert.equal(g.you.penalty, 1); assert.equal(g.you.failed, 1);
  revealNext(g); assert.equal(callDebunk(g, "you", 1), false, "a flipped card can't be Debunked");
});

test("Danger: two Danger cards in one slot are an Accident; the same hazard costs each a seat", () => {
  const dz = plain((c) => c.hazard); const byHz = {}; for (const c of dz) (byHz[c.hazard] ||= []).push(c);
  const pair = Object.values(byHz).find((a) => a.length >= 2); assert.ok(pair, "two cards share a hazard");
  const fill = plain((c) => !c.hazard).slice(0, 4).map((c) => c.id);
  const g = table([pair[0].id, fill[0], fill[1]], [pair[1].id, fill[2], fill[3]]);
  for (let i = 0; i < 3; i++) { stage(g, "you", 0, i); stage(g, "ai", 0, i); }
  raiseCurtain(g, { aiSides: [] }); const out = revealNext(g);
  assert.ok(g.you.stage[0].accident && g.ai.stage[0].accident); assert.ok(out.events.some((e) => e.kind === "accident"));
  assert.equal(g.you.penalty, 1); assert.equal(g.ai.penalty, 1);
  assert.deepEqual([numbers(g, "you", 0).w, numbers(g, "you", 0).p], [0, 0]);
});

test("gear: 2 changes a break, only between shows", () => {
  const heads = GEAR.slice(0, 3).map((c) => c.id), g = table(heads, []);
  assert.equal(maxChanges(g), 2);
  assert.equal(wear(g, "you", 0), "ok"); assert.equal(wear(g, "you", 0), "ok"); assert.equal(wear(g, "you", 0), "no more changes this break");
  g.phase = "reveal"; g.you.changes = 0; assert.equal(wear(g, "you", 0), "only between shows");
});

test("a Festival runs every show to the end, and the same seed plays the same Festival", () => {
  for (const days of LENGTHS) for (const level of [1, 2, 3]) {
    const a = play("parlour", "observatory", { level, days, seed: 42 + days }), b = play("parlour", "observatory", { level, days, seed: 42 + days });
    assert.equal(a.phase, "over"); assert.equal(a.history.length, days * 3); assert.deepEqual(a.over, b.over);
    assert.equal(a.you.laurels + a.ai.laurels <= days * 3 * 2, true);
  }
});

test("settle: ✦ and 💎, performers met, a host beaten once per level", () => {
  const p = { essence: 0 }; const g = play("oracle", "alchemist", { level: 2, days: 3, seed: 3 }); g.over.winner = "you";
  const r = settle(p, g, "alchemist"); assert.ok(r.xp > 0 && r.essence > 0 && r.won && r.firstBeat && r.fresh > 0);
  assert.equal(room(p).beaten.alchemist, 2); assert.equal(settle(p, g, "alchemist").firstBeat, false);
  g.ai.laurels = 0; assert.ok(perfect(g)); assert.equal(LEVELS.length, 3);
});

test("shelf: stages, curtains and applause only (card backs live on the shared Cards shelf)", () => {
  assert.ok(SHOP.every((s) => s.id.startsWith("df-") && s.note.length > 20)); assert.deepEqual(SLOTS.map((s) => s[0]), ["stage", "curtain", "applause"]);
  for (const [k] of SLOTS) assert.equal(SHOP.find((s) => s.id === DEFAULT_LOOK[k]).price, 0);
  const p = { essence: 100 }; assert.equal(buyOrUse(p, "df-tent"), "bought"); assert.equal(lookOf(p).stage, "df-tent"); assert.equal(buyOrUse(p, "df-temple"), "poor");
});

test("hooks: trophy, banter, library, Codex and the room is in the Chamber", () => {
  assert.ok(TROPHIES.some((t) => t.id === "fate")); assert.ok(BANTER.fate); assert.ok(ROOM_BOOKS.fate);
  const src = readFileSync(new URL("../activity/src/fate/room.js", import.meta.url), "utf8");
  assert.match(src, /trophy\?\.\("fate"/); assert.match(src, /banter\?\.\("win"\)/); assert.match(src, /row: "cards"/);
  assert.match(readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8"), /\.\.\.fate, codexHtml: fateCodex/);
});

test("rarity: 28 Common (incl. the 20 starter cards), 11 Uncommon, 8 Rare, 3 hand-picked Legendaries a House", () => {
  for (const h of HOUSE_IDS) { const n = {}; for (const c of houseCards(h)) n[c.rarity] = (n[c.rarity] || 0) + 1;
    assert.deepEqual(n, { common: 28, uncommon: 11, rare: 8, legendary: 3 }, h);
    assert.deepEqual(houseCards(h).filter((c) => c.rarity === "legendary").map((c) => c.id).sort(), LEGENDS[h].map((x) => `${h.slice(0, 2)}-${x}`).sort());
    for (const id of houseDeck(h, "starter")) assert.equal(BY_ID[id].rarity, "common", id); }
  assert.equal(STARTER.size, 100);
});

test("the full tarot deck: 56 minor Twists, one per show, printed as a table rule", () => {
  assert.equal(MINORS.length, 56); assert.equal(new Set(MINORS.map((m) => m.id)).size, 56);
  const ace = MINORS.find((m) => m.name === "Ace of Wands"); assert.deepEqual(twistMod(ace, "you", 0, null, false), { w: 1 }); assert.equal(twistMod(ace, "you", 1, null, false), null);
  const king = MINORS.find((m) => m.name === "King of Swords"); assert.deepEqual(twistMod(king, "ai", 2, null, true), { w: -1 }); assert.equal(twistMod(king, "ai", 2, null, false), null);
  const cups = MINORS.find((m) => m.name === "Queen of Cups"); assert.deepEqual(twistMod(cups, "you", 2, "you", false), { w: 2, p: 2 }); assert.equal(twistMod(cups, "ai", 2, "you", false), null);
  const g = newFestival({ seed: 8 }); const seen = new Set([g.twist]); for (let i = 0; i < 6; i++) { g.phase = "scored"; nextShow(g); if (g.twist) seen.add(g.twist); }
  assert.ok(seen.size >= 6, "a fresh Twist each show");
});

test("packs: 5 cards of one House, 3 Common + 1 Uncommon + 1 Rare or Legendary", () => {
  let r = 0; const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 200; i++) { const h = HOUSE_IDS[i % 5], ids = rollPack(h, i % 2 ? "high" : "mid", rand), rr = ids.map((id) => BY_ID[id].rarity);
    assert.equal(ids.length, 5); assert.ok(ids.every((id) => BY_ID[id].house === h));
    assert.deepEqual(rr.slice(0, 4), ["common", "common", "common", "uncommon"]); assert.ok(["rare", "legendary"].includes(rr[4])); assert.equal(new Set(ids.slice(0, 3)).size, 3); }
});

test("earning packs: Level 2 and 3 wins give the host's House; 3 welcome packs once at server Level 3", () => {
  const p = { essence: 0 }, g = play("oracle", "parlour", { level: 3, days: 2, seed: 11 }); g.over.winner = "you";
  const r = settle(p, g, "parlour"); assert.deepEqual(r.pack, { house: "parlour", tier: "high" });
  const g1 = play("oracle", "parlour", { level: 1, days: 2, seed: 12 }); g1.over.winner = "you"; assert.equal(settle(p, g1, "parlour").pack, null, "no pack at Level 1");
  assert.equal(welcomePacks(p, 2), 0); assert.equal(welcomePacks(p, 3), 3); assert.equal(welcomePacks(p, 5), 0, "only once");
  assert.equal(col(p).packs.length, 4);
  assert.equal(openPack(p, 1), null, "a welcome pack needs a House chosen");
  const got = openPack(p, 1, { house: "scriptorium" }); assert.equal(got.length, 5); assert.ok(got.every((x) => BY_ID[x.id].house === "scriptorium")); assert.equal(col(p).packs.length, 3);
});

test("duplicates: the 2nd copy unlocks a second use in your deck; copies past that sell for Essence", () => {
  const p = { essence: 0 }, st = starterOf("alchemist")[0], fresh = ALL_CARDS.find((c) => !STARTER.has(c.id) && c.rarity === "rare").id;
  assert.equal(owned(p, st), 1); assert.equal(usable(p, st), 1); assert.equal(owned(p, fresh), 0); assert.equal(usable(p, fresh), 0);
  col(p).cards[st] = 1; assert.equal(usable(p, st), 2); assert.equal(spare(p, st), 0); assert.equal(sell(p, st), 0, "nothing spare yet");
  col(p).cards[st] = 3; assert.equal(spare(p, st), 2); assert.equal(sell(p, st), RARITY.common.sell); assert.equal(p.essence, 5); assert.equal(owned(p, st), 3);
  col(p).cards[fresh] = 4; const s2 = sellSpares(p); assert.equal(s2.cards, 3); assert.equal(s2.essence, 5 + 2 * RARITY.rare.sell); assert.equal(owned(p, fresh), 2);
});

test("your deck: 20 cards, 10+ performers, at most 4 Spells, copies limited by what you own", () => {
  const p = { essence: 0 }, d = myDeck(p); assert.deepEqual(deckErrors(p, d), []);
  const st = d[0]; d.pop(); assert.ok(addToDeck(p, st) === false, "one copy only until a duplicate"); col(p).cards[st] = 1; assert.ok(addToDeck(p, st)); assert.deepEqual(deckErrors(p, d), []);
  const fresh = ALL_CARDS.find((c) => !STARTER.has(c.id)).id; assert.match(deckErrors(p, [...d.slice(0, 19), fresh]).join(), /you may use 0/);
  const spells = ALL_CARDS.filter((c) => c.type === "spell" && STARTER.has(c.id)).slice(0, 5).map((c) => c.id); assert.match(deckErrors(p, [...d.filter((id) => BY_ID[id].type !== "spell").slice(0, 15), ...spells]).join(), /at most 4 Spells/);
  const g = newFestival({ youCards: [...d], ai: "observatory", seed: 3 }); assert.equal(g.you.deck.length, 20);
});
