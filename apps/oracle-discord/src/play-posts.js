// One-tap entry to the Houses (Frank 2026-11-28 03:10Z: "make it very easy"). Each House's game channel and
// #🚪-choose-your-house get one pinned card with a big button; the button (custom_id PLAY_ID) answers with
// LAUNCH_ACTIVITY, so the Activity opens in that channel and hostFor() picks its House. Built by
// scripts/play-posts.js; the worker answers the button (worker/index.js).
export const PLAY_ID = "house:play";
export const CHOOSE_CHANNEL = "1576066769657798767"; // #🚪-choose-your-house
const WHAT = {
  oracle: "readings, card games and the history of real magic",
  alchemist: "flame tests, minerals and real chemistry",
  observatory: "comets, eclipses, constellations and the real sky tonight",
  parlour: "case files, stage tricks and how the mediums did it",
  scriptorium: "codes, ciphers, forgeries and the Bombe",
};
const low = (s) => s.replace(/^The /, "the "); // mid-sentence: "keeps the Observatory"
const hex = (c) => parseInt(String(c).replace("#", ""), 16);
const button = (label, emoji, style = 1) => ({ type: 1, components: [{ type: 2, style, custom_id: PLAY_ID, label, emoji: { name: emoji } }] });

/** The pinned card for one House's game channel. h: a host pack ({ id, name, house, emoji, accent }). */
export function housePost(h) {
  const desc = [
    `${h.name} keeps ${low(h.house)}: ${WHAT[h.id]}.`,
    "",
    "**Press the button below** and the game opens right here, on a computer or a phone.",
    "• No House yet? You meet the Five Doors first and pick your home.",
    "• Not your House yet? Come in anyway: you can look round and try a taster game.",
    "",
    "You can also type `/play` in this channel.",
  ].join("\n");
  return { embeds: [{ title: `${h.emoji} ${h.house}`, description: desc, color: hex(h.accent) }],
    components: [button(`Enter ${low(h.house)}`, h.emoji)], allowed_mentions: { parse: [] } };
}

/** The Threshold card in #🚪-choose-your-house: the Five Doors, and how to get in on each device. */
export function doorsPost(houses) {
  const list = houses.map((h) => `${h.emoji} **${h.house}** with ${low(h.name)}`).join("\n");
  const desc = [
    "Five Houses, and every one of them is a game.",
    "",
    list,
    "",
    "**Press 🚪 Knock below.** The Five Doors open: tap a door to meet its host, then pick the House that calls you. It becomes your home for good, and the others open as you level up.",
    "",
    "**On a computer:** press the button. The first time, Discord asks you to authorise **Science is Magic**: press Authorise and you're in.",
    "**On a phone:** the same button works. If nothing opens, update the Discord app, then try again.",
    "",
    "**After you pick:** your House's channel has its own **Enter** button pinned at the top, and `/play` works in any House channel.",
  ].join("\n");
  return { embeds: [{ title: "🚪 The Five Doors", description: desc, color: hex("#D9B35B") }],
    components: [button("Knock on the Five Doors", "🚪", 3)], allowed_mentions: { parse: [] } };
}

