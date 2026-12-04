// Decks of Fate: the rules engine. Pure functions on a plain game object, seedable, no DOM, so the tests, the balance
// sim (scripts/fate-sim.mjs) and a future two-player table all play exactly the same game.
//
// A match is a Festival of 2 to 7 days. Each day draws a Venue (5 audience seats that want Wonder or Proof) and a
// tarot Event that lasts all day and works differently at the Morning, Midday and Night show. Before each show both
// players draw to HAND, change up to 2 pieces of gear, and stage 3 performers face-down in Opening, Demonstration and
// Finale, with up to one Spell on a slot. The slots flip one at a time (a turn each). A Debunk is called on an opposing
// slot BEFORE it flips: if the card is a hoax (Wonder beats Proof by 3 or more) it is exposed, otherwise the caller
// loses a seat. Then the audience picks: each Wonder seat to the higher total Wonder, each Proof seat to the higher
// total Proof. Most seats wins the show and a Laurel. Most Laurels wins the Festival.
import { BY_ID, VENUES, PERFORMERS, HOUSES, houseDeck, TRICKS } from "./cards.js";
import { EVENTS, TIMES, REVERSED_TEXT, MINORS, MINOR, twistMod, EXPANSIONS } from "./events.js";

export const HAND = 6, SLOTS = 3, GEAR_CHANGES = 2, GAP = 3;
export const SLOT_NAMES = ["Opening", "Demonstration", "Finale"];
export const SIDES = ["you", "ai"];
export const other = (s) => (s === "you" ? "ai" : "you");
export const LEVELS = [
  { n: 1, name: "Apprentice", what: "Your host plays loosely and rarely Debunks", mult: 1, deck: "starter" },
  { n: 2, name: "Showman", what: "Your host plays the crowd and Debunks when the odds are good", mult: 1.5, deck: "advanced" },
  { n: 3, name: "Master", what: "Your host's best deck, counting your hoaxes and saving its Debunk", mult: 2, deck: "master" },
];
export const LENGTHS = [2, 3, 5, 7];

