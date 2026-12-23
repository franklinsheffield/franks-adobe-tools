// Riddle in the channel: one Fact or Fib a day. A real event from the History of Magic with four years to choose from: the
// true one and three fibs, each told by a host. The next morning's post reveals the truth and says who fooled how many.
// Answers are one KV key each ("rid:<day>:<member>", the choice in its metadata), so quick answers never overwrite each other.
import { addDays, btn, card, dayMs, HOSTS, hostOfDay, listAll, MORNING, row } from "./core.js";
import { promptOf, usable } from "../../activity/src/timeline/factfib-prompts.js";
import { mulberry, seedOf } from "./rand.js";

/** The day's riddle: { ask, truth, truthText, options: [{ text, by: host | null }] } (by null = the truth). The same everywhere. */
export function riddleOf(day) {
  const all = usable(), n = all.length; let step = 97; while (gcd(step, n) !== 1) step++;
  for (let k = 0; ; k++) { // a day whose event can't give three clean fibs moves to the next event
    const e = all[(((Math.round(dayMs(day) / 864e5) * step + k) % n) + n) % n], p = promptOf(e), r = mulberry(seedOf("riddle" + k + ":" + day)), years = [];
    for (let i = 0; i < 6 && years.length < 3; i++) for (const y of p.house(r)) if (years.length < 3 && !years.some((x) => Math.abs(x - y) < 3)) years.push(y);
    if (years.length < 3 && k < n) continue;
    const hosts = HOSTS.slice(), tell = years.map((y) => ({ text: p.show(y), by: hosts.splice(Math.floor(r() * hosts.length), 1)[0] })), options = [{ text: p.show(p.truth), by: null }, ...tell];
    for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    return { ask: p.ask, truthText: p.truthText, options };
  }
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** Open from its own morning until the next one. */
export const riddleOpen = (day, now) => /^\d{4}-\d\d-\d\d$/.test(day) && now >= dayMs(day) && now < dayMs(addDays(day, 1)) + MORNING * 60e3;
export async function answerRiddle(kv, day, id, i, now) {
  const r = riddleOf(day); if (!riddleOpen(day, now)) return "That riddle has closed. The newest one is still open."; if (!r.options[i]) return "That button has faded.";
  const k = `rid:${day}:${id}`, had = await kv.get(k); if (had != null) return `You already answered **${r.options[+had]?.text}**. The truth comes out tomorrow morning.`;
  await kv.put(k, String(i), { metadata: { i }, expirationTtl: 60 * 60 * 24 * 16 }); return `Locked in: **${r.options[i].text}**. The truth comes out tomorrow morning.`;
}
export const tally = async (kv, day) => { const n = [0, 0, 0, 0]; for (const k of await listAll(kv, `rid:${day}:`)) if (k.metadata && n[k.metadata.i] != null) n[k.metadata.i]++; return n; };
export function revealLines(day, n) {
  const r = riddleOf(day), total = n.reduce((a, b) => a + b, 0), right = r.options.findIndex((o) => !o.by); if (!total) return [];
  const fooled = r.options.map((o, i) => [o, n[i]]).filter(([o, k]) => o.by && k).sort((a, b) => b[1] - a[1]).map(([o, k]) => `${o.by.emoji} ${o.by.name} fooled ${k} with ${o.text}`);
  return [`**Yesterday:** ${r.ask}`, `The truth was **${r.truthText}**. ${n[right]} of ${total} got it.`, ...(fooled.length ? [fooled.join(" · ")] : ["Nobody was fooled."]), ""];
}
export function riddlePost(day, reveal = []) {
  const r = riddleOf(day);
  return { embeds: [card(hostOfDay(day), "Fact or Fib", [...reveal, "**Today:** when did this happen?", `> ${r.ask}`, "", "One year is real. Three were made up by hosts who would love to fool you."], { footer: { text: "One answer each. The truth comes out tomorrow morning." } })],
    components: [row(...r.options.map((o, i) => btn(`live:rid:${day}:${i}`, o.text, null, 1)))] };
}
export async function runRiddle({ kv, cfg, api, day }) { const y = addDays(day, -1); return (await api.post(cfg.ch.riddle, riddlePost(day, revealLines(y, await tally(kv, y))))).ok; }
