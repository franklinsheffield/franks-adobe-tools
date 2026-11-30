// ♟ Board Room Games: a forum in the Proving Hall with one post per Board Room game (Frank 2026-11-30: "can we make these
// rooms forums with each game having its own game channel with a button link?"). Each post carries the game's art, a short
// how-to and an Enter button from the Oracle bot. A live game's button (custom_id "house:play:<id>") answers LAUNCH_ACTIVITY
// (worker/index.js); the Activity then reads the post's button to open that game (activity/worker.mjs /api/forum-game).
// A game that is not live yet shows a grey "Coming soon" button, and scripts/board-forum.js edits the post in place once
// its BOARD_GAMES status (activity/src/boardroom/room.js) turns "live". Statuses live there only; this file never sets them.
import { PLAY_ID } from "./play-posts.js";

export const FORUM_NAME = "♟-board-room-games";
export const FORUM_TOPIC = "One post per Board Room game. Open a game's post and press Enter to play it right there. Talk tactics, post your best games and ask for a rematch in its thread.";
export const TAG_LIVE = "Open now", TAG_SOON = "Coming soon";
const GOLD = 0xf2b63c, VIOLET = 0x2a1a4a;

/** The 14 games, in post order (live ones first at launch). id = BOARD_GAMES id; art = assets/board-forum/<id>.jpg. */
export const FORUM_GAMES = [
  { id: "alchemists-gambit", name: "The Alchemist's Gambit", emoji: "♟️", classic: "Chess", players: "2 players in a call, or you vs The Watcher",
    how: ["Classic is standard chess: checkmate the enemy king.", "Mystical gives each House a spellbook. Spells wake on move 6 and each casts once per game.", "Pieces are Sol (gold, moves first) and Luna (silver), with a pharaoh king and a Nefertiti queen."] },
  { id: "codexclash", name: "Codex Clash", emoji: "🗂️", classic: "Flashcards by category", players: "2 to 5 Houses, or you vs the Oracle",
    how: ["On your turn, pick a category and answer its next card. Cards get harder as a category runs down.", "Miss it and the next House can steal it.", "The House with the most correct cards in a category claims it. Claim the most categories to win.", "Study mode drills the same cards with spaced repetition."] },
  { id: "sigil-crossing", name: "Sigil Crossing", emoji: "⛀", classic: "Checkers", players: "2 players",
    how: ["Classic is standard checkers: move diagonally, jump to capture, crown at the far row.", "Three Planes stacks three 8x8 boards and lets you jump between them.", "Mystical adds a House power for each side."] },
  { id: "watchers-web", name: "The Watcher's Web", emoji: "⚫", classic: "Go", players: "2 players",
    how: ["Classic is Go on 9x9, 13x13 or 19x19: surround territory, capture stones with no liberties.", "Mystical is Cosmic Go: Stars against Black Holes, with three powers for each side."] },
  { id: "essence-wells", name: "Essence Wells", emoji: "🫧", classic: "Mancala (Kalah)", players: "2 players",
    how: ["Classic is Kalah: sow seeds round the wells and fill your store. Land in your own store for another turn.", "Mystical hides Snares under your own wells. They catch the opponent's last seed."] },
  { id: "pilgrims-road", name: "Pilgrim's Road", emoji: "🎲", classic: "Backgammon", players: "2 players",
    how: ["Classic is backgammon: race your 15 pieces home and bear them off first.", "Mystical hides five Omens on the road. Each fires for whoever lands on it, then they reset once all five have fired."] },
  { id: "nine-seals", name: "The Nine Seals", emoji: "🔯", classic: "Nine men's morris", players: "2 players",
    how: ["Classic is nine men's morris: place, then move your nine seals. Three in a line (a mill) removes an enemy seal.", "Mystical wakes five House powers on turn 6."] },
  { id: "grimoire-grid", name: "Grimoire Grid", emoji: "📖", classic: "Dots and boxes", players: "2 players",
    how: ["Classic is dots and boxes: draw a line each turn. Close a box to claim it and draw again.", "Mystical hides spell words in the boxes. Spell one with your boxes and it casts."] },
  { id: "hexcraft", name: "Hexcraft", emoji: "⬡", classic: "Hex", players: "2 players",
    how: ["Classic is Hex: link your two sides of the board with an unbroken chain. Someone always wins.", "Mystical hides a Wellspring or a Mirage under fog tiles, and each side gets one House power."] },
  { id: "five-pointed", name: "Five Pointed", emoji: "✴️", classic: "Five in a row (gomoku)", players: "2 players",
    how: ["Classic is gomoku: get five stones in a row in any direction.", "Mystical adds a Pentacle win and four star spells: Ward, Mirror, Nebula and Shooting Star."] },
  { id: "star-pilgrimage", name: "Star Pilgrimage", emoji: "✡️", classic: "Chinese checkers", players: "2 to 6 players",
    how: ["Classic is Chinese checkers: race your marbles to the opposite point of the star, hopping over others.", "Shifting Rings turns the rings each round, for any player count.", "Five-House Chaos needs one player from each House: The Watcher joins as the sixth player and wormholes open."] },
  { id: "wolf-and-coven", name: "The Wolf and the Coven", emoji: "🐺", classic: "Fox and geese", players: "2 players",
    how: ["13 witches against one wolf. The wolf captures by jumping; the Coven wins by trapping the wolf.", "The Coven can also win by closing the Circle.", "The sides are uneven, so play two games and swap."] },
  { id: "passage-of-the-dead", name: "Passage of the Dead", emoji: "𓂀", classic: "Senet", players: "2 players",
    how: ["Classic is Senet: throw the sticks and race your pieces along the passage and off the board.", "Mystical adds Anubis Judgment squares that weigh the heart: glide ahead, earn a Feather, or be dragged back."] },
  { id: "hierophants-escape", name: "The Hierophant's Escape", emoji: "🏛️", classic: "Hnefatafl", players: "2 players",
    how: ["One side guards the Hierophant and must get it to a corner. The other side must trap it.", "Pieces move like rooks and capture by surrounding.", "Mystical gives House powers to both sides."] },
];

