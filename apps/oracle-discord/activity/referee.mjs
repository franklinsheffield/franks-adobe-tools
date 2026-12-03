// The table referee (Frank, 2026-11-30: "fix the possible cheat"): for Board Room games with hidden information, the
// call's table server (tables.mjs) holds the real game and each screen only ever sees its own view of it.
//   - Essence Wells: where a Snare is set is known only to the server and the player who set it, until it springs.
//   - Hexcraft: what lies under each fog tile is known only to the server, until a stone lifts it (or Foresight).
//   - Grimoire Grid: the spell words and letters are known only to the server; each player sees the letters they've earned.
//   - Pilgrim's Road: the dice and where the five Omens lie are known only to the server, until they are rolled or spring.
//   - Passage of the Dead: the throwing sticks and Anubis's verdicts come from the server, so no screen can see them coming.
//   - Star Pilgrimage (2 to 6 seats): wormhole exits and the Watcher's ring turns stay on the server. Seats are star tips
//     ("0".."5"); a seat nobody takes is "watcher" and the server plays it with The Watcher's own moves.
// The server makes the seed, checks every move against the engine (same engines as the game pages, copied from the
// game-suite project into referee/), applies it, and sends each member a masked state. Watchers see neither side's secrets.
import EW from "./referee/essence-wells.cjs";
import HX from "./referee/hexcraft.cjs";
import GG from "./referee/grimoire-grid.cjs";
import PR from "./referee/pilgrims-road.cjs";
import PD from "./referee/passage-of-the-dead.cjs";
import SP from "./referee/star-pilgrimage.cjs";

const HOUSES = ["oracle", "alchemist", "observatory", "seance", "scriptorium"];
const pick = (v, ok, def) => (ok.includes(v) ? v : def);
const canon = (o) => JSON.stringify(o, Object.keys(o).sort());

export const REFEREES = {
  "essence-wells": {
    E: EW,
    create: (st, seed) => EW.newGame({ mystical: st.mode === "mystical", houseW: st.houses.w, houseB: st.houses.b, seeds: pick(st.opts.seeds, [3, 4, 5, 6], 4), seed }),
    mask(s, side) { const v = JSON.parse(JSON.stringify(s)); for (const c of ["w", "b"]) if (c !== side && v.snare[c] != null) v.snare[c] = "hidden"; return v; },
    maskMove: (m, side, mover) => (m && m.snare != null && side !== mover ? { type: m.type, pit: m.pit, snare: "hidden" } : m),
    opts: (o) => ({ seeds: pick(o && o.seeds, [3, 4, 5, 6], 4) }),
  },
  hexcraft: {
    E: HX,
    create: (st, seed) => HX.newGame({ size: pick(st.opts.size, [9, 11], 11), mystical: st.mode === "mystical", houseW: st.houses.w, houseB: st.houses.b, seed }),
    mask: (s) => HX.view(s),
    maskMove: (m) => m,
    opts: (o) => ({ size: pick(o && o.size, [9, 11], 11) }),
  },
  "grimoire-grid": {
    E: GG,
    create: (st, seed) => GG.newGame({ grand: !!st.opts.grand, mystical: st.mode === "mystical", houseW: st.houses.w, houseB: st.houses.b, seed }),
    mask(s, side) {
      const v = GG.view(s, side); v.seed = 0;
      v.words = v.words.map((w) => (w.cast ? w : { ...w, word: "?".repeat(w.word.length) }));
      return v;
    },
    maskMove: (m) => m,
    opts: (o) => ({ grand: !!(o && o.grand) }),
  },
  "pilgrims-road": {
    E: PR,
    create: (st, seed) => PR.newGame({ mystical: st.mode === "mystical", houseW: st.houses.w, houseB: st.houses.b, seed }),
    mask: (s) => PR.view(s),
    maskMove: (m) => m,
    opts: () => ({}),
  },
  "passage-of-the-dead": {
    E: PD,
    create: (st, seed) => PD.newGame({ mystical: st.mode === "mystical", houseW: st.houses.w, houseB: st.houses.b, seed }),
    mask: (s) => PD.view(s),
    maskMove: (m) => m,
    opts: () => ({}),
  },
};
const SP_SEATS = { 2: [0, 3], 3: [0, 2, 4], 4: [1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] }, SP_CHAOS = [0, 1, 2, 4, 5];
REFEREES["star-pilgrimage"] = {
  E: SP, multi: true,
  seatKeys: (o) => (o.chaos ? SP_CHAOS : SP_SEATS[o.players] || SP_SEATS[2]).map(String),
  side: (k) => +k,
  create: (st, seed) => SP.newGame({ chaos: !!st.opts.chaos, players: st.opts.players, rings: !!st.opts.rings, seed }),
  mask: (s) => SP.view(s),
  maskMove: (m) => m,
  opts: (o) => { const chaos = !!(o && o.chaos); return { chaos, players: chaos ? 5 : pick(o && +o.players, [2, 3, 4, 6], 2), rings: chaos || !!(o && o.rings) }; },
  // the page finds its own hop path; like the engine, the referee checks only where it starts and ends
  check(s, a) {
    let m = null;
    if (a.type === "move" && Array.isArray(a.path) && a.path.length >= 2 && a.path.length <= 40 && a.path.every((i) => Number.isInteger(i) && i >= 0 && i < SP.N)) m = { type: "move", path: a.path.slice() };
    if (a.type === "shift") m = { type: "shift", ring: +a.ring, dir: +a.dir };
    if (!m) return null;
    try { SP.apply(s, m); return m; } catch (e) { return null; }
  },
};
const seatKeysOf = (R, opts) => (R.seatKeys ? R.seatKeys(opts) : ["w", "b"]);
const sideOf = (R, k) => (R.side ? R.side(k) : k);
/** Whose move it is: the engine's actor (Pilgrim's Road: the doubled player answers the cube), else the turn. */
export const actorOf = (R, s) => (typeof R.E.actor === "function" ? R.E.actor(s) : s.turn);
const actorKey = (R, s) => String(actorOf(R, s));
export const hasReferee = (game) => Object.prototype.hasOwnProperty.call(REFEREES, game);
export const WATCHER = "watcher";

