// Decks of Fate trading (Phase 3, pitch: "trades card-for-card only, 10 a day, 24h hold"). Pure, no DOM.
// - Only copies found in packs or trades can be traded; everyone already owns the starter copy.
// - A trade is card for card: both sides give the same number of cards (1 to 3). Never Essence, never cash.
// - 10 trades a day (UTC). A card you receive is held for 24 hours before you can trade it on.
// - Two ways to trade: at a table in a call (friend.js, both accept, like boardroom/deal.js), or on the Exchange board
//   (exchange.js on the Worker: post "give X, want Y"; anyone holding Y can take it).
import { BY_ID, ALL_CARDS } from "./cards.js";
import { col, usable } from "./collection.js";

export const TRADES_A_DAY = 10, HOLD_MS = 24 * 3600 * 1000, MAX_GIVE = 3;
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
export function tradeRec(p, now = Date.now()) {
  const r = col(p); r.trade ||= { day: "", n: 0, held: [], done: 0 };
  const t = r.trade; if (dayOf(now) > t.day) { t.day = dayOf(now); t.n = 0; } // a new UTC day
  t.held = t.held.filter((h) => h.until > now); return t;
}
export const tradesLeft = (p, now = Date.now()) => Math.max(0, TRADES_A_DAY - tradeRec(p, now).n);
/** Copies of a card still on hold (received in the last 24 hours). */
export const heldOf = (p, id, now = Date.now()) => tradeRec(p, now).held.filter((h) => h.id === id).length;
/** Copies of a card you may trade away now. */
export const tradeable = (p, id, now = Date.now()) => Math.max(0, (col(p).cards[id] || 0) - heldOf(p, id, now));
/** Everything you could trade now: [{ id, n }]. */
export const tradeList = (p, now = Date.now()) => ALL_CARDS.map((c) => ({ id: c.id, n: tradeable(p, c.id, now) })).filter((x) => x.n > 0);
/** Why these cards can't be given, or null. */
export function giveError(p, ids, now = Date.now()) {
  if (!Array.isArray(ids) || !ids.length) return "choose a card to give";
  if (ids.length > MAX_GIVE) return `at most ${MAX_GIVE} cards a trade`;
  const n = {}; for (const id of ids) { if (!BY_ID[id]) return "unknown card"; n[id] = (n[id] || 0) + 1; }
  for (const [id, k] of Object.entries(n)) if (k > tradeable(p, id, now)) return `${BY_ID[id].name} can't be traded${heldOf(p, id, now) ? " yet (held for 24 hours after a trade)" : ""}`;
  return null;
}
/** Take out of your deck any copies you no longer own enough of. */
export function fixDeck(p) {
  const r = col(p); if (!Array.isArray(r.deck)) return 0; let out = 0;
  for (const id of [...new Set(r.deck)]) { let k = r.deck.filter((x) => x === id).length; while (k > usable(p, id)) { r.deck.splice(r.deck.lastIndexOf(id), 1); k--; out++; } }
  return out;
}
/** Give some cards (the first half of any trade). { ok } or { error }. Counts as one trade. */
export function giveCards(p, ids, now = Date.now()) {
  const e = giveError(p, ids, now); if (e) return { error: e };
  if (tradesLeft(p, now) <= 0) return { error: `that's ${TRADES_A_DAY} trades today; more tomorrow` };
  const r = col(p), t = tradeRec(p, now); for (const id of ids) r.cards[id]--; t.n++; t.done++;
  return { ok: true, removed: fixDeck(p) };
}
/** Receive cards from a trade: they're yours, on a 24-hour hold. */
export function receiveCards(p, ids, now = Date.now()) {
  const r = col(p), t = tradeRec(p, now);
  for (const id of ids) if (BY_ID[id]) { r.cards[id] = (r.cards[id] || 0) + 1; t.held.push({ id, until: now + HOLD_MS }); }
}
/** A whole trade at once (table trades): give, then receive. */
export function applyTrade(p, give, get, now = Date.now()) {
  if (!Array.isArray(get) || get.length !== give.length) return { error: "card for card: both sides give the same number" };
  if (get.some((id) => !BY_ID[id])) return { error: "unknown card" };
  const g = giveCards(p, give, now); if (g.error) return g; receiveCards(p, get, now); return { ok: true, removed: g.removed };
}

// ---- the table deal: both offer, both accept; any change clears both acceptances ----
export const freshDeal = () => ({ offer: { h: [], g: [] }, ok: { h: false, g: false } });
export function setOffer(d, s, ids) { if (!["h", "g"].includes(s)) return d; return { offer: { ...d.offer, [s]: (ids || []).slice(0, MAX_GIVE).filter((id) => BY_ID[id]) }, ok: { h: false, g: false } }; }
export const matched = (d) => d.offer.h.length > 0 && d.offer.h.length === d.offer.g.length;
export function acceptDeal(d, s) { if (!["h", "g"].includes(s) || !matched(d)) return d; return { offer: d.offer, ok: { ...d.ok, [s]: true } }; }
export const agreed = (d) => matched(d) && d.ok.h && d.ok.g;
