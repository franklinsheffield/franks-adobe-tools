// The Board Room and Battle Grounds hosts: the Morrow Twins (Frank 2026-11-30, option A of the host pitch). They are not Houses: they
// host the two game rooms of Common Grounds and show ONLY the multiplayer board games there (Frank: "in these rooms,
// all you can access are the multiplayer games"). No readings, store, relics or House extras.
//   Ilsa Morrow   #♟️-board-room (and the 🎲 Game Night voice room): casual play. The patient tutor twin: rules, practice
//                 against The Watcher, tips. Indigo + Neon Cyan.
//   Kael Morrow   #⚔️-battle-grounds: the ranked room, House against House only, where House wagers are handled
//                 (earned House points only, never bought or converted to Essence). The
//                 neutral arbiter twin: calls matches, holds the stakes, never teaches, never takes a side. Crimson + Halo Magenta.
// Both wear the same Honey Gold trim and an octagonal Morrow seal on the hood, mirrored: ♟ for Ilsa, ⚔ for Kael.
// Brand: brand/brand-bible.md (Night Arcade). Rank names (Seeker…Oracle-touched, Neophyte…Magus) are never reused here.
import { ARCADE_GAMES } from "../arcade/room.js";
const ARCADE_ROOM_IDS = ["arcade", ...ARCADE_GAMES.map((g) => g.id)];
import { turntableSvg } from "../player.js";
import { BOARD_GAMES } from "../boardroom/room.js";
import { PARTY_ROOMS } from "../party/hub.js";

const NS = "http://www.w3.org/2000/svg";
const GOLD = "#F2B63C";
/** The five House colours, for Kael's pennants (each House pack's accent). */
const HOUSE_COLOURS = ["#FF4FB3", "#E89A55", "#8FB8FF", "#C3A6FF", "#E8483B"];

/** The octagonal Morrow seal: the same frame for both twins, a different mark inside. */
export function hallSeal(mark, field, ring = GOLD) {
  const pts = Array.from({ length: 8 }, (_, i) => { const a = (Math.PI / 8) + i * (Math.PI / 4); return `${(Math.cos(a) * 14).toFixed(2)},${(Math.sin(a) * 14).toFixed(2)}`; }).join(" ");
  return `<polygon points="${pts}" fill="${field}" stroke="${ring}" stroke-width="2"/><polygon points="${pts}" transform="scale(.78)" fill="none" stroke="${ring}" stroke-width=".8" opacity=".7"/>${mark}`;
}
const PAWN = `<g fill="${GOLD}"><circle cx="0" cy="-5" r="3"/><path d="M-2.6 -2.4h5.2l1.6 6.6h-8.4z"/><rect x="-5.4" y="4" width="10.8" height="2.6" rx="1"/></g>`;
const SWORDS = `<g stroke="${GOLD}" stroke-width="1.8" stroke-linecap="round"><path d="M-6 6L6 -6M6 6L-6 -6"/></g><g stroke="${GOLD}" stroke-width="1.2"><path d="M-7 2l3 3M7 2l-3 3"/></g>`;

/** A small board on a stand where the crystal ball was (Ilsa's pocket board). */
const pocketBoard = () => `<g class="hl-board" transform="translate(200 330)"><path d="M-30 30h60l6 12h-72z" fill="${GOLD}" opacity=".85"/>
  <g transform="skewX(-12)"><rect x="-30" y="-12" width="64" height="40" rx="3" fill="#120c2a" stroke="${GOLD}" stroke-width="2"/>
  ${Array.from({ length: 20 }, (_, i) => { const r = Math.floor(i / 5), c = i % 5; return (r + c) % 2 ? "" : `<rect x="${-28 + c * 12}" y="${-10 + r * 9}" width="12" height="9" fill="#22E5FF" opacity=".55"/>`; }).join("")}</g>
  <g class="hl-piece"><circle cx="8" cy="-20" r="4" fill="#F4F1FF"/><path d="M4 -17h8l2 8h-12z" fill="#F4F1FF"/></g></g>`;
