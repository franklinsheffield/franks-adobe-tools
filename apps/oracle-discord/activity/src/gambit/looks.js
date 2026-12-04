// Unlockable piece sets and boards for the Alchemist's Gambit (playtest P3, Frank 2026-11-30: "unlockable pieces and
// boards for host customization"). Earned by playing, never bought: nothing here touches the Store or Essence.
// Practice: each player picks from what they have unlocked. In a call: the host picks for the whole table, from the
// host's own unlocks, and both players see the same set and board.

/** Piece sets (the game page's #style values). `ok(s)` reads gambitStats(). */
export const PIECE_SETS = [
  { id: "statue", name: "Sol & Luna" },
  { id: "classic", name: "Classic" },
  { id: "alch", name: "Seals", need: "Beat The Watcher once", ok: (s) => s.aiWins >= 1 },
];
/** Boards (the game page's data-board values). */
export const BOARDS = [
  { id: "night", name: "Night Arcade" },
  { id: "marble", name: "Alchemist's Marble", need: "Finish 3 games against people in a call", ok: (s) => s.people >= 3 },
  { id: "star", name: "Star Chart", need: "Win 5 games, against people or The Watcher", ok: (s) => s.wins >= 5 },
  { id: "house", name: "House board", need: "Join a House", ok: (s) => !!s.house },
];

/** The member's Gambit numbers from their record entry (rivals.js prog.rooms.record.g[game]) and home House. */
export function gambitStats(g, house = null) {
  const p = (g && g.p) || [0, 0, 0], a = (g && g.a) || [0, 0, 0];
  return { people: p[0] + p[1] + p[2], aiWins: a[0], wins: p[0] + a[0], house: house || null };
}

/** What is open and what is still locked: { pieces: [{id,name,open,need}], boards: [...] }. */
export function unlocks(stats) {
  const one = (x) => ({ id: x.id, name: x.name, open: !x.ok || !!x.ok(stats), need: x.need || "" });
  return { pieces: PIECE_SETS.map(one), boards: BOARDS.map(one) };
}

/** A host's pick for the table, kept to what the host has unlocked (anything else falls back to the free default). */
export function tableLook(pick, u) {
  const has = (list, id) => list.some((x) => x.id === id && x.open);
  return { pieces: has(u.pieces, pick && pick.pieces) ? pick.pieces : "statue", board: has(u.boards, pick && pick.board) ? pick.board : "night" };
}
