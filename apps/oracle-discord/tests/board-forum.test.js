// The ♟-board-room-games forum (src/board-forum.js): one post per game, Enter buttons, and the Activity finding the game.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FORUM_GAMES, forumPost, forumPlayId, gameOfButton, gameOfMessage } from "../src/board-forum.js";
import { PLAY_ID } from "../src/play-posts.js";
import { BOARD_GAMES } from "../activity/src/boardroom/room.js";
import { forumGame } from "../activity/worker.mjs";

test("14 games, unique ids, art for each, and every BOARD_GAMES game has a post", () => {
  assert.equal(FORUM_GAMES.length, 14);
  assert.equal(new Set(FORUM_GAMES.map((g) => g.id)).size, 14);
  for (const g of FORUM_GAMES) assert.ok(existsSync(new URL(`../assets/board-forum/${g.id}.jpg`, import.meta.url)), g.id);
  for (const b of BOARD_GAMES) assert.ok(FORUM_GAMES.some((g) => g.id === b.id), b.id);
});
test("game posts carry no button (Discord can't launch games in forum posts); the pinned guide links to #board-room", async () => {
  const { guidePost, isGuide, BOARD_CARD } = await import("../src/board-forum.js");
  const g = FORUM_GAMES[0], on = forumPost(g, true), off = forumPost(g, false);
  assert.deepEqual(on.message.components, []); assert.deepEqual(off.message.components, []);
  assert.match(on.message.embeds[0].description, new RegExp(`<#${BOARD_CARD.channel}>`));
  assert.equal(gameOfMessage(on.message), g.id); assert.equal(gameOfMessage(off.message), g.id); // re-runs still find the post by title
  assert.equal(gameOfButton(forumPlayId(g.id)), g.id); assert.equal(gameOfButton(PLAY_ID), null);
  const gp = guidePost({ [g.id]: "123" }, { hallVoice: "9" });
  const b = gp.message.components[0].components[0];
  assert.equal(b.style, 5); assert.ok(b.url.endsWith(`/${BOARD_CARD.channel}/${BOARD_CARD.message}`));
  const d = gp.message.embeds[0].description;
  assert.ok(d.includes("<#123>")); for (const x of FORUM_GAMES) assert.ok(d.includes(x.emoji), x.id);
  assert.ok(d.length <= 4096 && gp.name.length <= 100);
  assert.ok(isGuide(gp.message)); assert.ok(!isGuide(on.message)); assert.equal(gameOfMessage(gp.message), null);
});
test("every post fits Discord's limits", () => {
  for (const g of FORUM_GAMES) for (const live of [true, false]) {
    const p = forumPost(g, live), e = p.message.embeds[0];
    assert.ok(p.name.length <= 100 && e.title.length <= 256 && e.description.length <= 4096, g.id);
    assert.ok(!/undefined|\$\{/.test(e.description), g.id);
    assert.equal(e.image.url, `attachment://${g.id}.jpg`);
    assert.deepEqual(p.message.allowed_mentions, { parse: [] });
  }
});
test("the bot launches the Activity from a forum post's button", () => {
  const w = readFileSync(new URL("../worker/index.js", import.meta.url), "utf8");
  assert.match(w, /id\.startsWith\(PLAY_ID \+ ":"\)\)/);
  assert.match(w, /if \(!\[10, 11, 12\]\.includes\(ch\.type\)\) return json\(\{ type: 12 \}\)/); // outside threads: launch
});
test("the Activity reads the game from the post's first message, only when our bot posted it", async () => {
  const msg = (author) => ({ author: { id: author }, components: [{ components: [{ custom_id: forumPlayId("alchemists-gambit") }] }] });
  const kv = new Map(), env = { DISCORD_BOT_TOKEN: "t", DISCORD_APP_ID: "app", PROFILES: { get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), put: async (k, v) => kv.set(k, v) } };
  let calls = 0; const f = (author) => async (url) => { calls++; assert.match(url, /channels\/123456\/messages\/123456$/); return { ok: true, json: async () => msg(author) }; };
  assert.equal(await forumGame(env, "123456", f("app")), "alchemists-gambit");
  assert.equal(await forumGame(env, "123456", f("app")), "alchemists-gambit"); assert.equal(calls, 1); // cached
  assert.equal(await forumGame({ ...env, PROFILES: null }, "654321", async () => ({ ok: true, json: async () => msg("someone") })), null);
  assert.equal(await forumGame(env, "not-an-id", f("app")), null);
});
test("launched from a forum post, the Chamber opens that game", () => {
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(js, /if \(!hall\) return forumStart\(\)/);
  assert.match(js, /api\("\/api\/forum-game\?channel="/);
});
test("forum threads can't launch Activities, so the button sends the member to #board-room with their game remembered", async () => {
  const { boardDetour, BOARD_WANT, BOARD_CARD } = await import("../src/board-forum.js");
  const d = boardDetour("hexcraft");
  assert.equal(d.type, 4); assert.equal(d.data.flags, 64);
  assert.match(d.data.content, /Hexcraft/);
  const b = d.data.components[0].components[0];
  assert.equal(b.style, 5); assert.ok(b.url.endsWith(`/${BOARD_CARD.channel}/${BOARD_CARD.message}`));
  const w = readFileSync(new URL("../worker/index.js", import.meta.url), "utf8");
  assert.match(w, /\[10, 11, 12\]\.includes\(ch\.type\)/);
  assert.match(w, /BOARD_WANT \+ user\.id/);
  const { boardWant } = await import("../activity/worker.mjs");
  const kv = new Map([[BOARD_WANT + "u1", JSON.stringify({ game: "hexcraft" })]]);
  const env = { PROFILES: { get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), delete: async (k) => kv.delete(k) } };
  assert.equal(await boardWant(env, "u1"), "hexcraft");
  assert.equal(await boardWant(env, "u1"), null); // read once
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(js, /api\("\/api\/board-want"\)/);
});
