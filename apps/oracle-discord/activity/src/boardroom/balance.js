// Board Room balance reports (print edition Phase 1, Frank approved 2026-12-04).
// The online games are the test bench for the printed boxes: every finished game sends one small report, and the
// summary says whether each House pairing is fair enough to print (45 to 55% over enough games).
// Shared by the Activity (framed.js sends), the Worker (/api/balance stores and sums) and scripts/balance-report.mjs.
// Stored in KV as bal:<game>:<matchId> with the data in the key's metadata, so a list() returns everything without
// a read per game. Both players of an online game send the same matchId, so a game is counted once.

/** Every framed Board Room game (games.js FRAMED_PAGES, checked by tests/boardroom-balance.test.js). */
export const BALANCE_GAMES = ["five-pointed", "essence-wells", "hexcraft", "grimoire-grid", "sigil-crossing", "watchers-web", "nine-seals",
  "wolf-and-coven", "hierophants-escape", "pilgrims-road", "passage-of-the-dead", "star-pilgrimage"];
/** The six games of the first printed box, Ancient Games. */
export const ANCIENT_GAMES = ["passage-of-the-dead", "pilgrims-road", "nine-seals", "hierophants-escape", "wolf-and-coven", "sigil-crossing"];
export const BALANCE_HOUSES = ["oracle", "alchemist", "observatory", "seance", "scriptorium"];
/** The print gate: a pairing is fair at 45 to 55% wins, judged once it has PAIR_MIN games; a game is ready to lock
 *  for print after READY_GAMES real games between people in Mystical mode. */
export const GATE = { low: 0.45, high: 0.55, PAIR_MIN: 20, READY_GAMES: 200 };
export const BALANCE_TTL = 60 * 60 * 24 * 365; // a year of games
const MODES = { classical: "c", mystical: "m", "three-planes": "p" }, MODE_NAME = { c: "classical", m: "mystical", p: "three-planes" };
const VS = { people: "p", ai: "a", local: "l" }, VS_NAME = { p: "people", a: "ai", l: "local" };

export const balancePrefix = (game) => `bal:${game}:`;
const house = (h) => (h === "parlour" ? "seance" : BALANCE_HOUSES.includes(h) ? h : null);
const seat = (s) => (typeof s === "string" && /^[a-z]{1,2}$/.test(s) ? s : null);

/** A game-end report from the Activity -> { key, meta } for KV, or null when it is not a valid report.
 *  body: { game, matchId, mode, vs, winner (seat), winnerHouse, loserHouse, draw, moves } */
export function balanceEntry(body, now = Date.now()) {
  const b = body && typeof body === "object" ? body : {};
  if (!BALANCE_GAMES.includes(b.game)) return null;
  if (typeof b.matchId !== "string" || !/^[\w.:-]{4,80}$/.test(b.matchId)) return null;
  const m = MODES[b.mode], v = VS[b.vs];
  if (!m || !v) return null;
  const draw = !!b.draw, ws = draw ? null : seat(b.winner);
  if (!draw && !ws) return null;
  const moves = Math.max(0, Math.min(9999, Math.floor(+b.moves || 0)));
  const meta = { m, v, d: draw ? 1 : 0, s: ws, w: house(b.winnerHouse), l: house(b.loserHouse), n: moves, t: Math.floor(now / 864e5) };
  return { key: balancePrefix(b.game) + b.matchId, meta };
}

const pct = (a, n) => (n ? Math.round((1000 * a) / n) / 10 : null);
const pairKey = (a, b) => [a, b].sort().join("|");

/** Sum KV list entries ({ name, metadata }) into the balance view for one game. */
export function summarize(entries, game = null) {
  const out = { game, games: 0, modes: {}, sides: {}, houses: {}, pairs: {}, mirrors: 0, flagged: [], gate: null };
  for (const e of entries || []) {
    const x = e && e.metadata; if (!x || !MODE_NAME[x.m] || !VS_NAME[x.v]) continue;
    out.games++;
    const mode = MODE_NAME[x.m], vs = VS_NAME[x.v];
    const mm = (out.modes[mode] ||= { people: 0, ai: 0, local: 0, draws: 0 }); mm[vs]++; if (x.d) mm.draws++;
    if (vs === "ai") continue; // practice against The Watcher: only the human side is known, so it is left out of balance
    if (!x.d && x.s) { const sm = (out.sides[mode] ||= { games: 0, wins: {} }); sm.games++; sm.wins[x.s] = (sm.wins[x.s] || 0) + 1; }
    if (mode !== "mystical" || !x.w || !x.l) continue;
    if (x.w === x.l) { out.mirrors++; continue; }
    for (const [h, won] of [[x.w, !x.d], [x.l, false]]) { const hh = (out.houses[h] ||= { games: 0, wins: 0, draws: 0 }); hh.games++; if (won) hh.wins++; if (x.d) hh.draws++; }
    const k = pairKey(x.w, x.l), p = (out.pairs[k] ||= { games: 0, draws: 0, wins: {} });
    p.games++; if (x.d) p.draws++; else p.wins[x.w] = (p.wins[x.w] || 0) + 1;
  }
  for (const h of Object.values(out.houses)) h.winPct = pct(h.wins, h.games - h.draws);
  for (const [k, p] of Object.entries(out.pairs)) {
    const [a, b] = k.split("|"), decided = p.games - p.draws;
    p.winPct = { [a]: pct(p.wins[a] || 0, decided), [b]: pct(p.wins[b] || 0, decided) };
    const share = decided ? (p.wins[a] || 0) / decided : 0.5;
    if (p.games >= GATE.PAIR_MIN && (share < GATE.low || share > GATE.high)) out.flagged.push({ pair: k, games: p.games, winPct: p.winPct });
  }
  for (const s of Object.values(out.sides)) s.winPct = Object.fromEntries(Object.entries(s.wins).map(([k, n]) => [k, pct(n, s.games)]));
  const real = out.modes.mystical ? out.modes.mystical.people : 0;
  const judged = Object.values(out.pairs).filter((p) => p.games >= GATE.PAIR_MIN).length;
  out.gate = { realMysticalGames: real, needed: GATE.READY_GAMES, pairsJudged: judged, pairsTotal: 10, flagged: out.flagged.length,
    ready: real >= GATE.READY_GAMES && judged > 0 && out.flagged.length === 0 };
  return out;
}

/** One line per game for scripts/balance-report.mjs and the doc. */
export function gateLine(s) {
  const g = s.gate || {}, state = g.ready ? "READY to lock for print" : g.flagged ? `${g.flagged} pairing(s) outside 45 to 55%` : `${g.realMysticalGames || 0} of ${g.needed} real Mystical games`;
  return `${s.game}: ${s.games} games reported · ${state} · ${g.pairsJudged || 0} of 10 House pairings judged`;
}