// The game channels in Common Grounds (Frank 2026-11-30: "the new game centers need button entry points and pinned messages"). Same button:
// launched from these channels the Activity opens straight into the Board Room (activity/src/boardroom/room.js hallOf).
export const GAME_CHANNELS = { board: "1576822548124008529", battle: "1576822556982509608", voice: "1576822565727375362", party: "1577318705828855991" };
const GOLD = "#F2B63C", MAGENTA = "#FF3DB8", CYAN = "#22E5FF"; // brand bible: Honey Gold, Halo Magenta, Neon Cyan
const HOW = [
  "**On a computer:** press the button. The first time, Discord asks you to authorise **Science is Magic**: press Authorise.",
  "**On a phone:** the same button works. If nothing opens, update the Discord app and try again.",
  "You can also type `/play` in this channel.",
];
/** The Enter card for the Board Room and Battle Grounds channels: kind "board" | "battle" | "voice", games: the live Board Room games. */
export function hallPost(kind, games) {
  const live = games.map((g) => `${g.emoji} **${g.name}**: ${g.blurb}`).join("\n");
  const C = {
    board: { title: "♟️ The Board Room: how to play", color: GOLD, label: "Enter the Board Room", emoji: "♟️", lines: [
      "**Press the button below** and the Board Room opens right here.",
      "",
      "**Open now**", live, "",
      "**How a game works**",
      "1. Pick a game, then **Classic** (standard rules) or **Mystical** (house spells, once per game each).",
      "2. Play **The Watcher** (our computer opponent), pass-and-play on one screen, or study the cards.",
      `3. Want a real opponent? Join <#${GAME_CHANNELS.voice}> and start the game there, so everyone in the call shares the table.`,
      "",
      "You play your own House at any rank. At ✦ **Star** (500 ✦) all five Houses unlock. Board Room games pay ✦, never 💎 Essence.",
      "🕹️ **The Arcade** opens later, in the same Activity.",
      "", ...HOW] },
    battle: { title: "⚔️ The Battle Grounds: how to fight", color: MAGENTA, label: "Enter the Battle Grounds", emoji: "⚔️", lines: [
      "**Press the button below** to open the Board Room and set up a House match.",
      "",
      "1. **Challenge:** post your House, the game, Classic or Mystical, and a time. Anyone from that House can accept.",
      `2. **Meet:** both players join <#${GAME_CHANNELS.voice}> (or any call) and press Enter there, so you share one table.`,
      "3. **Play:** only online games between two different Houses count. Games against The Watcher and pass-and-play don't.",
      "4. **Report:** post the result here with a screenshot. Wins go to your House's standing.",
      "",
      "**Open now**", live, "",
      "⚖️ Throwing games or farming wins disqualifies you. Staff review flagged matches.",
      "", ...HOW] },
    party: { title: "🎭 The Party Room: play together", color: MAGENTA, label: "Enter the Party Room", emoji: "🎭", lines: [
      "**Press the button below** and Juno Morrow opens the Party Room: the one place to play the Houses' games **together**.",
      "",
      "1. Join a voice call with friends (or <#" + GAME_CHANNELS.voice + ">), then press **Enter** there so everyone shares the table.",
      "2. Pick a table: séances, cipher duels, star rummy, lab races and more, grouped by House.",
      "3. You can sit at the tables of the Houses your picks have opened. Each new House pick opens more.",
      "",
      "Inside each House's own channel the games are solo. Party games pay what their rooms pay. No wagers here: House stakes live only in <#" + GAME_CHANNELS.battle + ">.",
      "", ...HOW] },
    voice: { title: "🎲 Game Night: play together", color: CYAN, label: "Start a game in this call", emoji: "🎲", lines: [
      "Press the button while you're in this voice room and the Board Room opens **inside the call**. Everyone here can join the same table.",
      "",
      "**Open now**", live, "",
      `House against House? Post the result in <#${GAME_CHANNELS.battle}>.`,
      "", ...HOW.slice(0, 2)] },
  }[kind];
  return { embeds: [{ title: C.title, description: C.lines.join("\n"), color: hex(C.color) }],
    components: [button(C.label, C.emoji, kind === "battle" ? 4 : 1)], allowed_mentions: { parse: [] } };
}

/** Every card to post: [{ channelId, label, body }]. Game channels come from the host packs; games = live Board Room games. */
export function playPosts(houses, games = []) {
  return [{ channelId: CHOOSE_CHANNEL, label: "#🚪-choose-your-house", body: doorsPost(houses) },
    ...houses.map((h) => ({ channelId: h.channelIds[0], label: `${h.house} game channel`, body: housePost(h) })),
    ...Object.entries(GAME_CHANNELS).map(([k, id]) => ({ channelId: id, label: `Common Grounds ${k}`, body: hallPost(k, games) }))];
}
/** Is this message one of our play cards? (so re-runs edit it instead of posting a second one) */
export const isPlayCard = (m, ids) => m.author && [].concat(ids).filter(Boolean).includes(m.webhook_id || m.author.id) &&
  (m.components || []).some((r) => (r.components || []).some((c) => c.custom_id === PLAY_ID));