export const forumPlayId = (id) => `${PLAY_ID}:${id}`;
/** KV key prefix: the game a member picked in the forum, kept 15 minutes for the Activity to open (activity/worker.mjs /api/board-want). */
export const BOARD_WANT = "boardwant:";
/** The #♟️-board-room Enter card (scripts/play-posts.js), where Activities can launch. */
export const BOARD_CARD = { guild: "1530029383404884069", channel: "1576822548124008529", message: "1576860339595911280" };
/** The ephemeral answer to a forum Enter button: Discord can't launch Activities in forum threads, so send the member to #board-room. */
export function boardDetour(gameId) {
  const g = FORUM_GAMES.find((x) => x.id === gameId), name = g ? `**${g.name}**` : "your game";
  return { type: 4, data: { flags: 64, allowed_mentions: { parse: [] },
    content: `♟️ Discord can't open games inside forum posts, so ${name} is waiting for you in <#${BOARD_CARD.channel}>.\n**Tap the button below, then press Enter there.** ${name} opens straight away (for the next 15 minutes).`,
    components: [{ type: 1, components: [{ type: 2, style: 5, label: "Go to the Board Room", emoji: { name: "♟️" }, url: `https://discord.com/channels/${BOARD_CARD.guild}/${BOARD_CARD.channel}/${BOARD_CARD.message}` }] }] } };
}
/** The game id a forum post's button carries (live or coming soon), or null. */
export function gameOfButton(customId) {
  const m = /^house:(?:play|soon):([a-z0-9-]+)$/.exec(String(customId || ""));
  return m ? m[1] : null;
}
/** The game id behind a forum post message (its starter message), or null. */
export const gameOfMessage = (m) => {
  for (const r of (m && m.components) || []) for (const c of r.components || []) { const g = gameOfButton(c.custom_id); if (g) return g; }
  const t = m && m.embeds && m.embeds[0] && m.embeds[0].title; // posts without a button (Frank 2026-11-30) are found by their title
  const g = t && FORUM_GAMES.find((x) => t === `${x.emoji} ${x.name}`);
  return g ? g.id : null;
};
export const GUIDE_FOOTER = "Board Room forum guide · Science is Magic";
export const isGuide = (m) => !!(m && m.embeds && m.embeds[0] && m.embeds[0].footer && m.embeds[0].footer.text === GUIDE_FOOTER);
/** The one pinned post at the top of the forum (Frank 2026-11-30: "remove the button that doesn't work, make a pinned post for all that has
 * a working link"). Discord can't launch games in forum posts, so it links to the #♟️-board-room Enter card. threads: { gameId: threadId }. */
export function guidePost(threads = {}, { hallVoice } = {}) {
  const list = FORUM_GAMES.map((g) => `${g.emoji} ${threads[g.id] ? `<#${threads[g.id]}>` : `**${g.name}**`}`).join("\n");
  const lines = [
    "Discord can't start games inside forum posts, so every Board Room game starts from one place:",
    `1. Tap **Open the Board Room** below. It takes you to the Enter card in <#${BOARD_CARD.channel}>.`,
    "2. Press **Enter** on that card.",
    "3. Pick your game, then **Classic** or **Mystical**.",
    ...(hallVoice ? ["", `Want a real opponent? Join <#${hallVoice}> and press Enter there, so everyone in the call shares the table.`] : []),
    "", "**The games** (open one to read its rules and talk tactics)", list,
    "", "The first time, Discord asks you to authorise **Science is Magic**: press Authorise. On a phone, update the Discord app if nothing opens.",
  ];
  return { name: "📌 How to play every Board Room game",
    message: { embeds: [{ title: "♟️ How to play every Board Room game", description: lines.join("\n").slice(0, 4096), color: GOLD, footer: { text: GUIDE_FOOTER } }],
      components: [{ type: 1, components: [{ type: 2, style: 5, label: "Open the Board Room", emoji: { name: "♟️" }, url: `https://discord.com/channels/${BOARD_CARD.guild}/${BOARD_CARD.channel}/${BOARD_CARD.message}` }] }],
      allowed_mentions: { parse: [] } } };
}

/** The forum post for one game: art, rules and how to start it. No button: Discord can't launch games in forum posts, the pinned guide links out. */
export function forumPost(g, live) {
  const lines = [
    `**Classic:** ${g.classic} · **Players:** ${g.players}`, "",
    "**How to play**", ...g.how.map((l) => `• ${l}`), "",
    live ? `▶️ **To play:** go to <#${BOARD_CARD.channel}>, press **Enter**, then pick **${g.name}**. The pinned 📌 post at the top of this forum has a link straight there.`
      : "🔒 **Coming soon.** This board is still being carved. Follow this post to hear when it opens.",
    "", "Every Board Room game is played as any of the five Houses. Board Room games never pay 💎 Essence.",
  ];
  const art = `${g.id}.jpg`;
  return {
    name: `${g.emoji} ${g.name}`.slice(0, 100), art,
    message: {
      embeds: [{ title: `${g.emoji} ${g.name}`, description: lines.join("\n"), color: live ? GOLD : VIOLET, image: { url: `attachment://${art}` },
        footer: { text: live ? "Open now · Science is Magic · The Board Room" : "Coming soon · Science is Magic · The Board Room" } }],
      components: [], allowed_mentions: { parse: [] },
    },
  };
}
