// Playtest fix 23: emoji stay on game channels only (scripts/channel-names.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { plain, KEEP, SKIP } from "../scripts/channel-names.js";
import { GAME_CHANNELS } from "../activity/src/boardroom/room.js";

test("plain() strips emoji and tidies the dashes", () => {
  assert.equal(plain("general-chat-💬"), "general-chat");
  assert.equal(plain("art-🎨-wall"), "art-wall");
  assert.equal(plain("🎲 Game Night"), "Game Night");
  assert.equal(plain("🇺🇸-usa"), "usa");
  assert.equal(plain("plain-name"), "plain-name");
  assert.equal(plain("Thursday 9AM - Lit Lecture Hot Seat"), "Thursday 9AM - Lit Lecture Hot Seat", "no emoji: untouched");
  assert.equal(plain("📚・qi-gong・12"), "qi-gong・12");
  assert.equal(plain("🔮"), "🔮", "a name that is only emoji is left alone");
});

test("game channels keep their emoji", () => {
  for (const id of Object.values(GAME_CHANNELS)) assert.ok(KEEP.has(id));
  assert.ok(KEEP.has("1575683489712439467"), "#🔮-oracle");
  assert.equal(KEEP.size, 7 + Object.keys(GAME_CHANNELS).length);
});

test("library forums and StratNav HQ are skipped", () => {
  assert.ok(SKIP({ name: "📚・poetry・16" }, "🎭 Hall of Verse"));
  assert.ok(SKIP({ name: "📍-command-center" }, "🧭 StratNav HQ"));
  assert.ok(!SKIP({ name: "🧪-botany" }, "🌱 Hall of Growth"));
});
