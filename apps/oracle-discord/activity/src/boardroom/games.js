// Board Room games built in the game-suite project (games/NN-slug), each shipped as its own page in
// src/boardroom/pages/ and shown in a frame by a framed room (framed.js). Wave 1 of online rooms (Frank, 2026-11-30).
import { framedRoom } from "./framed.js";

export const fivePointed = framedRoom({
  id: "fivepointed", game: "five-pointed", page: "games/five-pointed", prefix: "fp", label: "Five Pointed", emoji: "✴️", minMoves: 10,
  blurb: "Five in a row on a starry board, with a Pentacle win and star spells in Mystical mode",
  practice: "Practise Five Pointed here: pass-and-play on one screen, or take on The Watcher. Five in a row wins; in Mystical mode a Pentacle wins too.",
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
/** The framed rooms of this file, with their page files (build.mjs copies each to dist/games/). */
export const FRAMED = [fivePointed, essenceWells, hexcraft, grimoireGrid];
export const FRAMED_PAGES = ["five-pointed", "essence-wells", "hexcraft", "grimoire-grid"];
export const framedCodex = (r) => () => `<div class="note">${r.emoji} ${r.label}: in The Board Room</div>`;
