// Decks of Fate balance sim: AI against AI over every House pairing. node scripts/fate-sim.mjs [games] [level] [days]
import { newFestival, raiseCurtain, aiDebunk, revealNext, scoreShow, nextShow, other } from "../activity/src/fate/logic.js";
import { HOUSE_IDS } from "../activity/src/fate/cards.js";

export function play(a, b, { level = 2, days = 3, seed = 1, youDeck = "starter", aiDeck } = {}) {
  const g = newFestival({ you: a, ai: b, level, days, seed, youDeck, aiDeck: aiDeck || youDeck });
  // the "you" side plays the same deck strength as the host at this level
  if (level > 1) { /* same deck choice handled by youDeck */ }
  let guard = 0;
  while (g.phase !== "over" && guard++ < 200) {
    raiseCurtain(g, { aiSides: ["you", "ai"] });
    while (g.phase === "reveal") { const slot = g.order[g.turn]; aiDebunk(g, slot, "ai"); aiDebunk(g, slot, "you"); revealNext(g); }
    scoreShow(g); nextShow(g);
  }
  return g;
}
export const _x = 0;
const N = +(process.argv[2] || 400), level = +(process.argv[3] || 2), days = +(process.argv[4] || 3), deckArg = process.argv[5];
if (import.meta.url === `file://${process.argv[1]}`) {
  const deck = deckArg || (level === 1 ? "starter" : level === 2 ? "advanced" : "master");
  const rows = []; let draws = 0, total = 0;
  for (const a of HOUSE_IDS) for (const b of HOUSE_IDS) { if (a >= b) continue; let wa = 0, wb = 0;
    for (let i = 0; i < N; i++) { const swap = i % 2; const g = play(swap ? b : a, swap ? a : b, { level, days, seed: 1000 + i * 7919, youDeck: deck });
      const w = g.over.winner; if (!w) { draws++; continue; } const winHouse = w === "you" ? (swap ? b : a) : (swap ? a : b); if (winHouse === a) wa++; else wb++; total++; }
    rows.push([a, b, (100 * wa / (wa + wb)).toFixed(1)]); }
  const byHouse = Object.fromEntries(HOUSE_IDS.map((h) => [h, []])); for (const [a, b, p] of rows) { byHouse[a].push(+p); byHouse[b].push(100 - p); }
  console.log(`${deck} decks, level ${level}, ${days} days, ${N} games per pairing, draws ${draws}`);
  for (const r of rows) console.log(`${r[0]} vs ${r[1]}: ${r[2]}%`);
  for (const [h, v] of Object.entries(byHouse)) console.log(`${h}: avg ${(v.reduce((x, y) => x + y, 0) / v.length).toFixed(1)}%`);
}
