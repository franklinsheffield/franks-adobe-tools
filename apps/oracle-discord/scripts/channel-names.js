// Fix 23 of the 03/12/2026 Board Room playtest (Frank ticked it in the pitch doc): emoji stay on game channels only.
// Run by .github/workflows/server-layout.yml:
//   node scripts/channel-names.js names        read only: lists every rename it would make, and the channels it keeps
//   node scripts/channel-names.js names-apply  renames them (needs CONFIRM=rename). Re-runnable: names already clean are skipped.
// Game channels keep their emoji: the five House channels and the Common Grounds game rooms. Categories are listed, never renamed.
import { GAME_CHANNELS } from "../activity/src/boardroom/room.js";

const mode = process.argv[2], GUILD = process.env.GUILD_ID || "1530029383404884069", token = process.env.DISCORD_BOT_TOKEN;
const api = async (path, o = {}) => {
  for (let i = 0; i < 6; i++) {
    const r = await fetch("https://discord.com/api/v10" + path, { ...o, headers: { authorization: "Bot " + token, ...(o.body ? { "content-type": "application/json" } : {}), ...(o.headers || {}) } });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.ceil((j.retry_after || 1) * 1000))); continue; }
    if (!r.ok) throw new Error(`${o.method || "GET"} ${path}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }
  throw new Error("rate limited: " + path);
};

/** The game channels: emoji stay. House channels (hosts/*.js) plus the Common Grounds game rooms. */
export const KEEP = new Set(["1575683489712439467", "1575967994633396544", "1575975395692642596", "1575977181622829158", "1575977195048927232", ...Object.values(GAME_CHANNELS),
  "1577021006986477658", "1575574504133099701"]); // #♟-board-room-games (the Board Room forum) and #🌍-pixel-scape-play
/** Frank's pick (2026-12-03 22:10Z): the 📚 library forums and StratNav HQ keep their names. */
export const SKIP = (c, category) => String(c.name).includes("📚") || /StratNav/i.test(category || "");
/** A channel name without emoji: pictographs, flags, keycaps and joiners go; leftover dashes are tidied. */
export function plain(name) {
  const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}]/gu;
  if (!String(name).match(EMOJI)) return name; // no emoji: the name stays exactly as it is
  const s = String(name).replace(EMOJI, "").replace(/^[-_\s・]+|[-_\s・]+$/g, "").replace(/-{2,}/g, "-");
  return s || name;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!["names", "names-apply"].includes(mode)) { console.error("usage: channel-names.js names|names-apply"); process.exit(2); }
  if (!token) { console.error("DISCORD_BOT_TOKEN missing"); process.exit(1); }
  if (mode === "names-apply" && process.env.CONFIRM !== "rename") { console.error("names-apply needs CONFIRM=rename"); process.exit(2); }
  const chans = await api(`/guilds/${GUILD}/channels`), CAT = 4, TYPES = new Set([0, 2, 5, 13, 15, 16]);
  const catName = (c) => (chans.find((x) => x.id === c.parent_id) || {}).name || "(no category)";
  const todo = [], kept = [], skipped = [];
  for (const c of chans.sort((a, b) => (a.position || 0) - (b.position || 0))) {
    if (!TYPES.has(c.type)) continue;
    const to = plain(c.name);
    if (KEEP.has(c.id)) kept.push(c); else if (SKIP(c, catName(c))) skipped.push(c); else if (to !== c.name) todo.push({ c, to });
  }
  console.log(`Renames (${todo.length}):`);
  for (const { c, to } of todo) console.log(`  ${catName(c)} :: #${c.name} -> #${to}  (${c.id})`);
  console.log(`\nGame channels kept with emoji (${kept.length}):`);
  for (const c of kept) console.log(`  #${c.name}  (${c.id})`);
  console.log(`\nSkipped by Frank's pick (${skipped.length}): 📚 library forums and StratNav HQ`);
  for (const c of skipped) console.log(`  #${c.name}`);
  console.log(`\nCategories (listed only, not renamed):`);
  for (const c of chans.filter((x) => x.type === CAT)) console.log(`  ${c.name}`);
  if (mode === "names-apply") {
    for (const { c, to } of todo) { await api(`/channels/${c.id}`, { method: "PATCH", body: JSON.stringify({ name: to }), headers: { "x-audit-log-reason": "Playtest fix 23: emoji only on game channels" } }); console.log(`renamed #${c.name} -> #${to}`); }
  }
}
