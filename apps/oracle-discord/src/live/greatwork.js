// The Great Work: one goal for the whole server at a time, with no deadline. Every finished daily, by anyone, moves it on.
// Finishing one opens a story page and a keepsake for everyone, whether they took part or joined later.
// "gw" = { i, n, last, done: [{ id, at }] }.
import { btn, card, HOSTS, PLAY, row } from "./core.js";

export const WORKS = [
  { id: "lamp", name: "Relight the Courtyard Lamp", goal: 60, host: 2, keepsake: ["🏮", "Courtyard Lamp"], ask: "The great lamp in the Common Grounds went out before any of us arrived. Every puzzle finished adds a drop of oil.",
    story: ["The lamp caught on the last drop, and it did not burn yellow. It burned the green of copper salts, exactly as Magister Vell said it would.", "In the new light there were marks on the courtyard wall: five handprints, one for each House, and a sixth nobody could place.", "Altair measured it twice. \"It is not old,\" he said. \"It is only waiting.\""] },
  { id: "bridge", name: "Mend the Broken Bridge", goal: 120, host: 4, keepsake: ["🌉", "Bridge Stone"], ask: "The bridge between the wings has a gap in the middle. Every puzzle finished sets one stone.",
    story: ["The last stone had writing on the underside. Wren read it lying flat on the scaffolding, with a lantern in their teeth.", "It was a bill for the first bridge, two hundred years unpaid, made out to all five Houses together.", "So they had built it together once. Nobody had ever said why they stopped."] },
  { id: "clock", name: "Wind the Silent Clock", goal: 200, host: 1, keepsake: ["🕰️", "Silent Clock Key"], ask: "The tower clock has never struck. Every puzzle finished turns the key once.",
    story: ["It struck once, softly, and every door in the castle came off the latch.", "Vell opened the case and found no fault in it at all. The clock had been stopped by hand, with a folded page wedged behind the wheel.", "The page said: *when they can do this together, let them hear it.*"] },
  { id: "table", name: "Set the Long Table", goal: 300, host: 3, keepsake: ["🍽️", "Long Table Place Card"], ask: "There is one hall big enough for everyone, and its table is bare. Every puzzle finished lays a place.",
    story: ["They laid three hundred places and sat down, and there was one chair too many.", "Madame Rook looked at it for a long time. She knows every trick there is, and she did not explain this one.", "\"Leave it,\" she said at last. \"Whoever put their hand on that wall will want to sit down eventually.\""] },
];
const fresh = () => ({ i: 0, n: 0, last: "", done: [] });
/** Add a day's finished puzzles. Returns { doc, finished: work | null }. Counting the same day twice does nothing. */
export function advance(doc, day, count, now) {
  const d = { ...fresh(), ...(doc || {}) }; if (d.last >= day || !WORKS[d.i]) return { doc: d, finished: null };
  d.last = day; d.n += count; const w = WORKS[d.i];
  if (d.n < w.goal) return { doc: d, finished: null };
  d.done = [...d.done, { id: w.id, at: now }]; d.i++; d.n = 0; return { doc: d, finished: w };
}
export const bar = (n, of) => { const k = Math.min(10, Math.floor((n / of) * 10)); return "🟨".repeat(k) + "⬛".repeat(10 - k); };
export function workPost(w, n) {
  return { embeds: [card(HOSTS[w.host], `The Great Work: ${w.name}`, [w.ask, "", `${bar(n, w.goal)} **${n}** of ${w.goal}`, "", "No deadline. Any daily puzzle, by anyone, counts."])], components: [row(btn(PLAY, "Add to the Great Work", "✨", 1))] };
}
export function finishedPost(w, next) {
  return { embeds: [card(HOSTS[w.host], `Finished: ${w.name}`, [...w.story.flatMap((s) => [s, ""]), `${w.keepsake[0]} Everyone receives a keepsake: **${w.keepsake[1]}**. Find it in the game under Your things, The Living Server.`, ...(next ? ["", `Next: **${next.name}**.`] : [])])], components: [row(btn(PLAY, "See the keepsake", w.keepsake[0], 1))] };
}
/** For the game: the work under way, and everything finished with its story. */
export function workView(doc) {
  const d = { ...fresh(), ...(doc || {}) }, w = WORKS[d.i];
  return { now: w ? { name: w.name, ask: w.ask, n: d.n, goal: w.goal } : null, done: d.done.map((x) => WORKS.find((y) => y.id === x.id)).filter(Boolean).map((y) => ({ name: y.name, story: y.story, keepsake: y.keepsake })) };
}
