// The Pulse: a private weekly note to the server owner. Counts only: no names, no readings, nothing about one member.
import { addDays, listAll } from "./core.js";
import { DAILIES, dailyName, TABLES } from "./games.js";

const TTL = 60 * 60 * 24 * 16;
/** Called when the game opens: notes that this member played today (an empty key that expires after 16 days). */
export async function touch(kv, id, day) { const k = `act:${day}:${id}`; if (!(await kv.get(k))) await kv.put(k, "1", { expirationTtl: TTL }); }
/** Called when a second person joins a table. */
export const multi = (kv, day, game, inst) => kv.put(`multi:${day}:${game}:${String(inst).slice(-60)}`, "1", { expirationTtl: TTL });

const week = async (kv, prefix, first) => (await Promise.all(Array.from({ length: 7 }, (_, i) => listAll(kv, `${prefix}:${addDays(first, i)}:`)))).flat().map((k) => k.name.split(":").slice(2));
export async function pulseOf(kv, monday) {
  const from = addDays(monday, -7), before = addDays(monday, -14);
  const now = new Set((await week(kv, "act", from)).map((x) => x[0])), prev = new Set((await week(kv, "act", before)).map((x) => x[0]));
  const rooms = {}; let runs = 0;
  for (const g of Object.keys(DAILIES)) for (let i = 0; i < 7; i++) { const d = await kv.get(`daily:${g}:${addDays(from, i)}`, "json"), n = Object.keys((d && d.e) || {}).length; if (n) { rooms[g] = (rooms[g] || 0) + n; runs += n; } }
  const tables = {}; for (const [g] of await week(kv, "multi", from)) tables[g] = (tables[g] || 0) + 1;
  const riddles = (await week(kv, "rid", from)).length;
  return { from, to: addDays(monday, -1), players: now.size, before: prev.size, back: [...now].filter((x) => prev.has(x)).length, runs, rooms, tables, riddles };
}
const dm = (d) => d.split("-").reverse().join("/");
export function pulseText(x) {
  const top = (o, name) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([g, n]) => `• ${name(g)}: ${n}`), together = Object.values(x.tables).reduce((a, b) => a + b, 0);
  return [`📈 **The Pulse** · ${dm(x.from)} to ${dm(x.to)}`, "", `**${x.players}** played (${x.before} the week before). **${x.back}** of them came back from last week.`,
    `**${x.runs}** daily puzzles finished · **${x.riddles}** riddle answers · **${together}** games with two or more people`,
    ...(x.runs ? ["", "**Busiest daily rooms**", ...top(x.rooms, dailyName)] : []), ...(together ? ["", "**Played together**", ...top(x.tables, (g) => (TABLES[g] ? `${TABLES[g][0]} ${TABLES[g][1]}` : g))] : []),
    "", "Counts only. Readings and birth details are never included."].join("\n");
}
export async function runPulse({ kv, api, guild, day }) {
  const g = await api.call("GET", `/guilds/${guild}`); if (!g.ok || !g.data.owner_id) return false;
  return (await api.dm(g.data.owner_id, { content: pulseText(await pulseOf(kv, day)) })).ok;
}
