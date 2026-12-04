// Print edition audit for the first printed box, Ancient Games (Frank approved the print plan 2026-12-04; doc:
// https://claude.ai/artifact/T1cH5VaVYJHakHDyHSpAdc). For every Mystical effect in the six games: whether it prints as
// it stands ("card"), needs table wording ("reword", with that wording), or cannot be printed ("digital").
// tests/boardroom-print.test.js checks that every power, spell, Omen and verdict in the pages has an entry here, so a
// new or renamed effect can't slip past the print check. When you change an effect online, update its line here.

export const PRINT_STATUS = ["card", "reword", "digital"];

/** Shared pieces in the box (one set covers all six games). */
export const ANCIENT_PIECES = {
  discs: "2 colours x 36 wooden discs (Sigil Crossing Three Planes needs 36 a side; Hierophant's Escape 24 attackers)",
  pawns: "1 Hierophant pawn, 1 Wolf pawn",
  sticks: "4 two-sided throwing sticks (Passage of the Dead)",
  dice: "2 six-sided dice (Pilgrim's Road, Crossroads Omen)",
  tokens: "punchout sheet: Ward and freeze markers, 5 Omen tokens, Feather tokens, seal markers, turn-count dials",
};

/** Per game: boards, what the Mystical mode needs on the table, and every effect's print status. */
export const ANCIENT_PRINT = {
  "passage-of-the-dead": {
    board: "Senet 3 x 10 with the Judgment squares (12, 18, 24) and the five Houses marked",
    mystical: "Judgment deck of 8 cards (3 Light, 3 Balanced, 2 Heavy): shuffle all 8 and draw one each time, so the odds match online",
    effects: {
      light: { status: "card", text: "Glide up to 3 squares ahead and take a Ward marker for 2 enemy turns." },
      balanced: { status: "card", text: "Take a Feather token (hold up to 2). Spend it to throw the sticks again." },
      heavy: { status: "card", text: "Back to Rebirth (15), or to the first empty square if it had not reached 15." },
    },
  },
  "pilgrims-road": {
    board: "Backgammon board with points 7 to 18 shaded for Omens",
    mystical: "5 Omen tokens, shuffled face down; roll a die twice per token to pick its point from 7 to 18 (reroll a taken point)",
    effects: {
      blessing: { status: "card", text: "Roll again and play an extra turn." },
      safe: { status: "card", text: "Put a Ward marker on that point: its checkers can't be hit for your opponent's next 2 turns." },
      toll: { status: "card", text: "Checkers on that point go back 6 pips toward their start." },
      lost: { status: "card", text: "On your next roll, play only the lower die." },
      crossroads: { status: "card", text: "Each lone checker moves forward by its own die roll. Hits happen as they land." },
    },
  },
  "nine-seals": {
    board: "Nine men's morris board with a power meter track for each player",
    mystical: "House power cards (2 per House) + the Ward card; one meter token per player (wakes on your 6th turn, recharges 6 turns after a cast)",
    effects: {
      foresight: { status: "reword", text: "Free action: your opponent must point out every point where they could close a mill next turn. Then put a Ward on all your seals for their next 2 turns." },
      transmute: { status: "card" }, eclipse: { status: "card" }, banish: { status: "card" }, rewrite: { status: "card" },
      bind: { status: "card" }, reforge: { status: "card" }, comet: { status: "card" }, wail: { status: "card" }, wax: { status: "card" }, ward: { status: "card" },
    },
  },
  "hierophants-escape": {
    board: "Tafl 11 x 11 with throne and corners",
    mystical: "House power cards (1 per House), usable once from your 6th move; freeze marker",
    effects: {
      foresight: { status: "reword", text: "Free action: your opponent must point out every one of your pieces they could capture next turn." },
      transmute: { status: "card" }, eclipse: { status: "card" }, ghost: { status: "card" }, rewrite: { status: "card" },
    },
  },
  "wolf-and-coven": {
    board: "Fox and geese cross board (33 points)",
    mystical: "Spell cards: 2 for the Wolf, 2 for the Coven",
    effects: { howl: { status: "card" }, shadow: { status: "card" }, bind: { status: "card" }, raise: { status: "card" } },
  },
  "sigil-crossing": {
    board: "One 8 x 8 board (Classic) on one side, three 8 x 8 planes side by side (Three Planes and Mystical) on the other",
    mystical: "Mystical is played on the Three Planes board (as online): House power cards (1 per House), usable once from your 6th move; freeze marker",
    effects: {
      foresight: { status: "reword", text: "Free action: your opponent must point out every one of your sigils they could capture next turn." },
      transmute: { status: "card" }, eclipse: { status: "card" }, ghost: { status: "card" }, rewrite: { status: "card" },
    },
  },
};

/** Every effect that is not "card", as { game, id, status, text } (what the print files must rewrite). */
export function needsWork() {
  const out = [];
  for (const [game, g] of Object.entries(ANCIENT_PRINT)) for (const [id, e] of Object.entries(g.effects)) if (e.status !== "card") out.push({ game, id, status: e.status, text: e.text || "" });
  return out;
}
