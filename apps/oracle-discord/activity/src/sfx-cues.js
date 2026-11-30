// The Chamber's branded sound effects (Frank 2026-11-30: "a system wide branded sound FX upgrade").
// Night Arcade meets the occult academy: brass, glass, candle and parchment with a soft chiptune shimmer.
// Each cue was pre-generated once with ElevenLabs sound effects (scripts/render-sfx.mjs) and is served as a file
// from activity/sfx/ (full dive) and activity/sfx/lite/ (phones: mono, smaller, and only the cues marked lite).
// Data only, so the tests and the render script share it. sfx.js plays them.
//
// id: { dur: seconds asked for, n: variants (id-1, id-2…, picked at random), lufs: loudness target,
//       lite: also plays in lite mode, prompt: what ElevenLabs was asked for }
export const CUES = {
  // ---- interface ----
  "ui-click": { dur: 0.5, n: 2, lufs: -21, lite: true, prompt: ["single soft UI click, small brass latch tick with a faint glassy magical shimmer tail, clean, dry, no music", "single soft UI button press, tiny wooden tap on an old desk with a faint crystal sparkle, clean, dry, no music"] },
  "ui-tab": { dur: 0.6, lufs: -21, lite: false, prompt: "quick parchment page flick in an old book followed by a tiny soft chime, UI tab switch sound, clean, dry" },
  "ui-open": { dur: 0.8, lufs: -21, lite: false, prompt: "magical menu opening, soft airy whoosh rising with a glassy arcane shimmer, short UI sound, no music" },
  "ui-close": { dur: 0.6, lufs: -22, lite: false, prompt: "magical menu closing, soft airy whoosh falling into a gentle wooden thud, short UI sound" },
  "ui-deny": { dur: 0.5, lufs: -20, lite: true, prompt: "muted dull wooden knock, low soft error buzz like a locked drawer, short UI denied sound" },
  // ---- the loading door ----
  "gate-candle": { dur: 1.2, lufs: -22, lite: false, prompt: "a candle being lit: matchstick strike, flame catching with a warm whoosh and gentle crackling, magical candle lighting" },
  "gate-ready": { dur: 1.5, lufs: -20, lite: false, prompt: "a small brass temple bell rings once with a warm shimmering mystical tail, ready signal" },
  enter: { dur: 2.6, lufs: -17, lite: true, prompt: "heavy old wooden door unlatches and creaks open as a soft ethereal choir chord swells with sparkling magical shimmer, entering a mystical chamber" },
  // ---- the Essence store ----
  "shop-open": { dur: 1.0, lufs: -20, lite: false, prompt: "little shop door bell jingles over a curiosity shop door, a few coins clink, cozy magical" },
  "shop-buy": { dur: 1.3, lufs: -17, lite: true, prompt: "gold coins pour into a velvet purse then an enchanted cash register bell dings with a magical sparkle" },
  "shop-try": { dur: 0.8, lufs: -21, lite: false, prompt: "silk robe swirl swish with a soft glittering magical sparkle, trying on clothes" },
  // ---- rewards ----
  "reward-small": { dur: 1.0, lufs: -19, lite: true, prompt: "bright retro arcade pickup chime blended with crystal glass bells, short magical reward sound" },
  "reward-big": { dur: 2.0, lufs: -17, lite: true, prompt: "triumphant ascending retro chiptune arpeggio with shimmering crystal bells and a warm magical swell, level up rank up sound" },
  trophy: { dur: 2.6, lufs: -16, lite: true, prompt: "grand trophy reveal: rising magical choir swell, sparkling bells and a bright golden chime hit, celebratory, short" },
  // ---- board games ----
  move: { dur: 0.5, n: 3, lufs: -19, lite: true, prompt: ["heavy carved stone chess piece slid and set down on a wooden board, single soft clack", "single marble game piece placed on a wooden board with a soft knock", "single wooden game piece set down firmly on a board, crisp soft tock"] },
  capture: { dur: 0.9, lufs: -18, lite: true, prompt: "chess piece knocked off a board with a crisp clack followed by a small magical crackle and puff of smoke" },
  check: { dur: 1.0, lufs: -19, lite: true, prompt: "tense low brass bell strike with an ominous shimmer, warning, single hit" },
  spell: { dur: 1.3, lufs: -17, lite: true, prompt: "arcane spell cast: rising magical energy whoosh with crackling sparks and a glassy chime burst" },
  turn: { dur: 0.6, lufs: -22, lite: false, prompt: "soft gentle crystal ping, your turn notification, magical, short" },
  win: { dur: 2.6, lufs: -16, lite: true, prompt: "short victorious fanfare: bright brass and chiptune flourish with magical sparkles and bells, game won" },
  lose: { dur: 2.2, lufs: -18, lite: true, prompt: "short game over sound: descending eerie organ notes with a soft ghostly whoosh, melancholy but gentle" },
  draw: { dur: 1.3, lufs: -19, lite: true, prompt: "two soft balanced bell tones settling together, neutral calm resolution, game tied" },
  // ---- the five Houses: played as each House's door opens (full dive) ----
  "house-oracle": { dur: 1.6, lufs: -19, lite: false, prompt: "crystal ball humming with resonant glass harmonics and a mystical shimmer swell, fortune teller" },
  "house-alchemist": { dur: 1.6, lufs: -19, lite: false, prompt: "loud bubbling glass potion flask fizzing vigorously then a bright magical pop with sparkling chimes, alchemy lab" },
  "house-observatory": { dur: 1.6, lufs: -19, lite: false, prompt: "brass telescope gears clicking into place followed by a twinkling celestial star chime" },
  "house-parlour": { dur: 1.6, lufs: -19, lite: false, prompt: "seance parlour: ghostly whisper breath and a slow eerie music box note with a candle flicker" },
  "house-scriptorium": { dur: 1.6, lufs: -19, lite: false, prompt: "quill pen scratching on parchment then old book pages fluttering with a soft warm chime" },
};

/** Every file a cue has: "move" → ["move-1", "move-2", "move-3"]; "win" → ["win"]. */
export const filesOf = (id) => { const c = CUES[id]; return !c ? [] : c.n ? Array.from({ length: c.n }, (_, i) => `${id}-${i + 1}`) : [id]; };
/** Every file in the set (lite = only the cues that play in lite mode). */
export const allFiles = (lite = false) => Object.keys(CUES).filter((id) => !lite || CUES[id].lite).flatMap(filesOf);
/** The prompt for one file ("move-2" → the second move prompt). */
export function promptOf(file) {
  const m = file.match(/^(.*)-(\d+)$/), id = CUES[file] ? file : m && CUES[m[1]] ? m[1] : null; if (!id) return null;
  const p = CUES[id].prompt; return Array.isArray(p) ? p[(m && id !== file ? Number(m[2]) : 1) - 1] : p;
}
/** The path a file is served from, beside the page. */
export const urlOf = (file, lite = false) => `${lite ? "sfx/lite/" : "sfx/"}${file}.mp3`;
