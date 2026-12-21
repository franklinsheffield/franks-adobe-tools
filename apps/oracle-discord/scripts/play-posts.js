// The one-tap Play cards (src/play-posts.js), run by .github/workflows/play-posts.yml.
//   node scripts/play-posts.js plan   read only: prints each card, its channel, and whether one is already there
//   node scripts/play-posts.js send   posts each card (or edits the one already there) and pins it. Re-runnable.
// Cards speak as the channel's host (src/house-voices.js). An older card the bot posted itself is replaced: the host
// posts the new one, it is pinned, then the old bot card is deleted (only our own card, nothing else).
import { HOSTS } from "../activity/src/hosts/index.js";
import { playPosts, isPlayCard } from "../src/play-posts.js";
import { BOARD_GAMES } from "../activity/src/boardroom/room.js";
import { voices, speakerFor } from "../src/house-voices.js";
const mode = process.argv[2], GUILD = process.env.GUILD_ID || "1530029383404884069", token = process.env.DISCORD_BOT_TOKEN;
if (!["plan", "send"].includes(mode)) { console.error("usage: play-posts.js plan|send"); process.exit(2); }
if (!token) { console.error("DISCORD_BOT_TOKEN missing"); process.exit(1); }
const api = async (path, o = {}) => {
  for (let i = 0; i < 5; i++) {
    const r = await fetch("https://discord.com/api/v10" + path, { ...o, headers: { authorization: "Bot " + token, ...(o.body ? { "content-type": "application/json" } : {}), "x-audit-log-reason": "Science is Magic Play cards" } });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.ceil((j.retry_after || 1) * 1000))); continue; }
    if (!r.ok) throw new Error(`${o.method || "GET"} ${path}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }
  throw new Error("rate limited: " + path);
};
const V = voices(api), me = await api("/users/@me"), chans = await api(`/guilds/${GUILD}/channels`);
// The Wing text channels, so a later change can route /play there too (printed only).
for (const w of chans.filter((x) => x.type === 4 && / Wing$/.test(x.name)))
  for (const c of chans.filter((x) => x.parent_id === w.id)) console.log(`wing ${w.name}: #${c.name} (type ${c.type}) = ${c.id}`);
const link = (c, m) => `https://discord.com/channels/${GUILD}/${c}/${m}`;
for (const { channelId, label, body } of playPosts(HOSTS, BOARD_GAMES.filter((g) => g.status === "live"))) {
  const ch = chans.find((c) => c.id === channelId);
  if (!ch) { console.warn(`::warning::${label} (${channelId}) not found; skipped`); continue; }
  const pins = await api(`/channels/${channelId}/pins`).catch(() => []), recent = await api(`/channels/${channelId}/messages?limit=50`).catch(() => []);
  const hookId = await V.hookId(channelId).catch(() => null);
  const cards = [...pins, ...recent].filter((m, i, a) => isPlayCard(m, [me.id, hookId]) && a.findIndex((x) => x.id === m.id) === i);
  const mine = cards.find((m) => hookId && m.webhook_id === hookId), old = cards.find((m) => m.author.id === me.id && !m.webhook_id);
  const who = speakerFor({ channelId });
  console.log(`#${ch.name}: "${body.embeds[0].title}" (${body.embeds[0].description.length} chars), button "${body.components[0].components[0].label}", voice ${who.name}; ${mine ? `edit ${mine.id}` : old ? `repost as ${who.name}, delete bot card ${old.id}` : "new post"}`);
  if (mode === "plan") continue;
  const m = mine ? await V.editAs(channelId, mine.id, body) : await V.postAs(channelId, body, { speaker: who });
  if (!pins.some((p) => p.id === m.id)) await api(`/channels/${channelId}/pins/${m.id}`, { method: "PUT" }).catch((e) => console.warn(`::warning::could not pin in #${ch.name}: ${e.message}`));
  if (old && old.id !== m.id) await api(`/channels/${channelId}/messages/${old.id}`, { method: "DELETE" }).catch((e) => console.warn(`::warning::old card left in #${ch.name}: ${e.message}`));
  console.log("  done:", link(channelId, m.id));
}
