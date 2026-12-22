// The games as the live posts name them. DAILIES: every room with a shared daily (activity/src/daily.js postDaily).
export const DAILIES = {
  alchemy: ["⚗️", "Alchemist's Lab", "alchemist"], bench: ["🧪", "Discovery Bench", "alchemist"], blackchamber: ["🗝️", "Black Chamber", "scriptorium"],
  bombe: ["🎛️", "Bombe Room", "scriptorium"], bookings: ["🎟️", "Bookings", "parlour"], casefiles: ["🗂️", "Case Files", "parlour"],
  cipherdesk: ["🔐", "Cipher Desk", "scriptorium"], commissions: ["📜", "Commissions", "alchemist"], darkseance: ["🕯️", "The Dark Séance", "parlour"],
  duel: ["⚛️", "Element Duel", "oracle"], fate: ["🎪", "Decks of Fate", "oracle"], fireworks: ["🎆", "Fireworks Workshop", "alchemist"],
  flametest: ["🔥", "Flame Test Lab", "alchemist"], forgery: ["🖋️", "Forgery Desk", "scriptorium"], illuminator: ["🎨", "Illuminator", "scriptorium"],
  inscriptions: ["🪨", "Inscription Tray", "scriptorium"], leadgold: ["🥇", "Lead into Gold", "alchemist"], mentalist: ["🧠", "The Mentalist", "parlour"],
  minerals: ["💎", "Mineral Cabinet", "alchemist"], phantasmagoria: ["👻", "Phantasmagoria", "parlour"], rummy: ["🌌", "Constellation Rummy", "oracle"],
  seance: ["🔔", "Séance: Guess the Ghost", "oracle"], stars: ["✨", "Star Lore Navigator", "observatory"], timeline: ["⏳", "History of Magic", "oracle"],
  workshop: ["🎩", "The Workshop", "parlour"], calendar: ["🗓️", "Calendar Keeper", "observatory"], grimoire: ["🌿", "Herbalist's Grimoire", "oracle"],
  memory: ["📖", "Grimoire Memory", "oracle"], decoder: ["🔣", "Rune & Glyph Decoder", "oracle"],
};
export const dailyName = (id) => (DAILIES[id] ? `${DAILIES[id][0]} ${DAILIES[id][1]}` : null);

/** Shared tables: [emoji, name, people needed before the "needs players" post clears]. */
export const TABLES = {
  alchemy: ["⚗️", "Alchemist's Lab", 2], blackchamber: ["🗝️", "Black Chamber", 2], darkseance: ["🕯️", "The Dark Séance", 2], duel: ["⚛️", "Element Duel", 2],
  fate: ["🎪", "Decks of Fate", 2], fireworks: ["🎆", "Fireworks Workshop", 2], flameshow: ["🔥", "Flame Show", 2], flametest: ["🔥", "Flame Test Lab", 2],
  impostor: ["🎭", "Impostor", 3], inscriptions: ["🪨", "Inscription Tray", 2], leadgold: ["🥇", "Lead into Gold", 2], memory: ["📖", "Grimoire Memory", 2],
  mentalist: ["🧠", "The Mentalist", 2], phantasmagoria: ["👻", "Phantasmagoria", 2], possession: ["👁️", "Possession", 3], rummy: ["🌌", "Constellation Rummy", 2],
  seance: ["🔔", "Séance: Guess the Ghost", 2], splitkey: ["🔐", "Split Key", 2], codexclash: ["🗂️", "Codex Clash", 2],
  "alchemists-gambit": ["♟️", "The Alchemist's Gambit", 2], "five-pointed": ["✴️", "Five Pointed", 2], "essence-wells": ["🫧", "Essence Wells", 2],
  hexcraft: ["⬢", "Hexcraft", 2], "grimoire-grid": ["🔠", "Grimoire Grid", 2], "sigil-crossing": ["⛀", "Sigil Crossing", 2], "watchers-web": ["⚫", "The Watcher's Web", 2],
  "pilgrims-road": ["🎲", "Pilgrim's Road", 2], "nine-seals": ["🔯", "The Nine Seals", 2], "star-pilgrimage": ["✡️", "Star Pilgrimage", 2],
  "wolf-and-coven": ["🐺", "The Wolf and the Coven", 2], "passage-of-the-dead": ["☥", "Passage of the Dead", 2], "hierophants-escape": ["🏛️", "The Hierophant's Escape", 2],
};
/** Two-seat games the table server referees (activity/referee.mjs), so they can also be played by post. */
export const POST_GAMES = { "essence-wells": "essencewells", hexcraft: "hexcraft", "grimoire-grid": "grimoiregrid", "pilgrims-road": "pilgrimsroad", "passage-of-the-dead": "passageofthedead" };
/** Party games offered on the game night ballot. */
export const NIGHT_GAMES = [["🎭", "Impostor"], ["👁️", "Possession"], ["🌌", "Constellation Rummy"], ["🗂️", "Codex Clash"], ["✡️", "Star Pilgrimage"]];
