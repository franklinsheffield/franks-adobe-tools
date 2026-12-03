// Board Room games built in the game-suite project (games/NN-slug), each shipped as its own page in
// src/boardroom/pages/ and shown in a frame by a framed room (framed.js). Wave 1 of online rooms (Frank, 2026-11-30).
import { framedRoom } from "./framed.js";
import { starPilgrimage } from "./multi.js";

export const fivePointed = framedRoom({
  id: "fivepointed", game: "five-pointed", page: "games/five-pointed", prefix: "fp", label: "Five Pointed", emoji: "✴️", minMoves: 10,
  blurb: "Five in a row on a starry board, with a Pentacle win and star spells in Mystical mode",
  practice: "Practise Five Pointed here: pass-and-play on one screen, or take on The Watcher. Five in a row wins; in Mystical mode a Pentacle wins too.",
  // Playtest 03/12/2026: an optional short clock. Run out and a random point is played for you; 3 timeouts lose.
  options: [{ key: "clock", label: "Move clock", def: 0, choices: [[0, "No clock"], [10, "10 s a move"], [20, "20 s a move"]] }],
});
export const essenceWells = framedRoom({
  id: "essencewells", game: "essence-wells", page: "games/essence-wells", prefix: "ew", referee: true, label: "Essence Wells", emoji: "🫧", minMoves: 8,
  blurb: "Mancala: sow essence around the wells, with hidden Snares in Mystical mode",
  options: [{ key: "seeds", label: "Seeds per well", def: 4, choices: [[3, "3 seeds"], [4, "4 seeds"], [5, "5 seeds"], [6, "6 seeds"]] }],
  practice: "Practise Essence Wells here: pass-and-play on one screen, or take on The Watcher. Choose 3 to 6 seeds a well beside the board.",
});
export const hexcraft = framedRoom({
  id: "hexcraft", game: "hexcraft", page: "games/hexcraft", prefix: "hx", referee: true, label: "Hexcraft", emoji: "⬢", minMoves: 10,
  blurb: "Hex: link your two edges of the diamond, with fog tiles and a House power in Mystical mode",
  options: [{ key: "size", label: "Board", def: 11, choices: [[9, "9 x 9"], [11, "11 x 11"]] }],
  practice: "Practise Hexcraft here: pass-and-play on one screen, or take on The Watcher. Link your two edges, marked in your colour.",
});
export const grimoireGrid = framedRoom({
  id: "grimoiregrid", game: "grimoire-grid", page: "games/grimoire-grid", prefix: "gg", referee: true, label: "Grimoire Grid", emoji: "🔠", minMoves: 10,
  blurb: "Dots and boxes, with spell words hidden in the boxes in Mystical mode",
  options: [{ key: "grand", label: "Board", def: false, choices: [[false, "7 x 7"], [true, "Grand 9 x 9"]] }],
  practice: "Practise Grimoire Grid here: pass-and-play on one screen, or take on The Watcher. Close a box to claim it and draw again.",
});
// Waves 2 and 3 (Frank, 2026-11-30: launch every game together).
export const sigilCrossing = framedRoom({
  id: "sigilcrossing", game: "sigil-crossing", page: "games/sigil-crossing", prefix: "sc", label: "Sigil Crossing", emoji: "⛀", minMoves: 12,
  blurb: "Checkers, with a Three Planes board and House powers in Mystical mode",
  options: [{ key: "planes", label: "Classic board", def: false, choices: [[false, "One board"], [true, "Three Planes"]] }],
  practice: "Practise Sigil Crossing here: pass-and-play on one screen, or take on The Watcher. Jumps are compulsory; reach the far row to crown a piece.",
});
export const watchersWeb = framedRoom({
  id: "watchersweb", game: "watchers-web", page: "games/watchers-web", prefix: "ww", label: "The Watcher's Web", emoji: "⚫", minMoves: 16,
  seats: { w: "⚫ Black Holes", b: "✨ Stars" },
  blurb: "Go on a cosmic board: Black Holes against Stars, with cosmic powers in Mystical mode",
  options: [{ key: "size", label: "Board", def: 9, choices: [[9, "9 x 9"], [13, "13 x 13"], [19, "19 x 19"]] }],
  practice: "Practise The Watcher's Web here: pass-and-play on one screen, or take on The Watcher. Surround space and capture; two passes in a row end the game.",
});
export const nineSeals = framedRoom({
  id: "nineseals", game: "nine-seals", page: "games/nine-seals", prefix: "ns", label: "The Nine Seals", emoji: "🔯", minMoves: 18,
  blurb: "Nine men's morris: make mills to break seals, with House powers from turn 6 in Mystical mode",
  practice: "Practise The Nine Seals here: pass-and-play on one screen, or take on The Watcher. Three in a line makes a mill and breaks an enemy seal.",
});
export const wolfAndCoven = framedRoom({
  id: "wolfandcoven", game: "wolf-and-coven", page: "games/wolf-and-coven", prefix: "wc", label: "The Wolf and the Coven", emoji: "🐺", minMoves: 12,
  seats: { w: "🧙 The Coven", b: "🐺 The Wolf" },
  blurb: "Fox and geese: thirteen witches against one wolf, with spells in Mystical mode",
  practice: "Practise The Wolf and the Coven here: pass-and-play on one screen, or take on The Watcher. The Coven traps the Wolf; the Wolf jumps witches.",
});
export const hierophantsEscape = framedRoom({
  id: "hierophantsescape", game: "hierophants-escape", page: "games/hierophants-escape", prefix: "he", label: "The Hierophant's Escape", emoji: "🏛️", minMoves: 14,
  seats: { w: "⚔️ Attackers", b: "🛡️ Defenders" },
  blurb: "Hnefatafl: guard the Hierophant to a corner, or trap the Hierophant, with House powers in Mystical mode",
  practice: "Practise The Hierophant's Escape here: pass-and-play on one screen, or take on The Watcher. Defenders win at a corner; Attackers win by surrounding the Hierophant.",
});
export const pilgrimsRoad = framedRoom({
  id: "pilgrimsroad", game: "pilgrims-road", page: "games/pilgrims-road", prefix: "pr", referee: true, label: "Pilgrim's Road", emoji: "🎲", minMoves: 12,
  blurb: "Backgammon, with five hidden Omens on the road in Mystical mode",
  practice: "Practise Pilgrim's Road here: pass-and-play on one screen, or take on The Watcher. Bring every pilgrim home and bear them off first.",
});
export const passageOfTheDead = framedRoom({
  id: "passageofthedead", game: "passage-of-the-dead", page: "games/passage-of-the-dead", prefix: "pd", referee: true, label: "Passage of the Dead", emoji: "☥", minMoves: 12,
  blurb: "Senet: throw the sticks and guide your souls through the Duat, with Anubis Judgment squares in Mystical mode",
  practice: "Practise Passage of the Dead here: pass-and-play on one screen, or take on The Watcher. Throw the sticks and bear all your souls off first.",
});
/** The framed rooms of this file, with their page files (build.mjs copies each to dist/games/). */
export const FRAMED = [fivePointed, essenceWells, hexcraft, grimoireGrid, sigilCrossing, watchersWeb, nineSeals, wolfAndCoven, hierophantsEscape, pilgrimsRoad, passageOfTheDead, starPilgrimage];
export const FRAMED_PAGES = ["five-pointed", "essence-wells", "hexcraft", "grimoire-grid", "sigil-crossing", "watchers-web", "nine-seals", "wolf-and-coven", "hierophants-escape", "pilgrims-road", "passage-of-the-dead", "star-pilgrimage"];
export const framedCodex = (r) => () => `<div class="note">${r.emoji} ${r.label}: in The Board Room</div>`;
