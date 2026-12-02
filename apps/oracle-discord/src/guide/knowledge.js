// The House guide's knowledge (/guide, Frank 2026-12-01: "a tutorial bot ... to help people play and use the game engine
// and make points ... like house based AI answering engine"). Every number here is read from the game's own source
// files, so the guide can't drift from the rules: the board games from src/board-forum.js, ranks and rewards from
// activity/src/game.js, levels from levels.js, wagers from boardroom/wagers.js, the wallet from wallet.js, the castle
// from castle.js, party games from party/hub.js. Scholar's Path numbers come from ./scholars-path.js (a copy of the
// Path bot's config, which lives outside this repo). Store prices and reading limits are checked against store.js by
// tests/guide.test.js (store.js is too heavy for the bot's Worker to import).
//
// An entry: { id, topic, title, keys (extra search words), lines (plain facts, one per line), src (where it comes from,
// Archivist Wren cites it), next (one line inviting the member to try something), related (entry ids) }.
// The House voices (./voices.js) dress these lines; they never change a fact.
import { FORUM_GAMES, BOARD_CARD } from "../board-forum.js";
import { CHOOSE_CHANNEL, GAME_CHANNELS } from "../play-posts.js";
import { RANKS } from "../../activity/src/game.js";
import { LEVELS, MAGUS_POINTS, STARTER } from "../../activity/src/levels.js";
import { WAGER } from "../../activity/src/boardroom/wagers.js";
import { PASSES } from "../../activity/src/wallet.js";
import { PLACES } from "../../activity/src/castle.js";
import { PARTY_GAMES } from "../../activity/src/party/hub.js";
import { PATH } from "./scholars-path.js";

/** Is the House gate on (activity/wrangler.toml HOUSE_GATE = "on")? Off today: every House is open to everyone. */
export const GATE_ON = false;
/** Reading limits and the day pass, as in activity/src/store.js (DAILY, DAY_PASS); tests keep them in step. */
export const READS = { Seeker: 1, Spark: 3, Flame: 5, dayPass: 40 };
/** Store price ranges by shelf, as in store.js STORE (tests keep them in step). */
export const SHELVES = [["🧥", "Robes", 80, 320], ["🎭", "Avatars", 120, 300], ["🕯️", "Candles", 50, 240], ["🔮", "Crystal balls", 80, 280], ["🧵", "Table cloths", 80, 120], ["🃏", "Card backs", 60, 160], ["🗣️", "Voices", 80, 120], ["😂", "Personalities", 100, 140], ["✨", "Vibes", 150, 150]];

const n = (x) => Number(x).toLocaleString("en-US");
const ch = (id) => `<#${id}>`;
const place = (id) => PLACES.find((p) => p.id === id);
const pass = PASSES["pixel-scape"];
const sp = PATH.points, lim = PATH.limits;

export const TOPICS = [
  { id: "start", emoji: "🚪", label: "Getting started" },
  { id: "rooms", emoji: "⛲", label: "Rooms and play" },
  { id: "games", emoji: "♟️", label: "Board games" },
  { id: "solo", emoji: "🏰", label: "House rooms" },
  { id: "points", emoji: "⭐", label: "Points and ranks" },
  { id: "wagers", emoji: "⚔️", label: "House points and wagers" },
];

const HOUSE_NOTES = {
  oracle: ["The Oracle keeps it, and it holds every reading system: tarot, I Ching, runes, astrology and more.", "Each reading earns ✦ and Essence, and fills your Codex."],
  alchemist: ["Magister Vell keeps it: chemistry and alchemy, played solo.", "Rooms include the Alchemist's Lab, Element Duel, the Flame Test Lab and the Fireworks Workshop."],
  observatory: ["Keeper Altair keeps it: the sky and star lore, played solo.", "Rooms include the Star Lore Navigator and Constellation Rummy."],
  parlour: ["Madame Rook keeps it: ghosts, séances and stage magic, played solo.", "Rooms include Séance: Guess the Ghost and the Parlour's stage tricks."],
  scriptorium: ["Archivist Wren keeps it: scripts, ciphers and old books, played solo.", "Rooms include the Rune & Glyph Decoder and the cipher desk."],
};

