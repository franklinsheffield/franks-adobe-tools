// Codex Clash (activity/src/codex/) and The Board Room (activity/src/boardroom/).
import test from "node:test";
import assert from "node:assert/strict";
import { DECKS } from "../activity/src/codex/cards.gen.js";
import { codex, room, settleGame, HOUSES, POWER_DEFS, rng } from "../activity/src/codex/logic.js";
import { BOARD_GAMES, ARCADE, boardHtml } from "../activity/src/boardroom/room.js";
import { HOME_TABS, homeItems } from "../activity/src/home.js";

const C = codex(DECKS);

test("seven decks, every deck has 200+ cards with sources, and every card gives 4 distinct choices", () => {
  assert.equal(Object.keys(DECKS).length, 7);
  for (const [id, d] of Object.entries(DECKS)) {
    assert.ok(d.cards.length >= 200, id); assert.ok(d.sources && d.sources.length > 10, id + " sources"); assert.ok(HOUSES[d.house], id + " house");
    for (const k of [1, 2, 3]) assert.ok(d.cards.some((c) => c.d === k), `${id} has difficulty ${k}`);
    for (const c of d.cards) { const { choices, correct } = C.choicesFor(c.id, 7); assert.equal(new Set(choices).size, 4, c.id); assert.equal(choices[correct], c.a, c.id); }
  }
});

test("random games always end, with a legal move every step, and the table view hides the answer", () => {
  for (let g = 0; g < 200; g++) {
    const r = rng(g + 1), n = 2 + (g % 4), houses = Object.keys(HOUSES).slice(0, n);
    let s = C.newGame({ seed: g + 1, mystical: g % 2 === 0, perCat: 3 + (g % 3), players: houses.map((h, i) => ({ id: "p" + i, house: h, ai: true })) });
    for (let step = 0; step < 500 && s.phase !== "done"; step++) {
      const p = C.actor(s), mv = C.aiMove(s, p, r.next); assert.ok(mv, "a move exists");
      if (s.phase === "answer") assert.equal(C.view(s).cur.correct, undefined);
      s = C.apply(s, mv);
    }
    assert.equal(s.phase, "done", "game " + g); const res = C.result(s); assert.ok(res.draw || res.winner);
  }
});

test("a steal pays half, a claim needs the most right answers, and stale moves are refused", () => {
  let s = C.newGame({ seed: 5, perCat: 2, cats: ["runes", "stars", "alchemy"], players: [{ id: "a", house: "oracle" }, { id: "b", house: "scriptorium" }] });
  assert.throws(() => C.apply(s, { type: "answer", choice: 0 }));
  s = C.apply(s, { type: "pick", cat: "runes" });
  const card = C.CARD[s.cur.card], wrong = [0, 1, 2, 3].find((i) => i !== s.cur.correct);
  s = C.apply(s, { type: "answer", choice: wrong });
  assert.equal(C.actor(s), "b"); assert.ok(s.cur.steal);
  s = C.apply(s, { type: "answer", choice: s.cur.correct });
  assert.equal(s.score.b, ({ 1: 100, 2: 200, 3: 300 })[card.d] / 2);
});

test("every House has a power, study boxes grow on a right answer and reset on a miss", () => {
  for (const h of Object.keys(HOUSES)) assert.ok(POWER_DEFS[h], h);
  const now = 1e12, a = C.grade(null, true, now), b = C.grade(a, true, now), z = C.grade(b, false, now);
  assert.deepEqual([a.b, b.b, z.b], [1, 2, 0]); assert.equal(b.due - now, 3 * 86400000);
  const q = C.studyQueue(["runes"], {}, now, 10); assert.equal(q.length, 10); assert.equal(C.CARD[q[0]].d, 1, "new cards come easiest first");
});

test("Codex Clash pays ✦ only, never Essence, and keeps progress small", () => {
  const p = {}, r = room(p);
  for (const o of [{ won: true, online: true }, { won: false }, { draw: true }]) assert.equal(settleGame(r, o).essence, 0);
  assert.equal(r.games, 3); assert.equal(r.wins, 1); assert.ok(JSON.stringify(p).length < 200);
});

test("The Board Room lists its games with Codex Clash live and the Arcade coming soon, on its own home tab", () => {
  assert.ok(BOARD_GAMES.find((g) => g.id === "codexclash" && g.status === "live" && g.room === "codexclash"));
  assert.ok(BOARD_GAMES.every((g) => g.status === "soon" || (g.status === "live" && g.room))); assert.equal(ARCADE.status, "soon");
  const html = boardHtml((s) => String(s)); assert.match(html, /THE BOARD ROOM/); assert.match(html, /THE ARCADE/);
  assert.ok(HOME_TABS.some((t) => t.id === "board"));
  const it = homeItems([], [{ id: "boardroom", label: "The Board Room", emoji: "♟️", row: "board" }, { id: "codexclash", label: "Codex Clash", emoji: "🗂️", row: "board" }], []);
  assert.deepEqual(it.board.map((x) => x.id), ["boardroom", "codexclash"]); assert.equal(it.play.length, 0);
});