/** A gold balance where the crystal ball was (Kael weighs every result evenly). */
const balance = () => `<g class="kl-scale" transform="translate(200 318)"><path d="M0 -26V40M-18 44h36" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>
  <g class="kl-beam"><path d="M-40 -22H40" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>
  <path d="M-40 -22l-10 24h20zM40 -22l-10 24h20z" fill="none" stroke="${GOLD}" stroke-width="1.2"/><path d="M-52 2q12 8 24 0zM28 2q12 8 24 0z" fill="${GOLD}"/></g>
  <circle cy="-28" r="4" fill="#FF3DB8"/></g>`;
/** Kael's staff of five House pennants, planted at his right. */
const pennantStaff = () => `<g class="kl-staff"><path d="M334 54V392" stroke="${GOLD}" stroke-width="4" stroke-linecap="round"/><circle cx="334" cy="50" r="6" fill="${GOLD}"/>
  ${HOUSE_COLOURS.map((c, i) => `<path class="kl-pen" style="--d:${i * 0.3}s" d="M336 ${66 + i * 22}l${30 - i * 2} 7l-${30 - i * 2} 7z" fill="${c}" stroke="#0E0B1A" stroke-width=".8"/>`).join("")}</g>`;

/** Dress the shared figure as one of the twins. */
function twinPaint(T) {
  return function paint(svg, prog, id = "t") {
    if (!svg) return;
    const stops = (gid, cols) => svg.querySelectorAll(`#${id}-${gid} stop`).forEach((s, i) => cols[i] && s.setAttribute("stop-color", cols[i]));
    stops("face", ["#FFE7A0", "#E9B947", "#8C5E17"]); stops("hood", T.hood); stops("iris", T.iris); // the twins keep the old gold face (the Oracle's is amethyst now)
    svg.querySelectorAll('.o-body [stroke="#E2B04A"], .o-sleeves').forEach((e) => { if (!e.closest(".o-hands")) e.setAttribute("stroke", GOLD); });
    const body = svg.querySelector(".o-body"), eye = svg.querySelector(".o-eye"); if (!body || !eye) return;
    svg.querySelector(".h-twin")?.remove();
    const g = document.createElementNS(NS, "g"); g.setAttribute("class", "h-twin h-" + T.key);
    g.innerHTML = `<g transform="translate(200 94)">${hallSeal(T.mark, T.field)}</g>${T.extra()}`;
    eye.after(g);
    const ball = svg.querySelector(".o-ball"); if (ball) { ball.querySelector(".h-prop")?.remove(); ball.insertAdjacentHTML("beforeend", `<g class="h-prop">${T.prop()}</g>`); }
  };
}
// Ilsa: silver half-moon spectacles over the eye and a cyan sash. Kael: a gold gorget under the face and the pennant staff.
const ilsaExtra = () => `<path d="M162 156 Q200 196 238 156 Z" fill="#22E5FF" opacity=".12" stroke="#D9DEEA" stroke-width="3" stroke-linejoin="round"/>
  <path d="M162 156 L132 146 M238 156 L268 146" stroke="#D9DEEA" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M126 262 C170 292 230 292 274 262" fill="none" stroke="#22E5FF" stroke-width="4" opacity=".8"/>`;
const kaelExtra = () => `<path d="M128 244 C160 280 240 280 272 244 L268 258 C236 296 164 296 132 258 Z" fill="${GOLD}" stroke="#7a4f12" stroke-width="1.4"/>
  <circle cx="200" cy="281" r="6" fill="#FF3DB8" stroke="#7a4f12"/>${pennantStaff()}`;

