// The pinned one-tap Play cards (src/play-posts.js) and the worker's answer to their button.
import test from "node:test";
import assert from "node:assert/strict";
import { HOSTS } from "../activity/src/hosts/index.js";
import { playPosts, housePost, doorsPost, hallPost, isPlayCard, PLAY_ID, CHOOSE_CHANNEL, GAME_CHANNELS } from "../src/play-posts.js";
import { BOARD_GAMES, GAME_CHANNELS as HALL_IN_APP, hallOf, hallLine } from "../activity/src/boardroom/room.js";
import { hostFor } from "../activity/src/hosts/index.js";
const LIVE = BOARD_GAMES.filter((g) => g.status === "live");
import { readFileSync } from "node:fs";

test("one card per House game channel plus the Five Doors card", () => {
  const posts = playPosts(HOSTS, LIVE);
  assert.equal(posts.length, HOSTS.length + 1 + 4); // + Board Room, Battle Grounds, Game Night voice, Party Room
  assert.equal(posts[0].channelId, CHOOSE_CHANNEL);
  HOSTS.forEach((h, i) => assert.equal(posts[i + 1].channelId, h.channelIds[0]));
});
test("every card fits Discord's limits and carries the launch button", () => {
  for (const { body } of playPosts(HOSTS, LIVE)) {
    const e = body.embeds[0], b = body.components[0].components[0];
    assert.ok(e.title.length <= 256 && e.description.length <= 4096);
    assert.ok(!/undefined/.test(e.description), e.title);
    assert.equal(b.custom_id, PLAY_ID); assert.ok(b.label.length <= 80);
    assert.deepEqual(body.allowed_mentions, { parse: [] });
  }
  assert.match(doorsPost(HOSTS).embeds[0].description, /On a phone/);
  assert.match(housePost(HOSTS[1]).components[0].components[0].label, /Alchemist/);
});
test("re-runs find the card already posted", () => {
  const m = { author: { id: "bot" }, components: [{ components: [{ custom_id: PLAY_ID }] }] };
  assert.ok(isPlayCard(m, "bot")); assert.ok(!isPlayCard(m, "someone")); assert.ok(!isPlayCard({ author: { id: "bot" } }, "bot"));
});
test("the worker launches the Activity from the button", () => {
  const w = readFileSync(new URL("../worker/index.js", import.meta.url), "utf8");
  assert.match(w, /id === PLAY_ID\) return env\.ACTIVITY_READY === "true" \? json\(\{ type: 12 \}\)/);
});
test("/play in a Wing's chat or voice channel opens that Wing's House", async () => {
  const { hostFor } = await import("../activity/src/hosts/index.js");
  const wing = { oracle: ["1576066679820124261", "1576066681636388954"], alchemist: ["1576066685138641072", "1576066688997261372"],
    observatory: ["1576066711738908812", "1576066714838499468"], parlour: ["1576066717208281141", "1576066719775072396"], scriptorium: ["1576066730986574006", "1576066733381386383"] };
  for (const [id, chans] of Object.entries(wing)) for (const c of chans) assert.equal(hostFor({ channelId: c }).id, id, c);
});
test("a 🚪 Doors button in the header goes back to the Hall of Doors, hidden on the hall", () => {
  const html = readFileSync(new URL("../activity/src/index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../activity/src/chamber.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(html, /id="doors-btn"[^>]*>🚪 Doors</);
  assert.match(css, /body\.at-hall #doors-btn/);
  assert.match(js, /\$\("doors-btn"\)\.onclick = \(\) => \{[^}]*greet\(\)/);
});
test("Common Grounds gets an Enter card in #board-room, #battle-grounds and its voice room", () => {
  const posts = playPosts(HOSTS, LIVE).slice(HOSTS.length + 1);
  assert.deepEqual(posts.map((p) => p.channelId), [GAME_CHANNELS.board, GAME_CHANNELS.battle, GAME_CHANNELS.voice, GAME_CHANNELS.party]);
  assert.deepEqual(GAME_CHANNELS, HALL_IN_APP); // the bot and the Activity agree on the channels
  for (const { body } of posts.filter((p) => p.channelId !== GAME_CHANNELS.party)) { // the Party Room card lists House tables, not board games
    const d = body.embeds[0].description;
    for (const g of LIVE) assert.ok(d.includes(g.name), g.name); // every live game is listed
    assert.ok(!/soon/i.test(LIVE.map((g) => g.name).join()));
  }
  assert.match(hallPost("battle", LIVE).embeds[0].description, /two different Houses/);
  assert.ok(posts.every((p) => !p.body.embeds[0].description.includes("${")) && hallPost("voice", LIVE).embeds[0].description.includes(`<#${GAME_CHANNELS.battle}>`));
  assert.match(hallPost("board", LIVE).components[0].components[0].label, /Board Room/);
  const party = hallPost("party", LIVE).embeds[0].description;
  assert.match(hallPost("party", LIVE).components[0].components[0].label, /Party Room/); assert.match(party, /No wagers/); assert.ok(party.includes(`<#${GAME_CHANNELS.battle}>`));
  assert.equal(hostFor({ channelId: GAME_CHANNELS.party }).id, "party"); assert.equal(hallOf(GAME_CHANNELS.party), "party");
});
test("launching from a Board Room / Battle Grounds channel opens the Board Room with a hall line", () => {
  assert.equal(hallOf(GAME_CHANNELS.board), "board"); assert.equal(hallOf(GAME_CHANNELS.battle), "battle");
  assert.equal(hallOf("1575683489712439467"), null); assert.equal(hallOf(null), null);
  assert.match(hallLine("battle", "Ada"), /House against House/);
  const js = readFileSync(new URL("../activity/src/main.js", import.meta.url), "utf8");
  assert.match(js, /greet\(\); hallStart\(\);/);
  assert.match(js, /openRoom\("boardroom", \{ \.\.\.hallArg\(\), hall \}\)/);
});