function base() {
  const E = [];
  const add = (e) => E.push({ related: [], keys: "", ...e });

  // ---- Getting started ----
  add({ id: "enter", topic: "start", title: "Opening the game", keys: "start begin open launch activity enter play how join chamber app phone mobile lite",
    lines: [
      `The game is a Discord Activity called the Oracle Chamber. It opens inside Discord, no download.`,
      `Press the **Enter** button pinned in any House channel or in ${ch(CHOOSE_CHANNEL)}, or type \`/play\` in a House channel.`,
      `The channel you open it from decides where you land: a House channel opens that House, ${ch(GAME_CHANNELS.board)} opens the Board Room.`,
      `On phones it runs a lighter mode with fewer effects, so it stays smooth.`,
    ], src: "the Enter cards and /play (src/play-posts.js)", next: `Press Enter in ${ch(CHOOSE_CHANNEL)} and pick your House.`, related: ["doors", "castle", "rank"] });
  add({ id: "doors", topic: "start", title: "Choosing your House (the Five Doors)", keys: "house choose pick join switch change home door five doors which house",
    lines: [
      `The first time you open the game, the Five Doors show all five Houses. Tap one to hear its host and see its best games, then confirm.`,
      `Your first pick is your home House, for good. There's no switching later: your pick order becomes your path.`,
      `More Houses open as you level up: your second House at level 2, your third at level 3, the fourth at level 5 and the last at level 6.`,
      `Two Houses make your class, three your subclass, four your Order. The last one becomes your Capstone.`,
      GATE_ON ? `Locked Houses show on the castle map with the level that opens them.` : `Right now every House is open to everyone while the castle settles in, so explore freely.`,
    ], src: "the Five Doors (activity/src/doors.js, levels.js)", next: `Visit ${ch(CHOOSE_CHANNEL)} to meet all five hosts.`, related: ["levels", "houses", "castle"] });
  add({ id: "castle", topic: "start", title: "The castle map", keys: "map castle where places travel navigate wing courtyard common grounds",
    lines: [
      `The Chamber is one castle: the Oracle's tower in the middle, a wing for each House, and the ⛲ Common Grounds courtyard.`,
      ...PLACES.map((p) => `${p.emoji} **${p.name}**: ${p.what}.`),
      `Lit places are open: tap one to travel there. Dark ones say what opens them.`,
    ], src: "the castle map (activity/src/castle.js)", next: `Open the map in the game and tap the Party Room.`, related: ["houses", "party", "board"] });
  add({ id: "houses", topic: "start", title: "The five Houses", keys: "houses oracle alchemist observatory parlour seance scriptorium hosts vell altair rook wren difference",
    lines: ["oracle", "alchemist", "observatory", "parlour", "scriptorium"].map((id) => { const p = place(id); return `${p.emoji} **${p.name}**: ${HOUSE_NOTES[id][0]}`; })
      .concat(["The House wings are solo. Playing together happens in the Common Grounds rooms."]),
    src: "the House hosts (activity/src/hosts/)", next: `Ask any House about its own wing: \`/guide house:<name>\`.`, related: ["doors", "party"] });
  for (const id of Object.keys(HOUSE_NOTES)) {
    const p = place(id);
    add({ id: "house-" + id, topic: "start", title: p.name, keys: `${id} ${p.name} wing ${id === "parlour" ? "rook stage magic" : ""}${id === "alchemist" ? "vell lab chemistry" : ""}${id === "observatory" ? "altair stars sky" : ""}${id === "scriptorium" ? "wren cipher scripts" : ""}`,
      lines: [...HOUSE_NOTES[id], `Its rooms are solo. To play its games with friends, use the Party Room.`],
      src: "the House hosts (activity/src/hosts/)", next: `Press Enter in that House's channel to walk in.`, related: ["houses", "doors"] });
  }

  // ---- Rooms and play ----
  add({ id: "board", topic: "rooms", title: "The Board Room", keys: "board room casual ilsa morrow play friend practice games list",
    lines: [
      `The Board Room is for casual play. Ilsa Morrow hosts it, the patient tutor twin.`,
      `It has ${FORUM_GAMES.length} board games: ${FORUM_GAMES.map((g) => g.name).join(", ")}.`,
      `Play a friend in a voice call, or practise alone against The Watcher. Pass-and-play works on one screen.`,
      `Open it from ${ch(BOARD_CARD.channel)}. Each game also has a post in the ♟-board-room-games forum with its rules.`,
    ], src: "the Board Room (activity/src/boardroom/room.js)", next: `Pick a game below and ask how it plays.`, related: ["forum", "mystical", "battle"] });
  add({ id: "battle", topic: "rooms", title: "The Battle Grounds", keys: "battle grounds ranked kael morrow house versus house compete competitive bets",
    lines: [
      `The Battle Grounds is the ranked room, House against House only. Kael Morrow hosts it.`,
      `It's the only place wagers happen. You stake House points, never Essence or money.`,
      `A ranked win pays ${WAGER.winPoints} House points, even with no stake.`,
      `Open it from ${ch(GAME_CHANNELS.battle)}.`,
    ], src: "the Battle Grounds (activity/src/boardroom/wagers.js)", next: `Ask about wagers before your first ranked match.`, related: ["hp", "wager", "settle"] });
  add({ id: "party", topic: "rooms", title: "The Party Room", keys: "party room together multiplayer friends group juno morrow call play with others",
    lines: [
      `The Party Room is the one place to play the Houses' games together. Juno Morrow hosts it.`,
      `Games are grouped by House: for example ${[...PARTY_GAMES.every, ...(PARTY_GAMES.alchemist || []).slice(0, 2), ...(PARTY_GAMES.observatory || []).slice(0, 1)].map((g) => `${g.emoji} ${g.name}`).join(", ")}.`,
      `Party games pay what their rooms pay. There are no wagers here.`,
      `Open it from ${ch(GAME_CHANNELS.party)}, ideally with friends in a voice call.`,
    ], src: "the Party Room (activity/src/party/hub.js)", next: `Bring a friend into a voice call and press Enter in ${ch(GAME_CHANNELS.party)}.`, related: ["board", "castle"] });
  add({ id: "mystical", topic: "rooms", title: "Classic and Mystical modes", keys: "mystical classic mode spells powers house powers spellbook difference",
    lines: [
      `Every board game has two modes. Classic is the traditional game with normal rules.`,
      `Mystical adds House powers, spells or hidden squares, different in each game.`,
      `In Mystical you play your own House's powers. Reaching Magus on the Scholar's Path (${n(MAGUS_POINTS)} points) opens all five Houses' powers.`,
    ], src: "the board game rules (src/board-forum.js, levels.js)", next: `Try a Classic game first, then switch to Mystical.`, related: ["board", "path"] });
  add({ id: "forum", topic: "rooms", title: "Playing from the games forum", keys: "forum post thread button can't launch error cannot launch activities channel",
    lines: [
      `Discord can't open games inside forum posts.`,
      `Press Enter on a game's forum post and the bot sends you to ${ch(BOARD_CARD.channel)}. Press Enter there within 15 minutes and that game opens straight away.`,
    ], src: "the games forum (src/board-forum.js)", next: `Head to ${ch(BOARD_CARD.channel)} and press Enter.`, related: ["board"] });
  add({ id: "watcher", topic: "rooms", title: "Practising against The Watcher", keys: "practice solo alone ai computer bot watcher opponent single player",
    lines: [
      `Every board game lets you practise against The Watcher, the computer opponent, or pass-and-play on one screen.`,
      `Practice games are never ranked and can't carry a wager.`,
    ], src: "the board game rooms (activity/src/boardroom/)", next: `Open ${ch(BOARD_CARD.channel)} and take on The Watcher.`, related: ["board", "wager"] });

  // ---- Board games ----
  for (const g of FORUM_GAMES) add({ id: "g-" + g.id, topic: "games", title: `${g.emoji} ${g.name}`,
    keys: `${g.name} ${g.classic} ${g.id.replace(/-/g, " ")} rules how play`,
    lines: [`It's ${g.classic} with a Science is Magic twist. Players: ${g.players}.`, ...g.how],
    src: `the ${g.name} post in ♟-board-room-games`, next: `Practise it against The Watcher in ${ch(BOARD_CARD.channel)}.`, related: ["mystical", "board", "battle"] });

  // ---- House rooms (solo games in the wings; from the Chamber README, first batch 2026-12-02) ----
  const room = (id, house, title, keys, lines, next) => add({ id: "r-" + id, topic: "solo", title, keys: keys + " room solo game play work", lines,
    src: `the ${title.replace(/^\S+\s/u, "")} room notes`, next, related: ["house-" + house, "earn", "study"] });
  room("seance", "parlour", "🕯️ Séance: Guess the Ghost", "seance séance ghost guess clues candles debunker", [
    `A ghost raps out 5 clues, each a real method, tool or fact from what it practised in life.`,
    `Say magic, science or both, then name it: type it (typos forgiven), or ask to "show me 4" choices, which costs candles.`,
    `You have 5 candles. Extra clues and wrong names snuff one out.`,
    `Levels go from kinds of practitioner, to specific techniques, to famous scientists and magicians. Level 4, Debunker, has real fake-medium cases.`,
    `There's a Daily Ghost, the same for everyone each day.`,
  ], `Visit the Séance Parlour and call up today's ghost.`);
  room("decoder", "scriptorium", "🪶 Rune & Glyph Decoder", "decoder rune runes glyph glyphs hieroglyphs ogham futhark maya script", [
    `Learn four real scripts over 19 levels: Elder Futhark runes, Ogham, Egyptian hieroglyphs and Maya numbers.`,
    `It plays as a card game: the inscription is dealt as glyph cards, and you play the right sound card from your hand onto the glowing glyph.`,
    `The Oracle teaches each new sign before you need it.`,
  ], `Open the Scriptorium and decode your first rune.`);
  room("grimoire", "alchemist", "🌿 Herbalist's Grimoire", "herbalist grimoire herb herbs plant plants poison identify", [
    `A pressed plant is laid on the table and you get 5 true clues: its looks, where it grows, folklore, history and chemistry.`,
    `Name it, say whether it's gentle, handle with care or poison, then judge one claim: science or folklore?`,
    `Typed answers score double. Each plant you name earns a grimoire page with a safety note.`,
  ], `Try the Herbalist's Grimoire and press your first page.`);
  room("calendar", "observatory", "📅 Calendar Keeper", "calendar keeper maya tzolkin egyptian celtic eclipse festival daily sky birthday", [
    `The Maya, Egyptian and Celtic calendars turn together to the same day.`,
    `Three levels of puzzles: how the cycles turn, predicting festivals, then predicting eclipses.`,
    `Daily Sky gives everyone the same three puzzles each day, with a streak bonus in Essence.`,
    `You can also see your birthday in every calendar.`,
  ], `Turn the gears in the Calendar Keeper and try today's Daily Sky.`);
  room("duel", "alchemist", "⚛️ Element Duel", "element duel periodic table compound chemistry card battle react", [
    `A card battle against the Oracle with the periodic table. Each side starts with 20 Stability and 7 element cards.`,
    `Put cards on the bench and press React: if they make a real compound, its power hits the Oracle.`,
    `Win by bringing the Oracle to 0, or by making 5 different compounds first.`,
    `Each round has a lab condition and a bonus compound. Level 1 shows hints; higher levels add more elements and compounds.`,
  ], `Challenge the Oracle to an Element Duel in the Alchemist's House.`);
  room("stars", "observatory", "🔭 Star Lore Navigator", "star lore navigator constellation constellations find draw sky", [
    `The Oracle names a constellation. Turn the sky with the little globe in the corner, find it, then draw its stick figure star to star.`,
    `Beat the countdown and you're told one of its fables.`,
  ], `Find your first constellation in the Observatory.`);
  room("rummy", "observatory", "🃏 Constellation Rummy", "constellation rummy cards stars", [
    `Rummy against the Oracle with 48 real stars, 4 from each of 12 constellations.`,
    `Draw, lay down sets of 3 or 4 stars from one constellation, then discard. Empty your hand to go out.`,
    `Brighter stars score more. You can also play it together in the Party Room.`,
  ], `Deal a hand of Constellation Rummy.`);
  room("timeline", "scriptorium", "⏳ History of Magic", "history of magic timeline events dates chronicle", [
    `Real, datable events from magic, stage conjuring, science and skepticism are dealt one at a time.`,
    `Tap the gap on the timeline where each one belongs. Each wrong place empties one of your 3 hourglasses.`,
    `There's a Daily Chronicle, themed decks, and bonus Essence for guessing the exact year.`,
  ], `Play today's Daily Chronicle.`);
  room("alchemy", "alchemist", "⚗️ Alchemist's Lab", "alchemist's lab alchemy symbols recipes furnace experiments", [
    `Mix real historical alchemy and learn the chemistry behind it, over 31 works in three levels.`,
    `Level 1 reads the classic symbols, level 2 follows real recipes at the furnace, level 3 repeats the experiments that made chemistry.`,
  ], `Light the furnace in the Alchemist's Lab.`);
  room("comet", "observatory", "☄️ Comet Hunter", "comet hunter blink plates messier", [
    `Two plates of the same sky blink: spot what moved.`,
    `Then tell comets from Messier objects, and predict when real comets return.`,
    `There's a Daily Blink for everyone.`,
  ], `Blink the plates in Comet Hunter.`);
  room("eclipse", "observatory", "🌒 Eclipse Chaser", "eclipse chaser solar lunar saros", [
    `Line up the Sun, Earth and Moon to say which eclipse happens, if any.`,
    `Later levels use real Full and New Moons and real eclipse cycles.`,
  ], `Chase an eclipse in the Observatory.`);
  room("navigator", "observatory", "🧭 Celestial Navigator", "celestial navigator sextant voyage latitude longitude", [
    `Sail one of 5 real voyages, one sight a day, with a sextant.`,
    `Level 1 finds latitude from Polaris, level 2 from the noon Sun, level 3 finds longitude with the chronometer.`,
  ], `Set sail with the Celestial Navigator.`);
  add({ id: "study", topic: "solo", title: "📖 Study guides", keys: "study learn guide guides practice before playing hall",
    lines: [`The game's main menu has a Study row: one 📖 button for each game with study materials.`, `Read the guide, then press Play to try it.`],
    src: "the Study hall", next: `Open Study before a new room.`, related: ["earn"] });

  // ---- Points and ranks ----
  add({ id: "overview", topic: "points", title: "The four kinds of points", keys: "points currencies kinds difference which points earn make overview explain",
    lines: [
      `✦ **Star (✦)**: experience from playing. It sets your game rank and your level.`,
      `💎 **Essence**: the one wallet for the whole server. Spend it in the store and on passes.`,
      `📜 **Scholar's Path points**: earned in the Discord channels (intros, reviews, replies). They set your Path rank and pay into your Essence.`,
      `⚔️ **House points**: earned only by ranked wins in the Battle Grounds. Used for wagers, never bought or swapped.`,
    ], src: "the wallet and ranks (activity/src/wallet.js, game.js)", next: `Ask about any one of them for the details.`, related: ["rank", "essence", "path", "hp"] });
  add({ id: "rank", topic: "points", title: "Game ranks (✦)", keys: "rank ranks star xp experience seeker spark flame oracle-touched rank up level up",
    lines: [
      `Your game rank comes from your total ✦: ${RANKS.map((r) => `${r.name} ${n(r.at)}`).join(", ")}.`,
      `A rank-up pays a 25 Essence bonus.`,
      `Higher ranks get more readings a day: Seeker ${READS.Seeker}, Spark ${READS.Spark}, Flame ${READS.Flame}, Star and up unlimited.`,
      `These are game ranks. Scholar's Path ranks (Neophyte to Magus) are separate.`,
    ], src: "the ranks (activity/src/game.js RANKS)", next: `Do a reading with the Oracle today to start earning ✦.`, related: ["earn", "levels", "path"] });
  add({ id: "earn", topic: "points", title: "Earning ✦ and Essence in the game", keys: "earn get make more xp essence fast quickly reading streak daily codex",
    lines: [
      `A reading earns 10 ✦. Your first reading with a new system adds 15, each new Codex entry adds 5, and your first reading of the day adds 10 and a moon token.`,
      `Come back each day to build a streak.`,
      `Readings, wins and new best scores in the House rooms pay Essence equal to the ✦ they earn. A loss still pays a little ✦.`,
    ], src: "the reward rules (activity/src/game.js record)", next: `Try a system you haven't used yet: the first reading pays the most.`, related: ["rank", "essence", "streak"] });
  add({ id: "streak", topic: "points", title: "Streaks and unlocks", keys: "streak daily login every day unlock table cloth crystal ball free items",
    lines: [
      `Read on back-to-back days to grow your streak. Missing a day starts it again at 1.`,
      `Some looks unlock for free by playing: a 7-day streak gives the Gold leaf table cloth, trying 3 systems gives the Star chart cloth, and reading with all 11 systems gives Obsidian.`,
    ], src: "the unlocks (activity/src/store.js UNLOCKS)", next: `Read once today to keep your streak alive.`, related: ["earn", "store"] });
  add({ id: "levels", topic: "points", title: "Levels and opening Houses", keys: "level levels levelling level up xp house unlock open next house class subclass order capstone groundsworn",
    lines: [
      `Your level also comes from total ✦: ${LEVELS.map((l) => `${l.n} ${l.name} (${n(l.at)})`).join(", ")}.`,
      `Level 1 gives your home House, 2 your second, 3 your third. Level 4 opens the Common Grounds, 5 your fourth House and 6 your fifth with the Path Rite.`,
      `Levels 7 to 10 are trust roles.`,
      GATE_ON ? `Locked Houses say on the castle map how much ✦ you still need.` : `Right now every House is open to everyone, so you can explore them all before the gate turns on.`,
    ], src: "the level ladder (activity/src/levels.js)", next: `Check your level on the castle map in the game.`, related: ["doors", "rank"] });
  add({ id: "essence", topic: "points", title: "Essence, the one wallet", keys: "essence wallet money currency coins spend balance gems 💎 starter",
    lines: [
      `💎 Essence is the one wallet for the whole server: game rewards and Scholar's Path points both land in it.`,
      `Founding members got a starter pack of ${STARTER.essence} Essence for each House they opened.`,
      `Your Scholar's Path points pay in one for one, on top of what you earn in the game.`,
      `Spend it in the store, on an extra reading (${READS.dayPass} Essence) or on the ${pass.name} pass (${pass.cost}).`,
      `Essence can't be bought with money and can't be wagered.`,
    ], src: "the wallet (activity/src/wallet.js)", next: `Open the store in the game and try something on.`, related: ["store", "pixel", "path"] });
  add({ id: "store", topic: "points", title: "The store", keys: "store shop buy robe avatar outfit cosmetics price cost try on items",
    lines: [
      `The store sells looks for your Oracle and table, priced in Essence:`,
      ...SHELVES.map(([e, name, lo, hi]) => `${e} ${name}: ${lo === hi ? n(lo) : `${n(lo)} to ${n(hi)}`}`),
      `Try anything on for free before you buy. A few starters are free.`,
    ], src: "the store (activity/src/store.js)", next: `Try on a robe before you spend a single drop.`, related: ["essence", "streak"] });
  add({ id: "pixel", topic: "points", title: `The ${pass.name} pass`, keys: "pixel scape pass role access buy 30 days",
    lines: [
      `The ${pass.name} pass costs ${pass.cost} Essence and gives the Pixel Scape role for ${pass.days} days.`,
      `Buying again before it ends adds another ${pass.days} days.`,
    ], src: "the passes (activity/src/wallet.js PASSES)", next: `Check your Essence in the game's wallet.`, related: ["essence"] });
  add({ id: "path", topic: "points", title: "The Scholar's Path (Discord points)", keys: "scholar's path scholars path discord points chat intro review reply kudos brain library neophyte acolyte adept magus presentation",
    lines: [
      `The Scholar's Path counts what you do in the Discord channels:`,
      `📜 Intro post ${sp.intro} (at least ${lim.intro_min_words} words), library review ${sp.library_review} (${lim.review_min_words}+ words), finished read ${sp.finished_read}, new source ${sp.add_source}.`,
      `💬 Lab thread ${sp.lab_thread} (up to ${lim.lab_thread_per_day} a day), reply ${sp.reply} (${lim.reply_min_words}+ words, up to ${lim.reply_per_day} a day).`,
      `🎤 Event ${sp.event}, presentation ${sp.presentation}, a ${PATH.kudosEmoji} kudos reaction from a member ${sp.kudos}, and a ${lim.streak_weeks}-week streak ${sp.streak}.`,
      `Ranks: ${PATH.tiers.map((t) => `${t.name} ${n(t.points)}${t.presentations ? ` + ${t.presentations} presentations` : ""}`).join(", ")}.`,
      `The bot counts ${PATH.scan}, so points land that night.`,
    ], src: `the Scholar's Path rules (Path bot config, ${PATH.snapshot})`, next: `Post your intro to earn your first ${sp.intro} points.`, related: ["essence", "mystical", "overview"] });

  // ---- House points and wagers ----
  add({ id: "hp", topic: "wagers", title: "House points", keys: "house points hp earn ranked win what are",
    lines: [
      `House points are earned only: a ranked win in the Battle Grounds pays ${WAGER.winPoints}, and a won wager pays your opponent's stake.`,
      `They can never be bought, and never turn into Essence or anything else. They have no cash value.`,
    ], src: "the House points rules (activity/src/boardroom/wagers.js)", next: `Win a ranked match in ${ch(GAME_CHANNELS.battle)} to earn your first ${WAGER.winPoints}.`, related: ["wager", "battle"] });
  add({ id: "wager", topic: "wagers", title: "Wager rules", keys: "wager bet betting stake gamble limits caps how much max maximum",
    lines: [
      `Wagers happen only in the Battle Grounds, House against House, and only with House points.`,
      `Stakes come in ${WAGER.tiers.join(", ")}. ✦ Seekers can stake ${WAGER.seekerMax} at most.`,
      `A stake can be at most ${Math.round(WAGER.maxShare * 100)}% of the House points you've earned.`,
      `You can stake ${WAGER.dailyMax} a day in total, and play ${WAGER.samePairDaily} staked games a day against the same opponent.`,
      `No stakes against The Watcher or in pass-and-play. A stake of 0 is a ranked game with no wager.`,
    ], src: "the wager rules (activity/src/boardroom/wagers.js WAGER)", next: `Start with a ${WAGER.tiers[0]}-point stake while you learn.`, related: ["settle", "hp"] });
  add({ id: "settle", topic: "wagers", title: "How wagers settle", keys: "settle payout win won lose lost draw dispute void refund stake back unfinished left both claim say report happen",
    lines: [
      `Both players report the result. A win and a loss: the winner gets their stake back plus the loser's stake and ${WAGER.winPoints} House points.`,
      `A draw returns both stakes.`,
      `Unequal stakes, or two players from the same House: both stakes come back and no points move.`,
      `If both claim the win (or the loss), the stakes come back and staff take a look.`,
      `A game left unfinished returns its stake after 24 hours.`,
    ], src: "the settling rules (activity/src/boardroom/wagers.js)", next: `Finish every ranked game so the books settle cleanly.`, related: ["wager", "hp"] });
  return E;
}

export const ENTRIES = base();
export const entryById = (id) => ENTRIES.find((e) => e.id === id) || null;
export const topicById = (id) => TOPICS.find((t) => t.id === id) || null;
export const entriesIn = (topic) => ENTRIES.filter((e) => e.topic === topic);
