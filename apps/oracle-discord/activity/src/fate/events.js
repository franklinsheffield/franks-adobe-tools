// Decks of Fate: the 22 Festival Events, the trump cards of the standard tarot. Each Festival day turns one up; it
// lasts all day and does something different at the Morning, Midday and Night show (index 0, 1, 2).
// Each time of day is { text, ...hooks }. logic.js reads the hooks; every one is a plain table rule, so the printed
// Event card can say the same thing in words. Names, numbers and symbols come from the Chamber's tarot data.
import { MAJORS } from "../../../src/modules/tarot/data.js";

export const TIMES = [
  { id: "morning", name: "Morning", emoji: "🌅" },
  { id: "midday", name: "Midday", emoji: "☀️" },
  { id: "night", name: "Night", emoji: "🌙" },
];

const houses = (stage) => new Set(stage.filter(Boolean).map((c) => c.house));
const sameHouse3 = (stage) => { const s = stage.filter(Boolean); return s.length === 3 && houses(s).size === 1; };
const neighbourMixed = (stage, i) => [i - 1, i + 1].some((j) => stage[j] && stage[i] && stage[j].house !== stage[i].house);

/** [m, d, n] for each trump, in order 0..XXI. Hooks: see logic.js (ev()). */
const RULES = [
  [ // 0 The Fool
    { text: "Each player may change 1 more piece of gear at the break", gearExtra: 1 },
    { text: "Hoaxes get +1 Wonder (fools are easily fooled)", hoaxW: 1 },
    { text: "Your Finale is a random performer from your hand", randomFinale: true },
  ],
  [ // I The Magician
    { text: "Casting a Spell also draws you 1 card after the show", spellDraw: 1 },
    { text: "Spells fire twice", spellTwice: true },
    { text: "Each player may cast 2 Spells", spellExtra: 1 },
  ],
  [ // II The High Priestess
    { text: "You see your opponent's Opening before it flips", peek: [0] },
    { text: "You see your opponent's Demonstration before it flips", peek: [1] },
    { text: "Both players see each other's whole stage before the reveal", peek: [0, 1, 2] },
  ],
  [ // III The Empress
    { text: "A stage of 3 cards from one House: +1 Wonder each", mod: (c, side, g, st) => (sameHouse3(st) ? { w: 1 } : null) },
    { text: "A stage of 3 cards from one House: +2 Wonder each", mod: (c, side, g, st) => (sameHouse3(st) ? { w: 2 } : null) },
    { text: "A stage of 3 cards from one House: +3 Wonder each, but they count as hoaxes", mod: (c, side, g, st) => (sameHouse3(st) ? { w: 3, hoax: true } : null) },
  ],
  [ // IV The Emperor
    { text: "Steady gear gives +1 more", steadyPlus: 1 },
    { text: "Every gear bonus fires twice", gearDouble: true },
    { text: "Gear is locked: no gear changes during the show", gearLocked: true },
  ],
  [ // V The Hierophant
    { text: "Tied seats go to the player with the oldest card on stage", tieOld: "old" },
    { text: "The Venue gains a 6th seat, a Proof seat", seatsAdd: ["P"] },
    { text: "Tied seats go to the player with the newest card on stage", tieOld: "new" },
  ],
  [ // VI The Lovers
    { text: "A card next to a card from another House: +1 Wonder and +1 Proof", mod: (c, side, g, st, i) => (neighbourMixed(st, i) ? { w: 1, p: 1 } : null) },
    { text: "A card next to a card from another House: +2 Wonder and +2 Proof", mod: (c, side, g, st, i) => (neighbourMixed(st, i) ? { w: 2, p: 2 } : null) },
    { text: "+2 Wonder and +2 Proof beside another House, but Debunking one exposes its neighbours too", mod: (c, side, g, st, i) => (neighbourMixed(st, i) ? { w: 2, p: 2 } : null), lovers: true },
  ],
  [ // VII The Chariot
    { text: "The player behind in Laurels: +2 Wonder on their Opening", mod: (c, side, g, st, i, behind) => (behind === side && i === 0 ? { w: 2 } : null) },
    { text: "The player behind in Laurels: +2 Wonder and +2 Proof on their Demonstration", mod: (c, side, g, st, i, behind) => (behind === side && i === 1 ? { w: 2, p: 2 } : null) },
    { text: "Both players: +2 Wonder on their Finale", mod: (c, side, g, st, i) => (i === 2 ? { w: 2 } : null) },
  ],
  [ // VIII Strength
    { text: "Each player's weakest card on stage gets +2 Proof", weakest: 2 },
    { text: "Each player's weakest card on stage gets +3 Proof", weakest: 3 },
    { text: "Danger cards ignore Accidents", accidentIgnore: true },
  ],
  [ // IX The Hermit
    { text: "A stage with cards from only one House: +1 Proof per card", mod: (c, side, g, st) => (houses(st).size === 1 ? { p: 1 } : null) },
    { text: "A stage with cards from only one House: +2 Proof per card", mod: (c, side, g, st) => (houses(st).size === 1 ? { p: 2 } : null) },
    { text: "A stage with cards from only one House cannot be Debunked", hermitSeal: true },
  ],
  [ // X Wheel of Fortune
    { text: "The Venue's seats are drawn again", seatsRedraw: true },
    { text: "The seats are drawn again after the Demonstration", seatsRedrawAfter: 1 },
    { text: "Wonder seats and Proof seats swap", seatsSwap: true },
  ],
  [ // XI Justice
    { text: "A failed Debunk costs no seat", debunkFree: true },
    { text: "Every hoax on stage is exposed for free", exposeAll: true },
    { text: "Each player gets a second Debunk", debunkExtra: 1 },
  ],
  [ // XII The Hanged Man
    { text: "The Openings reveal last", order: [1, 2, 0] },
    { text: "Each player's Opening and Finale swap places", swapOF: true },
    { text: "The reveal runs backwards: Finale first", order: [2, 1, 0] },
  ],
  [ // XIII Death
    { text: "Each player's gear with the fewest shows left breaks", deathOne: true },
    { text: "All gear breaks, and each player draws 1 card", deathAll: true },
    { text: "Discards shuffle back and both players draw a fresh hand", deathHand: true },
  ],
  [ // XIV Temperance
    { text: "In each slot the higher Wonder gets -1 and the lower +1", temper: { w: 1 } },
    { text: "In each slot the higher Wonder gets -2 and the lower +2", temper: { w: 2 } },
    { text: "In each slot both Wonder and Proof even out by 2", temper: { w: 2, p: 2 } },
  ],
  [ // XV The Devil
    { text: "Danger cards get +2 Wonder", mod: (c) => (c.hazard ? { w: 2 } : null) },
    { text: "Danger cards get +3 Wonder, and Accidents hit twice as hard (each also costs a seat)", mod: (c) => (c.hazard ? { w: 3 } : null), accidentSeat: true },
    { text: "Danger cards get +4 Wonder, and every Accident costs a seat", mod: (c) => (c.hazard ? { w: 4 } : null), accidentSeat: true },
  ],
  [ // XVI The Tower
    { text: "An Accident also breaks a piece of the owner's gear", accidentGear: true },
    { text: "Every Danger card has an Accident, even alone", accidentAlone: true },
    { text: "Every Danger card has an Accident, even alone, and each costs a seat", accidentAlone: true, accidentSeat: true },
  ],
  [ // XVII The Star
    { text: "The player behind in Laurels: +1 Wonder on every card", mod: (c, side, g, st, i, behind) => (behind === side ? { w: 1 } : null) },
    { text: "The player behind in Laurels: +2 Wonder on every card", mod: (c, side, g, st, i, behind) => (behind === side ? { w: 2 } : null) },
    { text: "The player behind in Laurels: +2 Wonder and +1 Proof on every card", mod: (c, side, g, st, i, behind) => (behind === side ? { w: 2, p: 1 } : null) },
  ],
  [ // XVIII The Moon
    { text: "A Debunk needs a gap of 4, not 3", gap: 4 },
    { text: "No Debunks this show", debunkOff: true },
    { text: "No Debunks, and hoaxes get +2 Wonder", debunkOff: true, hoaxW: 2 },
  ],
  [ // XIX The Sun
    { text: "The Venue gains a 6th seat, a Wonder seat", seatsAdd: ["W"] },
    { text: "The Venue gains 2 more Wonder seats", seatsAdd: ["W", "W"] },
    { text: "The Venue gains a 6th seat, a Proof seat (the lecture runs late)", seatsAdd: ["P"] },
  ],
  [ // XX Judgement
    { text: "Seats lost to failed Debunks this Festival come back", refund: true },
    { text: "Each player takes 1 broken piece of gear back into their hand", mend: true },
    { text: "The winner of this show earns 2 Laurels", laurel2: true },
  ],
  [ // XXI The World
    { text: "3 or more Houses on your stage: take 1 seat", worldSeats: [3, 1] },
    { text: "3 or more Houses on your stage: take 2 seats", worldSeats: [3, 2] },
    { text: "All 5 Houses across your stage, gear and Spell: you win the show outright", worldAll: true },
  ],
];

