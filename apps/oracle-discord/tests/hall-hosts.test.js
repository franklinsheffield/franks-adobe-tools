// The Board Room and Battle Grounds hosts, the Morrow Twins (Frank 2026-11-30): Ilsa hosts #♟️-board-room (casual), Kael hosts
// #⚔️-battle-grounds (ranked, House against House). Only the multiplayer board games are reachable there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOSTS, HALL_HOSTS, hostFor, hostById, hasRoom } from "../activity/src/hosts/index.js";
import { ilsa, kael } from "../activity/src/hosts/hall.js";
import { GAME_CHANNELS, BOARD_GAMES, boardHtml } from "../activity/src/boardroom/room.js";
import { HOST_VOICES, rolesFor } from "../activity/src/voices.js";
import { GATES } from "../activity/src/hosts/gates.js";

const esc = (s) => String(s);

test("each Common Grounds channel gets its twin; the twins are not Houses", () => {
  assert.equal(hostFor({ channelId: GAME_CHANNELS.board }).id, "board");
  assert.equal(hostFor({ channelId: GAME_CHANNELS.voice }).id, "board");
  assert.equal(hostFor({ channelId: GAME_CHANNELS.battle }).id, "battle");
  assert.equal(hostFor({ search: "?house=battle" }), kael);
  assert.equal(hostById("board"), ilsa);
  assert.ok(HALL_HOSTS.every((h) => !HOSTS.includes(h) && h.hall && !h.readings && !h.shelves && !h.relics && !h.secrets));
  assert.equal(hostFor({ channelId: "1575683489712439467" }).id, "oracle");
});

test("only the board games (and their hub) are rooms of the twins", () => {
  for (const h of HALL_HOSTS.filter((x) => x.hall !== "party")) {
    for (const g of BOARD_GAMES) assert.ok(hasRoom(h, g.room), `${h.id} ${g.id}`);
    assert.ok(hasRoom(h, "boardroom")); assert.ok(!hasRoom(h, "seance")); assert.ok(!hasRoom(h, "comet"));
    assert.ok(h.banter.boardroom && h.banter.gambit && h.lines.greet.length && h.lines.hub.length);
  }
});

test("the two rooms are skinned as a pair; the Battle Grounds is ranked, the Board Room casual", () => {
  const b = boardHtml(esc, "board"), k = boardHtml(esc, "battle");
  assert.match(b, /THE BOARD ROOM/); assert.match(b, /Ilsa Morrow/); assert.match(b, /Casual/); assert.doesNotMatch(b, /ARCADE/);
  assert.match(k, /THE BOARD ROOM · ⚔️ RANKED/); assert.match(k, /Kael Morrow/); assert.match(k, /Ranked/); assert.doesNotMatch(k, /ARCADE/);
  assert.match(boardHtml(esc, "board", true), /RANKED/, "the switch, not the channel, picks the sign");
  assert.doesNotMatch(boardHtml(esc, "battle", false), /RANKED/);
  assert.match(boardHtml(esc), /ARCADE/); // inside a House the hub is unchanged
  assert.ok(GATES.board && GATES.battle && GATES.board.cta !== GATES.battle.cta);
});

test("each twin has a human voice brief and speaks as the host role", () => {
  assert.match(HOST_VOICES.board.who, /Ilsa Morrow \(she\)/); assert.match(HOST_VOICES.battle.who, /Kael Morrow \(he\)/);
  assert.deepEqual(rolesFor({ host: "battle", persona: "mystic" }).slice(0, 1), ["host:battle"]);
});

test("no rank names are reused by the twins", () => {
  const text = JSON.stringify([ilsa.lines, ilsa.banter, kael.lines, kael.banter, ilsa.poke, kael.poke]);
  assert.doesNotMatch(text, /\b(Seeker|Spark|Flame|Oracle-touched|Neophyte|Acolyte|Adept|Magus)\b/);
});

