// House wagers in the Battle Grounds (Frank 2026-11-30: "the battle grounds is where all the bets will be handled";
// "wagering is fine because we will use unmonetised house points only").
//
// House points are EARNED ONLY: a ranked win pays WAGER.winPoints, a won stake pays the opponent's stake. They can never
// be bought, never be converted to or from 💎 Essence or anything else, and have no cash value. Nothing in the Store,
// wallet.js or the Essence balance reads or writes them.
//
// The caps are the ones already in the game kit (pages/*.html `WAGER`, Frank 2026-11-30): stake tiers 5/10/25/50, ✦ Seekers
// stake 5 at most, a stake is at most 25% of your earned points, 200 staked a day, 2 staked games a day against the same
// opponent, no stakes against The Watcher or in pass-and-play. (Spectator bets are not built yet.)
//
// The Worker keeps the books (worker.mjs /api/wager*): one record per member (KV "hp:<userId>") and one per match
// ("wm:<matchId>"). Each player joins a ranked match when it starts (a stake of 0 is a ranked game with no wager) and
// reports the result when it ends. Each member's own record is settled by their own requests only, once both reports
// are in, so two players never write each other's records:
//   - one win and one loss: the winner gets their stake back, the loser's stake and winPoints; the loser's stake is gone.
//   - both report a draw: each stake comes back.
//   - unequal stakes or the same House on both sides: each stake comes back, no points ("void").
//   - two wins or two losses: each stake comes back, no points, and the match is flagged for staff ("disputed").
//   - a stake still held after STALE_MS (a game left unfinished) comes back.
// Pure functions only: the Worker and the Activity both import this file.

export const WAGER = { winPoints: 5, tiers: [5, 10, 25, 50], seekerMax: 5, maxShare: 0.25, dailyMax: 200, samePairDaily: 2 };
export const STALE_MS = 24 * 60 * 60 * 1000;
export const HOUSES = ["oracle", "alchemist", "observatory", "parlour", "scriptorium"];
/** The board games call the Parlour "seance". */
export const houseKey = (h) => (h === "seance" ? "parlour" : HOUSES.includes(h) ? h : null);
export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const ID = /^\d{5,25}$/, MATCH = /^[\w-]{4,60}$/;

/** A member's House points record, with today's counters reset on a new day. */
export function recOf(raw, now = Date.now()) {
  const r = raw && typeof raw === "object" ? raw : {};
  const rec = { earned: r.earned | 0, balance: r.balance | 0, day: r.day || dayOf(now), staked: r.staked | 0, pairs: { ...(r.pairs || {}) }, held: { ...(r.held || {}) }, flags: r.flags | 0 };
  if (rec.day !== dayOf(now)) { rec.day = dayOf(now); rec.staked = 0; rec.pairs = {}; }
  return rec;
}

/** Why this stake is not allowed, or null. Mirrors the kit's stakeAllowed, plus "you must hold the points". */
export function stakeError(rec, { amount, rank, opp, vsAI = false, passAndPlay = false }) {
  if (vsAI || passAndPlay) return "no stakes against The Watcher or in pass-and-play";
  if (amount === 0) return null;
  if (!WAGER.tiers.includes(amount)) return "not a stake tier";
  if (rank === "Seeker" && amount > WAGER.seekerMax) return `✦ Seekers stake ${WAGER.seekerMax} at most`;
  if (amount > rec.earned * WAGER.maxShare) return "a stake can be at most 25% of the House points you have earned";
  if (amount > rec.balance) return "not enough House points";
  if (rec.staked + amount > WAGER.dailyMax) return `the daily cap is ${WAGER.dailyMax} staked`;
  if ((rec.pairs[opp] || 0) >= WAGER.samePairDaily) return `${WAGER.samePairDaily} staked games a day against the same opponent`;
  return null;
}
/** The stake tiers this member may pick right now (0 = ranked, no wager). */
export const allowedTiers = (rec, rank, opp = "") => [0, ...WAGER.tiers.filter((t) => !stakeError(rec, { amount: t, rank, opp }))];

