// The House guide: /guide and the pinned "Ask the Houses" card (Frank 2026-12-01, $0 templates like /tarot).
// Members ask in words (/guide question:...) or tap topics; the answer comes back privately in a House's voice, with
// buttons to hear another House, follow a related topic, or share the answer in the channel.
//
// custom_ids (all start "guide:"):
//   guide:ask                 the card's "Ask a question" button -> a question form
//   guide:q:<house>           that form's submit
//   guide:t:<topic>:<house>   a topic button -> the topic's entries as a menu
//   guide:m:<house>           that menu (value = entry id)
//   guide:a:<entry>:<house>   an answer (another House's voice, or a related entry)
//   guide:s:<entry>:<house>   share this answer publicly in the channel
// Questions the guide can't answer are kept 60 days in KV ("guide-miss:"), question text only, no member id, so the
// guide can learn them (scripts/guide-misses.js reads them).
import { ENTRIES, TOPICS, entryById, entriesIn, topicById } from "./knowledge.js";
import { search } from "./search.js";
import { VOICES, HOUSE_ORDER, voiceOf, speak, MISS, MENU } from "./voices.js";
import { HOSTS } from "./channels.js";
import { missKind, offtopicLine, CRISIS_REPLY, SERIOUS_REPLY } from "./offtopic.js";

export const GUIDE_PREFIX = "guide:";
export const MISS_PREFIX = "guide-miss:";
export const HOUSE_PREF = "guide-house:";

export const guideCommand = {
  name: "guide", type: 1, description: "Ask the Houses how to play, use the game and earn points",
  options: [
    { type: 3, name: "question", description: "What do you want to know? e.g. how do wagers work", max_length: 200 },
    { type: 3, name: "house", description: "Which House answers (default: this channel's House, or your last pick)",
      choices: HOUSE_ORDER.map((id) => ({ name: `${VOICES[id].emoji} ${VOICES[id].house}`, value: id })) },
    { type: 5, name: "share", description: "Post the answer in the channel for everyone (default: only you see it)" },
  ],
};

const btn = (custom_id, label, emoji, style = 2) => ({ type: 2, style, custom_id, label, ...(emoji ? { emoji: { name: emoji } } : {}) });
const row = (components) => ({ type: 1, components });
const NONE = { parse: [] };
/** A title without its leading emoji (button labels carry no emoji text). */
export const plain = (t) => String(t).replace(/^[^\p{L}\p{N}]+/u, "");

/** The House row: hear this answer (or menu) from another House. */
function houseRow(make, here) {
  return row(HOUSE_ORDER.map((id) => ({ ...btn(make(id), VOICES[id].short, VOICES[id].emoji, id === here ? 1 : 2), disabled: id === here })));
}
/** The topic buttons, five to a row. */
const topicRows = (house) => { const b = TOPICS.map((t) => btn(`guide:t:${t.id}:${house}`, t.label, t.emoji)), out = []; for (let i = 0; i < b.length; i += 5) out.push(row(b.slice(i, i + 5))); return out; };

/** One answer as a message: embed in the House's colour + House row + related/share row. */
export function answerMessage(entry, house, { shared = false } = {}) {
  const v = voiceOf(house), embed = { color: v.color, description: speak(entry, house).slice(0, 4000), footer: { text: `${v.host} · ${v.house} · Ask the Houses with /guide` } };
  if (shared) return { embeds: [embed], allowed_mentions: NONE, components: [row([btn("guide:ask", "Ask the Houses", "📜", 1)])] };
  const rel = entry.related.map(entryById).filter(Boolean).slice(0, 3);
  return { embeds: [embed], allowed_mentions: NONE, components: [
    houseRow((id) => `guide:a:${entry.id}:${id}`, house),
    row([...rel.map((r) => btn(`guide:a:${r.id}:${house}`, plain(r.title).slice(0, 80))), btn(`guide:s:${entry.id}:${house}`, "Share in channel", "📣", 1)]),
  ] };
}

/** The topic menu (or one topic's entries) in a House's voice. */
export function menuMessage(house, topicId = null, lead = null) {
  const v = voiceOf(house), t = topicId && topicById(topicId);
  const comps = [];
  if (t) comps.push(row([{ type: 3, custom_id: `guide:m:${house}`, placeholder: `${t.emoji} ${t.label}: choose one`, options: entriesIn(t.id).slice(0, 25).map((e) => ({ label: e.title.slice(0, 100), value: e.id })) }]));
  comps.push(...topicRows(house), houseRow((id) => (t ? `guide:t:${t.id}:${id}` : `guide:t:start:${id}`), house));
  return { embeds: [{ color: v.color, description: lead || MENU[house] || MENU.oracle, footer: { text: `${v.host} · ${v.house}` } }], allowed_mentions: NONE, components: comps };
}

/** The pinned card (scripts/guide-post.js). Public; every button answers privately. */
export function cardMessage() {
  return { allowed_mentions: NONE, embeds: [{ color: 0xf2b63c, title: "📜 Ask the Houses",
    description: ["**Stuck on a game, or wondering how points work? Ask the Houses.**",
      "🔮 The Oracle, ⚗️ Magister Vell, 🔭 Keeper Altair, 🕯️ Madame Rook and 🪶 Archivist Wren all know the rules. Each answers in their own voice.",
      "❓ Tap **Ask a question** and type it, or pick a topic below. Only you see the answer, unless you share it.",
      "⌨️ Anywhere on the server: `/guide question: how do wagers work`",
      "✦ Then go and play. Tell us below what the guide should learn next."].join("\n\n") }],
    components: [row([btn("guide:ask", "Ask a question", "❓", 1)]), ...topicRows("oracle")] };
}

