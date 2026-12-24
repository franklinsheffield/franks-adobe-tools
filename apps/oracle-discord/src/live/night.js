// Weekly game night: a repeating Discord event (made once by scripts/live-setup.js), a ballot two days before, and a host
// who opens the evening. cfg.night = { dow, hour, minute } in Phoenix time (UTC-7 all year).
import { btn, card, DAY, dayKey, hostOfDay, mention, PLAY, row } from "./core.js";
import { NIGHT_GAMES } from "./games.js";

export const PHX = 7 * 36e5;
/** The start (ms) of the first game night at or after a moment. */
export function nextNight(ms, n) {
  const p = new Date(ms - PHX), start = Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate(), n.hour, n.minute || 0) + PHX;
  for (let i = 0; i < 8; i++) { const t = start + i * DAY; if (t >= ms && new Date(t - PHX).getUTCDay() === n.dow) return t; }
  return null;
}
export function ballot(start) {
  const s = Math.floor(start / 1000);
  return { content: `🎲 **Game night** is <t:${s}:F>. What are we playing?`, poll: { question: { text: "Game night: pick the game" }, answers: NIGHT_GAMES.map(([e, t]) => ({ poll_media: { text: t, emoji: { name: e } } })), duration: 47, allow_multiselect: true } };
}
/** The most voted game (the first listed on a tie), or the week's default when nobody voted. */
export function winnerOf(poll, start) {
  const counts = ((poll && poll.results && poll.results.answer_counts) || []), votes = NIGHT_GAMES.map((_, i) => (counts.find((c) => c.id === i + 1) || {}).count || 0), top = Math.max(...votes);
  return NIGHT_GAMES[top ? votes.indexOf(top) : Math.floor(start / (7 * DAY)) % NIGHT_GAMES.length];
}
export function openingPost(start, game, { role, voice }) {
  const host = hostOfDay(dayKey(start - PHX));
  return { content: mention(role) || undefined, embeds: [card(host, "Game night is open", [`Come in, sit anywhere. Tonight's game is ${game[0]} **${game[1]}**.`, "", voice ? `Join <#${voice}>, then press the button.` : "Press the button to come in.", "New here? Sit down anyway. Someone will deal you in."])], components: [row(btn(PLAY, "Come in", "🎲", 3))] };
}
/** Every 10 minutes: post the ballot when the night is two days off, open the evening when it starts. */
export async function runNight({ kv, cfg, api, now }) {
  const n = cfg.night, ch = cfg.ch.night; if (!n || !ch) return null;
  const start = nextNight(now - 30 * 60e3, n); if (!start) return null; // still "tonight" for half an hour after the start
  const key = "night:" + dayKey(start - PHX), rec = (await kv.get(key, "json")) || {}, save = () => kv.put(key, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 10 });
  if (!rec.poll && start - now <= 2 * DAY && start - now > DAY) { const r = await api.post(ch, ballot(start)); if (!r.ok) return null; rec.poll = r.data.id; await save(); return "ballot"; }
  if (!rec.open && now >= start) {
    const m = rec.poll ? await api.call("GET", `/channels/${ch}/messages/${rec.poll}`) : null, role = cfg.roles.night;
    const r = await api.post(ch, openingPost(start, winnerOf(m && m.data && m.data.poll, start), { role, voice: cfg.ch.voice }), [role]); if (!r.ok) return null; rec.open = now; await save(); return "open";
  }
  return null;
}