// ---- random numbers (mulberry32), kept on the game so a seed replays the same Festival ----
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = (g) => { g._r ||= rng(g.seed); return g._r(); };
const shuffle = (g, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R(g) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const card = (id) => BY_ID[id];
export const isPerformer = (id) => card(id)?.type === "performer";

function player(deck, house) {
  return { deck: [...deck], draw: [], hand: [], discard: [], broken: [], gear: { head: null, chest: null, hands: null, charm: null }, house,
    laurels: 0, seats: 0, failed: 0, changes: 0, stage: [null, null, null], spells: [], guess: {}, debunks: [], spellsCast: 0 };
}

/**
 * A new Festival. opts: { you: house, youDeck: "starter"|"advanced", ai: house, level: 1..3, days: 2..7, seed }.
 * Shuffles both decks and deals the first day.
 */
export function newFestival(opts = {}) {
  const L = LEVELS[(opts.level || 1) - 1];
  const g = { seed: opts.seed ?? Math.floor(Math.random() * 2 ** 31), level: L.n, days: Math.max(2, Math.min(7, opts.days || 3)), day: 0, show: 0,
    you: player(opts.youCards || houseDeck(opts.you || "oracle", opts.youDeck || "starter"), opts.you || "oracle"),
    ai: player(opts.aiCards || houseDeck(opts.ai || "oracle", opts.aiDeck || L.deck), opts.ai || "oracle"),
    venue: null, seatsBase: [], seats: [], event: null, reversed: null, phase: "break", turn: 0, log: [], history: [], over: null, seen: [] };
  for (const s of SIDES) { g[s].draw = shuffle(g, [...g[s].deck]); }
  if (opts.minors ?? EXPANSIONS.minorArcana) g.minors = shuffle(g, MINORS.map((m) => m.id)); // expansion: minor-card Twists
  dawn(g); startShow(g);
  return g;
}

// ---- the day and the show ----
function dawn(g) {
  const used = new Set(g.history.map((h) => h.venue));
  const pool = VENUES.filter((v) => !used.has(v.id)); const v = (pool.length ? pool : VENUES)[Math.floor(R(g) * (pool.length || VENUES.length))];
  g.venue = v.id; g.seatsBase = [...v.seats];
  const usedEv = new Set(g.history.map((h) => h.event)); const evPool = EVENTS.filter((e) => !usedEv.has(e.n));
  g.event = (evPool.length ? evPool : EVENTS)[Math.floor(R(g) * (evPool.length || EVENTS.length))].n;
}
/** The rules in force right now: the day's Event at this time of day (or nothing when Reversed). */
export function ev(g) { return g.reversed ? {} : EVENTS[g.event].times[g.show] || {}; }
export const twistOf = (g) => MINOR[g.twist] || null;
export const eventText = (g) => (g.reversed ? REVERSED_TEXT : EVENTS[g.event].times[g.show].text);
export const timeOf = (g) => TIMES[g.show];
export const venueOf = (g) => VENUES.find((v) => v.id === g.venue);
export const behind = (g) => (g.you.laurels < g.ai.laurels ? "you" : g.ai.laurels < g.you.laurels ? "ai" : null);

function drawOne(g, s) {
  const P = g[s];
  if (!P.draw.length) { P.draw = shuffle(g, P.discard.splice(0)); }
  if (P.draw.length) P.hand.push(P.draw.pop());
}
function startShow(g) {
  const E = EVENTS[g.event].times[g.show] || {};
  g.phase = "break"; g.turn = 0; g.reversed = null; g.notes = []; g.pending = { you: {}, ai: {} };
  if (g.minors) { if (!g.minors.length) g.minors = shuffle(g, MINORS.map((m) => m.id)); g.twist = g.minors.pop(); } // the show's Twist (a minor card)
  g.seats = [...g.seatsBase];
  if (E.seatsRedraw) g.seats = redrawSeats(g);
  if (E.seatsSwap) g.seats = g.seats.map((x) => (x === "W" ? "P" : "W"));
  if (E.seatsAdd) g.seats.push(...E.seatsAdd);
  for (const s of SIDES) {
    const P = g[s]; P.changes = 0; P.stage = [null, null, null]; P.spells = []; P.guess = {}; P.debunks = []; P.spellsCast = 0; P.bonus = 0; P.penalty = 0; P.notes = [];
    if (E.deathOne) { const worn = Object.entries(P.gear).filter(([, x]) => x).sort((a, b) => a[1].left - b[1].left); if (worn.length) breakGear(g, s, worn[0][0]); }
    if (E.deathAll) { for (const k of Object.keys(P.gear)) if (P.gear[k]) breakGear(g, s, k); drawOne(g, s); }
    if (E.deathHand) { P.discard.push(...P.hand.splice(0)); P.draw = shuffle(g, [...P.draw, ...P.discard.splice(0)]); }
    if (E.mend && P.broken.length) P.hand.push(P.broken.pop());
    if (E.refund && P.failed) { P.bonus += P.failed; P.notes.push(`${P.failed} seat${P.failed > 1 ? "s" : ""} back from failed Debunks`); P.failed = 0; }
    while (P.hand.length < HAND && (P.draw.length || P.discard.length)) drawOne(g, s);
  }
}
function redrawSeats(g) { const n = g.seatsBase.length, w = 1 + Math.floor(R(g) * (n - 1)); return shuffle(g, Array.from({ length: n }, (_, i) => (i < w ? "W" : "P"))).sort(); }
function breakGear(g, s, slot) { const P = g[s], x = P.gear[slot]; if (!x) return; P.broken.push(x.id); P.gear[slot] = null; }

// ---- the break: gear ----
export const maxChanges = (g) => GEAR_CHANGES + (ev(g).gearExtra || 0);
/** Wear the gear card at hand index i (replacing what is in that slot). "ok" | reason string. */
export function wear(g, s, i, { free = false } = {}) {
  const P = g[s], id = P.hand[i], c = card(id);
  if (!c || c.type !== "gear") return "not gear";
  if (!free && g.phase !== "break") return "only between shows";
  if (!free && P.changes >= maxChanges(g)) return "no more changes this break";
  if (P.gear[c.slot]) P.discard.push(P.gear[c.slot].id);
  P.gear[c.slot] = { id, left: c.shows }; P.hand.splice(i, 1); if (!free) P.changes++;
  return "ok";
}

// ---- staging ----
/** Put the performer at hand index i in slot (0..2); a card already there goes back to hand. */
export function stage(g, s, i, slot) {
  const P = g[s], id = P.hand[i]; if (!isPerformer(id) || slot < 0 || slot > 2 || g.phase !== "break") return false;
  if (P.stage[slot]) P.hand.push(P.stage[slot].id);
  P.hand.splice(P.hand.indexOf(id), 1); P.stage[slot] = inst(id, slot); return true;
}
export function unstage(g, s, slot) { const P = g[s]; if (!P.stage[slot] || g.phase !== "break") return false; P.hand.push(P.stage[slot].id); P.stage[slot] = null; return true; }
const inst = (id, slot) => ({ id, slot, bw: 0, bp: 0, exposed: false, accident: false, sealed: false, shown: false, dom: false });
export const maxSpells = (g) => 1 + (ev(g).spellExtra || 0);
/** Cast the Spell at hand index i on slot. */
export function cast(g, s, i, slot) {
  const P = g[s], id = P.hand[i], c = card(id); if (!c || c.type !== "spell" || g.phase !== "break") return false;
  if (P.spells.length >= maxSpells(g)) return false;
  P.hand.splice(i, 1); P.spells.push({ id, slot }); return true;
}
export function uncast(g, s, k) { const P = g[s], sp = P.spells[k]; if (!sp || g.phase !== "break") return false; P.hand.push(sp.id); P.spells.splice(k, 1); return true; }
/** A Predict card's call: will the opposing Finale be a hoax? (true | false) */
export function setGuess(g, s, slot, hoax) { const c = g[s].stage[slot]; if (c) c.guess = !!hoax; }

/** Both sides are staged: the AI picks, the Fool may shuffle Finales, Hanged Man may swap, and the reveal begins. */
export function raiseCurtain(g, { aiSides = ["ai"] } = {}) {
  for (const s of aiSides) aiBreak(g, s); const E = ev(g);
  if (E.randomFinale) for (const s of SIDES) { const P = g[s], pool = [...(P.stage[2] ? [P.stage[2].id] : []), ...P.hand.filter(isPerformer)];
    if (pool.length) { if (P.stage[2]) P.hand.push(P.stage[2].id); const id = pool[Math.floor(R(g) * pool.length)]; P.hand.splice(P.hand.indexOf(id), 1); P.stage[2] = inst(id, 2); } }
  if (E.swapOF) for (const s of SIDES) { const st = g[s].stage; [st[0], st[2]] = [st[2], st[0]]; if (st[0]) st[0].slot = 0; if (st[2]) st[2].slot = 2; }
  g.phase = "reveal"; g.turn = 0; g.order = E.order || [0, 1, 2];
  for (const s of SIDES) for (const c of g[s].stage) if (c && !g.seen.includes(c.id)) g.seen.push(c.id);
}
export const peekSlots = (g) => (g.phase === "reveal" ? (ev(g).peek || []) : []);

// ---- Debunks ----
export const debunksLeft = (g, s) => (ev(g).debunkOff || g.nodebunk ? 0 : 1 + (ev(g).debunkExtra || 0) - g[s].debunks.length);
/** Call a Debunk on the opposing card in `slot`, before it flips. */
export function callDebunk(g, s, slot) {
  if (g.phase !== "reveal" || debunksLeft(g, s) <= 0 || g[s].debunks.includes(slot)) return false;
  const o = g[other(s)].stage[slot]; if (!o || o.shown) return false;
  g[s].debunks.push(slot); return true;
}

// ---- the numbers ----
const venueCount = (g, x) => g.seats.filter((y) => y === x).length;
/** A card's numbers as they stand now: printed + bonuses + trick + Event. { w, p, hoax } */
export function numbers(g, s, slot, { trans = true } = {}) {
  const P = g[s], c = P.stage[slot]; if (!c) return { w: 0, p: 0, hoax: false };
  const k = card(c.id); if (c.accident) return { w: 0, p: 0, hoax: false };
  let w = k.w + c.bw, p = k.p + c.bp, forceHoax = false;
  const st = P.stage.map((x) => (x && x.shown ? card(x.id) : null));
  if (k.trick === "react" && [slot - 1, slot + 1].some((j) => st[j] && st[j].house === "alchemist")) p += 1;
  if (k.trick === "vproof" && venueCount(g, "P") >= 3) p += 2;
  if (k.trick === "vwonder" && venueCount(g, "W") >= 3) w += 2;
  if (k.trick === "finale" && slot === 2) w += 2;
  if (k.trick === "opening" && slot === 0) p += 2;
  const E = ev(g);
  if (E.mod) { const m = E.mod(k, s, g, st, slot, behind(g)); if (m) { w += m.w || 0; p += m.p || 0; if (m.hoax) forceHoax = true; } }
  if (g.reversed === s) w += 1;
  if (g.twist) { const t = twistMod(MINOR[g.twist], s, slot, behind(g), w - p >= (E.gap || GAP)); if (t) { w += t.w || 0; p += t.p || 0; } }
  if (E.weakest) { const shown = P.stage.filter((x) => x && x.shown && !x.accident); const weak = shown.reduce((a, x) => (!a || card(x.id).w + card(x.id).p < card(a.id).w + card(a.id).p ? x : a), null); if (weak === c) p += E.weakest; }
  if (E.temper) { const o = g[other(s)].stage[slot]; if (o && o.shown && !o.accident) { const ok = card(o.id), ow = ok.w + o.bw, op = ok.p + o.bp;
    if (E.temper.w && ow !== k.w + c.bw) w += (k.w + c.bw > ow ? -1 : 1) * E.temper.w; if (E.temper.p && op !== k.p + c.bp) p += (k.p + c.bp > op ? -1 : 1) * E.temper.p; } }
  if (trans && k.trick === "translate") { const o = g[other(s)].stage[slot]; if (o && o.shown) p = Math.max(p, numbers(g, other(s), slot, { trans: false }).p); }
  if (c.copyW) { const o = g[other(s)].stage[slot]; if (o && o.shown) w = Math.max(w, numbers(g, other(s), slot, { trans: false }).w); }
  const hoax = forceHoax || w - p >= (E.gap || GAP);
  if (hoax && E.hoaxW) w += E.hoaxW;
  if (c.exposed) w = 0;
  return { w: Math.max(0, w), p: Math.max(0, p), hoax: forceHoax || w - p >= (E.gap || GAP) };
}
export function totals(g, s) { let w = 0, p = 0; for (let i = 0; i < 3; i++) { const c = g[s].stage[i]; if (c && c.shown) { const n = numbers(g, s, i); w += n.w; p += n.p; } } return { w, p }; }
const debunkProof = (g, s, slot) => { const c = g[s].stage[slot], k = card(c.id), E = ev(g);
  if (c.sealed || k.trick === "seal" || k.trick === "honest" || g[s].shield) return true;
  if (E.hermitSeal && new Set(g[s].stage.filter(Boolean).map((x) => card(x.id).house)).size === 1) return true;
  return false; };

// ---- the reveal: one slot per turn ----
/** Flip the next slot. Returns a list of what happened, for the scene and the sounds. */
export function revealNext(g) {
  if (g.phase !== "reveal" || g.turn >= 3) return null;
  const slot = g.order[g.turn], t = g.turn + 1, E = ev(g), out = { slot, turn: t, events: [] }, say = (kind, side, text, extra = {}) => out.events.push({ kind, side, text, ...extra });
  for (const s of SIDES) { const c = g[s].stage[slot]; if (c) c.shown = true; }
  // Omen from the previous turn
  for (const s of SIDES) { const om = g.pending[s].omen, c = g[s].stage[slot]; if (om && c) { const o = g[other(s)].stage[slot], oh = o && numbers(g, other(s), slot).hoax;
    if (oh) c.bw += 3; else c.bp += 3; say("omen", s, `Omen: ${card(c.id).name} gets +3 ${oh ? "Wonder" : "Proof"}`); g.pending[s].omen = 0; }
    if (g.pending[s].next && c) { c.bw += g.pending[s].next.w || 0; c.bp += g.pending[s].next.p || 0; say("spell", s, `${card(c.id).name} gets the Ephemeris bonus`); g.pending[s].next = null; } }
  // Spells on this slot
  for (const s of SIDES) for (const sp of g[s].spells.filter((x) => x.slot === slot)) { const n = E.spellTwice ? 2 : 1; for (let k = 0; k < n; k++) castEffect(g, s, sp, say); g[s].spellsCast++; }
  // Tricks that fire on the flip
  for (const s of SIDES) { const c = g[s].stage[slot]; if (!c) continue; const k = card(c.id);
    if (k.trick === "omen") g.pending[s].omen = 1;
    if (k.trick === "expose") exposeIfHoax(g, other(s), slot, say, `${k.name} exposes`); }
  if (E.exposeAll) for (const s of SIDES) exposeIfHoax(g, s, slot, say, "Justice exposes");
  // Gear bonuses for this turn
  for (const s of SIDES) gearTurn(g, s, slot, t, say);
  // Accidents
  accidents(g, slot, say);
  // Debunks called on this slot
  for (const s of SIDES) if (g[s].debunks.includes(slot)) resolveDebunk(g, s, slot, say);
  // Predictions land when the Finale flips
  if (slot === 2) for (const s of SIDES) { const o = g[other(s)].stage[2]; if (!o) continue; const truth = !o.accident && numbers(g, other(s), 2).hoax;
    for (const c of g[s].stage) if (c && card(c.id).trick === "predict" && !c.accident && c.guess != null) {
      if (c.guess === truth) { g[s].bonus++; say("predict", s, `${card(c.id).name} called it: the Finale ${truth ? "was" : "wasn't"} a hoax. +1 seat`); }
      else say("predict", s, `${card(c.id).name} guessed wrong`); } }
  if (E.seatsRedrawAfter && g.turn + 1 === E.seatsRedrawAfter + 1) { g.seats = redrawSeats(g); say("seats", null, "The Wheel turns: the seats are drawn again"); }
  g.turn++;
  if (g.turn >= 3) g.phase = "score";
  return out;
}
function exposeIfHoax(g, s, slot, say, who) {
  const c = g[s].stage[slot]; if (!c || !c.shown || c.exposed || c.accident) return false;
  if (!numbers(g, s, slot).hoax || debunkProof(g, s, slot)) return false;
  c.exposed = true; say("exposed", s, `${who} ${card(c.id).name}: a hoax!`);
  if (ev(g).lovers) for (const j of [slot - 1, slot + 1]) { const x = g[s].stage[j]; if (x && x.shown && !x.exposed) { x.exposed = true; say("exposed", s, `The Lovers: ${card(x.id).name} falls with it`); } }
  return true;
}
function resolveDebunk(g, s, slot, say) {
  const o = other(s), c = g[o].stage[slot]; if (!c) return;
  if (!c.accident && numbers(g, o, slot).hoax && !debunkProof(g, o, slot)) { exposeIfHoax(g, o, slot, say, "Debunked!"); say("debunk", s, "The Debunk lands", { ok: true }); return; }
  if (ev(g).debunkFree) { say("debunk", s, "The Debunk misses, but Justice forgives it", { ok: false }); return; }
  g[s].penalty++; g[s].failed++; say("debunk", s, `The Debunk misses: ${card(c.id).name} holds up. -1 seat for making a scene`, { ok: false });
}
function castEffect(g, s, sp, say) {
  const k = card(sp.id), o = other(s), mine = g[s].stage[sp.slot], theirs = g[o].stage[sp.slot], v = k.value;
  const txt = (t) => say("spell", s, `${k.name}: ${t}`, { spell: k.id });
  switch (k.op) {
    case "add": if (mine) { mine.bw += v.w || 0; mine.bp += v.p || 0; if (k.id === "or-s-augury" && g.show === 2) mine.bw += 2; txt(k.text); } break;
    case "sub": if (theirs) { theirs.bw -= v.w || 0; theirs.bp -= v.p || 0; txt(k.text); } break;
    case "allp": for (const c of g[s].stage) if (c) c.bp += v; txt(k.text); break;
    case "next": g.pending[s].next = v; txt(k.text); break;
    case "seal": if (mine) { mine.sealed = true; mine.bp += v || 0; txt(k.text); } break;
    case "shieldall": g[s].shield = true; txt(k.text); break;
    case "amulet": g.pending[s].amulet = (g.pending[s].amulet || 0) + 1; txt(k.text); break;
    case "expose": exposeIfHoax(g, o, sp.slot, say, k.name + " exposes"); break;
    case "nodebunk": g.nodebunk = true; for (const x of SIDES) g[x].debunks = g[x].debunks.filter((d) => g[other(x)].stage[d]?.shown); txt(k.text); break;
    case "eclipse": g.seats = g.seats.map((x) => (x === "W" ? "P" : "W")); txt(k.text); break;
    case "dissolve": { const worn = Object.entries(g[o].gear).filter(([, x]) => x); if (worn.length) { const [slot, x] = worn.sort((a, b) => b[1].left - a[1].left)[0]; breakGear(g, o, slot); txt(`${card(x.id).name} dissolves`); } else txt("nothing to dissolve"); break; }
    case "swapnext": { const st = g[s].stage, idx = [0, 1, 2].filter((i) => st[i] && !st[i].shown); if (idx.length === 2) { const [a, b] = idx; [st[a], st[b]] = [st[b], st[a]]; st[a].slot = a; st[b].slot = b; txt("your two face-down cards swap places"); } else txt("nothing left to swap"); break; }
    case "quickchange": { if (ev(g).gearLocked) { txt("the Emperor has locked all gear"); break; } const i = bestGearIndex(g, s); if (i >= 0) { const nm = card(g[s].hand[i]).name; wear(g, s, i, { free: true }); txt(`puts on ${nm}`); } else txt("no gear in hand"); break; }
    case "omen": g.pending[s].omen = 1; drawOne(g, s); txt(k.text); break;
    case "reverse": g.reversed = s; txt("the day's Event is Reversed for this show"); break;
    case "dominate": if (mine) { mine.dom = true; txt(k.text); } break;
    case "copyw": if (mine) { mine.copyW = true; txt(k.text); } break;
  }
  if (k.hazard && mine) { /* a Danger Spell makes the card below dangerous for this show */ mine.hazardFrom = k.hazard; }
}
const hazardOf = (c) => (c ? card(c.id).hazard || c.hazardFrom || "" : "");
function gearTurn(g, s, slot, t, say) {
  const P = g[s], c = P.stage[slot], E = ev(g), time = TIMES[g.show].id;
  for (const [gs, x] of Object.entries(P.gear)) { if (!x) continue; const k = card(x.id); if (k.time && k.time !== time) continue;
    const times = E.gearDouble ? 2 : 1;
    for (let r = 0; r < times; r++) {
      if (k.schedule === "seal") { if (slot === 2 && c) { c.sealed = true; if (r === 0) say("gear", s, `${k.name} seals the Finale`); } continue; }
      if (k.schedule === "countdown") { if (slot === 2 && x.left === 1 && r === 0) { P.bonus++; say("gear", s, `${k.name} pays off: +1 seat`); } continue; }
      if (!c) continue;
      let amt = 0;
      if (k.schedule === "steady") amt = k.amount + (E.steadyPlus || 0);
      if (k.schedule === "warmup") amt = k.amount * t;
      if (k.schedule === "alternating") amt = t === 2 ? 0 : k.amount;
      if (!amt) continue;
      if (k.stat === "w") c.bw += amt; else if (k.stat === "p") c.bp += amt;
      else if (k.stat === "hoaxw") { if (numbers(g, s, slot).hoax) c.bw += amt; else continue; }
      if (r === 0) say("gear", s, `${k.name}: +${amt} ${k.stat === "p" ? "Proof" : "Wonder"}${times > 1 ? " (twice)" : ""}`, { gs });
    } }
}
function accidents(g, slot, say) {
  const E = ev(g), a = g.you.stage[slot], b = g.ai.stage[slot], ha = hazardOf(a), hb = hazardOf(b);
  const hit = []; if (ha && hb) hit.push("you", "ai"); else if (E.accidentAlone) { if (ha) hit.push("you"); if (hb) hit.push("ai"); }
  if (!hit.length) return;
  const same = ha && hb && ha === hb;
  for (const s of hit) { const c = g[s].stage[slot], hz = hazardOf(c), P = g[s];
    if (E.accidentIgnore) { say("safe", s, `Strength: ${card(c.id).name} shrugs off the ${hz}`); continue; }
    const safe = Object.values(P.gear).find((x) => x && card(x.id).safe.includes(hz) && !g.pending[s]["safe-" + x.id]);
    if (safe) { g.pending[s]["safe-" + safe.id] = 1; say("safe", s, `${card(safe.id).name} keeps ${card(c.id).name} safe from the ${hz}`); continue; }
    if (g.pending[s].amulet) { g.pending[s].amulet--; say("safe", s, `A charm turns the ${hz} aside`); continue; }
    c.accident = true; say("accident", s, `Accident! ${hz}: ${card(c.id).name} is out of the show`, { hazard: hz });
    if (same || E.accidentSeat) { P.penalty++; say("accident", s, same ? `${hz} meets ${hz}: -1 seat` : "-1 seat for the Accident"); }
    if (E.accidentGear) { const worn = Object.keys(P.gear).filter((k) => P.gear[k]); if (worn.length) { const k = worn[0]; say("accident", s, `${card(P.gear[k].id).name} breaks`); breakGear(g, s, k); } }
  }
}

// ---- the audience ----
/** Score the show: seats, bonuses, the Laurel. Returns the result; call nextShow(g) to go on. */
export function scoreShow(g) {
  if (g.phase !== "score") return null;
  const E = ev(g), T = { you: totals(g, "you"), ai: totals(g, "ai") }, won = { you: 0, ai: 0 }, seatWin = [];
  const tieHouse = venueOf(g).tie, count = (s) => g[s].stage.filter((c) => c && card(c.id).house === tieHouse).length;
  const years = (s, f) => g[s].stage.filter((c) => c && card(c.id).year != null).map((c) => card(c.id).year).reduce((a, y) => (a == null ? y : f(a, y)), null);
  for (const x of g.seats) { const key = x === "W" ? "w" : "p"; let w = T.you[key] > T.ai[key] ? "you" : T.ai[key] > T.you[key] ? "ai" : null;
    if (!w) { const cy = count("you"), ca = count("ai"); w = cy > ca ? "you" : ca > cy ? "ai" : null; }
    if (!w && E.tieOld) { const f = E.tieOld === "old" ? Math.min : Math.max, a = years("you", f), b = years("ai", f); if (a != null && b != null && a !== b) w = (E.tieOld === "old" ? a < b : a > b) ? "you" : "ai"; }
    if (w) won[w]++; seatWin.push(w); }
  const extras = { you: [], ai: [] };
  for (const s of SIDES) { const P = g[s];
    for (let i = 0; i < 3; i++) { const c = P.stage[i]; if (!c) continue; const k = card(c.id);
      if (k.trick === "survive" && !c.exposed && !c.accident && numbers(g, s, i).hoax) { P.bonus++; extras[s].push(`${k.name} fooled them: +1 seat`); }
      if (c.dom && !c.accident) { const a = numbers(g, s, i), b = numbers(g, other(s), i); if (a.w > b.w && a.p > b.p) { P.bonus++; extras[s].push("The prophecy fulfils itself: +1 seat"); } } }
    if (E.worldSeats) { const n = new Set(P.stage.filter(Boolean).map((c) => card(c.id).house)).size; if (n >= E.worldSeats[0]) { P.bonus += E.worldSeats[1]; extras[s].push(`The World: ${n} Houses on stage, +${E.worldSeats[1]}`); } } }
  const final = { you: Math.max(0, won.you + g.you.bonus - g.you.penalty), ai: Math.max(0, won.ai + g.ai.bonus - g.ai.penalty) };
  let winner = final.you > final.ai ? "you" : final.ai > final.you ? "ai" : null;
  if (E.worldAll) { const all = (s) => new Set([...g[s].stage.filter(Boolean).map((c) => card(c.id).house), ...Object.values(g[s].gear).filter(Boolean).map((x) => card(x.id).house), ...g[s].spells.map((x) => card(x.id).house)]).size >= 5;
    const a = all("you"), b = all("ai"); if (a !== b) { winner = a ? "you" : "ai"; extras[winner].push("The World: all 5 Houses, the show is yours"); } }
  const laurels = E.laurel2 ? 2 : 1; if (winner) g[winner].laurels += laurels;
  g.you.seats += final.you; g.ai.seats += final.ai;
  const res = { day: g.day, show: g.show, venue: g.venue, event: g.event, seats: [...g.seats], seatWin, totals: T, won, final, winner, laurels, extras,
    bonus: { you: g.you.bonus, ai: g.ai.bonus }, penalty: { you: g.you.penalty, ai: g.ai.penalty } };
  g.history.push(res); g.phase = "scored"; g.last = res;
  return res;
}
/** Tidy up: discard the stage and Spells, wear down gear, move on to the next show, day, or the end. */
export function nextShow(g) {
  if (g.phase !== "scored") return;
  const E = ev(g);
  for (const s of SIDES) { const P = g[s];
    for (const c of P.stage) if (c) P.discard.push(c.id); for (const sp of P.spells) P.discard.push(sp.id);
    if (E.spellDraw && P.spellsCast) drawOne(g, s);
    for (const [k, x] of Object.entries(P.gear)) if (x) { x.left--; if (x.left <= 0) breakGear(g, s, k); }
    P.shield = false; }
  g.nodebunk = false;
  if (g.show < 2) { g.show++; startShow(g); return; }
  if (g.day + 1 >= g.days) { finish(g); return; }
  g.day++; g.show = 0;
  for (const s of SIDES) { const P = g[s]; P.draw = shuffle(g, [...P.draw, ...P.discard.splice(0)]); }
  dawn(g); startShow(g);
}
function finish(g) {
  const y = g.you, a = g.ai;
  const winner = y.laurels > a.laurels ? "you" : a.laurels > y.laurels ? "ai" : y.seats > a.seats ? "you" : a.seats > y.seats ? "ai" : null;
  g.phase = "over"; g.over = { winner, laurels: { you: y.laurels, ai: a.laurels }, seats: { you: y.seats, ai: a.seats }, how: y.laurels === a.laurels ? "seats" : "laurels" };
}

// ---- the AI ----
/** The share of hoaxes among the performers a side may still hold (what an attentive player could count). */
export function hoaxShare(g, s) { const O = g[s], seen = new Set(g.seen);
  const left = O.deck.filter((id) => isPerformer(id) && (!seen.has(id) || O.stage.some((c) => c && c.id === id && !c.shown)));
  return left.length ? left.filter((id) => { const k = card(id); return k.w - k.p >= GAP && !["seal", "honest"].includes(k.trick); }).length / left.length : 0; }
const deckHouse = (g, s) => g[s].house;
function cardValue(g, k, slot, s) {
  const wN = g.seats.filter((x) => x === "W").length, pN = g.seats.length - wN;
  let w = k.w, p = k.p;
  if (k.trick === "finale" && slot === 2) w += 2; if (k.trick === "opening" && slot === 0) p += 2;
  if (k.trick === "vproof" && pN >= 3) p += 2; if (k.trick === "vwonder" && wN >= 3) w += 2;
  if (k.trick === "react") p += 1; if (k.trick === "survive" || k.trick === "predict") w += 0.5;
  const hoax = w - p >= GAP && !["seal", "honest"].includes(k.trick);
  let v = (w * wN + p * pN) / g.seats.length * 2;
  if (hoax) v -= g.level >= 2 ? 1.5 : 0.5; // hoaxes risk a Debunk
  if (k.hazard) v -= g.level >= 3 ? 1.2 : 0.3; // and Danger risks an Accident
  return v;
}
function bestGearIndex(g, s) { const P = g[s]; let best = -1, bv = 0;
  P.hand.forEach((id, i) => { const k = card(id); if (k.type !== "gear") return; const cur = P.gear[k.slot]; const v = (k.amount || 1) * k.shows - (cur ? card(cur.id).amount * cur.left : 0); if (v > bv) { bv = v; best = i; } });
  return best; }
/** The AI's whole break: gear, stage, Spell, predictions and its first thoughts on Debunks. */
export function aiBreak(g, s = "ai") {
  const P = g[s], L = g.level, rand = () => R(g);
  for (let n = 0; n < maxChanges(g); n++) { const i = bestGearIndex(g, s); if (i < 0) break; if (L === 1 && rand() < 0.4) break; wear(g, s, i); }
  const perf = P.hand.map((id, i) => ({ id, i, k: card(id) })).filter((x) => x.k.type === "performer");
  if (L === 1) shuffle(g, perf);
  for (let slot = 0; slot < 3 && perf.length; slot++) {
    let bi = 0; if (L > 1) { let bv = -1e9; perf.forEach((x, j) => { const v = cardValue(g, x.k, slot, s); if (v > bv) { bv = v; bi = j; } }); }
    const x = perf.splice(bi, 1)[0]; stage(g, s, P.hand.indexOf(x.id), slot);
  }
  // React wants Alchemist neighbours: put the reactor in the middle at Master
  if (L === 3) { const st = P.stage, rx = st.findIndex((c) => c && card(c.id).trick === "react"); if (rx >= 0 && rx !== 1 && st[1]) { [st[rx], st[1]] = [st[1], st[rx]]; st[rx].slot = rx; st[1].slot = 1; } }
  for (let slot = 0; slot < 3; slot++) { const c = P.stage[slot]; if (c && card(c.id).trick === "predict") setGuess(g, s, slot, hoaxShare(g, other(s)) > (L === 1 ? R(g) : 0.5)); }
  const spells = P.hand.map((id, i) => ({ id, i, k: card(id) })).filter((x) => x.k.type === "spell");
  for (let n = 0; n < maxSpells(g) && spells.length; n++) { if (rand() < (L === 1 ? 0.5 : 0.25)) break; const sp = spells.shift();
    const slot = ["add", "seal", "dominate", "copyw"].includes(sp.k.op) ? (P.stage[2] ? 2 : 0) : sp.k.op === "sub" ? 1 : 0; cast(g, s, P.hand.indexOf(sp.id), slot); }
}
/** Before a slot flips, should the AI Debunk the player's card there? Uses only what a player could know. */
export function aiDebunk(g, slot, s = "ai") {
  const o = other(s), O = g[o];
  if (debunksLeft(g, s) <= 0 || !O.stage[slot] || O.stage[slot].shown) return false;
  const L = g.level; if (L === 1 && R(g) > 0.15) return false;
  let p = hoaxShare(g, o);
  const wN = g.seats.filter((x) => x === "W").length; if (wN >= 3) p += 0.1; if (slot === 2) p += 0.05;
  if (ev(g).gap === 4) p -= 0.15;
  const turnsLeft = 3 - g.turn, thresh = L === 3 ? 0.42 - (turnsLeft === 1 ? 0.1 : 0) : 0.5;
  if (p >= thresh) { callDebunk(g, s, slot); return true; }
  return false;
}

// ---- progress ----
export const room = (p) => {
  const r = ((p.rooms ||= {}).fate ||= { plays: 0, wins: {}, played: {}, beaten: {}, seen: [], best: 0 });
  r.wins ||= {}; r.played ||= {}; r.beaten ||= {}; r.seen ||= []; return r;
};
/** Settle a finished Festival into progress: ✦ and 💎, cards seen for the Codex, hosts beaten. */
export function settle(p, g, hostId) {
  const r = room(p), L = LEVELS[g.level - 1], won = g.over?.winner === "you";
  r.plays++; r.played[L.n] = (r.played[L.n] || 0) + 1; if (won) r.wins[L.n] = (r.wins[L.n] || 0) + 1;
  const fresh = g.seen.filter((id) => !r.seen.includes(id)); r.seen.push(...fresh);
  let firstBeat = false; if (won && hostId) { const b = r.beaten[hostId] || 0; if (g.level > b) { r.beaten[hostId] = g.level; firstBeat = true; } }
  const scale = g.days / 3;
  const xp = Math.round((won ? 14 + 3 * g.you.laurels : 4 + 2 * g.you.laurels) * L.mult * scale);
  const essence = Math.round(((won ? 9 * L.mult : 0) + fresh.length) * Math.min(1.5, scale)) + (firstBeat ? 15 * L.n : 0);
  // A pack of the beaten host's House for a win at Level 2 or 3 (collection.js opens it)
  let pack = null; if (won && g.level >= 2) { pack = { house: g.ai.house, tier: g.level === 3 ? "high" : "mid" }; (r.packs ||= []).push(pack); }
  return { xp, essence, won, fresh: fresh.length, firstBeat, pack };
}
export const perfect = (g) => g.over?.winner === "you" && g.ai.laurels === 0;

// ---- two players at one table (friend.js): the host's client runs the game; each side gets only its own view ----
/** Swap the two sides of anything: keys and values "you" <-> "ai". */
export function swapSides(x) {
  if (Array.isArray(x)) return x.map(swapSides);
  if (x && typeof x === "object") { const o = {}; for (const [k, v] of Object.entries(x)) o[k === "you" ? "ai" : k === "ai" ? "you" : k] = swapSides(v); return o; }
  return x === "you" ? "ai" : x === "ai" ? "you" : x;
}
/** The game as side s sees it: s is "you". The other side's hand, piles and face-down cards (and Spells on them) are hidden. */
export function viewFor(g, s = "you") {
  const { _r, minors, ...rest } = g; let v = JSON.parse(JSON.stringify(rest)); if (s === "ai") v = swapSides(v);
  const O = v.ai, peek = peekSlots(v), hidden = (i) => !(O.stage[i]?.shown || peek.includes(i));
  O.hand = O.hand.map(() => null); O.draw = O.draw.map(() => null); O.deck = [];
  O.stage = O.stage.map((c, i) => (c && hidden(i) ? { ...c, id: null, guess: null, hazardFrom: null } : c));
  O.spells = O.spells.map((x) => (hidden(x.slot) ? { ...x, id: null } : x));
  return v;
}
const flipReady = (g) => (g.rd ||= { you: false, ai: false });
/** One player's move at a friend table. Returns "ok" or why not. Moving on happens in friendAdvance once both are ready. */
export function friendMove(g, s, m) {
  if (!m || !SIDES.includes(s) || g.phase === "over") return "the Festival is over";
  const rd = flipReady(g), br = g.phase === "break";
  if (br && rd[s] && !["unready"].includes(m.a)) return "you're ready: press Wait to change anything";
  switch (m.a) {
    case "stage": return br && stage(g, s, m.i, m.slot) ? "ok" : "can't stage that";
    case "unstage": return br && unstage(g, s, m.slot) ? "ok" : "nothing to take back";
    case "wear": return br ? wear(g, s, m.i) : "only between shows";
    case "cast": return br && cast(g, s, m.i, m.slot) ? "ok" : "can't cast that now";
    case "uncast": return br && uncast(g, s, m.k) ? "ok" : "no such Spell";
    case "guess": if (!br) return "only between shows"; setGuess(g, s, m.slot, m.v); return "ok";
    case "auto": if (!br) return "only between shows"; for (let i = 0; i < 3; i++) unstage(g, s, i); while (g[s].spells.length) uncast(g, s, 0); aiBreak(g, s); return "ok";
    case "debunk": return callDebunk(g, s, m.slot) ? "ok" : "no Debunk there";
    case "unready": if (!br) return "too late"; rd[s] = false; return "ok";
    case "ready": if (br && !(g[s].stage.every(Boolean) || !g[s].hand.some(isPerformer))) return "stage all three slots first";
      rd[s] = true; return "ok";
  }
  return "unknown move";
}
/** When both sides are ready, move on: raise the curtain, flip the next slot (and score after the third), or start the next show. */
export function friendAdvance(g) {
  const rd = flipReady(g); if (!rd.you || !rd.ai || g.phase === "over") return null;
  g.rd = { you: false, ai: false };
  if (g.phase === "break") { raiseCurtain(g, { aiSides: [] }); return { step: "curtain" }; }
  if (g.phase === "reveal") { const out = revealNext(g); const res = g.phase === "score" ? scoreShow(g) : null; return { step: "flip", out, res }; }
  if (g.phase === "scored") { const d = g.day; nextShow(g); return { step: g.over ? "over" : g.day !== d ? "day" : "show" }; }
  return null;
}
/** Settle a friend Festival from the player's own view (you = them): half the usual points, no packs, no hosts beaten. */
export function settleFriend(p, v) {
  const r = room(p), won = v.over?.winner === "you", L = LEVELS[1];
  r.friendPlays = (r.friendPlays || 0) + 1; if (won) r.friendWins = (r.friendWins || 0) + 1;
  const fresh = (v.seen || []).filter((id) => BY_ID[id] && !r.seen.includes(id)); r.seen.push(...fresh);
  const scale = v.days / 3;
  const xp = Math.ceil((won ? 14 + 3 * v.you.laurels : 4 + 2 * v.you.laurels) * L.mult * scale / 2);
  const essence = Math.ceil(((won ? 9 * L.mult : 0) + fresh.length) * Math.min(1.5, scale) / 2);
  return { xp, essence, won, fresh: fresh.length };
}
// ---- the Daily Festival: everyone plays the same matchup, deal and Events today ----
export const DAILY = { level: 2, days: 2 };
export function dailyMatch(seed) { const H = Object.keys(HOUSES), a = H[seed % H.length]; let b = H[(seed >>> 4) % H.length]; if (b === a) b = H[(H.indexOf(a) + 1 + ((seed >>> 8) % (H.length - 1))) % H.length]; return { you: a, ai: b }; }
export const dailyScore = (g) => g.you.laurels * 100 + g.you.seats * 10 + (g.over?.winner === "you" ? 50 : 0);
export { TRICKS, HOUSES, card, PERFORMERS };
