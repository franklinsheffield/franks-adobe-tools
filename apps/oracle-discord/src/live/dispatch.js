// The Daily Dispatch: one morning post, a different host each day. Today's puzzles, yesterday's best, the weekend event.
import { addDays, btn, card, clean, dayMs, hostOfDay, mention, PLAY, row } from "./core.js";
import { DAILIES, dailyName } from "./games.js";
import { eventNow, nextEvent } from "../../activity/src/pullin.js";

const HELLO = {
  oracle: ["The cards are warm and the kettle is on. Here is your day.", "I had a feeling you'd look here first."],
  alchemist: ["Goggles on. Today's work is on the bench.", "Nothing has exploded yet. Let's change that carefully."],
  observatory: ["Clear skies or not, the puzzles are up.", "I logged the night so you could sleep. Now it's your turn."],
  parlour: ["Good morning. The curtain is up and the wires are hidden.", "I know how every trick here is done. Do you?"],
  scriptorium: ["Fresh ink, fresh ciphers.", "I left something in the margins for you today."],
};
/** Three puzzles to feature: two from the host's own House, one from elsewhere, moving on each day. */
export function featured(day, host = hostOfDay(day)) {
  const n = Math.round(dayMs(day) / 864e5), ids = Object.keys(DAILIES), own = ids.filter((i) => DAILIES[i][2] === host.id), rest = ids.filter((i) => DAILIES[i][2] !== host.id);
  return [...new Set([own[n % own.length], own[(n + 1) % own.length], rest[(n * 7) % rest.length]])];
}
/** Yesterday's boards -> [{ game, name, score, won, count }], busiest first. */
export async function bestOf(kv, day) {
  const out = [];
  for (const game of Object.keys(DAILIES)) {
    const doc = await kv.get(`daily:${game}:${day}`, "json").catch(() => null), all = Object.values((doc && doc.e) || {});
    if (!all.length) continue;
    const top = all.sort((a, b) => (b.w || 0) - (a.w || 0) || b.s - a.s || a.t - b.t)[0];
    out.push({ game, name: top.n, score: top.s, won: !!top.w, count: all.length });
  }
  return out.sort((a, b) => b.count - a.count || (a.game < b.game ? -1 : 1));
}
export function dispatchPost(day, best, { role = null } = {}) {
  const host = hostOfDay(day), noon = dayMs(day) + 43200e3, ev = eventNow(noon), next = ev ? null : nextEvent(noon), hi = HELLO[host.id];
  const lines = [hi[Math.floor(dayMs(day) / 864e5 / 5) % hi.length], "", "**Today's puzzles**", ...featured(day, host).map((g) => `• ${dailyName(g)}`), "",
    ...(best.length ? ["**Yesterday's best**", ...best.slice(0, 3).map((b) => `• ${dailyName(b.game)}: **${clean(b.name, 32)}** with ${b.score}`), ""] : []),
    ev ? `${ev.e} **${ev.name}** is on: ${ev.blurb.toLowerCase()}.` : next && next.ev ? `${next.ev.e} This weekend: **${next.ev.name}**. ${next.ev.blurb}.` : null];
  return { content: mention(role) || undefined, embeds: [card(host, "The Daily Dispatch", lines, { footer: { text: "Everyone gets the same puzzles today. Your first run counts." } })],
    components: [row(btn(PLAY, "Play today's puzzles", "✨", 1))] };
}
export async function runDispatch({ kv, cfg, api, day }) {
  const role = cfg.roles.dispatch || null, r = await api.post(cfg.ch.dispatch, dispatchPost(day, await bestOf(kv, addDays(day, -1)), { role }), [role]);
  return r.ok;
}