/** A clean setup from the host: mode, Houses, the game's options, a name per seat and the match id. */
export function cleanSetup(game, st) {
  const R = REFEREES[game], x = st && typeof st === "object" ? st : {}, h = x.houses || {}, n = x.names || {}, opts = R.opts(x.opts);
  const keys = seatKeysOf(R, opts), houses = {}, names = {};
  for (const k of keys) { houses[k] = pick(h[k], HOUSES, "oracle"); names[k] = String(n[k] || (k === "w" ? "Sol" : k === "b" ? "Luna" : "The Watcher")).slice(0, 40); }
  // ranked + stake: a Battle Grounds game and its House-point stake (src/boardroom/wagers.js); the Worker keeps the points, the table only carries them
  return { mode: x.mode === "classical" ? "classical" : "mystical", houses, opts, names, ranked: !!x.ranked, stake: [0, 5, 10, 25, 50].includes(x.stake) ? x.stake : 0,
    matchId: String(x.matchId || "").replace(/[^\w-]/g, "").slice(0, 60) || "ref-" + Date.now().toString(36) };
}
/** Who may sit: every seat is a member of the call (each in one seat only), or, in games with more seats, The Watcher.
 *  Two-seat games need two different players; the others need at least two players. Returns an error, or null. */
export function seatError(game, setup, seats, memberIds) {
  const R = REFEREES[game], keys = seatKeysOf(R, cleanSetup(game, setup).opts), ids = new Set(memberIds), people = [];
  if (!seats || typeof seats !== "object") return "two different players must sit";
  for (const k of keys) {
    const v = seats[k] == null ? (R.multi ? WATCHER : null) : String(seats[k]);
    if (v === WATCHER && R.multi) continue;
    if (!v || !ids.has(v)) return R.multi ? "every seat needs a player in the call or The Watcher" : "two different players must sit";
    people.push(v);
  }
  if (new Set(people).size !== people.length || people.length < 2) return R.multi ? "at least two different players must sit" : "two different players must sit";
  return null;
}
/** A fresh 31-bit seed nobody at the table chose. */
export function freshSeed() { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] >>> 1; }

/** The seat a member sits in, or null for someone watching. */
const seatOfMember = (ref, memberId) => Object.keys(ref.seats).find((k) => ref.seats[k] === memberId && memberId !== WATCHER) || null;
/** The Watcher plays every seat it holds until a player is to move (Star Pilgrimage). */
function watcherPlays(R, ref) {
  let s = ref.s, n = 0;
  while (!s.result && ref.seats[actorKey(R, s)] === WATCHER && n++ < 2000) s = R.E.apply(s, R.E.aiMove(s));
  return s;
}
/** Start a refereed game. */
export function startGame(game, setup, seats, seed = freshSeed()) {
  const R = REFEREES[game], st = cleanSetup(game, setup), clean = {};
  for (const k of seatKeysOf(R, st.opts)) clean[k] = seats[k] == null ? WATCHER : String(seats[k]);
  if (R.multi) st.watchers = Object.keys(clean).filter((k) => clean[k] === WATCHER);
  const ref = { game, setup: st, seats: clean, s: R.create(st, seed), seq: 0, m: null, mover: null };
  return { ...ref, s: watcherPlays(R, ref) };
}
/** A member's move. Returns the new game, or throws with a reason. Resigning always resigns your own seat. */
export function playMove(ref, memberId, a) {
  const R = REFEREES[ref.game], side = seatOfMember(ref, memberId);
  if (!side) throw new Error("only seated players move");
  if (!a || typeof a !== "object" || typeof a.type !== "string") throw new Error("not a move");
  if (ref.s.result) throw new Error("the game is over");
  let m;
  if (a.type === "resign") {
    m = { type: "resign", c: sideOf(R, side) };
    if (R.multi && !ref.s.seats.includes(m.c)) throw new Error("you have already left this game");
  } else {
    if (actorKey(R, ref.s) !== side) throw new Error("not your turn");
    if (R.check) m = R.check(ref.s, a);
    else {
      const legal = R.E.legalMoves(ref.s);
      m = legal.find((x) => canon(x) === canon(a)) || legal.find((x) => x.type === a.type && Object.keys(a).every((k) => JSON.stringify(x[k]) === JSON.stringify(a[k])));
    }
    if (!m) throw new Error("not a legal move");
  }
  const next = { ...ref, s: R.E.apply(ref.s, m), seq: ref.seq + 1, m, mover: side };
  return { ...next, s: watcherPlays(R, next) };
}
/** What one member sees: their seat (or null for someone watching), the masked game and the last move. */
export function viewFor(ref, memberId) {
  const R = REFEREES[ref.game], side = seatOfMember(ref, memberId);
  return { t: "ref", game: ref.game, setup: ref.setup, seats: ref.seats, seq: ref.seq, side, turn: actorKey(R, ref.s), s: R.mask(ref.s, side), m: R.maskMove(ref.m, side, ref.mover), mover: ref.mover };
}
