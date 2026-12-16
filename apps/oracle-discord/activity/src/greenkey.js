// The Watcher's Green Key: the hidden ½ (Frank's store doc "The Watchers Green Room", 2026-12-02; built 2026-12-16).
// Opens to members at Server level 4 or more (the Common Grounds). Five steps, read something, make something, play someone:
//   1 door   On one day of the week (the member's own), the Watcher's eye blinks green a few seconds after the House menu
//            opens. Poke the eye while it is green. (Chamber, then POST /api/gkey/door)
//   2 read   Leave a thought in a thread of the 📚 Machine Mind shelf (the bot's Gateway sees it).
//   3 make   Post something you made in #showcase (the Gateway sees it).
//   4 play   Win one game against another member (rivals.js record, vs "people"; practice and wagers don't count apart).
//   5 speak  Say the four letters you gathered, in step order, to the Watcher: in the Chamber, or DM the Oracle bot
//            "greenroom ABCD".
// Each letter is the member's own (HMAC of their id with the Worker's key), so a posted answer works for no one else and
// nothing secret lives in this repo. Finishing gives KV "half:<id>" and the hidden ½ role; with the Proprietor's Ring
// (lasttrick.js) that makes 11.5 and the Green Room. KV "gkey:<id>" = { door, read, make, play } (times).
export const STEPS = [
  { id: "door", e: "👁️", name: "Find the door", hint: "The Watcher blinks green once each week. Count the frames." },
  { id: "read", e: "📚", name: "Read the source", hint: "The key is shelved where machines learn to dream." },
  { id: "make", e: "🛠️", name: "Make something", hint: "Every alchemist proves the formula with their own hands." },
  { id: "play", e: "♟️", name: "Play a member", hint: "Not against the machine. Against a mind." },
];
export const SPEAK_HINT = "Four letters you gathered. One word the Watcher already knows.";
export const MIN_LEVEL = 4;
const ABC = "ABCDEFGHJKLMNPRSTUVWXYZ";
const enc = new TextEncoder();

/** The member's letter for a step (A-Z without I, O, Q), from HMAC-SHA256(key, "gkey:<userId>:<step>"). */
export async function letterFor(key, userId, step) {
  const k = await globalThis.crypto.subtle.importKey("raw", enc.encode(String(key || "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await globalThis.crypto.subtle.sign("HMAC", k, enc.encode(`gkey:${userId}:${step}`)));
  return ABC[((b[0] << 8) | b[1]) % ABC.length];
}
export async function wordFor(key, userId) { let w = ""; for (const s of STEPS) w += await letterFor(key, userId, s.id); return w; }
export const canonKey = (s) => String(s || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 12);

/** The member's weekday for the green blink (0 Sunday … 6 Saturday), from their id. */
export const blinkDay = (userId) => [...String(userId || "guest")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 7;
export const greenToday = (userId, now = new Date()) => now.getUTCDay() === blinkDay(userId);
export const done = (st = {}) => STEPS.filter((s) => st[s.id]).length;

/** Clue lines for members at Server level 11 (the Proprietor's Ring), clearer than the Monday whisper, softer than the
 *  Lantern. Shown in Your Grimoire's Journal footer and the Arcade's secret spots. st: the member's found steps. */
export const CLUES = {
  door: "Once a week, a few breaths after the House menu opens, the Watcher's eye turns green. Poke it while it's green.",
  read: "The Machine Mind shelf. Don't only read: answer one of its threads with a real thought.",
  make: "Show the Common Grounds something you made, in #showcase.",
  play: "Beat a member at any multiplayer game. The machine doesn't count.",
  speak: "Four letters, in the order of the steps. Say them in the Green Key panel, or DM the Oracle bot: greenroom, then the word.",
  half: "Ring and key both. Look for a green door backstage.",
};
export function clueFor(g, level) {
  if (!(Number(level) >= 11)) return null;
  if (g && g.half) return CLUES.half;
  return CLUES[nextStep((g && g.steps) || {}) || "speak"];
}

/** The Lantern (store doc: optional, 💎 50 Essence, unmonetized): shows WHERE the next unfound step is, never the answer.
 *  Lit once per step; the lit line stays on the panel. */
export const LANTERN_COST = 50;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const nextStep = (st = {}) => (STEPS.find((s) => !st[s.id]) || {}).id || null;
export function lanternFor(step, userId) {
  return ({
    door: `Here, in the Chamber, on ${DAYS[blinkDay(userId)]} (UTC). Open the House menu and keep your eyes on the Watcher's for a few breaths.`,
    read: "The Library, on the 📚 Machine Mind shelf. Pick a thread and leave a thought of your own, a sentence or more.",
    make: "#showcase. Post a thing you made yourself, with a picture or a link.",
    play: "The Board Room or Battle Grounds. Beat another member, not the machine.",
  })[step] || null;
}

/** The Chamber panel. g: the Worker's answer { steps, letters, half }. */
export function greenKeyHtml(g, esc) {
  const st = (g && g.steps) || {}, L = (g && g.letters) || {}, all = done(st) === STEPS.length;
  if (g && g.half) return `<div class="note box-note">🗝️ The Green Key is yours. Backstage, past the Dressing Room, someone has left a green door ajar.</div><div class="choices"><button class="c" type="button" id="gk-back">✦ Back</button></div>`;
  return `<div class="note box-note">🗝️ The Watcher's Green Key: ${done(st)} of ${STEPS.length} found. Read something, make something, play someone.</div>
  <div class="sec-grid">${STEPS.map((s, i) => `<div class="sec-card${st[s.id] ? " got" : ""}"><span class="sec-e" aria-hidden="true">${st[s.id] ? s.e : "❔"}</span><b>${i + 1} ${esc(s.name)}</b><small>${esc(s.hint)}</small>${st[s.id] ? `<i>Letter ${i + 1}: <code>${esc(L[s.id] || "?")}</code></i>` : ""}</div>`).join("")}</div>
  ${!all ? lanternHtml(g, esc) : ""}
  ${all ? `<div class="dg-note"><b>5 Speak the word</b><small>${esc(SPEAK_HINT)}</small><div class="lt-row"><input id="gk-word" type="text" maxlength="12" autocomplete="off" spellcheck="false" aria-label="The word" placeholder="The word"><button class="c small" type="button" id="gk-speak">👁️ Speak</button></div></div>` : ""}
  <div class="choices"><button class="c" type="button" id="gk-back">✦ Back</button></div>`;
}
function lanternHtml(g, esc) {
  const st = (g && g.steps) || {}, step = nextStep(st), lit = ((g && g.lit) || {})[step];
  if (!step) return "";
  const i = STEPS.findIndex((s) => s.id === step) + 1;
  if (lit) return `<div class="dg-note"><b>🏮 Lantern · step ${i}</b><small>${esc(lit)}</small></div>`;
  return `<div class="dg-note"><b>🏮 A Lantern</b><small>Lights the way to step ${i}. Where, never the answer.</small><div class="lt-row"><button class="c small" type="button" id="gk-lantern">🏮 Light it · 💎 ${LANTERN_COST}</button></div></div>`;
}
export const GREENKEY_CSS = `body.gk-green #teller .o-eye,body.gk-green #teller .o-peye{filter:sepia(1) saturate(7) hue-rotate(75deg) brightness(1.15);transition:filter .12s}`;
