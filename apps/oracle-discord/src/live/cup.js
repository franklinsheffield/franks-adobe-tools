// The House Cup. Season 1 starts 1 January 2027 and every quarter starts a new one. Points come only from play:
//   a finished daily 1, a won daily 3 (at most 5 dailies a day count per member); each Arcade board you appear on in a
//   week 2, and 5 more for its best run. Nothing bought, given or staked ever counts. A House's score is its points
//   divided by its active members (ACTIVE or more counted games), so small Houses compete evenly.
// "cup:<season>" = { e: { [id]: { h, p, g } }, week: { id, e: { [id]: points } }, last: day }. "cup:conch" = { house, season }.
import { addDays, btn, card, dayMs, HOSTS, hostOf, houseId, mention, mondayOf, PLAY, row } from "./core.js";
import { DAILIES } from "./games.js";
import { homeOf } from "../../activity/src/levels.js";
import { ARCADE_BOARD_GAMES } from "../../activity/src/arcade/board.js";

export const FIRST_DAY = "2027-01-01", DAILY_CAP = 5, ACTIVE = 3;
export const seasonOf = (day) => `${day.slice(0, 4)}-Q${Math.floor((+day.slice(5, 7) - 1) / 3) + 1}`;
export const seasonNo = (s) => (+s.slice(0, 4) - 2027) * 4 + +s.slice(6);
export const cupKey = (season) => "cup:" + season;
const fresh = () => ({ e: {}, week: { id: "", e: {} }, last: "" });

function add(doc, id, h, pts, games, week) {
  if (doc.week.id !== week) { doc.week = { id: week, e: {} }; }
  const r = (doc.e[id] ||= { h, p: 0, g: 0 }); r.h = h; r.p += pts; r.g += games; doc.week.e[id] = (doc.week.e[id] || 0) + pts;
}
/** Points for one day of dailies: runs = { [memberId]: [won, won, ...] }. */
export function scoreDay(doc, day, runs, houseOf) {
  if (doc.last >= day) return doc; // already counted: safe to run again
  for (const [id, wins] of Object.entries(runs)) {
    const h = houseOf[id]; if (!h) continue; // no House yet
    const best = wins.slice().sort((a, b) => b - a).slice(0, DAILY_CAP); add(doc, id, h, best.reduce((n, w) => n + (w ? 3 : 1), 0), best.length, mondayOf(day));
  }
  doc.last = day; return doc;
}
export function scoreArcade(doc, week, boards) {
  if (doc.arcade >= week) return doc;
  for (const b of boards) { const all = Object.entries((b && b.e) || {}).filter(([, x]) => x.h).sort((x, y) => y[1].s - x[1].s || x[1].t - y[1].t); all.forEach(([id, x], i) => add(doc, id, houseId(x.h), i ? 2 : 7, 1, week)); }
  doc.arcade = week; return doc;
}
/** Houses in order: [{ house, score, members, week }]. */
export function standings(doc) {
  const d = doc || fresh();
  return HOSTS.map((h) => { const all = Object.entries(d.e).filter(([, x]) => x.h === h.id), act = all.filter(([, x]) => x.g >= ACTIVE).length, div = Math.max(1, act);
    const sum = all.reduce((n, [, x]) => n + x.p, 0), wk = all.reduce((n, [id]) => n + ((d.week.e || {})[id] || 0), 0);
    return { house: h.id, score: Math.round((sum / div) * 10) / 10, members: act, week: Math.round((wk / div) * 10) / 10 }; }).sort((a, b) => b.score - a.score || b.members - a.members);
}
/** Count one finished day. Closes the old season when the day starts a new one. */
export async function settleCup({ kv, day, runs }) {
  if (day < FIRST_DAY) return { closed: null };
  const season = seasonOf(day), key = cupKey(season), had = await kv.get(key, "json"), doc = had || fresh(); let closed = null;
  if (!had) { const prev = seasonOf(addDays(day, -1)), old = prev !== season && await kv.get(cupKey(prev), "json"), top = old && standings(old)[0];
    if (top && top.score > 0) { closed = { house: top.house, season: prev, score: top.score }; await kv.put("cup:conch", JSON.stringify(closed)); } }
  const houseOf = {}; for (const id of Object.keys(runs)) houseOf[id] = homeOf((await kv.get("progress:" + id, "json").catch(() => null)) || {});
  scoreDay(doc, day, runs, houseOf);
  if (new Date(dayMs(day)).getUTCDay() === 0) { const wk = mondayOf(day); scoreArcade(doc, wk, await Promise.all(ARCADE_BOARD_GAMES.map((g) => kv.get(`arcade:${g}:${wk}`, "json").catch(() => null)))); }
  await kv.put(key, JSON.stringify(doc)); return { closed };
}
/** One day's runs from every daily board: { [id]: [won...] } and how many were finished. */
export async function runsOf(kv, day) {
  const runs = {}; let count = 0;
  for (const g of Object.keys(DAILIES)) { const d = await kv.get(`daily:${g}:${day}`, "json").catch(() => null); for (const [id, x] of Object.entries((d && d.e) || {})) { (runs[id] ||= []).push(x.w ? 1 : 0); count++; } }
  return { runs, count };
}
const MEDAL = ["🥇", "🥈", "🥉", "▫️", "▫️"];
export function cupPost(season, doc, conch, { role = null } = {}) {
  const s = standings(doc), lead = hostOf(s[0].house), keeper = conch && hostOf(conch.house);
  return { content: mention(role) || undefined, embeds: [card(lead, `The House Cup · Season ${seasonNo(season)}`, [s[0].score ? `${lead.house} leads.` : "Nobody has scored yet. First points are the easiest.", "",
    ...s.map((x, i) => { const h = hostOf(x.house); return `${MEDAL[i]} ${h.emoji} **${h.house}** · ${x.score}${x.week ? ` (+${x.week} this week)` : ""}`; }), "",
    keeper ? `🐚 ${keeper.house} holds the **Conch of Dignity** this quarter.` : "🐚 The **Conch of Dignity** is waiting for its first keeper."],
  { footer: { text: "Points per active member, from dailies and Arcade boards. Playing is the only way to score." } })], components: [row(btn(PLAY, "Score for your House", "🏆", 1))] };
}
export function closePost(closed) {
  const h = hostOf(closed.house);
  return { embeds: [card(h, `${h.house} wins the House Cup`, [`Season ${seasonNo(closed.season)} is over, and the count is **${closed.score}** points a member.`, "", `🐚 ${h.house} holds the **Conch of Dignity** for the next quarter. When its keeper speaks, the other Houses listen.`, "", "Every House starts again from zero today."])], components: [row(btn(PLAY, "Start the new season", "🏆", 1))] };
}
