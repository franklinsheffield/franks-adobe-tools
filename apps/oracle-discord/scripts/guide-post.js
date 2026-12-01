// The pinned "📜 Ask the Houses" card (src/guide/index.js cardMessage), run by .github/workflows/guide-post.yml.
//   node scripts/guide-post.js plan [channelId]   read only: says whether the card is there and what a send would do
//   node scripts/guide-post.js send [channelId]   posts the card (or edits the one already there) and pins it
// Default channel: #🚪-choose-your-house, where new members land. Never deletes a channel or a message.
import { cardMessage } from "../src/guide/index.js";
import { CHOOSE_CHANNEL } from "../src/play-posts.js";

const [mode, channel = CHOOSE_CHANNEL] = process.argv.slice(2), token = process.env.DISCORD_BOT_TOKEN;
if (!["plan", "send"].includes(mode) || !/^\d{5,25}$/.test(channel)) { console.error("usage: guide-post.js plan|send [channelId]"); process.exit(2); }
if (!token) { console.error("DISCORD_BOT_TOKEN missing"); process.exit(1); }
const api = async (path, o = {}) => {
  for (let i = 0; i < 5; i++) {
    const r = await fetch("https://discord.com/api/v10" + path, { ...o, headers: { authorization: "Bot " + token, "content-type": "application/json", "x-audit-log-reason": "Science is Magic House guide card" } });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.ceil((j.retry_after || 1) * 1000))); continue; }
    if (!r.ok) throw new Error(`${o.method || "GET"} ${path}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }
  throw new Error("rate limited: " + path);
};
const me = await api("/users/@me"), card = cardMessage();
const isCard = (m) => m.author && m.author.id === me.id && (m.embeds || []).some((e) => e.title === card.embeds[0].title);
const pins = await api(`/channels/${channel}/pins`), recent = await api(`/channels/${channel}/messages?limit=50`);
const found = [...pins, ...recent].find(isCard);
console.log(`channel ${channel}: ${found ? `card ${found.id} ${pins.some((p) => p.id === found.id) ? "(pinned)" : "(not pinned)"}` : "no card yet"}`);
if (mode === "plan") { console.log(found ? "send would edit it in place and pin it" : "send would post it and pin it"); process.exit(0); }
const msg = found ? await api(`/channels/${channel}/messages/${found.id}`, { method: "PATCH", body: JSON.stringify(card) })
  : await api(`/channels/${channel}/messages`, { method: "POST", body: JSON.stringify(card) });
if (!pins.some((p) => p.id === msg.id)) await api(`/channels/${channel}/pins/${msg.id}`, { method: "PUT" });
console.log(`${found ? "edited" : "posted"} and pinned: https://discord.com/channels/${msg.guild_id || "1530029383404884069"}/${channel}/${msg.id}`);
