// Print edition Phase 1: balance reports (activity/src/boardroom/balance.js, /api/balance) and the Ancient Games print
// audit (activity/src/boardroom/print.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BALANCE_GAMES, ANCIENT_GAMES, GATE, balanceEntry, summarize, gateLine } from "../activity/src/boardroom/balance.js";
import { ANCIENT_PRINT, PRINT_STATUS, needsWork } from "../activity/src/boardroom/print.js";
import { FRAMED_PAGES } from "../activity/src/boardroom/games.js";
import { balanceBody } from "../activity/src/boardroom/framed.js";
import { balanceRoute } from "../activity/worker.mjs";

const page = (g) => readFileSync(new URL(`../activity/src/boardroom/pages/${g}.html`, import.meta.url), "utf8");
const rep = (o = {}) => ({ game: "nine-seals", matchId: "ns-123-abc", mode: "mystical", vs: "people", winner: "w", winnerHouse: "oracle", loserHouse: "alchemist", draw: false, moves: 30, ...o });

test("balance games are exactly the framed Board Room games; Ancient Games are among them", () => {
  assert.deepEqual([...BALANCE_GAMES].sort(), [...FRAMED_PAGES].sort());
  for (const g of ANCIENT_GAMES) assert.ok(BALANCE_GAMES.includes(g), g);
});

test("balanceEntry keeps a valid report and refuses bad ones", () => {
  const e = balanceEntry(rep(), 864e5 * 20000);
  assert.equal(e.key, "bal:nine-seals:ns-123-abc");
  assert.deepEqual(e.meta, { m: "m", v: "p", d: 0, s: "w", w: "oracle", l: "alchemist", n: 30, t: 20000 });
  assert.equal(balanceEntry(rep({ winnerHouse: "parlour" })).meta.w, "seance");
  assert.equal(balanceEntry(rep({ winnerHouse: "hacker" })).meta.w, null);
  assert.equal(balanceEntry(rep({ game: "chess" })), null);
  assert.equal(balanceEntry(rep({ matchId: "a b" })), null);
  assert.equal(balanceEntry(rep({ mode: "weird" })), null);
  assert.equal(balanceEntry(rep({ vs: "bots" })), null);
  assert.equal(balanceEntry(rep({ winner: null })), null); // no winner and no draw
  assert.equal(balanceEntry(rep({ winner: null, draw: true })).meta.d, 1);
  assert.equal(balanceEntry(null), null);
});

test("framed rooms build the report from the page's end payload", () => {
  const b = balanceBody("nine-seals", { matchId: "ns-1-x", mode: "mystical", online: true, winner: "b", winnerHouse: "seance", loserHouse: "oracle", moves: 40 });
  assert.equal(b.vs, "people"); assert.equal(b.winner, "b");
  assert.ok(balanceEntry(b));
  assert.equal(balanceBody("nine-seals", { matchId: "x", vsAI: true }).vs, "ai");
  assert.equal(balanceBody("nine-seals", { matchId: "x" }).vs, "local");
  assert.equal(balanceBody("unknown", { matchId: "x" }), null);
});

test("summarize: House pairings, sides, mirrors, AI games left out, and the 45 to 55% gate", () => {
  const E = [];
  const add = (o, n) => { for (let i = 0; i < n; i++) E.push({ name: `k${E.length}`, metadata: balanceEntry(rep({ matchId: `m-${E.length}-x`, ...o })).meta }); };
  add({ winnerHouse: "oracle", loserHouse: "alchemist" }, 15);
  add({ winnerHouse: "alchemist", loserHouse: "oracle", winner: "b" }, 5); // oracle 75% over 20 games: flagged
  add({ winnerHouse: "seance", loserHouse: "scriptorium" }, 5); // too few to judge
  add({ winnerHouse: "seance", loserHouse: "seance" }, 2); // mirror
  add({ vs: "ai", winnerHouse: "oracle", loserHouse: null }, 4);
  const s = summarize(E, "nine-seals");
  assert.equal(s.games, 31);
  assert.equal(s.modes.mystical.people, 27); assert.equal(s.modes.mystical.ai, 4);
  assert.equal(s.mirrors, 2);
  assert.equal(s.pairs["alchemist|oracle"].games, 20);
  assert.equal(s.pairs["alchemist|oracle"].winPct.oracle, 75);
  assert.equal(s.houses.oracle.games, 20); assert.equal(s.houses.oracle.winPct, 75);
  assert.equal(s.flagged.length, 1);
  assert.equal(s.sides.mystical.games, 27);
  assert.equal(s.gate.ready, false); assert.equal(s.gate.pairsJudged, 1);
  assert.match(gateLine(s), /1 pairing\(s\) outside 45 to 55%/);
});

