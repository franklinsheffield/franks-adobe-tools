// The table referee (activity/referee.mjs, tables.mjs): the server holds games with hidden information and each member
// sees only their own view. Random full games through the referee, the masks, and the table wire.
import test from "node:test";
import assert from "node:assert/strict";
import { REFEREES, startGame, playMove, viewFor, cleanSetup, actorOf, seatError } from "../activity/referee.mjs";
import { Table } from "../activity/tables.mjs";

const SEATS = { w: "ann", b: "bo" };
const setup = (opts) => ({ mode: "mystical", houses: { w: "observatory", b: "seance" }, opts, names: { w: "Ann", b: "Bo" }, matchId: "m1" });
const OPTS = { "essence-wells": { seeds: 4 }, hexcraft: { size: 9 }, "grimoire-grid": { grand: false }, "pilgrims-road": {}, "passage-of-the-dead": {} };
let r = 7; const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);

for (const game of Object.keys(REFEREES).filter((g) => !REFEREES[g].multi)) {
  test(`${game}: random games finish through the referee`, () => {
    for (let g = 0; g < 12; g++) {
      let ref = startGame(game, setup(OPTS[game]), SEATS, 1000 + g), n = 0;
      while (!ref.s.result && n++ < 2000) {
        const legal = REFEREES[game].E.legalMoves(ref.s), m = legal[Math.floor(rand() * legal.length)];
        const who = actorOf(REFEREES[game], ref.s) === "w" ? "ann" : "bo";
        assert.throws(() => playMove(ref, who === "ann" ? "bo" : "ann", m), /not your turn/);
        ref = playMove(ref, who, m);
      }
      assert.ok(ref.s.result, "finished");
    }
  });
}

test("refusals: watchers, illegal moves, a finished game; resigning resigns your own side", () => {
  let ref = startGame("hexcraft", setup({ size: 9 }), SEATS, 5);
  assert.throws(() => playMove(ref, "cy", { type: "place", i: 0 }), /seated/);
  assert.throws(() => playMove(ref, "ann", { type: "place", i: 999 }), /legal/);
  assert.throws(() => playMove(ref, "ann", "place"), /not a move/);
  ref = playMove(ref, "bo", { type: "resign", c: "w" }); // claims to resign Sol: resigns Bo's own side
  assert.equal(ref.s.result.winner, "w");
  assert.throws(() => playMove(ref, "ann", { type: "place", i: 0 }), /over/);
});

test("Essence Wells: a Snare is seen only by the player who set it, until it springs", () => {
  let ref = startGame("essence-wells", setup({ seeds: 4 }), SEATS, 1);
  const m = REFEREES["essence-wells"].E.legalMoves(ref.s).find((x) => x.snare != null);
  ref = playMove(ref, "ann", m);
  assert.equal(viewFor(ref, "ann").s.snare.w, m.snare);
  assert.equal(viewFor(ref, "bo").s.snare.w, "hidden"); assert.equal(viewFor(ref, "bo").m.snare, "hidden");
  assert.equal(viewFor(ref, "cy").s.snare.w, "hidden"); assert.equal(viewFor(ref, "ann").m.snare, m.snare);
  assert.ok(!JSON.stringify(viewFor(ref, "bo")).includes(`"snare":{"w":${m.snare}`));
});

test("Hexcraft: fog kinds stay on the server; Grimoire Grid: words, letters and seed stay on the server", () => {
  const hx = startGame("hexcraft", setup({ size: 9 }), SEATS, 3);
  for (const who of ["ann", "bo", "cy"]) { const v = viewFor(hx, who).s; assert.ok(Object.values(v.fog).every((k) => k === "hidden")); assert.equal(v.rng, 0); }
  const gg = startGame("grimoire-grid", setup({ grand: false }), SEATS, 3);
  for (const who of ["ann", "bo", "cy"]) {
    const v = viewFor(gg, who).s; assert.equal(v.seed, 0);
    assert.ok(v.words.length && v.words.every((w) => /^\?+$/.test(w.word)));
    assert.ok(v.letters.every((L) => !L || L.ch == null));
  }
});

