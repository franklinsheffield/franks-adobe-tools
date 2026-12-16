// The Last Trick: the way past the top of the ladder (server pitch, approved 2026-11-28; built 2026-12-16).
// Quiet by design: nothing in the menus mentions it until a member is close.
//   Opens when: Server level 10 (earned ✦ or a grant) AND every Dossier clue (Fregoli's Mask, disguise.js).
//   Then:       tap the crescent ring again. Five acts, one per House: each host asks for one real fact taught in that
//               House's own games. A right answer hands over a sealed piece of a word (Atbash, like the Dossier's note).
//   Finally:    speak the word to the ring. The Worker checks it again (/api/ring), records the ring in KV
//               ("ring:<id>"), sends the member a private note from the hosts, and the bot adds the hidden
//               Proprietor's Ring role. The member may put their name in the credits and leave one secret (staff approve).
// Answers and the word are never stored here: each act keeps salted PBKDF2 tags, and each piece is sealed with a key
// that only a right answer derives. Progress: prog.trick = { acts: { [house]: "n:XY" }, at }, prog.ring = { at, credit }.
import { HOST_IDS, NAME, HOUSE, CLUES, clueCount, atbash } from "./disguise.js";
import { levelOf } from "../levels.js";

export const ITER = 8000;
const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s) => Uint8Array.from((String(s).match(/../g) || []).map((h) => parseInt(h, 16)));
async function derive(id, text) {
  const k = await subtle().importKey("raw", enc.encode(text), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("sim-lasttrick:" + id), iterations: ITER }, k, 256));
}
async function sha(prefix, key) { const pre = enc.encode(prefix), b = new Uint8Array(pre.length + key.length); b.set(pre); b.set(key, pre.length); return new Uint8Array(await subtle().digest("SHA-256", b)); }

/** Words that never change an answer ("cracking her toes" = "toes", "the son" = "son"). Frank: accept technically correct. */
const FILLER = new Set("the a an of and their her his by with she they it its is was were cracking cracked crack snapping snapped popping popped from in on own my your".split(" "));
/** One spelling per answer: lower case, accents off, punctuation off, filler words dropped, the rest run together. */
export const canon = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w && !FILLER.has(w)).join("").slice(0, 64);
/** The word is letters only, upper case ("magic lantern" = "MAGICLANTERN"). */
export const canonWord = (s) => String(s || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 40);
export { atbash };

/** Seal one accepted answer: a tag to recognise it and the piece of the word, masked by a key only that answer makes. */
export async function sealAct(id, c, frag) {
  const k = await derive(id, c), m = await sha("mask", k), f = enc.encode(frag);
  return { t: hex(await sha("tag", k)).slice(0, 16), x: hex(f.map((b, i) => b ^ m[i])) };
}
export async function wordTag(word) { return hex(await sha("tag", await derive("final", canonWord(word)))).slice(0, 24); }

// Sealed by the private seal script (kept in the project files, not in this repo). Regenerate there, paste here.
export const SEALED = {"oracle":[{"t":"c07bf74f14363c28","x":"8ff36e94"},{"t":"4a3e007199cb1860","x":"7e934a15"}],"alchemist":[{"t":"d4ccc0b72ee11ce5","x":"039d5b87"},{"t":"48cebeec153e3e48","x":"c5feb2bc"},{"t":"8369d984a691c861","x":"0a55ec06"}],"observatory":[{"t":"512dcdad68803661","x":"1479d792"},{"t":"939b570bbeafe60a","x":"6cd3f644"}],"parlour":[{"t":"0a3fe3c9d721d52f","x":"cd91ec58"},{"t":"5a8bbaa87ae8c486","x":"9abd72a9"},{"t":"1dbe108a048fe4cd","x":"74f52e2a"},{"t":"7ecac65b32551ff5","x":"4a61bf69"},{"t":"3fb92201cd5f5818","x":"fe073c8c"},{"t":"0128e5b1cbc2a07a","x":"992cb4b5"},{"t":"24b1ffccbcbb82a1","x":"963a79f9"},{"t":"89e878fa4ea12849","x":"8bf31e8a"},{"t":"9dac92d76c22d9bc","x":"155b8d18"},{"t":"b6f48f955c60a30a","x":"6b4eb142"},{"t":"0278645c5e96d5d0","x":"e42be053"},{"t":"c8a8a387ca1c32e8","x":"afd56c2b"},{"t":"3895791f6e6f3373","x":"16c95e35"},{"t":"3b9ee21cabc8ae2b","x":"bc5f38f3"},{"t":"37c31ff9921ba776","x":"6c214756"}],"scriptorium":[{"t":"d3589d9c7893ce0c","x":"5e887721"},{"t":"cfac8a88c237b83c","x":"3590d1ad"}]};
export const FINAL = "61fe0a14077d30ac70afdf16";

