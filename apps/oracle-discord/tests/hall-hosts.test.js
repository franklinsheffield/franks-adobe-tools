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
  for (const h of HALL_HOSTS) {
    for (const g of BOARD_GAMES) assert.ok(hasRoom(h, g.room), `${h.id} ${g.id}`);
    assert.ok(hasRoom(h, "boardroom")); assert.ok(!hasRoom(h, "seance")); assert.ok(!hasRoom(h, "comet"));
    assert.ok(h.banter.boardroom && h.banter.gambit && h.lines.greet.length && h.lines.hub.length);
  }
});

test("the two rooms are skinned as a pair; the Battle Grounds is ranked, the Board Room casual", () => {
  const b = boardHtml(esc, "board"), k = boardHtml(esc, "battle");
  assert.match(b, /THE BOARD ROOM/); assert.match(b, /Ilsa Morrow/); assert.match(b, /Casual/); assert.doesNotMatch(b, /ARCADE/);
  assert.match(k, /THE BATTLE GROUNDS/); assert.match(k, /Kael Morrow/); assert.match(k, /Ranked/); assert.doesNotMatch(k, /ARCADE/);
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
  assert.match(room, /let how = battle \|\|/);
});