test("the gate opens at 200 real Mystical games with every judged pairing fair", () => {
  const E = [];
  for (let i = 0; i < GATE.READY_GAMES; i++) E.push({ name: `k${i}`, metadata: balanceEntry(rep({ matchId: `m-${i}-x`, winnerHouse: i % 2 ? "oracle" : "alchemist", loserHouse: i % 2 ? "alchemist" : "oracle", winner: i % 2 ? "w" : "b" })).meta });
  const s = summarize(E, "nine-seals");
  assert.equal(s.pairs["alchemist|oracle"].winPct.oracle, 50);
  assert.equal(s.gate.ready, true);
  assert.match(gateLine(s), /READY/);
});

test("/api/balance: POST needs sign-in and stores one key per match; GET sums them", async () => {
  const store = new Map();
  const env = { PROFILES: {
    put: async (k, v, o) => store.set(k, o.metadata),
    list: async ({ prefix }) => ({ keys: [...store].filter(([k]) => k.startsWith(prefix)).map(([name, metadata]) => ({ name, metadata })), list_complete: true }),
  } };
  const post = (body) => new Request("https://x/api/balance", { method: "POST", body: JSON.stringify(body) });
  const url = new URL("https://x/api/balance?game=nine-seals");
  assert.equal((await balanceRoute(post(rep()), env, url, null)).status, 401);
  assert.deepEqual(await balanceRoute(post(rep()), env, url, { id: "1" }), { ok: true });
  await balanceRoute(post(rep()), env, url, { id: "2" }); // the other player reports the same game
  assert.equal((await balanceRoute(post(rep({ game: "nope" })), env, url, { id: "1" })).status, 400);
  const s = await balanceRoute(new Request(url), env, url, null);
  assert.equal(s.games, 1);
  assert.equal((await balanceRoute(new Request("https://x/api/balance?game=zzz"), env, new URL("https://x/api/balance?game=zzz"), null)).status, 400);
});

test("print audit: every Mystical effect in the six Ancient Games pages has a print line", () => {
  assert.deepEqual(Object.keys(ANCIENT_PRINT).sort(), [...ANCIENT_GAMES].sort());
  const ids = {
    "nine-seals": [...page("nine-seals").matchAll(/\{ id: '([a-z]+)', +name: '/g)].map((m) => m[1]),
    "hierophants-escape": [...page("hierophants-escape").matchAll(/\{ id: '([a-z]+)', +name: '/g)].map((m) => m[1]),
    "sigil-crossing": [...page("sigil-crossing").matchAll(/\{ id: '([a-z]+)', +name: '/g)].map((m) => m[1]),
    "wolf-and-coven": [...page("wolf-and-coven").matchAll(/\{ id: '([a-z]+)', +name: '/g)].map((m) => m[1]),
    "pilgrims-road": [...page("pilgrims-road").match(/const OMENS = \{([\s\S]*?)\n  \};/)[1].matchAll(/^\s+(\w+):\s+\{/gm)].map((m) => m[1]),
    "passage-of-the-dead": [...page("passage-of-the-dead").match(/const VERDICTS = \{([\s\S]*?)\n  \};/)[1].matchAll(/^\s+(\w+):\s+\{/gm)].map((m) => m[1]),
  };
  for (const [g, list] of Object.entries(ids)) {
    assert.ok(list.length >= 3, `${g}: found ${list.length} effects`);
    assert.deepEqual([...new Set(list)].sort(), Object.keys(ANCIENT_PRINT[g].effects).sort(), g);
  }
  for (const g of Object.values(ANCIENT_PRINT)) for (const e of Object.values(g.effects)) {
    assert.ok(PRINT_STATUS.includes(e.status));
    if (e.status !== "card") assert.ok(e.text && e.text.length > 20);
  }
  assert.deepEqual(needsWork().map((x) => x.id), ["foresight", "foresight", "foresight"]);
});