/** Try an answer for one House's act. Returns the piece ("n:XY", XY in Atbash) or null. */
export async function openAct(id, answer, sealed = SEALED) {
  const c = canon(answer), list = sealed[id] || []; if (!c || !list.length) return null;
  const k = await derive(id, c), t = hex(await sha("tag", k)).slice(0, 16), hit = list.find((s) => s.t === t); if (!hit) return null;
  const m = await sha("mask", k); return new TextDecoder().decode(unhex(hit.x).map((b, i) => b ^ m[i]));
}
export async function checkWord(word, final = FINAL) { return !!canonWord(word) && (await wordTag(word)) === final; }

/** The five acts, in each host's own voice. `where` says where the fact is taught, never what it is. */
export const ACTS = {
  oracle: { e: "☯️", ask: "One last trick, and it needs one fact from each of us. Mine first. The Book of Changes stacks six lines, each broken or whole. How many hexagrams can six lines make?",
    where: "The I Ching reading, or its page in the Study hall.", got: "Exactly. Every one of them, counted. Here's my piece. Keep it hidden." },
  alchemist: { e: "🔥", ask: "One fact from my bench. In the flame test, one metal's colour hides behind sodium's yellow, so chemists look at it through cobalt glass. Which metal?",
    where: "The Flame Test Lab and its study guide.", got: "Goggles off, that's right. Davy would dance. Here's my piece of it." },
  observatory: { e: "🗓️", ask: "From the dome: the Maya sacred count meshes 13 numbers with 20 day signs. How many days pass before the same number meets the same sign again?",
    where: "Calendar Keeper, and its Maya guide.", got: "The gears lock. Correct. Take my piece; it's older than it looks." },
  parlour: { e: "👣", ask: "Hydesville, 1848, darling. Two sisters and the raps that started a movement. Forty years on, Maggie took off her shoe on stage and showed everyone. What made the raps?",
    where: "The Séance, Level 4 Debunker: the Fox sisters' case.", got: "Of course it was. It always is. Here's my piece, darling. Don't wave it about." },
  scriptorium: { e: "🪶", ask: "From my desk: an Ogham stone reads X MAQI MUCOI Y. What does MAQI mean? One word will do.",
    where: "The Rune & Glyph Decoder, Ogham, and its guide.", got: "Written down and witnessed. Here's my piece. The last letters of the set, or the first. Who's counting." },
};
export const OFFER = "You've climbed every rung and you've seen through every hat. Fine. There's one trick left in the show, and it takes all five of us to perform it. Find each of us. We'll each ask you one thing.";
export const NEAR = "The ring turns a little... then stops. Not yet. It only turns for someone who has climbed all the way up.";
export const WAIT_WORD = "Five pieces, all in the old mirror cipher. Put them in order, read them straight, and say the word to the ring.";
export const WRONG = ["Not quite. The trick needs the true answer.", "No. Look where I told you to look.", "Close only counts in horseshoes, and I'm not a blacksmith."];
export const REVEAL = "All right. All five of us, which is to say: me. One proprietor, five hats, and now you know how the show is run. Take the ring. You work here now.";

