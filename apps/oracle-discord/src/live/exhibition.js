// The Exhibition: members hang what they made in the gallery forum. On the 1st the bot opens a vote on last month's
// pictures; on the 6th the winner is announced and hangs in the castle map with the maker's name until the next one.
// "exh:vote:<month>" = { msg, e: [{ id, t, o, n }], closed }, "exhv:<month>:<member>" one vote each, "exh:winner", "exh:img".
import { card, clean, dayKey, HOSTS, listAll, row, btn, PLAY } from "./core.js";

export const MAX_ENTRIES = 25, MAX_IMG = 4 * 1024 * 1024, IMG_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const monthBefore = (day) => { const d = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 2, 1)); return d.toISOString().slice(0, 7); };
const madeAt = (id) => Number(BigInt(id) >> 22n) + 1420070400000;
export async function entriesOf({ api, forum, guild, month }) {
  const [a, b] = [await api.call("GET", `/guilds/${guild}/threads/active`), await api.call("GET", `/channels/${forum}/threads/archived/public?limit=100`)]; if (!a.ok || !b.ok) return null;
  const all = [...a.data.threads.filter((t) => t.parent_id === forum), ...b.data.threads], seen = new Set();
  return all.filter((t) => !seen.has(t.id) && seen.add(t.id) && !((t.flags || 0) & 2) && dayKey(madeAt(t.id)).startsWith(month)).sort((x, y) => (BigInt(x.id) < BigInt(y.id) ? -1 : 1)).slice(0, MAX_ENTRIES).map((t) => ({ id: t.id, t: clean(t.name, 80) || "Untitled", o: t.owner_id }));
}
const monthName = (m) => ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+m.slice(5) - 1];
export function votePost(month, entries) {
  return { embeds: [card(HOSTS[4], `The Exhibition: ${monthName(month)}`, ["One of these goes up in the castle. Which one?", "", ...entries.map((e, i) => `${i + 1}. **${e.t}** · <#${e.id}>`)], { footer: { text: "One vote each, and you can change it. Closes on the 6th." } })],
    components: [row({ type: 3, custom_id: "live:exh:" + month, placeholder: "Choose one", options: entries.map((e, i) => ({ label: `${i + 1}. ${e.t}`.slice(0, 100), value: String(i) })) })] };
}
export async function castVote(kv, month, id, i) {
  const v = await kv.get("exh:vote:" + month, "json"); if (!v || v.closed) return "That vote has closed."; const e = v.e[i]; if (!e) return "That choice has faded."; if (e.o === id) return "That one's yours. Pick someone else's.";
  await kv.put(`exhv:${month}:${id}`, String(i), { metadata: { i }, expirationTtl: 60 * 60 * 24 * 60 }); return `Your vote is on **${e.t}**.`;
}
async function hang({ kv, api, e, month, fetchImpl }) {
  const m = await api.call("GET", `/channels/${e.id}/messages/${e.id}`), msg = m.ok && m.data; if (!msg) return null;
  const at = (msg.attachments || []).find((a) => IMG_TYPES.includes(String(a.content_type || "").split(";")[0]) && a.size <= MAX_IMG), w = { t: e.t, n: clean(msg.author && (msg.author.global_name || msg.author.username), 32) || "A member", month, img: false };
  if (at) { const r = await fetchImpl(at.url).catch(() => null), type = r && r.ok ? String(r.headers.get("content-type") || "").split(";")[0] : ""; if (IMG_TYPES.includes(type)) { const buf = await r.arrayBuffer(); if (buf.byteLength <= MAX_IMG) { await kv.put("exh:img", buf, { metadata: { type } }); w.img = true; } } }
  if (!w.img) await kv.delete("exh:img"); await kv.put("exh:winner", JSON.stringify(w)); return w;
}
export const winnerPost = (w, e) => ({ embeds: [card(HOSTS[4], `Now hanging in the castle: ${w.t}`, [`Made by **${w.n}**, chosen by you.`, "", `See it on the castle map, or at <#${e.id}>.`])], components: [row(btn(PLAY, "See it in the castle", "🖼️", 1))] });
export async function runExhibition({ kv, cfg, api, day, guild, fetchImpl = fetch }) {
  const forum = cfg.ch.exhibition, ch = cfg.ch.exhibitvote || cfg.ch.path, month = monthBefore(day), key = "exh:vote:" + month, d = +day.slice(8); if (!forum || !ch) return null;
  const v = await kv.get(key, "json"), save = (x) => kv.put(key, JSON.stringify(x), { expirationTtl: 60 * 60 * 24 * 70 });
  if (!v && d <= 5) {
    const e = await entriesOf({ api, forum, guild, month }); if (!e) return null; if (!e.length) { await save({ e, closed: true }); return "empty"; }
    if (e.length > 1) { const r = await api.post(ch, votePost(month, e)); if (!r.ok) return null; await save({ msg: r.data.id, e }); return "vote"; }
    await save({ e }); return "single";
  }
  if (v && !v.closed && d >= 6) {
    const n = v.e.map(() => 0); for (const k of await listAll(kv, `exhv:${month}:`)) if (k.metadata && n[k.metadata.i] != null) n[k.metadata.i]++;
    const e = v.e[n.indexOf(Math.max(...n))], w = await hang({ kv, api, e, month, fetchImpl }); if (!w) return null;
    await save({ ...v, closed: true }); if (v.msg) await api.call("PATCH", `/channels/${ch}/messages/${v.msg}`, { components: [] }); await api.post(ch, winnerPost(w, e)); return "winner";
  }
  return null;
}