test("Pilgrim's Road: the dice and the Omens stay on the server; the doubled player answers the cube", () => {
  let ref = startGame("pilgrims-road", setup({}), SEATS, 11);
  for (const who of ["ann", "bo", "cy"]) { const v = viewFor(ref, who); assert.equal(v.s.rng, 0); assert.deepEqual(v.s.omens, {}); assert.equal(v.s.omensHidden, Object.keys(ref.s.omens).length); }
  assert.ok(Object.keys(ref.s.omens).length > 0);
  const R = REFEREES["pilgrims-road"], seat = (c) => (c === "w" ? "ann" : "bo");
  let n = 0;
  while (!R.E.legalMoves(ref.s).some((m) => m.type === "double") && n++ < 50) ref = playMove(ref, seat(actorOf(R, ref.s)), R.E.legalMoves(ref.s)[0]);
  const doubler = actorOf(R, ref.s), other = doubler === "w" ? "b" : "w";
  ref = playMove(ref, seat(doubler), { type: "double" });
  assert.equal(viewFor(ref, "ann").turn, other);
  assert.throws(() => playMove(ref, seat(doubler), { type: "take" }), /not your turn/);
  ref = playMove(ref, seat(other), { type: "take" }); assert.equal(ref.s.cube, 2);
  ref = playMove(ref, seat(doubler), { type: "roll" }); assert.ok(viewFor(ref, "bo").s.dice.length > 0); assert.equal(viewFor(ref, "bo").s.rng, 0);
});

test("Passage of the Dead: the sticks are thrown on the server", () => {
  let ref = startGame("passage-of-the-dead", setup({}), SEATS, 4);
  assert.equal(viewFor(ref, "bo").s.rng, 0);
  const lm = REFEREES["passage-of-the-dead"].E.legalMoves(ref.s); assert.ok(lm.some((m) => m.type === "throw"));
  ref = playMove(ref, "ann", { type: "throw" }); assert.ok(ref.s.value >= 1); assert.equal(viewFor(ref, "ann").s.rng, 0);
});

test("Star Pilgrimage: 2 to 6 seats, The Watcher plays empty seats, wormhole exits stay on the server", () => {
  const R = REFEREES["star-pilgrimage"], st = (opts) => ({ mode: "classical", opts, matchId: "sp1" });
  assert.equal(seatError("star-pilgrimage", st({ players: 3 }), { 0: "ann", 2: "bo", 4: "watcher" }, ["ann", "bo"]), null);
  assert.match(seatError("star-pilgrimage", st({ players: 3 }), { 0: "ann", 2: "watcher", 4: "watcher" }, ["ann"]), /two/);
  assert.match(seatError("star-pilgrimage", st({ players: 3 }), { 0: "ann", 2: "ann", 4: "bo" }, ["ann", "bo"]), /different/);
  assert.match(seatError("star-pilgrimage", st({ players: 2 }), { 0: "ann", 3: "zed" }, ["ann"]), /call/);
  for (let g = 0; g < 3; g++) {
    let ref = startGame("star-pilgrimage", st({ players: 3, rings: true }), { 0: "ann", 2: "bo" }, 50 + g), n = 0;
    assert.deepEqual(ref.setup.watchers, ["4"]);
    while (!ref.s.result && n++ < 3000) {
      const k = String(actorOf(R, ref.s)); assert.notEqual(ref.seats[k], "watcher", "the Watcher's seat never waits for a player");
      const who = ref.seats[k], lm = R.E.legalMoves(ref.s).filter((m) => m.type === "move");
      ref = playMove(ref, who, rand() < 0.7 ? R.E.aiMove(ref.s) : lm[Math.floor(rand() * lm.length)]);
    }
    assert.ok(ref.s.result, "finished");
  }
  let ref = startGame("star-pilgrimage", st({ chaos: true }), { 0: "ann", 1: "bo", 2: "cy", 4: "di", 5: "ed" }, 9);
  for (const who of ["ann", "zz"]) { const v = viewFor(ref, who).s; assert.equal(v.rng, 0); assert.ok(v.wormholes.length === 3 && v.wormholes.every((w) => w.b === null)); }
  assert.ok(ref.s.wormholes.every((w) => w.b && w.b.ring >= 1));
  const k = String(actorOf(R, ref.s)), other = ["ann", "bo", "cy", "di", "ed"].find((x) => ref.seats[k] !== x);
  ref = playMove(ref, other, { type: "resign", c: 0 }); assert.equal(ref.s.seats.length, 4);
  assert.throws(() => playMove(ref, other, { type: "resign" }), /left/);
  assert.equal(String(actorOf(R, ref.s)), k, "a resignation out of turn leaves the turn where it was");
});

