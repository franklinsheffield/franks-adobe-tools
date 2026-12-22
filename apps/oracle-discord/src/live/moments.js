// Moments: a short card in #your-path when a member levels up, seals their path or earns a Prismatic trophy.
// The Worker compares each saved progress with what it last announced ("moments:<id>" = { lv, sealed, prism, off }).
// A member's first save only sets the baseline, so nobody's old achievements are announced. The hidden level 11 and the
// ½ are never mentioned: levels stop at 10 here and p.ring / p.half are not read.
import { btn, card, clean, HOSTS, hostOf, PLAY, row } from "./core.js";
import { homeOf, levelName, levelOf, pathOf, pathTitle } from "../../activity/src/levels.js";
import { TROPHIES } from "../../activity/src/trophies.js";

export const momentsKey = (id) => "moments:" + id;
/** What a saved progress shows in public. */
export function standing(p = {}) {
  const n = levelOf({ xp: p.xp, grant: p.grant });
  return { lv: Math.min(10, n), sealed: pathOf(p).length === 5 && n >= 6, prism: TROPHIES.filter((t) => (((p.trophies || {})[t.id] || {}).tier || 0) >= 4).map((t) => t.id) };
}
/** Compare with the last announced standing. Returns { rec, news } where news lists what to say. */
export function momentsOf(rec, p) {
  const now = standing(p), news = [];
  if (!rec || rec.lv == null) return { rec: { ...(rec || {}), ...now }, news, changed: true }; // first sight: baseline only
  if (now.lv > rec.lv) news.push({ k: "level", n: now.lv });
  if (now.sealed && !rec.sealed) news.push({ k: "sealed", title: pathTitle({ ...p, ring: null, half: false }) });
  for (const id of now.prism) if (!(rec.prism || []).includes(id)) news.push({ k: "prism", id });
  // a new device can send older progress first: never step back, so nothing is announced twice
  const next = { ...rec, lv: Math.max(rec.lv, now.lv), sealed: rec.sealed || now.sealed, prism: [...new Set([...(rec.prism || []), ...now.prism])] };
  return { rec: next, news, changed: news.length > 0 };
}
export function momentPost(name, p, news) {
  const host = hostOf(homeOf(p)) || HOSTS[0], who = clean(name, 32) || "A seeker";
  const lines = news.map((m) => (m.k === "level" ? `⬆️ **${who}** reached **Level ${m.n}, ${levelName(m.n)}**.`
    : m.k === "sealed" ? `🕯️ **${who}** sealed their path${m.title ? `: **${m.title}**` : ""}.`
      : `🌈 **${who}** earned the Prismatic **${(TROPHIES.find((t) => t.id === m.id) || {}).name}** in ${(TROPHIES.find((t) => t.id === m.id) || {}).game}.`));
  return { embeds: [card(host, "A moment on the path", lines)], components: [row(btn(PLAY, "Play", "✨", 1), btn("live:mom", "My moments on/off", "🔕"))] };
}
const busy = new Map(); // one isolate: two quick saves must not announce the same thing twice
export async function onProgress({ kv, cfg, api, me, p }) {
  const id = String(me.id), key = momentsKey(id), had = busy.get(id) || await kv.get(key, "json").catch(() => null);
  const { rec, news, changed } = momentsOf(had, p);
  if (!changed) return [];
  busy.set(id, rec); if (busy.size > 500) busy.delete(busy.keys().next().value);
  await kv.put(key, JSON.stringify(rec));
  if (!news.length || rec.off) return [];
  await api.post(cfg.ch.path, momentPost(me.global_name || me.username, p, news));
  return news;
}
/** The on/off button. Returns true when moments are now on for this member. */
export async function toggleMoments(kv, id) {
  const rec = (await kv.get(momentsKey(id), "json")) || {}; rec.off = !rec.off;
  busy.delete(String(id)); await kv.put(momentsKey(id), JSON.stringify(rec)); return !rec.off;
}
