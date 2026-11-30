// The table referee (Frank, 2026-11-30: "fix the possible cheat"): for Board Room games with hidden information, the
// call's table server (tables.mjs) holds the real game and each screen only ever sees its own view of it.
//   - Essence Wells: where a Snare is set is known only to the server and the player who set it, until it springs.
//   - Hexcraft: what lies under each fog tile is known only to the server, until a stone lifts it (or Foresight).
//   - Grimoire Grid: the spell words and letters are known only to the server; each player sees the letters they've earned.
// The server makes the seed, checks every move against the engine (same engines as the game pages, copied from the
// game-suite project into referee/), applies it, and sends each member a masked state. Watchers see neither side's secrets.
import EW from "./referee/essence-wells.cjs";
import HX from "./referee/hexcraft.cjs";
import GG from "./referee/grimoire-grid.cjs";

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
};
export const hasReferee = (game) => Object.prototype.hasOwnProperty.call(REFEREES, game);

/** A clean setup from the host: mode, Houses, the game's options, names and match id. */
export function cleanSetup(game, st) {
  const R = REFEREES[game], x = st && typeof st === "object" ? st : {}, h = x.houses || {}, n = x.names || {};
  return { mode: x.mode === "classical" ? "classical" : "mystical", houses: { w: pick(h.w, HOUSES, "oracle"), b: pick(h.b, HOUSES, "oracle") },
    opts: R.opts(x.opts), names: { w: String(n.w || "Sol").slice(0, 40), b: String(n.b || "Luna").slice(0, 40) },
    matchId: String(x.matchId || "").replace(/[^\w-]/g, "").slice(0, 60) || "ref-" + Date.now().toString(36) };
}
/** A fresh 31-bit seed nobody at the table chose. */
export function freshSeed() { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] >>> 1; }

/** Start a refereed game. */
export function startGame(game, setup, seats, seed = freshSeed()) {
  const R = REFEREES[game], st = cleanSetup(game, setup);
  return { game, setup: st, seats: { w: String(seats.w), b: String(seats.b) }, s: R.create(st, seed), seq: 0, m: null, mover: null };
}
/** A member's move. Returns the new game, or throws with a reason. Resigning always resigns your own side. */
export function playMove(ref, memberId, a) {
  const R = REFEREES[ref.game], side = ref.seats.w === memberId ? "w" : ref.seats.b === memberId ? "b" : null;
  if (!side) throw new Error("only seated players move");
  if (!a || typeof a !== "object" || typeof a.type !== "string") throw new Error("not a move");
  if (ref.s.result) throw new Error("the game is over");
  let m;
  if (a.type === "resign") m = { type: "resign", c: side };
  else {
    if (ref.s.turn !== side) throw new Error("not your turn");
    m = R.E.legalMoves(ref.s).find((x) => canon(x) === canon(a));
    if (!m) throw new Error("not a legal move");
  }
  return { ...ref, s: R.E.apply(ref.s, m), seq: ref.seq + 1, m, mover: side };
}
/** What one member sees: their side (or null for a watcher), the masked game and the last move. */
export function viewFor(ref, memberId) {
  const R = REFEREES[ref.game], side = ref.seats.w === memberId ? "w" : ref.seats.b === memberId ? "b" : null;
  return { t: "ref", game: ref.game, setup: ref.setup, seats: ref.seats, seq: ref.seq, side, s: R.mask(ref.s, side), m: R.maskMove(ref.m, side, ref.mover), mover: ref.mover };
}
