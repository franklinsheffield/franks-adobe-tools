// 🕹️ Arcade weekly boards (2026-12-16): each Arcade game keeps one board a week on the Activity Worker
// (KV "arcade:<game>:<week>", GET/POST /api/arcade/<game>). A member's best run of the week counts, under their
// sworn House (the first House they picked), so the board shows the top seekers and each House's best. Scores are
// sent by the page, so each game has a ceiling per second of play (RATE) that throws out impossible runs.
// Nothing here pays anything: the boards are for bragging rights only.

export const ARCADE_BOARD_GAMES = ["orbit-keeper", "sigil-snap", "moth-and-flame"];
/** The most a game can score per second of play, plus a little start-up allowance. Tuned well above honest play. */
export const RATE = { "orbit-keeper": { perSec: 90, base: 200 }, "sigil-snap": { perSec: 1200, base: 1000 }, "moth-and-flame": { perSec: 160, base: 300 } };
export const HOUSES = ["oracle", "alchemist", "observatory", "seance", "scriptorium"];
export const BOARD_MAX = 5000; // players a week per game
export const BOARD_TTL = 60 * 60 * 24 * 7 * 5; // keep five weeks

/** The week a time falls in, named by its Monday (UTC), e.g. "2026-12-14". */
export function weekOf(ms = Date.now()) {
  const d = new Date(ms), day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}
/** Is this run possible? score and secs as sent by the page. */
export function plausible(game, score, secs) {
  const r = RATE[game];
  if (!r || typeof score !== "number" || !Number.isFinite(score) || score < 0) return false;
  if (typeof secs !== "number" || !Number.isFinite(secs) || secs < 0 || secs > 60 * 60) return false;
  return score <= r.base + r.perSec * secs;
}
/** Add a run to a board doc ({ e: { [id]: { n, h, s, t } } }). Only a better score replaces a member's entry. Returns true when it changed. */
export function addRun(doc, me, house, score, now = Date.now()) {
  const id = String(me.id), cur = doc.e[id], s = Math.floor(score);
  if (!cur && Object.keys(doc.e).length >= BOARD_MAX) return false;
  if (cur && cur.s >= s) return false;
  doc.e[id] = { n: String(me.global_name || me.username || "seeker").slice(0, 32), h: HOUSES.includes(house) ? house : null, s, t: now };
  return true;
}
/** What a member sees: the top ten, their own place, and each House's best (and how many of its members played). */
export function arcadeView(doc, meId, week) {
  const all = Object.entries((doc && doc.e) || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.s - a.s || a.t - b.t);
  const row = (x, i) => ({ rank: i + 1, name: x.n, house: x.h || null, score: x.s, me: x.id === String(meId) });
  const i = all.findIndex((x) => x.id === String(meId));
  const houses = HOUSES.map((h) => { const m = all.filter((x) => x.h === h); return { house: h, best: m[0] ? m[0].s : 0, who: m[0] ? m[0].n : null, players: m.length }; })
    .sort((a, b) => b.best - a.best);
  return { week, count: all.length, top: all.slice(0, 10).map(row), me: i >= 0 ? row(all[i], i) : null, houses };
}
