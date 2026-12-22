// Study partners: a member and up to three friends share one streak. A day counts when every one of them finished a daily.
// A missed day pauses the streak; it never resets. "pactof:<id>" -> pact id; "pact:<id>" = { m: [{ id, n }], streak, best, last, paused }.
// Invitations go by direct message and wait a week ("spi:<to>:<from>").
import { btn, clean, listAll, PLAY, row } from "./core.js";

export const MAX_GROUP = 4, WEEK = 60 * 60 * 24 * 7;
export const pactOf = async (kv, id) => { const k = await kv.get("pactof:" + id), p = k && await kv.get("pact:" + k, "json"); return p ? { key: k, ...p } : null; };
const save = (kv, p) => { const { key, ...doc } = p; return kv.put("pact:" + key, JSON.stringify(doc)); };
const names = (p, me) => p.m.filter((x) => x.id !== me).map((x) => `**${clean(x.n, 32)}**`).join(", ");
export async function partnersReply(kv, me) {
  const p = await pactOf(kv, me), full = p && p.m.length >= MAX_GROUP;
  const pick = { type: 5, custom_id: "live:sp:ask", placeholder: "Invite a friend", min_values: 1, max_values: 1 };
  return { content: p ? `🤝 You study with ${names(p, me)}.\n🔥 Shared streak: **${p.streak}** ${p.streak === 1 ? "day" : "days"}${p.paused ? " (paused: it picks up again when you all play)" : ""} · best ${p.best}` : "🤝 **Study partners** share one streak. It grows on days when all of you finish a daily puzzle. A missed day only pauses it.",
    components: [...(full ? [] : [row(pick)]), row(btn(PLAY, "Play today's puzzles", "✨", 1), ...(p ? [btn("live:sp:leave", "Leave the group", null, 4)] : []))] };
}
export async function invite({ kv, api, from, to }) {
  if (!to || to.bot || to.id === from.id) return "Pick another person: bots and mirrors can't study.";
  const [mine, theirs] = [await pactOf(kv, from.id), await pactOf(kv, to.id)];
  if (mine && mine.m.length >= MAX_GROUP) return "Your group is full."; if (theirs) return "They already have study partners.";
  if (await kv.get(`spi:${to.id}:${from.id}`)) return "You've already asked them. The invitation lasts a week.";
  const n = clean(from.global_name || from.username, 32);
  const r = await api.dm(to.id, { content: `🤝 **${n}** asks you to be study partners. You'd share one streak, and it grows on days when you all finish a daily puzzle.`, components: [row(btn(`live:sp:yes:${from.id}`, "Accept", "🤝", 3))] });
  if (!r.ok) return "I couldn't message them. Their direct messages may be closed.";
  await kv.put(`spi:${to.id}:${from.id}`, JSON.stringify({ n }), { expirationTtl: WEEK }); return "Invitation sent. It lasts a week.";
}
export async function accept({ kv, api, me, from }) {
  const inv = await kv.get(`spi:${me.id}:${from}`, "json"); if (!inv) return "That invitation has run out.";
  if (await pactOf(kv, me.id)) return "You already have study partners. Leave that group first.";
  const p = (await pactOf(kv, from)) || { key: `${from}-${Date.now().toString(36)}`, m: [{ id: from, n: inv.n }], streak: 0, best: 0, last: "", paused: false };
  if (p.m.length >= MAX_GROUP) return "That group filled up.";
  p.m.push({ id: me.id, n: clean(me.global_name || me.username, 32) });
  await save(kv, p); await Promise.all([kv.put("pactof:" + from, p.key), kv.put("pactof:" + me.id, p.key), kv.delete(`spi:${me.id}:${from}`)]);
  await api.dm(from, { content: `🤝 **${clean(me.global_name || me.username, 32)}** said yes. Your shared streak starts with the next day you all play.` });
  return `🤝 You're study partners with ${names(p, me.id)}.`;
}
export async function leave(kv, me) {
  const p = await pactOf(kv, me); if (!p) return "You have no study partners.";
  p.m = p.m.filter((x) => x.id !== me); await kv.delete("pactof:" + me);
  if (p.m.length < 2) { await Promise.all([...p.m.map((x) => kv.delete("pactof:" + x.id)), kv.delete("pact:" + p.key)]); } else await save(kv, p);
  return "You've left the group.";
}
/** Count one finished day for a group. Pure; the same day never counts twice. */
export function countDay(p, day, played) {
  if (p.last >= day) return p; const all = p.m.every((x) => played.has(x.id)), streak = p.streak + (all ? 1 : 0);
  return { ...p, last: day, streak, best: Math.max(p.best, streak), paused: !all && streak > 0 };
}
export async function settlePartners({ kv, day, runs }) {
  const played = new Set(Object.keys(runs));
  for (const k of await listAll(kv, "pact:")) { const p = await kv.get(k.name, "json"); if (!p) continue; const q = countDay(p, day, played); if (q !== p) await kv.put(k.name, JSON.stringify(q)); }
}
