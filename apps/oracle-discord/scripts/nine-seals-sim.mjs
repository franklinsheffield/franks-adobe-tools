// Nine Seals balance sims (playtest 03/12/2026, fix 16): The Watcher plays both seats, casting powers, for every
// House pairing. Prints win rates per House and per pairing so the powers can be tuned.
//   node scripts/nine-seals-sim.mjs [games per pairing, default 200] [ms per move, default 30]
//   PAIR=oracle,seance node scripts/nine-seals-sim.mjs 1000   (one pairing)
import { readFileSync } from "node:fs";
import vm from "node:vm";

/** The engine inside pages/nine-seals.html, loaded as a module. */
export function loadNS9() {
  const html = readFileSync(new URL("../activity/src/boardroom/pages/nine-seals.html", import.meta.url), "utf8");
  const start = html.indexOf("<script>// The Nine Seals"), end = html.indexOf("</script>", start);
  const src = html.slice(start + "<script>".length, end), module = { exports: {} };
  vm.runInNewContext(src, { module, globalThis: {}, Date, Math, JSON });
  return module.exports;
}
export const HOUSES = ["oracle", "alchemist", "observatory", "seance", "scriptorium"];

/** One game; returns "w" | "b" | null (draw). */
export function playOne(NS9, houseW, houseB, ms = 30, maxPly = 400) {
  let s = NS9.newGame({ mystical: true, houseW, houseB });
  for (let n = 0; n < maxPly && !s.result; n++) s = NS9.apply(s, NS9.aiMove(s, { powers: true, depth: 2, ms }));
  return s.result ? s.result.winner : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const NS9 = loadNS9(), games = +process.argv[2] || 200, ms = +process.argv[3] || 30;
  const per = Object.fromEntries(HOUSES.map((h) => [h, { w: 0, l: 0, d: 0 }])), rows = [];
  for (let i = 0; i < HOUSES.length; i++) for (let j = i + 1; j < HOUSES.length; j++) {
    const A = HOUSES[i], B = HOUSES[j]; let a = 0, b = 0, d = 0;
    if (process.env.PAIR && process.env.PAIR !== `${A},${B}`) continue; // one pairing per process, to run them side by side
    for (let g = 0; g < games; g++) {
      const swap = g % 2 === 1, win = playOne(NS9, swap ? B : A, swap ? A : B, ms);
      const who = win == null ? null : (win === "w") !== swap ? A : B;
      if (who === A) a++; else if (who === B) b++; else d++;
    }
    per[A].w += a; per[A].l += b; per[A].d += d; per[B].w += b; per[B].l += a; per[B].d += d;
    rows.push(`${A} vs ${B}: ${a}-${b} (${d} draws)`); console.log(rows[rows.length - 1]);
  }
  console.log("\nPer House (wins / losses / draws, decided-game win rate):");
  for (const h of HOUSES) { const r = per[h]; console.log(`  ${h}: ${r.w} / ${r.l} / ${r.d}  ${((100 * r.w) / Math.max(1, r.w + r.l)).toFixed(1)}%`); }
}
