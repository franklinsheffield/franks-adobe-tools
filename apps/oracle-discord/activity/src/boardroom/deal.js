// The ranked wager both players agree on before play (Frank 03/12/2026: "a wager feature that both sides must set and
// accept before play"). Each seated player offers a stake; when the two offers match, each accepts; the host can only
// start once both have accepted. Any change to an offer, or a seat changing hands, clears both acceptances. Pure, so
// the host keeps it in net.deal and sends it with the lobby.

export const freshDeal = () => ({ offer: { w: null, b: null }, ok: { w: false, b: false } });
const side = (s) => (s === "w" || s === "b" ? s : null);
const other = (s) => (s === "w" ? "b" : "w");

/** A seated player sets (or changes) their offer: 0 = no stake. Clears both acceptances. */
export function offer(d, s, amount) {
  if (!side(s)) return d;
  const n = Math.max(0, Math.floor(+amount || 0));
  return { offer: { ...d.offer, [s]: n }, ok: { w: false, b: false } };
}
/** A seated player accepts: only when both offers are in and equal. */
export function accept(d, s) {
  if (!side(s) || !matched(d)) return d;
  return { offer: { ...d.offer }, ok: { ...d.ok, [s]: true } };
}
/** A seat emptied or changed player: that seat's offer goes, and both acceptances clear. */
export function clearSeat(d, s) {
  if (!side(s)) return d;
  return { offer: { ...d.offer, [s]: null }, ok: { w: false, b: false } };
}
/** Both offers are in and the same. */
export const matched = (d) => !!d && d.offer.w != null && d.offer.w === d.offer.b;
/** Both players accepted the same stake: the game may start. */
export const agreed = (d) => matched(d) && d.ok.w && d.ok.b;
/** The stake both agreed to, or null. */
export const agreedStake = (d) => (agreed(d) ? d.offer.w : null);
/** What still blocks the start, in words, or null when it is agreed. */
export function waitingOn(d, names = { w: "Sol", b: "Luna" }) {
  if (!d || d.offer.w == null || d.offer.b == null) return `Both players set a wager first${d && d.offer.w == null && d.offer.b != null ? ` (waiting on ${names.w})` : d && d.offer.b == null && d.offer.w != null ? ` (waiting on ${names.b})` : ""}.`;
  if (!matched(d)) return `The wagers differ: ${names.w} offers ${d.offer.w || "no stake"}, ${names.b} offers ${d.offer.b || "no stake"}. One of you matches the other.`;
  const need = ["w", "b"].filter((s) => !d.ok[s]).map((s) => names[s]);
  return need.length ? `Waiting for ${need.join(" and ")} to accept.` : null;
}
export { other as otherSeat };