test("in the hall the home screen is the Board Room hub; the hub never offers solo play in the Battle Grounds", () => {
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(js, /if \(HOST\(\)\.hall\) \{[^\n]*openRoom\("boardroom", hallArg\(\)\)/);
  assert.match(js, /const houseOpen = \(\) => !!HOST\(\)\.hall \|\|/);
  const room = readFileSync(new URL("../activity/src/boardroom/room.js", import.meta.url), "utf8");
  assert.match(room, /let how = isRanked\(\) \|\|/);
});

// The 🎭 Party Room (Frank 2026-12-01): the one place to play House games together; Juno Morrow hosts.
import { juno } from "../activity/src/hosts/hall.js";
import { PARTY_GAMES, PARTY_ROOMS, partyCanPlay, partyHouses } from "../activity/src/party/hub.js";
import { setMultiHere, canJoin, soloWhy, PARTY_NOTE } from "../activity/src/net.js";
import { placesFor, castleSvg, travelUrl, PLACES } from "../activity/src/castle.js";

test("Juno hosts the Party Room: only its House games and hub, no board games, no store", () => {
  assert.equal(hostFor({ search: "?house=party" }), juno);
  assert.ok(hasRoom(juno, "partyroom") && hasRoom(juno, "seance") && hasRoom(juno, "rummy") && hasRoom(juno, "possession"));
  assert.ok(!hasRoom(juno, "gambit") && !hasRoom(juno, "comet"));
  assert.ok(GATES.party && HOST_VOICES.party && juno.lines.greet.length && juno.banter.partyroom);
  for (const r of PARTY_ROOMS) assert.ok(HOSTS.some((h) => h.rooms !== "all" && h.rooms.includes(r)), r + " belongs to a House");
});

test("Party Room tables follow House picks; Possession is open to everyone", () => {
  const p = { path: ["parlour", "scriptorium"] };
  assert.deepEqual(partyHouses(p, true), ["parlour", "scriptorium"]);
  assert.ok(partyCanPlay("seance", p, true) && partyCanPlay("memory", p, true) && partyCanPlay("possession", p, true));
  assert.ok(!partyCanPlay("rummy", p, true) && !partyCanPlay("alchemy", p, true));
  assert.ok(partyCanPlay("grimoire", p, true), "a room two Houses share opens with either");
  assert.ok(partyCanPlay("rummy", p, false), "gate off: every House is open");
  assert.ok(partyCanPlay("rummy", { founding: true }, true), "Founding Members keep every House");
});

test("House wings are solo: no table joins outside the Common Grounds rooms", () => {
  const st = { token: "t", instance: "i" };
  setMultiHere(false); assert.equal(canJoin(st), false); assert.equal(soloWhy("call hint"), PARTY_NOTE);
  setMultiHere(true); assert.equal(soloWhy("call hint"), "call hint");
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(js, /setMultiHere\(!!HOST\(\)\.hall\)/);
  assert.match(js, /const ORACLE_OWN = \[/); assert.doesNotMatch(js, /r\.row === "board" \|\| hasRoom\(H, r\.id\)/);
});

test("the castle map lights what you can reach and keeps Discord's query when travelling", () => {
  const ps = placesFor({ here: "parlour", canEnter: (id) => ["parlour", "oracle"].includes(id), hint: () => "Opens with your House pick at Level 2" });
  assert.equal(ps.length, PLACES.length);
  assert.ok(ps.find((p) => p.id === "parlour").here && ps.find((p) => p.id === "party").open && !ps.find((p) => p.id === "observatory").open);
  const svg = castleSvg(ps, esc); assert.match(svg, /COMMON GROUNDS/); assert.match(svg, /🔒 Observatory/);
  assert.equal(travelUrl("https://x.test/?frame_id=1&instance_id=2", "party"), "https://x.test/?frame_id=1&instance_id=2&house=party");
});

// The engraved castle plan (Frank 2026-12-02, v3) replaces the castle drawing on the map: open places float a House crest,
// locked ones sit under a wax seal, and "you are here" rides on top of your crest.
import { castlePlanSvg, PLAN_PLACES, CASTLE_PLAN_CSS } from "../activity/src/castleplan.js";
test("the castle plan draws every place: crests where open, seals where locked", () => {
  const ps = placesFor({ here: "parlour", canEnter: (id) => ["parlour", "oracle"].includes(id), hint: () => "" });
  assert.deepEqual(PLAN_PLACES.map((p) => p.id).sort(), PLACES.map((p) => p.id).sort(), "the plan and the place list agree");
  const svg = castlePlanSvg(ps, esc);
  const open = ps.filter((p) => p.open).length;
  assert.equal((svg.match(/class="cp-crest"/g) || []).length, open);
  assert.equal((svg.match(/class="cp-seal"/g) || []).length, ps.length - open);
  assert.match(svg, /class="cp-hot open here" data-place="parlour"/);
  assert.match(svg, /data-place="observatory" tabindex="-1"[^>]*aria-label="The Observatory, locked"/);
  assert.match(CASTLE_PLAN_CSS, /prefers-reduced-motion/);
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(js, /castlePlanSvg\(places, kesc\)/);
  // 🕹️ The Arcade's own entrance in the Common Grounds (2026-12-16): always open, never "here", travels via the Board Room hall
  const ar = ps.find((p) => p.id === "arcade"); assert.ok(ar && ar.open && ar.hall && ar.room === "arcade" && !ar.here);
  assert.match(svg, /data-place="arcade"/); assert.match(svg, /I\.<\/tspan> Arcade/);
  assert.match(js, /u\.searchParams\.set\("room", p\.room\)/); assert.match(js, /get\("room"\); if \(r === "arcade"\) return openRoom\("arcade"\)/);
});