// Juno Morrow (Frank 2026-12-01): the twins' cousin, emcee of the 🎭 Party Room. A Halo Magenta sash, a gold domino
// mask over the eye, and a top hat with a lit candle in its band where the crystal ball was. Halo Magenta + Honey Gold.
const MASK = `<g fill="${GOLD}"><path d="M-9 -3q4 -4 9 0q5 -4 9 0q-1 6 -5 6q-3 0 -4 -3q-1 3 -4 3q-4 0 -5 -6z"/></g><circle cx="-4.5" cy="0" r="1.4" fill="#5a1446"/><circle cx="4.5" cy="0" r="1.4" fill="#5a1446"/>`;
const junoExtra = () => `<path d="M126 262 C170 292 230 292 274 262" fill="none" stroke="#FF3DB8" stroke-width="5" opacity=".85"/>
  <path d="M140 270 l8 10 l8 -10 M244 270 l8 10 l8 -10" fill="none" stroke="${GOLD}" stroke-width="2" stroke-linecap="round"/>`;
/** A top hat on a stand where the crystal ball was, with a candle burning in its band. */
const candleHat = () => `<g class="jn-hat" transform="translate(200 322)"><path d="M-34 26h68" stroke="${GOLD}" stroke-width="4" stroke-linecap="round"/>
  <path d="M-22 24V-16h44V24z" fill="#1a0820" stroke="${GOLD}" stroke-width="2"/><path d="M-22 10h44" stroke="#FF3DB8" stroke-width="5"/>
  <rect x="10" y="-30" width="6" height="16" rx="1.5" fill="#F4F1FF"/><path class="jn-flame" d="M13 -40q5 6 0 10q-5 -4 0 -10z" fill="${GOLD}"/></g>`;

export const HALL_CSS = `
body[data-house="board"] .speaker{color:#22E5FF;letter-spacing:.08em}body[data-house="party"] .speaker{color:#FF3DB8;letter-spacing:.08em}body[data-house="party"] .gate-title{color:#F2B63C}
body[data-house="party"] #store-btn,body[data-house="party"] #grimoire-btn{display:none}body[data-house="party"] .o-ball>:not(.h-prop):not(defs){display:none}
.jn-flame{animation:jn-flick 1.6s ease-in-out infinite;transform-origin:13px -30px;transform-box:view-box}@keyframes jn-flick{0%,100%{transform:scale(1)}50%{transform:scale(1.15,.9)}}body[data-house="battle"] .speaker{color:#FF3DB8;letter-spacing:.08em}
body[data-house="board"] .gate-title{color:#22E5FF}body[data-house="battle"] .gate-title{color:#FF3DB8}
body[data-house="board"] #store-btn,body[data-house="battle"] #store-btn,body[data-house="board"] #grimoire-btn,body[data-house="battle"] #grimoire-btn{display:none}
body[data-house="board"] .o-ball>:not(.h-prop):not(defs),body[data-house="battle"] .o-ball>:not(.h-prop):not(defs){display:none}
.kl-pen{animation:kl-wave 3.2s ease-in-out infinite;animation-delay:var(--d);transform-origin:336px center;transform-box:view-box}@keyframes kl-wave{0%,100%{transform:skewY(0)}50%{transform:skewY(4deg)}}
.kl-beam{animation:kl-weigh 6s ease-in-out infinite;transform-origin:0 -22px}@keyframes kl-weigh{0%,100%{transform:rotate(0)}30%{transform:rotate(3deg)}70%{transform:rotate(-3deg)}}
.hl-piece{animation:hl-hop 4s ease-in-out infinite}@keyframes hl-hop{0%,80%,100%{transform:translate(0,0)}88%{transform:translate(-12px,-6px)}94%{transform:translate(-12px,0)}}
@media (prefers-reduced-motion: reduce){.kl-pen,.kl-beam,.hl-piece,.jn-flame{animation:none}}`;

