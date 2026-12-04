// The Decks of Fate shelf: stages, curtains and applause, bought with 💎 Essence (in-game only, never money).
// Card backs are NOT sold here: every card game shares the one Cards shelf (cardbacks.js).
// Ids start with "df-" and live in prog.owned. prog.fate = the item last put on; each slot in use is in prog.rooms.fate.look.
// Every note is a real fact about the places and people of the Festival.
import { room } from "./logic.js";

export const SHOP = [
  { id: "df-hall", slot: "stage", name: "Royal Institution lecture theatre", note: "Michael Faraday gave the first Christmas Lectures for young people at the Royal Institution in 1825; they still run every year", price: 0 },
  { id: "df-tent", slot: "stage", name: "Fairground tent", note: "Victorian fairs toured magic lanterns, waxworks and 'scientific' wonders from town to town", price: 60 },
  { id: "df-dome", slot: "stage", name: "Observatory dome", note: "The Royal Observatory at Greenwich was founded by Charles II in 1675 to fix longitude at sea", price: 90 },
  { id: "df-parlour", slot: "stage", name: "Séance parlour", note: "The Fox sisters' rappings in 1848 started the Spiritualist craze; Margaret Fox confessed to cracking her toe joints in 1888", price: 90 },
  { id: "df-scriptorium", slot: "stage", name: "Scriptorium", note: "Monastic scribes copied books by hand for centuries; one Bible could take a scribe years", price: 110 },
  { id: "df-temple", slot: "stage", name: "Temple of Apollo", note: "The Pythia gave Apollo's answers at Delphi for over a thousand years, until about AD 390", price: 150 },
  { id: "df-c-red", slot: "curtain", name: "Red velvet curtain", note: "Theatres used red because it hid dirt, looked rich by candlelight and was a cheap, strong dye", price: 0 },
  { id: "df-c-blue", slot: "curtain", name: "Midnight blue curtain", note: "Prussian blue, found by accident in Berlin around 1706, was the first modern synthetic pigment", price: 50 },
  { id: "df-c-gold", slot: "curtain", name: "Gold brocade curtain", note: "Brocade is woven with extra threads, sometimes real gold or silver wrapped round silk", price: 80 },
  { id: "df-c-black", slot: "curtain", name: "Black art curtain", note: "'Black art' stage magic hides black-clad helpers against black velvet; Max Auzinger made it famous in the 1880s", price: 120 },
  { id: "df-a-polite", slot: "applause", name: "Polite applause", note: "Victorian lecture audiences often showed approval with a murmured 'hear, hear'", price: 0 },
  { id: "df-a-roar", slot: "applause", name: "A roaring crowd", note: "Claques, paid clappers, were a regular part of 19th-century Paris theatre", price: 70 },
  { id: "df-a-bells", slot: "applause", name: "Bells and cheers", note: "Hand bells were rung at fairs to call a crowd to the next show", price: 100 },
];
export const SLOTS = [["stage", "🎭 Stages"], ["curtain", "🟥 Curtains"], ["applause", "👏 Applause"]];
export const DEFAULT_LOOK = { stage: "df-hall", curtain: "df-c-red", applause: "df-a-polite" };
export const SHELF_TALK = {
  open: ["Stages, curtains and a crowd for Decks of Fate, {name}. Card backs are on the Cards shelf.", "Every lecture needs a hall. Have a look."],
  tryon: ["{item} on the Festival stage. Picture the crowd.", "{item}. The audience is already whispering.", "There: {item}. Now, who's on first?"],
  buy: ["{item} is yours.", "Sold: {item}. Break a leg.", "{item}. The Festival just got grander."],
};
export const shopItem = (id) => SHOP.find((s) => s.id === id);
export const owns = (p, id) => shopItem(id)?.price === 0 || (p.owned || []).includes(id);
export function lookOf(p) {
  const r = room(p), look = (r.look = { ...DEFAULT_LOOK, ...(r.look || {}) });
  const fromStore = shopItem(p.fate); if (fromStore && owns(p, fromStore.id) && r.seenItem !== p.fate) { look[fromStore.slot] = fromStore.id; r.seenItem = p.fate; }
  return look;
}
const use = (p, it) => { lookOf(p)[it.slot] = it.id; p.fate = it.id; room(p).seenItem = it.id; };
/** Buy (or, if owned, use) an item. "used" | "bought" | "poor" | null */
export function buyOrUse(p, id) {
  const it = shopItem(id); if (!it) return null;
  if (!owns(p, id)) { if ((p.essence || 0) < it.price) return "poor"; p.essence -= it.price; (p.owned ||= []).push(id); use(p, it); return "bought"; }
  use(p, it); return "used";
}