export const EVENTS = MAJORS.map((m, i) => ({ n: i, num: m.num, name: m.n, sym: m.sym, times: RULES[i] }));
export const REVERSED_TEXT = "Reversed: the Event has no effect for this show, and the player who turned it gets +1 Wonder on every card";

// ---- The 56 minor cards: a small Twist drawn for each show. PARKED for a later expansion pack (Frank 2026-12-04 13:55Z:
// "just major arcana, the full deck as an expansion"). Off unless EXPANSIONS.minorArcana or newFestival({ minors: true }). ----
export const EXPANSIONS = { minorArcana: false };
// Suit picks what it touches, rank picks where and how much: Ace-Six one slot +1, Seven-Ten one slot +2, Page/Knight/Queen
// +2 on the Opening/Demonstration/Finale, King +1 on every card. Slot for Ace-Ten: Ace, 4, 7, 10 Opening; 2, 5, 8 Demonstration; 3, 6, 9 Finale.
//   Wands: Wonder for both players · Pentacles: Proof for both · Swords: hoaxes lose Wonder · Cups: the player behind in Laurels gains Wonder and Proof.
import { SUITS, RANKS } from "../../../src/modules/tarot/data.js";
const SLOTW = ["Opening", "Demonstration", "Finale"];
export const MINORS = SUITS.flatMap((S) => RANKS.map((rank, ri) => {
  const slots = ri < 10 ? [ri % 3] : ri < 13 ? [ri - 10] : [0, 1, 2], amt = ri < 6 ? 1 : ri < 10 ? 2 : ri < 13 ? 2 : 1;
  const where = slots.length === 3 ? "every card" : `the ${SLOTW[slots[0]]}`;
  const text = { wands: `+${amt} Wonder on ${where}, both players`, pentacles: `+${amt} Proof on ${where}, both players`,
    swords: `Hoaxes lose ${amt} Wonder on ${where}`, cups: `The player behind in Laurels: +${amt} Wonder and +${amt} Proof on ${where}` }[S.key];
  return { id: `${S.key}-${ri}`, name: `${rank} of ${S.n}`, suit: S.key, sym: S.sym, color: S.col, slots, amt, text };
}));
export const MINOR = Object.fromEntries(MINORS.map((m) => [m.id, m]));
/** A Twist's change to one card: { w, p } or null. hoax = the card's printed numbers make it a hoax. */
export function twistMod(m, side, slot, behindSide, hoax) {
  if (!m || !m.slots.includes(slot)) return null;
  if (m.suit === "wands") return { w: m.amt };
  if (m.suit === "pentacles") return { p: m.amt };
  if (m.suit === "swords") return hoax ? { w: -m.amt } : null;
  if (m.suit === "cups") return behindSide === side ? { w: m.amt, p: m.amt } : null;
  return null;
}
