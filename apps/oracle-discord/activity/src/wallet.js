// One Essence for the whole server (Frank, 2026-11-30): the game's 💎 Essence is the wallet. Essence earned outside the
// game is paid in as credits, and the Pixel Scape pass (once sold by the Scholar's Path bot) is bought here.
//
// Credits: the Chamber Worker keeps { items: { key: amount } } per member. Each key is a running total from one source:
//   "scholars-path"     the member's lifetime Scholar's Path points (read from the bot's Airtable mirror)
//   "trial:<id>"        an Arcade Trial prize (750 Grand Champion, 375 per teammate), written once by the Trial runner
//   anything else       other one-off grants sent with WALLET_KEY
// The game remembers how much of each key it has paid in (p.credited), so a total that grows pays only the difference
// and a total seen twice pays nothing.

/** What the credits add now. credits = { key: total }, credited = { key: already paid }. Returns { add, credited, lines }. */
export function settle(credits, credited) {
  const done = { ...(credited || {}) }, lines = [];
  let add = 0;
  for (const [k, raw] of Object.entries(credits || {})) {
    const total = Math.max(0, Math.floor(Number(raw) || 0)), d = total - (done[k] || 0);
    if (d > 0) { add += d; lines.push({ key: k, amount: d }); }
    if (total > (done[k] || 0)) done[k] = total;
  }
  return { add, credited: done, lines };
}

/** A friendly name for a credit source. */
export const sourceName = (key) => (key === "scholars-path" ? "Scholar's Path" : key.startsWith("trial:") ? "the Arcade Trial" : key.startsWith("boost") ? "your server boost" : "a gift from the Hierophant");

/** Passes sold for Essence that grant a Discord role for a while. */
export const PASSES = {
  "pixel-scape": { name: "Pixel Scape (30 days)", cost: 300, days: 30, role: "1575316203621060638" },
};

const DAY = 86400000;
/** Buy (or extend) a pass. Mutates p. Returns { ok, until } or { ok: false, error }. */
export function buyPass(p, id, now = Date.now()) {
  const it = PASSES[id];
  if (!it) return { ok: false, error: "no such pass" };
  if ((p.essence || 0) < it.cost) return { ok: false, error: `It costs 💎 ${it.cost}. You have 💎 ${p.essence || 0}.` };
  p.essence -= it.cost;
  p.passes = p.passes || {};
  const from = Math.max(now, Number(p.passes[id]) || 0), until = from + it.days * DAY;
  p.passes[id] = until;
  return { ok: true, until };
}

/** Members whose pass has run out: index = { userId: untilMs }. */
export const expired = (index, now = Date.now()) => Object.entries(index || {}).filter(([, until]) => Number(until) <= now).map(([id]) => id);

/** Is a credit grant well formed? key: letters, digits, : - _ (max 60); amount: whole number 1..100000; userId: Discord id. */
export const validGrant = (g) => !!g && /^\d{5,25}$/.test(String(g.userId || "")) && /^[\w:-]{1,60}$/.test(String(g.key || ""))
  && g.key !== "scholars-path" && Number.isInteger(g.amount) && g.amount > 0 && g.amount <= 100000;
