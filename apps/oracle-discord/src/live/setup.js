// What the "Living server" workflow does to the Discord server, as plain data so it can be tested (scripts/live-setup.js runs it).
import { CLASSES } from "../../activity/src/levels.js";
import { FEATURES } from "./core.js";

export const bit = (...n) => n.reduce((a, b) => a | (1n << BigInt(b)), 0n);
export const VIEW = bit(10), READ = bit(10, 16), POST = bit(11, 35, 38), TALK = bit(10, 11, 16, 35, 38, 39);
/** Channel names lost their emoji on 03/12/2026 except in games, so compare names without them. */
export const bare = (name) => String(name).replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}]/gu, "").replace(/^[-_\s]+|[-_\s]+$/g, "").toLowerCase();
const classIds = Object.values(CLASSES).map((c) => c.id), WING = /^(oracle|alchemist|observatory|parlour|scriptorium)(-common|-notebook| wing voice)$/;
export const QUIET_DAYS = 14;
const sentAt = (id) => (id ? Number(BigInt(id) >> 22n) + 1420070400000 : 0);

// ---- the quiet map: hide, never delete ----
/** Rooms to hide: the ten Guild Halls, and Wing rooms with nothing said in QUIET_DAYS. */
export function quietRooms(chans, now) {
  return chans.filter((c) => { const n = bare(c.name); if (c.type === 0 && classIds.includes(n)) return true; return WING.test(n) && now - sentAt(c.last_message_id) > QUIET_DAYS * 864e5; });
}
/** Hiding turns each role's "can view" into "can't view" (staff and the bot keep theirs), so undo can turn exactly those back.
 *  Returns null when there is nothing to change, or when a role was already refused: undo couldn't tell those apart. */
export function hideList(ows, keep) {
  const roles = ows.filter((o) => o.type === 0 && !keep.includes(o.id)); if (roles.some((o) => BigInt(o.deny) & VIEW) || !roles.some((o) => BigInt(o.allow) & VIEW)) return null;
  return ows.map((o) => (roles.includes(o) && BigInt(o.allow) & VIEW ? { ...o, allow: String(BigInt(o.allow) & ~VIEW), deny: String(BigInt(o.deny) | VIEW) } : o));
}
export function showList(ows, keep) {
  const hit = (o) => o.type === 0 && !keep.includes(o.id) && BigInt(o.deny) & VIEW; if (!ows.some(hit)) return null;
  return ows.map((o) => (hit(o) ? { ...o, allow: String(BigInt(o.allow) | VIEW), deny: String(BigInt(o.deny) & ~VIEW) } : o));
}

// ---- new rooms ---- (Discord allows 20 characters in a forum tag, so one class name is shortened)
export const NEW_ROOMS = [
  { key: "dispatch", name: "daily-dispatch", type: 0, parent: "the threshold", who: "read", topic: "The morning post, the riddle, the House Cup and the Great Work." },
  { key: "exhibition", name: "the-exhibition", type: 15, parent: "the common grounds", who: "all", topic: "Hang what you made: one picture a post. The server votes at the start of each month, and the winner hangs in the castle." },
  { key: "guildhall", name: "guild-hall", type: 15, parent: "guild halls", who: "class", topic: "One hall for every class. Pick your class as the tag.", tags: Object.values(CLASSES).map((c) => (c.id === "astrologer-astronomer" ? "Astro-Astronomer" : c.name)) },
];
export function roomBody(r, { guild, staff, bot, classRoles, parentId }) {
  const ow = (id, type, allow, deny) => ({ id, type, allow: String(allow), deny: String(deny) }), base = [ow(staff, 0, TALK, 0n), ow(bot, 1, bit(4, 10, 11, 13, 16, 35, 38), 0n)];
  const everyone = r.who === "read" ? ow(guild, 0, READ, POST) : r.who === "all" ? ow(guild, 0, TALK, 0n) : ow(guild, 0, 0n, VIEW);
  return { name: r.name, type: r.type, topic: r.topic, parent_id: parentId, permission_overwrites: [everyone, ...base, ...(r.who === "class" ? classRoles.map((id) => ow(id, 0, TALK, 0n)) : [])], ...(r.tags ? { available_tags: r.tags.map((name) => ({ name })) } : {}) };
}

// ---- game night ----
export const NIGHT = { dow: 5, hour: 19, minute: 0 }; // Friday 7 PM Phoenix, until Frank says otherwise
export function nightEvent(start, voice) {
  const iso = new Date(start).toISOString();
  return { name: "Game night at the castle", description: "Come in, sit anywhere, and someone will deal you in. Vote for the game in #daily-dispatch.", privacy_level: 2, entity_type: 2, channel_id: voice, scheduled_start_time: iso,
    recurrence_rule: { start: iso, frequency: 2, interval: 1, by_weekday: [(new Date(start).getUTCDay() + 6) % 7] } };
}

// ---- switches ----
const NEED = { dispatch: ["ch.dispatch"], moments: ["ch.path"], pings: ["roles.dispatch", "roles.tables", "roles.night", "roles.cup"], pulse: [], cup: ["ch.cup"], tables: [], greatwork: ["ch.greatwork"], night: ["ch.night", "night"], riddle: ["ch.riddle"], start: ["ch.intro"], partners: [], bypost: [], exhibition: ["ch.exhibition", "ch.exhibitvote"] };
/** Turn features on or off in a config. Returns { cfg, problems }: with any problem, write nothing. */
export function flip(cfg, names, on) {
  const list = names.includes("all") ? FEATURES : names, problems = list.filter((f) => !FEATURES.includes(f)).map((f) => `no feature called ${f}`), next = { ...cfg, on: { ...(cfg.on || {}) } };
  for (const f of list.filter((x) => FEATURES.includes(x))) { if (on) for (const n of NEED[f]) if (!n.split(".").reduce((o, k) => (o || {})[k], cfg)) problems.push(`${f} needs ${n}: run setup first`); next.on[f] = !!on; }
  return { cfg: next, problems };
}