test("setups are cleaned: unknown Houses, options and names", () => {
  const st = cleanSetup("essence-wells", { mode: "x", houses: { w: "evil", b: "seance" }, opts: { seeds: 99 }, names: { w: "A".repeat(99) }, matchId: "a b<c>" });
  assert.equal(st.mode, "mystical"); assert.equal(st.houses.w, "oracle"); assert.equal(st.opts.seeds, 4); assert.equal(st.names.w.length, 40); assert.equal(st.matchId, "abc");
});

// ---- the table wire ----
function fakeCtx() {
  const store = new Map(), socks = [];
  return { socks, storage: { get: async (k) => store.get(k), put: async (k, v) => store.set(k, v), delete: async (ks) => [].concat(ks).forEach((k) => store.delete(k)) },
    getWebSockets: () => socks.filter((s) => !s.closed) };
}
function sock(ctx) {
  const s = { att: { ok: false }, got: [], closed: false, serializeAttachment(a) { this.att = a; }, deserializeAttachment() { return this.att; },
    send(d) { this.got.push(JSON.parse(d)); }, close() { this.closed = true; } };
  ctx.socks.push(s); return s;
}
const last = (s, t) => [...s.got].reverse().find((x) => x.t === t);
async function join(tb, ctx, name) { const s = sock(ctx); await tb.message(s, JSON.stringify({ t: "hello", dev: true, name })); return s; }

test("table: the host starts, each member gets their own view, moves are checked, latecomers catch up", async () => {
  const ctx = fakeCtx(), tb = new Table(ctx, { DEV_ROOMS: "1" });
  const a = await join(tb, ctx, "Ann"), b = await join(tb, ctx, "Bo");
  const start = { t: "ref", start: { game: "essence-wells", setup: setup({ seeds: 3 }), seats: { w: "dev:Ann", b: "dev:Bo" } } };
  await tb.message(b, JSON.stringify(start)); assert.match(last(b, "ref").error, /host/);
  await tb.message(a, JSON.stringify({ t: "ref", start: { ...start.start, game: "chess" } })); assert.match(last(a, "ref").error, /referee/);
  await tb.message(a, JSON.stringify(start));
  assert.equal(last(a, "ref").side, "w"); assert.equal(last(b, "ref").side, "b"); assert.equal(last(a, "ref").s.pits[0], 3);
  const snareMove = REFEREES["essence-wells"].E.legalMoves(last(a, "ref").s).find((x) => x.snare != null);
  await tb.message(b, JSON.stringify({ t: "ref", move: snareMove })); assert.match([...b.got].reverse().find((x) => x.error).error, /turn/);
  await tb.message(a, JSON.stringify({ t: "ref", move: snareMove }));
  assert.equal(last(a, "ref").seq, 1); assert.equal(last(b, "ref").s.snare.w, "hidden"); assert.equal(last(a, "ref").s.snare.w, snareMove.snare);
  const c = await join(tb, ctx, "Cy"); assert.equal(last(c, "ref").seq, 1); assert.equal(last(c, "ref").side, null); assert.equal(last(c, "ref").s.snare.w, "hidden");
  await tb.message(a, JSON.stringify({ t: "ref", reset: true })); assert.ok(last(c, "ref").reset);
});