/** Every board game room, and the hub itself. */
const ROOMS = [...BOARD_GAMES.map((g) => g.room).filter(Boolean), "boardroom", ...ARCADE_ROOM_IDS]; // the Arcade is next door to the Board Room
/** Ilsa's tips for each game (casual, teaching), and Kael's call for each (ranked, neutral). Real rules and real history only. */
const ILSA_TIPS = {
  codexclash: ["Claim the categories you know cold first, then gamble on the rest.", "Flashcards work best when you say the answer before you flip."],
  gambit: ["Develop your knights and bishops before you move the queen out.", "Castle early. A king in the middle gets chased."],
  fivepointed: ["Five in a row is gomoku. Block an open four at once, it can't be stopped twice.", "Watch for two open threes at the same time. That's a fork."],
  essencewells: ["Count the seeds before you sow. Landing in your own store earns another turn.", "Mancala rewards patience: keep a big well back for the end."],
  hexcraft: ["In Hex someone always wins. A draw is impossible, John Nash proved it.", "The short diagonal is your friend. Two linked hexes can't be cut."],
  grimoiregrid: ["Dots and boxes: avoid drawing the third side of a box.", "Sometimes giving away two boxes wins you the chain after."],
  sigilcrossing: ["In checkers, keep your back row home as long as you can. It stops kings.", "A forced capture can be a trap. Look one jump further."],
  watchersweb: ["In Go, corners are easiest to claim, then edges, then the centre.", "A group with two eyes can never be captured."],
  pilgrimsroad: ["Backgammon: don't leave single checkers alone where they can be hit.", "Doubles move twice. Plan four moves, not two."],
  nineseals: ["Nine men's morris boards are carved into a temple roof in Kurna, Egypt.", "A mill you can open and close again each turn is the strongest thing on the board."],
  starpilgrimage: ["Chinese checkers was invented in Germany, as Stern-Halma, in 1892.", "Build a ladder of pieces and hop the whole way across."],
  wolfandcoven: ["Fox and geese is lopsided on purpose. Thirteen against one, and the one can still win.", "As the coven, move together. A gap is a door for the wolf."],
  passageofthedead: ["Senet is one of the oldest known board games, from about 3100 BC.", "Land on safe squares when you can, and don't race ahead alone."],
  hierophantsescape: ["Hnefatafl was played across the Viking world. The king's side is outnumbered two to one.", "Attackers: close the corners first. Defenders: open a lane early."],
  boardroom: ["Pick any board. I'll explain the rules as you go."],
};
const KAEL_CALLS = {
  codexclash: "Codex Clash on the field. Categories decide it.", gambit: "The Alchemist's Gambit. Sol against Luna, House against House.",
  fivepointed: "Five Pointed. First to five, or the Pentacle.", essencewells: "Essence Wells. Sow carefully, Snares are live.",
  hexcraft: "Hexcraft. Edge to edge, no draws in this one.", grimoiregrid: "Grimoire Grid. Every box is on the record.",
  sigilcrossing: "Sigil Crossing. Captures are compulsory.", watchersweb: "The Watcher's Web. Territory decides it.",
  pilgrimsroad: "Pilgrim's Road. The dice are fair. So am I.", nineseals: "The Nine Seals. Mills count, so does patience.",
  starpilgrimage: "Star Pilgrimage. First House home takes it.", wolfandcoven: "The Wolf and the Coven. One against thirteen. Begin.",
  passageofthedead: "Passage of the Dead. Mind the Judgment squares.", hierophantsescape: "The Hierophant's Escape. Guard the corners, or reach them.",
  boardroom: "Choose the board. I'll call the match.",
};
const merge = (pools, extra) => Object.fromEntries(ROOMS.map((r) => [r, { ...pools, mid: [...(extra[r] ? [].concat(extra[r]) : []), ...pools.mid] }]));

const MOON = { id: "moon", emoji: "🌙", name: "moon token", plural: "moon tokens", purse: "Moon purse" }; // no House purse: pays like the Oracle's rooms

