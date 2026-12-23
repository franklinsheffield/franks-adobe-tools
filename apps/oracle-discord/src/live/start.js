// The first ten minutes: a private checklist from the button in the Threshold (pick a House, play one short game,
// introduce yourself). The introduction is one line, checked by the party word filter, posted as a card with the
// member's House crest, and that House's host answers it. One introduction each ("intro:<id>").
import { btn, card, clean, HOSTS, hostOf, PLAY, row } from "./core.js";
import { homeOf } from "../../activity/src/levels.js";
import { check, WHY } from "../../activity/src/party/filter.js";

export const INTRO_MAX = 180;
const REPLY = {
  oracle: "I drew a card for you before you finished typing. It was a good one.", alchemist: "Welcome. There's a spare pair of goggles on the hook. They're yours now.",
  observatory: "I've put your name in the log, next to tonight's stars.", parlour: "Lovely to meet you. Watch my left hand, never my right.", scriptorium: "I've written you into the margins. That's where the best things go.",
};
export function startPost() {
  return { embeds: [card(HOSTS[4], "New here? Take ten minutes", ["1. **Pick your House.** Five doors, five hosts, one home.", "2. **Play one short game.** Two minutes is plenty.", "3. **Say hello.** One line, and your host answers.", "", "Press the button and I'll keep your place."])], components: [row(btn("live:start", "Begin", "🚪", 3), btn(PLAY, "Straight to the doors", "✨", 1))] };
}
/** Where a member stands: { house, played, intro }. */
export async function stepsOf(kv, id) {
  const p = (await kv.get("progress:" + id, "json")) || {}, wins = Object.values(p.trophies || {}).some((t) => Object.values((t && t.wins) || {}).some((n) => n > 0));
  return { house: homeOf(p), played: wins || Object.values(p.daily || {}).some((d) => d && d.played > 0), intro: !!(await kv.get("intro:" + id)) };
}
export function startReply(s) {
  const h = hostOf(s.house), done = s.house && s.played && s.intro, t = (ok, text) => `${ok ? "✅" : "▫️"} ${text}`;
  return { content: [done ? "That's all three. You belong here now." : "Your first ten minutes:", "", t(s.house, h ? `Your House is ${h.emoji} **${h.house}**` : "Pick your House"), t(s.played, "Play one short game"), t(s.intro, "Say hello"), ...(done ? [] : ["", "Come back to this button any time. It remembers."])].join("\n"),
    components: done ? [] : [row(btn(PLAY, s.house ? "Play a short game" : "Pick your House", s.house ? "🎲" : "🚪", s.house && s.played ? 2 : 1), btn("live:intro", "Say hello", "👋", s.house && s.played ? 1 : 2))] };
}
export const introModal = () => ({ custom_id: "live:intro", title: "Say hello", components: [row({ type: 4, custom_id: "line", style: 2, label: "One line: what brought you here?", min_length: 3, max_length: INTRO_MAX, required: true })] });
/** Check the whole line: the filter reads 60 characters at a time, so it goes through in overlapping pieces. */
export function checkIntro(raw) {
  const text = String(raw || "").replace(/\s+/g, " ").trim().slice(0, INTRO_MAX);
  for (let i = 0; i === 0 || i < text.length; i += 30) { const c = check(text.slice(i, i + 60)); if (!c.ok && (c.why !== "empty" || i === 0)) return { ok: false, why: WHY[c.why] || "Try different words." }; }
  return { ok: true, text: clean(text, INTRO_MAX) };
}
export function introPost(user, house, text) {
  const h = hostOf(house), name = clean(user.global_name || user.username, 32) || "A new seeker", avatar = user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null;
  return { embeds: [{ title: `${h.emoji} ${name}`, description: `“${text}”`, color: h.color, footer: { text: h.house }, ...(avatar ? { thumbnail: { url: avatar } } : {}) }, card(h, "", [REPLY[h.id]])].map((e) => { if (!e.title) delete e.title; return e; }) };
}
export async function submitIntro({ kv, cfg, api, user, raw }) {
  if (await kv.get("intro:" + user.id)) return "You've already said hello. Once is plenty.";
  const s = await stepsOf(kv, user.id); if (!s.house) return "Pick your House first, then your host can answer you.";
  const c = checkIntro(raw); if (!c.ok) return c.why;
  const r = await api.post(cfg.ch.intro, introPost(user, s.house, c.text)); if (!r.ok) return "I couldn't post that just now. Try again in a minute.";
  await kv.put("intro:" + user.id, "1"); return `Posted in <#${cfg.ch.intro}>. Your host has answered.`;
}
