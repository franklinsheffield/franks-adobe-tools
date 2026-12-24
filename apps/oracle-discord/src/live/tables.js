// Table's open: when someone has waited alone at a shared table for a little while, the bot posts "needs one more" in the
// channel that game is running in, with a Join button. Launching from there joins the same call, so the button lands on the
// same table. The post is deleted once enough people sit down or the table empties. Called by the table server (tables.mjs).
import { btn, clean, dayKey, discord, GUILD, isOn, loadConfig, mention, PLAY, row } from "./core.js";
import { TABLES } from "./games.js";
import { multi } from "./pulse.js";

export const WAIT = 25000, QUIET = 600; // wait before posting (ms); at most one post per game and channel in this many seconds
/** The server channel an Activity instance runs in ("i-...-gc-<guild>-<channel>"), or null in DMs and elsewhere. */
export function channelOf(inst, guild = GUILD) { const m = /-gc-(\d+)-(\d+)$/.exec(String(inst || "")); return m && m[1] === String(guild) ? m[2] : null; }
export function openPost(game, members, role) {
  const [e, name, need] = TABLES[game], left = need - members.length, host = clean((members[0] || {}).name, 32) || "Someone";
  return { content: `${e} **${name}** needs ${left === 1 ? "one more" : `${left} more`}. ${host} is at the table.${role ? " " + mention(role) : ""}`, components: [row(btn(PLAY, "Join the table", "🪑", 3))] };
}
/** Bring the post in line with who is at the table. due: the wait is over, so it may post. */
export async function syncOpen({ storage, env, members, due = false, now = Date.now(), fetchImpl = fetch }) {
  const at = await storage.get("where"); if (!at || !TABLES[at.game] || !env.PROFILES) return;
  const n = members.length, need = TABLES[at.game][2], msg = await storage.get("open");
  if (n >= 2 && !(await storage.get("counted"))) { await storage.put("counted", 1); if (isOn(await loadConfig(env.PROFILES), "pulse")) await multi(env.PROFILES, dayKey(now), at.game, at.inst); }
  if (n === 0) await storage.delete("counted");
  if (msg && (n === 0 || n >= need)) { await storage.delete("open"); await discord(env, fetchImpl).call("DELETE", `/channels/${msg.ch}/messages/${msg.id}`); return; }
  if (msg || n === 0 || n >= need) return;
  if (!due) { if (storage.setAlarm) await storage.setAlarm(now + WAIT); return; }
  const cfg = await loadConfig(env.PROFILES), ch = channelOf(at.inst, env.GUILD_ID || GUILD); if (!isOn(cfg, "tables") || !ch) return;
  const quiet = `tblopen:${ch}:${at.game}`; if (await env.PROFILES.get(quiet)) return;
  await env.PROFILES.put(quiet, "1", { expirationTtl: QUIET });
  const r = await discord(env, fetchImpl).post(ch, openPost(at.game, members, cfg.roles.tables), [cfg.roles.tables]);
  if (r.ok && r.data) await storage.put("open", { ch, id: r.data.id });
}