const askModal = (house) => ({ type: 9, data: { custom_id: `guide:q:${house}`, title: "Ask the Houses", components: [row([{ type: 4, custom_id: "question", label: "Your question", style: 1, min_length: 2, max_length: 200, required: true, placeholder: "e.g. how do I earn Essence?" }])] } });

/** Which House speaks: the one asked for, then this channel's House, then the member's last pick, then the Oracle. */
export async function houseFor(env, { asked, channelId, userId }) {
  if (asked && VOICES[asked]) return asked;
  const byChannel = HOSTS.find((h) => h.channelIds.includes(String(channelId || "")));
  if (byChannel) return byChannel.id;
  if (env.PROFILES && userId) { const k = await env.PROFILES.get(HOUSE_PREF + userId).catch(() => null); if (k && VOICES[k]) return k; }
  return "oracle";
}
const remember = (env, userId, house) => env.PROFILES && userId ? env.PROFILES.put(HOUSE_PREF + userId, house, { expirationTtl: 60 * 86400 }).catch(() => {}) : null;

async function logMiss(env, question) {
  console.log("guide miss:", question);
  if (!env.PROFILES) return;
  const day = new Date().toISOString().slice(0, 10);
  await env.PROFILES.put(`${MISS_PREFIX}${day}:${crypto.randomUUID().slice(0, 8)}`, String(question).slice(0, 200), { expirationTtl: 60 * 86400 }).catch(() => {});
}

/** A plain, caring message for crisis or serious questions: no House theatre, no joke, no buttons. */
const careMessage = (text) => ({ embeds: [{ color: 0x8a86b8, description: text }], allowed_mentions: NONE, components: [] });

/** Answer a typed question. Crisis and serious questions come first and are never logged or joked about; then the
 *  guide's best entry; then a game question it can't answer yet ("not yet", logged) or an off-topic one (a joke, logged). */
export async function answerQuestion(env, question, house, seed) {
  const kind = missKind(question);
  if (kind === "crisis") { console.log("guide: crisis reply sent"); return careMessage(CRISIS_REPLY); }
  if (kind === "serious") return careMessage(SERIOUS_REPLY);
  const hits = search(question);
  if (hits.length) return answerMessage(hits[0].entry, house);
  await logMiss(env, question);
  return menuMessage(house, null, kind === "game" ? MISS[house] || MISS.oracle : offtopicLine(house, seed));
}

/** The full interaction response for /guide and every guide: component or form. null when it isn't the guide's. */
export async function handleGuide(env, it, ctx = {}) {
  const user = (it.member && it.member.user) || it.user || {}, channelId = it.channel_id || (it.channel && it.channel.id);
  const priv = (data) => ({ type: 4, data: { ...data, flags: 64 } });
  // A button on an ephemeral answer updates it in place; on the public pinned card it opens a new private reply.
  const reply = (data) => ((it.message && (it.message.flags & 64)) ? { type: 7, data } : priv(data));

  if (it.type === 2 && it.data && it.data.name === "guide") {
    const o = Object.fromEntries((it.data.options || []).map((x) => [x.name, x.value]));
    const house = await houseFor(env, { asked: o.house, channelId, userId: user.id });
    if (o.house) await remember(env, user.id, o.house);
    if (!o.question || !String(o.question).trim()) return priv(menuMessage(house));
    const q = String(o.question).trim(), hit = ["crisis", "serious"].includes(missKind(q)) ? null : search(q)[0];
    if (o.share && hit) return { type: 4, data: answerMessage(hit.entry, house, { shared: true }) };
    const msg = await answerQuestion(env, q, house);
    return priv(msg);
  }
  if (it.type === 5 && String(it.data.custom_id).startsWith("guide:q:")) {
    const house = voiceOf(it.data.custom_id.split(":")[2]).id;
    const q = ((it.data.components || []).flatMap((r) => r.components).find((c) => c.custom_id === "question") || {}).value || "";
    return priv(await answerQuestion(env, q.trim(), house));
  }
  if (it.type !== 3) return null;
  const id = String(it.data.custom_id || ""), [, kind, a, b] = id.split(":");
  if (id === "guide:ask") return askModal(await houseFor(env, { channelId, userId: user.id }));
  if (kind === "t") {
    const house = b ? voiceOf(b).id : await houseFor(env, { channelId, userId: user.id });
    if (b && it.message && (it.message.flags & 64)) await remember(env, user.id, house);
    return reply(menuMessage(house, topicById(a) ? a : null));
  }
  if (kind === "m") { const e = entryById((it.data.values || [])[0]); return reply(e ? answerMessage(e, voiceOf(a).id) : menuMessage(voiceOf(a).id)); }
  if (kind === "a") { const e = entryById(a), house = voiceOf(b).id; await remember(env, user.id, house); return reply(e ? answerMessage(e, house) : menuMessage(house)); }
  if (kind === "s") { const e = entryById(a); return e ? { type: 4, data: answerMessage(e, voiceOf(b).id, { shared: true }) } : priv(menuMessage("oracle")); }
  return priv(menuMessage("oracle", null, "That button has faded. Try `/guide` again."));
}
export { ENTRIES };
