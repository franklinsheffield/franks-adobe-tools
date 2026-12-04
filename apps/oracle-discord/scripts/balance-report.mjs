// Print edition Phase 1: is each Ancient Games game fair enough to lock for print?
// node scripts/balance-report.mjs https://<oracle-chamber worker>   (or set ORACLE_CHAMBER_URL)
// Add --all for every framed Board Room game. Reads the public /api/balance summaries (counts only, no names).
import { ANCIENT_GAMES, BALANCE_GAMES, gateLine } from "../activity/src/boardroom/balance.js";

const base = (process.argv.find((a) => a.startsWith("http")) || process.env.ORACLE_CHAMBER_URL || "").replace(/\/$/, "");
if (!base) { console.error("Give the Oracle Chamber worker URL: node scripts/balance-report.mjs https://..."); process.exit(1); }
const games = process.argv.includes("--all") ? BALANCE_GAMES : ANCIENT_GAMES;
for (const g of games) {
  const s = await fetch(`${base}/api/balance?game=${g}`).then((r) => r.json()).catch((e) => ({ error: e.message }));
  if (s.error) { console.log(`${g}: ${s.error}`); continue; }
  console.log(gateLine(s));
  for (const [k, p] of Object.entries(s.pairs).sort((a, b) => b[1].games - a[1].games)) console.log(`   ${k.padEnd(24)} ${String(p.games).padStart(4)} games  ${Object.entries(p.winPct).map(([h, v]) => `${h} ${v ?? "-"}%`).join(" / ")}`);
  for (const [m, sd] of Object.entries(s.sides)) console.log(`   sides (${m}): ${Object.entries(sd.winPct).map(([k, v]) => `${k} ${v}%`).join(" / ")} over ${sd.games}`);
}