export const ilsa = {
  id: "board", hall: "board", name: "Ilsa Morrow", house: "The Board Room", emoji: "♟️", accent: "#22E5FF", opener: "board-room-theme",
  channelIds: ["1576822548124008529", "1576822565727375362"], // #♟️-board-room, then the 🎲 Game Night voice room (game night is casual)
  readings: false, rooms: ROOMS, player: { name: "The Record Player", deck: turntableSvg }, token: MOON,
  paint: twinPaint({ key: "ilsa", hood: ["#4a3a9a", "#2E1E68", "#07050f"], iris: ["#d6fbff", "#22E5FF", "#0a5f70"], field: "#2E1E68", mark: PAWN, extra: ilsaExtra, prop: pocketBoard }),
  css: HALL_CSS,
  lines: {
    // hub: the Board Room's own welcome lines (boardroom/room.js HALL_LINE), listed here so they are recorded in her voice
    hub: ["Welcome to the Board Room, {name}. Pull up a chair: practise against The Watcher, play pass-and-play, or study the cards.", "Game night in Common Grounds, {name}. Everyone in this call can join the same table."],
    streak: ["{n} days in a row at the tables. That's how good players are made.", "{n} days running. Practice is quiet, then one day it isn't."],
    greet: ["Welcome to the Board Room, {name}. Pull up a chair. Nothing here is ranked, so play to learn.",
      "Hello, {name}. I'm Ilsa. My brother runs the Battle Grounds; I run the friendly tables.",
      "Good to see you, {name}. Pick a board. If the rules are new, I'll walk you through them."],
    idle: ["Chess sets with today's moves settled in Europe around 1475, when the queen got her long reach.",
      "Senet boards turn up in Egyptian tombs from about 3100 BC. People have loved a board for a very long time.",
      "The Royal Game of Ur was decoded from a cuneiform tablet by Irving Finkel. Rules can survive on clay.",
      "Go has more legal positions than there are atoms in the observable universe. Take your time.",
      "Mancala games are counted among the oldest still played. Sow, count, capture. Simple and deep.",
      "Hnefatafl pieces turned up in a Viking ship burial at Gokstad. People took their games with them.",
      "Go has been played in China for at least two thousand five hundred years.",
      "Backgammon's ancestors used dice made from knucklebones.",
      "In the Board Room nothing is ranked. Try the strange opening. That's how you learn it.",
      "My brother keeps the score next door. I keep the kettle on."],
    joke: ["Why did the pawn study so hard? It wanted to be promoted.", "A draw isn't a loss. It's two people agreeing to be equally clever.",
      "Checkers was solved in 2007: perfect play ends in a draw. So relax.", "The longest chess game possible is about 5,900 moves. Bring snacks."],
  },
  banter: merge({
    mid: ["Slow down, {name}. Look at what your opponent just threatened.", "Good players ask one question every turn: what changed?", "Centre first, edges later. It works on most boards."],
    win: ["Well played, {name}. Want to try that against a person in the call?", "That's the game. Now you know the board a little better."],
    lose: ["A loss is a lesson with the answers attached. Again?", "Close one. Watch the last three moves back and you'll see it."],
  }, ILSA_TIPS),
  poke: ["Careful, {name}, that's my thinking spot.", "Mind the spectacles. They're older than the boards."],
  perfect: ["Not a single wasted move, {name}. Lovely."],
};