export const trickOf = (p) => { const t = (p.trick = p.trick && typeof p.trick === "object" ? p.trick : {}); t.acts = t.acts && typeof t.acts === "object" ? t.acts : {}; return t; };
const baseLevel = (p) => levelOf({ ...p, ring: null });
/** Level 10 or more, and the whole Dossier. */
export const ready = (p = {}) => baseLevel(p) >= 10 && clueCount(p) === CLUES.length;
export const actsDone = (p = {}) => HOST_IDS.filter((h) => p.trick && p.trick.acts && typeof p.trick.acts[h] === "string").length;
export const hasRing = (p = {}) => !!(p.ring && p.ring.at);
/** locked | near (whole Dossier, below level 10) | open (acts left) | word (all five pieces) | ring. */
export function stage(p = {}) {
  if (hasRing(p)) return "ring";
  if (clueCount(p) < CLUES.length) return "locked";
  if (baseLevel(p) < 10) return "near";
  return actsDone(p) === HOST_IDS.length ? "word" : "open";
}
/** Record a solved act (piece "n:XY"). Returns false if it was already solved or the piece is malformed. */
export function recordAct(p, id, piece) {
  if (!HOST_IDS.includes(id) || !/^[1-5]:[A-Z]{2}$/.test(String(piece))) return false;
  const t = trickOf(p); if (t.acts[id]) return false; t.acts[id] = piece; t.at = t.at || Date.now(); return true;
}
/** The pieces found so far, in word order: [{ n, code }]. */
export const pieces = (p = {}) => Object.values(trickOf(p).acts).map((s) => ({ n: +s[0], code: s.slice(2) })).sort((a, b) => a.n - b.n);
export const secretText = (s) => String(s || "").replace(/[\u0000-\u001f<>@`]/g, " ").replace(/\s+/g, " ").trim().slice(0, 280);

/** The Last Trick panel. here = the House the member is standing in. */
const Cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function trickHtml(p, here, esc) {
  const t = trickOf(p), st = stage(p), got = pieces(p);
  const row = (h) => { const A = ACTS[h], done = t.acts[h];
    if (done) return `<div class="sec-card got"><span class="sec-e" aria-hidden="true">${A.e}</span><b>${esc(Cap(HOUSE[h]))}</b><small>Piece ${done[0]} of 5: <code>${esc(done.slice(2))}</code></small></div>`;
    if (h === here) return `<div class="sec-card lt-here"><span class="sec-e" aria-hidden="true">${A.e}</span><b>${esc(Cap(NAME[h]))} asks</b><small>${esc(A.ask)}</small>
      <div class="lt-row"><input id="lt-ans" type="text" maxlength="64" autocomplete="off" spellcheck="false" aria-label="Your answer" placeholder="Your answer"><button class="c small" type="button" id="lt-go">Answer</button></div><small class="lt-where">Where it's taught: ${esc(A.where)}</small></div>`;
    return `<div class="sec-card"><span class="sec-e" aria-hidden="true">❔</span><b>${esc(Cap(HOUSE[h]))}</b><small>Tap ${esc(NAME[h])}'s ring there. Where it's taught: ${esc(A.where)}</small></div>`; };
  return `<div class="note box-note">🎩 The Last Trick: ${got.length} of 5 pieces. One fact from each House. Nobody else needs to know.</div>
  <div class="dg-note"><b>The pieces, in order:</b> <code>${got.length ? got.map((g) => `${g.n}·${esc(g.code)}`).join("  ") : "· · · · ·"}</code><small>Atbash, the mirror cipher from the Dossier: A↔Z, B↔Y, C↔X.</small></div>
  <div class="sec-grid">${HOST_IDS.map(row).join("")}</div>
  ${st === "word" ? `<div class="dg-note lt-word"><b>Say the word to the ring</b><div class="lt-row"><input id="lt-word" type="text" maxlength="40" autocomplete="off" spellcheck="false" aria-label="The word" placeholder="The word"><button class="c small" type="button" id="lt-speak">💍 Speak</button></div></div>` : ""}
  <div class="choices"><button class="c" type="button" id="lt-back">✦ Back</button></div>`;
}
/** After the ring: the credits choice and the one secret the member may leave in the game. */
export function ringHtml(p, esc, secret = null) {
  const r = p.ring || {}, s = secret || r.secret || null;
  return `<div class="note box-note">💍 The Proprietor's Ring. Backstage is open to you now: look for the workshop.</div>
  <div class="dg-note"><label class="lt-row"><input type="checkbox" id="lt-credit"${r.credit === false ? "" : " checked"}> Put my name in the end credits, with the stagehands</label></div>
  <div class="dg-note"><b>Leave one secret in the game</b><small>A line other members might find one day, whispered by a host. The proprietor reads every one first. ${s ? `Yours: “${esc(s.text || "")}” (${esc(s.status || "waiting")}).` : "Up to 280 characters."}</small>
    ${s && s.status === "approved" ? "" : `<textarea id="lt-secret" maxlength="280" rows="3" aria-label="Your secret">${esc((s && s.text) || "")}</textarea><div class="choices"><button class="c small" type="button" id="lt-leave">🗝️ Leave it</button></div>`}</div>
  <div class="choices"><button class="c" type="button" id="lt-back">✦ Back</button></div>`;
}
export const TRICK_CSS = `.lt-row{display:flex;gap:6px;align-items:center;margin-top:6px}.lt-row input[type=text]{flex:1;min-width:0;padding:7px 9px;border-radius:10px;border:1px solid var(--house-accent,#E2B04A);background:rgba(0,0,0,.35);color:inherit;font:inherit}
.sec-card.lt-here{border-style:solid;border-color:var(--house-accent,#E2B04A);grid-column:1/-1}.lt-where{opacity:.6}
#lt-secret{width:100%;box-sizing:border-box;margin-top:6px;padding:8px;border-radius:10px;border:1px solid var(--house-accent,#E2B04A);background:rgba(0,0,0,.35);color:inherit;font:inherit}
body.lt-ring #teller svg .dg-ring ellipse{animation:lt-glow 1.2s ease-in-out 3}@keyframes lt-glow{50%{filter:drop-shadow(0 0 6px #fff6c8)}}
@media (prefers-reduced-motion: reduce){body.lt-ring #teller svg .dg-ring ellipse{animation:none}}`;
