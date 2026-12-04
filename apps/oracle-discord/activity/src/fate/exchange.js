// The Decks of Fate Exchange board (Phase 3): post "I'll give X for Y"; anyone holding a Y can take it. Pure functions on
// the board document, used by the Worker (POST /api/fate/exchange, kept in KV) and by the tests.
// Cards are held in escrow: the poster's client takes X out of their collection when posting; the taker's client gives Y
// when taking. Y waits in the poster's mail until their client collects it. A cancelled listing hands X back.
import { BY_ID } from "./cards.js";

export const MAX_OPEN = 3, MAX_LIST = 200, SHOW = 60, LIST_DAYS = 14;
export const freshBoard = () => ({ list: [], seq: 0 });
const live = (doc, now) => doc.list.filter((x) => now - x.t < LIST_DAYS * 864e5);
/** Post a listing. { listing } or { error }. */
export function xPost(doc, me, name, give, want, now = Date.now()) {
  if (!BY_ID[give] || !BY_ID[want]) return { error: "unknown card" };
  if (give === want) return { error: "give and want must differ" };
  doc.list = live(doc, now);
  if (doc.list.filter((x) => x.by === me).length >= MAX_OPEN) return { error: `at most ${MAX_OPEN} listings open at once` };
  if (doc.list.length >= MAX_LIST) return { error: "the board is full; try again later" };
  const listing = { lid: ++doc.seq, by: me, name: String(name || "a collector").slice(0, 32), give, want, t: now };
  doc.list.push(listing); return { listing };
}
/** Take someone's listing: you give its want and get its give. { listing } or { error }. */
export function xTake(doc, me, lid) {
  const i = doc.list.findIndex((x) => x.lid === lid); if (i < 0) return { error: "that listing is gone" };
  if (doc.list[i].by === me) return { error: "that's your own listing" };
  return { listing: doc.list.splice(i, 1)[0] };
}
/** Cancel your own listing; its card comes back. */
export function xCancel(doc, me, lid) {
  const i = doc.list.findIndex((x) => x.lid === lid && x.by === me); if (i < 0) return { error: "no such listing of yours" };
  return { listing: doc.list.splice(i, 1)[0] };
}
/** Listings expired after LIST_DAYS: their cards go back to their posters' mail. */
export function xExpire(doc, now = Date.now()) { const old = doc.list.filter((x) => now - x.t >= LIST_DAYS * 864e5); doc.list = live(doc, now); return old; }
/** What a member sees: the newest listings and their own. */
export const xView = (doc, me, now = Date.now()) => { const l = live(doc, now); return { list: l.slice(-SHOW).reverse().map(({ lid, name, give, want, t, by }) => ({ lid, name, give, want, t, mine: by === me })), mine: l.filter((x) => x.by === me).length }; };