/** Join a ranked match. Returns { error } or { rec, match } (both changed copies). Joining twice changes nothing. */
export function join(recRaw, matchRaw, { me, matchId, amount, house, opp, rank, game }, now = Date.now()) {
  const rec = recOf(recRaw, now), match = matchRaw && typeof matchRaw === "object" ? structuredClone(matchRaw) : { players: {}, reports: {}, at: now, game: String(game || "").slice(0, 40) };
  amount = Number(amount); house = houseKey(house);
  if (!ID.test(String(me)) || !ID.test(String(opp)) || me === opp) return { error: "a ranked game needs two members" };
  if (!MATCH.test(String(matchId))) return { error: "bad match" };
  if (!house) return { error: "pick your House" };
  if (match.players[me]) return { rec, match };
  if (Object.keys(match.players).length >= 2) return { error: "this match already has two players" };
  const err = stakeError(rec, { amount, rank, opp }); if (err) return { error: err };
  match.players[me] = { amount, house, opp, at: now };
  if (amount > 0) { rec.balance -= amount; rec.staked += amount; rec.pairs[opp] = (rec.pairs[opp] || 0) + 1; }
  rec.held[matchId] = { amount, at: now };
  return { rec, match };
}

/** Record a player's result ("win" | "loss" | "draw"). */
export function report(matchRaw, me, result) {
  const match = structuredClone(matchRaw || { players: {}, reports: {} });
  if (!match.players[me]) return { error: "you did not join this match" };
  if (!["win", "loss", "draw"].includes(result)) return { error: "bad result" };
  if (!match.reports[me]) match.reports[me] = result;
  return { match };
}

/** How a finished match ends for one member: { delta, earned, house, houseDelta, outcome, flag } or null while waiting. */
export function outcomeFor(match, me) {
  const ids = Object.keys(match.players || {}), mine = match.players[me]; if (!mine) return null;
  const other = ids.find((x) => x !== me), theirs = other && match.players[other];
  const refund = (outcome, flag = false) => ({ delta: mine.amount, earned: 0, house: mine.house, houseDelta: 0, outcome, flag });
  if (!theirs || !match.reports[me] || !match.reports[other]) return null;
  const valid = ids.length === 2 && mine.opp === other && theirs.opp === me && mine.amount === theirs.amount && mine.house !== theirs.house;
  if (!valid) return refund("void"); // e.g. one side could not cover the stake and joined unstaked: everyone gets their stake back
  const a = match.reports[me], b = match.reports[other];
  if (a === "draw" && b === "draw") return refund("draw");
  if (a === "win" && b === "loss") return { delta: 2 * mine.amount + WAGER.winPoints, earned: mine.amount + WAGER.winPoints, house: mine.house, houseDelta: mine.amount + WAGER.winPoints, outcome: "win", flag: false };
  if (a === "loss" && b === "win") return { delta: 0, earned: 0, house: mine.house, houseDelta: -mine.amount, outcome: "loss", flag: false };
  return refund("disputed", true);
}

/** Settle every held match of this member that can be settled (both reports in, or stale). Returns { rec, settled[] }. */
export function settle(recRaw, matches, me, now = Date.now()) {
  const rec = recOf(recRaw, now), settled = [];
  for (const [id, h] of Object.entries(rec.held)) {
    const m = matches[id], o = m ? outcomeFor(m, me) : null;
    if (o) { rec.balance += o.delta; rec.earned += o.earned; if (o.flag) rec.flags += 1; delete rec.held[id]; settled.push({ matchId: id, ...o }); }
    else if (now - h.at > STALE_MS) { rec.balance += h.amount; delete rec.held[id]; settled.push({ matchId: id, delta: h.amount, earned: 0, outcome: "expired", houseDelta: 0 }); }
  }
  return { rec, settled };
}

/** What the Activity shows: balance, earned, today's room left and the tiers open now. */
export const view = (rec, rank) => ({ balance: rec.balance, earned: rec.earned, stakedToday: rec.staked, dailyLeft: Math.max(0, WAGER.dailyMax - rec.staked),
  held: Object.keys(rec.held).length, tiers: allowedTiers(rec, rank), winPoints: WAGER.winPoints });
