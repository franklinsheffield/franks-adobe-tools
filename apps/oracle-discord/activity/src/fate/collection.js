// Decks of Fate collection (launch set, Frank 2026-12-04): which cards a player owns, packs, duplicates and their own deck.
// Pure functions on prog (prog.rooms.fate), no DOM, so the tests check the same rules the room uses.
//
// - Everyone owns one copy of every House's 20-card starter deck.
// - Packs hold 5 cards of one House: 3 Common, 1 Uncommon, 1 Rare or better. Win a Festival at Level 2 (Showman) for a
//   pack of the beaten host's House, at Level 3 (Master) for a better pack. Reaching server Level 3 gives 3 free packs,
//   each of a House the player picks when they open it.
// - A second copy of a card unlocks it twice in your deck (the first duplicate). Any copy past the second sells for Essence.
// - Your own deck: 20 cards, at least 10 performers, at most 4 Spells, no more copies of a card than you may use.
import { ALL_CARDS, BY_ID, HOUSE_IDS, RARITY, STARTER, houseDeck } from "./cards.js";
import { room } from "./logic.js";

export const PACK_SIZE = 5, FREE_PACKS = 3, FREE_LEVEL = 3, DECK_SIZE = 20, MIN_PERFORMERS = 10, MAX_SPELLS = 4, MAX_COPIES = 2;
export const PACK_TIERS = {
  mid: { name: "Showman's pack", legendary: 1 / 8, why: "a Level 2 win" },
  high: { name: "Master's pack", legendary: 1 / 4, why: "a Level 3 win" },
  gift: { name: "Welcome pack", legendary: 1 / 8, why: "reaching Level 3" },
};

export const col = (p) => { const r = room(p); r.cards ||= {}; r.packs ||= []; r.opened ||= 0; r.sold ||= 0; return r; };
/** Copies owned: the starter copy plus any from packs. */
export const owned = (p, id) => (STARTER.has(id) ? 1 : 0) + (col(p).cards[id] || 0);
/** Copies you may put in a deck: 1, or 2 once you own a duplicate. */
export const usable = (p, id) => Math.min(MAX_COPIES, owned(p, id));
/** Copies you can sell: everything past the second. */
export const spare = (p, id) => Math.max(0, owned(p, id) - MAX_COPIES);
export const sellPrice = (id) => RARITY[BY_ID[id]?.rarity || "common"].sell;
/** Cards collected (at least one copy) of a House, or of all. */
export function collected(p, house = null) { const list = house ? ALL_CARDS.filter((c) => c.house === house) : ALL_CARDS; return list.filter((c) => owned(p, c.id) > 0).length; }

/** Sell n spare copies of a card. Returns the Essence earned (0 if none could be sold). */
export function sell(p, id, n = 1) {
  const k = Math.min(n, spare(p, id)); if (k <= 0) return 0;
  const r = col(p), gain = k * sellPrice(id); r.cards[id] -= k; r.sold += k; p.essence = (p.essence || 0) + gain; return gain;
}
/** Sell every spare copy. { cards, essence } */
export function sellSpares(p) { let cards = 0, essence = 0; for (const c of ALL_CARDS) { const n = spare(p, c.id); if (n) { essence += sell(p, c.id, n); cards += n; } } return { cards, essence }; }

// ---- packs ----
export function grantPack(p, house, tier = "mid") { const r = col(p); r.packs.push({ house: house || null, tier }); return r.packs.length; }
/** Give the 3 welcome packs once, when the member is at server Level 3 or higher. Returns how many were given. */
export function welcomePacks(p, level) { const r = col(p); if (r.welcome || level < FREE_LEVEL) return 0; r.welcome = true; for (let i = 0; i < FREE_PACKS; i++) grantPack(p, null, "gift"); return FREE_PACKS; }
/** The 5 cards in a pack of a House: 3 Common, 1 Uncommon, 1 Rare (or Legendary). */
export function rollPack(house, tier = "mid", rand = Math.random) {
  const pool = (r) => ALL_CARDS.filter((c) => c.house === house && c.rarity === r), pick = (r, not = []) => { const l = pool(r).filter((c) => !not.includes(c.id)); return l[Math.floor(rand() * l.length)].id; };
  const out = []; for (let i = 0; i < 3; i++) out.push(pick("common", out));
  out.push(pick("uncommon")); out.push(pick(rand() < (PACK_TIERS[tier] || PACK_TIERS.mid).legendary ? "legendary" : "rare"));
  return out;
}
/** Open the pack at index i (house chooses the House for a welcome pack). Returns [{ id, copies, isNew, unlocked }] or null. */
export function openPack(p, i = 0, { house = null, rand = Math.random } = {}) {
  const r = col(p), pk = r.packs[i]; if (!pk) return null; const h = pk.house || house; if (!HOUSE_IDS.includes(h)) return null;
  r.packs.splice(i, 1); r.opened++;
  return rollPack(h, pk.tier, rand).map((id) => { const before = owned(p, id); r.cards[id] = (r.cards[id] || 0) + 1;
    return { id, copies: before + 1, isNew: before === 0, unlocked: before === 1 }; });
}

// ---- your own deck ----
export const starterOf = (house) => houseDeck(house, "starter");
/** What's wrong with a deck's shape alone (size, performers, Spells, at most 2 copies): used for a friend's deck at a table. */
export function deckShapeErrors(ids) {
  const out = [], n = {}; if (!Array.isArray(ids)) return ["no deck"]; for (const id of ids) n[id] = (n[id] || 0) + 1;
  if (ids.length !== DECK_SIZE) out.push(`${ids.length} of ${DECK_SIZE} cards`);
  const perf = ids.filter((id) => BY_ID[id]?.type === "performer").length, sp = ids.filter((id) => BY_ID[id]?.type === "spell").length;
  if (perf < MIN_PERFORMERS) out.push(`needs ${MIN_PERFORMERS} performers (has ${perf})`);
  if (sp > MAX_SPELLS) out.push(`at most ${MAX_SPELLS} Spells (has ${sp})`);
  for (const [id, k] of Object.entries(n)) { if (!BY_ID[id]) out.push("unknown card"); else if (k > MAX_COPIES) out.push(`${BY_ID[id].name}: at most ${MAX_COPIES} copies`); }
  return out;
}
/** What's wrong with a deck, as a list of short reasons (empty = ready to play). */
export function deckErrors(p, ids) {
  const out = deckShapeErrors(ids).filter((e) => !e.includes("at most " + MAX_COPIES + " copies")), n = {}; for (const id of ids) n[id] = (n[id] || 0) + 1;
  for (const [id, k] of Object.entries(n)) if (BY_ID[id] && k > usable(p, id)) out.push(`${BY_ID[id].name}: ${k} copies, you may use ${usable(p, id)}`);
  return out;
}
/** The player's own deck (starts as a copy of a starter deck). */
export function myDeck(p) { const r = col(p); if (!Array.isArray(r.deck) || !r.deck.length) r.deck = starterOf(r.pick?.house || "oracle"); return r.deck; }
export function addToDeck(p, id) { const d = myDeck(p), have = d.filter((x) => x === id).length; if (d.length >= DECK_SIZE || have >= usable(p, id)) return false; d.push(id); return true; }
export function removeFromDeck(p, id) { const d = myDeck(p), i = d.lastIndexOf(id); if (i < 0) return false; d.splice(i, 1); return true; }