export const kael = {
  id: "battle", hall: "battle", name: "Kael Morrow", house: "The Battle Grounds", emoji: "⚔️", accent: "#FF3DB8", opener: "battle-grounds-theme",
  channelIds: ["1576822556982509608"], // #⚔️-battle-grounds
  readings: false, rooms: ROOMS, player: { name: "The Record Player", deck: turntableSvg }, token: MOON,
  paint: twinPaint({ key: "kael", hood: ["#a83a4a", "#7A1F2B", "#12040a"], iris: ["#ffd0ee", "#FF3DB8", "#6a0a48"], field: "#7A1F2B", mark: SWORDS, extra: kaelExtra, prop: balance }),
  css: HALL_CSS,
  lines: {
    hub: ["The Battle Grounds, {name}. Only House against House counts here: start a game in a call with someone from another House."],
    streak: ["{n} days on the field. Your House has noticed.", "{n} days running. Consistency wins seasons."],
    greet: ["The Battle Grounds, {name}. House against House, every result counts. I keep it fair.",
      "Welcome, {name}. I'm Kael. My sister teaches in the Board Room. Here, I only keep the score.",
      "On the field, {name}. Find a challenger from another House and I'll call the match."],
    idle: ["Five Houses. One field. I favour none of them.", "Every result here is written down. Play like it.",
      "The rule of the Battle Grounds: only House against House counts.", "A clean win counts the same as a lucky one. A thrown game counts for nothing."],
    joke: ["I'd tell you who I'm rooting for, but then I'd have to referee myself.", "My scale has two pans and no opinions. Neither do I.",
      "People ask if I ever play. I do. Against myself. It's always a draw."],
    // Kael's fixed calls for the House wagers (boardroom/wager-client.js speaks these word for word)
    wager: ["Kael: a draw. Stakes returned.", "Kael: the match goes the other way. Your stake goes to their House.", "Kael: result noted. It settles when your opponent's result is in.",
      "Kael: the two results don't match. Stakes returned, and staff will take a look."],
  },
  banter: merge({
    mid: ["The field is level. Make your move.", "Both Houses still standing. Play on.", "Steady, {name}. Every move is on the record."],
    win: ["Match to {name}. The point goes to your House.", "Called: a clean win. Recorded for your House."],
    lose: ["The match goes the other way. Your House will want a rematch.", "Recorded. Shake hands and come back stronger."],
  }, KAEL_CALLS),
  poke: ["Hands off the scale, {name}.", "The pennants stay up. All five of them."],
  perfect: ["A flawless match, {name}. Rare on this field."],
};

/** The Party Room's rooms: the multiplayer side of every House game, and the hub. */
const PARTY = [...PARTY_ROOMS, "partyroom"];
export const juno = {
  id: "party", hall: "party", name: "Juno Morrow", house: "The Party Room", emoji: "🎭", accent: "#FF3DB8", opener: "board-room-theme",
  channelIds: ["1577318705828855991"], // #🎭-party-room in ⛲ The Common Grounds (made 2026-12-01; scripts/play-posts.js pins its Enter card)
  readings: false, rooms: PARTY, player: { name: "The Record Player", deck: turntableSvg }, token: MOON,
  paint: twinPaint({ key: "juno", hood: ["#a8307a", "#5a1446", "#12040e"], iris: ["#fff0c8", "#F2B63C", "#7a4f12"], field: "#5a1446", mark: MASK, extra: junoExtra, prop: candleHat }),
  css: HALL_CSS,
  lines: {
    hub: ["Welcome to the Party Room, {name}! I'm Juno. Grab a seat: everyone who opens this table in the call plays together."],
    streak: ["{n} nights in a row at the party. The candles know your name.", "{n} days running, {name}. Save me a seat."],
    greet: ["Welcome to the Party Room, {name}! Every House's games, played together.",
      "Hello, {name}. I'm Juno, Ilsa and Kael's cousin. They keep the boards; I keep the party going.",
      "{name}! Pick a table. Your Houses decide which ones you can sit at."],
    idle: ["Every House plays solo in its own wing. In here, we play together.",
      "Nothing in the Party Room is staked. If you want to bet House points, my cousin Kael runs the Battle Grounds.",
      "Open a new House with your next pick, and its tables open here too.",
      "A party game is a lesson nobody notices they're having."],
    joke: ["Why did the séance end early? Nobody wanted to be the medium of attention.", "I asked the alchemist to bring snacks. He brought lead. Says it'll be gold by dessert."],
  },
  banter: Object.fromEntries(PARTY.map((r) => [r, {
    mid: ["Keep it moving, {name}. The candle's burning.", "Ooh, the table's getting tense.", "Everyone's watching, {name}. No pressure."],
    win: ["That's the round, {name}! Take a bow.", "A winner! The Houses will hear about this."],
    lose: ["Next round's yours, {name}. Shake it off.", "Close! Again?"],
  }])),
  poke: ["Mind the candle, {name}, it's real wax.", "Hands off the hat. It has a rabbit's lawyer."],
  perfect: ["Flawless, {name}! Somebody write that down."],
};

export const HALL_HOSTS = [ilsa, kael, juno];
