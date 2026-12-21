// Character voices (Frank approved 2026-12-04): the best-suited House host makes each post. The bot keeps one webhook
// per channel ("Scholar's Path voices") and posts through it with that host's name and avatar. Who speaks: the
// channel's House first, then the topic, then The Scholar's Path itself. Slash-command replies can't change sender,
// so they carry the host as the embed author instead (commandAuthor). DMs can't use webhooks: they stay with the app.
// Avatars are drawn from the shared figure with each House monocle (scripts/make-voices.mjs) and served by the worker
// at /voices/<id>.png.
import { HOSTS } from "../activity/src/hosts/index.js";

export const WEBHOOK_NAME = "Scholar's Path voices";
export const PUBLIC_URL = "https://science-is-magic-oracle.science-is-magic.workers.dev";

/** Every speaker: the five House hosts, PX-10 for Pixel Scape, and The Scholar's Path for server-wide posts. */
export const SPEAKERS = {
  ...Object.fromEntries(HOSTS.map((h) => [h.id, { id: h.id, name: h.name, emoji: h.emoji, accent: h.accent }])),
  px10: { id: "px10", name: "PX-10", emoji: "🌍", accent: "#5CF2FF" },
  path: { id: "path", name: "The Scholar's Path", emoji: "📜", accent: "#F2B63C" },
};

// Pixel Scape's channels (pixel-scape-discord memory, 2026-11-26): #terrain-builds, #showcase, #pixel-scape-play, #pixel-scape.
const PIXEL_SCAPE = ["1575402852891758693", "1575402897145860096", "1575574504133099701", "1575316259049050242"];

/** Topic words -> host, for posts outside a House channel. First match wins, so the order matters. */
export const TOPICS = [
  ["px10", /\b(pixel scape|terrain|px-10|satellite|elevation|build together)\b/i],
  ["observatory", /\b(sky|stars?|planets?|moon phase|eclipses?|meteors?|comets?|constellations?|telescope|astronom\w*|calendar|solstice|equinox)\b/i],
  ["alchemist", /\b(chemistry|chemist|elements?|flame test|alchemy|alchemist|minerals?|lab|periodic)\b/i],
  ["parlour", /\b(ghosts?|s[ée]ance|spirits?|conjur\w*|magic tricks?|houdini|history of magic|case files?|medium)\b/i],
  ["scriptorium", /\b(runes?|glyphs?|ciphers?|codes?|scribes?|books?|library|manuscripts?|inks?|alphabet)\b/i],
  ["oracle", /\b(tarot|readings?|i ching|astrology|human design|numerology|divination|cards? of the day)\b/i],
];

/** Who speaks: { channelId, topic } -> a SPEAKERS entry. Channel first, then topic, then The Scholar's Path. */
export function speakerFor({ channelId = null, topic = "" } = {}) {
  const id = channelId && String(channelId);
  if (id && PIXEL_SCAPE.includes(id)) return SPEAKERS.px10;
  const h = id && HOSTS.find((x) => x.channelIds.includes(id));
  if (h) return SPEAKERS[h.id];
  const t = TOPICS.find(([, re]) => re.test(topic || ""));
  return t ? SPEAKERS[t[0]] : SPEAKERS.path;
}
export const avatarUrl = (speaker, base = PUBLIC_URL) => `${base}/voices/${speaker.id}.png`;

/** Slash commands that belong to one House: their reply names that host as the embed author. Readings stay Oracle Iris. */
export const COMMAND_SPEAKER = { tonight: "observatory", calendar: "observatory", commission: "alchemist", booking: "parlour" };
export const commandAuthor = (command, base = PUBLIC_URL) => {
  const s = SPEAKERS[COMMAND_SPEAKER[command]]; return s ? { name: s.name, icon_url: avatarUrl(s, base) } : null;
};

/**
 * Webhook poster. api(path, opts) is the caller's Discord REST helper (bot token, retries).
 * postAs(channelId, body, { speaker?, topic?, threadId? }) -> message; editAs(channelId, messageId, body, { threadId? }).
 * Forum and thread posts: pass the parent channel and threadId (or body.thread_name to open a forum post).
 */
export function voices(api, { base = PUBLIC_URL } = {}) {
  const hooks = new Map();
  async function hookFor(channelId, create = true) {
    if (hooks.has(channelId)) return hooks.get(channelId);
    const list = await api(`/channels/${channelId}/webhooks`);
    let w = list.find((x) => x.name === WEBHOOK_NAME && x.token);
    if (!w && !create) return null;
    if (!w) w = await api(`/channels/${channelId}/webhooks`, { method: "POST", body: JSON.stringify({ name: WEBHOOK_NAME }) });
    hooks.set(channelId, w); return w;
  }
  const q = (threadId, wait = true) => `?${wait ? "wait=true&" : ""}with_components=true${threadId ? "&thread_id=" + threadId : ""}`;
  return {
    async postAs(channelId, body, { speaker, topic, threadId } = {}) {
      const s = speaker || speakerFor({ channelId, topic }), w = await hookFor(channelId);
      return api(`/webhooks/${w.id}/${w.token}${q(threadId)}`, { method: "POST", body: JSON.stringify({ ...body, username: s.name, avatar_url: avatarUrl(s, base) }) });
    },
    async editAs(channelId, messageId, body, { threadId } = {}) {
      const w = await hookFor(channelId);
      return api(`/webhooks/${w.id}/${w.token}/messages/${messageId}${q(threadId, false)}`, { method: "PATCH", body: JSON.stringify(body) });
    },
    /** The voices webhook id in a channel (null if none yet; plan runs never create one). */
    async hookId(channelId, { create = false } = {}) { const w = await hookFor(channelId, create); return w ? w.id : null; },
    /** Is this message one of ours (posted through the voices webhook in its channel)? */
    async isOurs(channelId, m) { const w = await hookFor(channelId); return m.webhook_id === w.id; },
  };
}
