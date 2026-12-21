// Character voices (Frank 2026-12-04): who speaks each Discord post, the avatars the worker serves, the webhook poster.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HOSTS } from "../activity/src/hosts/index.js";
import { SPEAKERS, speakerFor, commandAuthor, avatarUrl, voices, WEBHOOK_NAME } from "../src/house-voices.js";
import { VOICE_AVATARS } from "../src/voice-avatars.gen.js";
import { isPlayCard, PLAY_ID } from "../src/play-posts.js";
import worker from "../worker/index.js";
import { oracleMessages } from "../scripts/job.js";

test("a House channel speaks as its own host", () => {
  for (const h of HOSTS) for (const c of h.channelIds) assert.equal(speakerFor({ channelId: c }).id, h.id, `${h.id} ${c}`);
});
test("Pixel Scape speaks as PX-10; topics route outside House channels; the rest is The Scholar's Path", () => {
  assert.equal(speakerFor({ channelId: "1575402852891758693" }).name, "PX-10");
  assert.equal(speakerFor({ topic: "Tonight's meteor shower" }).id, "observatory");
  assert.equal(speakerFor({ topic: "New flame test colours" }).id, "alchemist");
  assert.equal(speakerFor({ topic: "A séance in the parlour" }).id, "parlour");
  assert.equal(speakerFor({ topic: "Crack the cipher" }).id, "scriptorium");
  assert.equal(speakerFor({ topic: "Your tarot card of the day" }).id, "oracle");
  assert.equal(speakerFor({ topic: "Server update" }).name, "The Scholar's Path");
  assert.equal(speakerFor({ channelId: HOSTS[1].channelIds[0], topic: "tarot" }).id, HOSTS[1].id, "channel beats topic");
  assert.equal(SPEAKERS.oracle.name, "Oracle Iris");
});
test("every speaker has a PNG avatar and the worker serves it", async () => {
  for (const id of Object.keys(SPEAKERS)) {
    assert.ok(VOICE_AVATARS[id], id);
    const r = await worker.fetch(new Request(avatarUrl(SPEAKERS[id], "https://x.test")), {}, {});
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/png");
    const b = new Uint8Array(await r.arrayBuffer()); assert.deepEqual([...b.slice(1, 4)], [80, 78, 71]);
  }
  assert.equal((await worker.fetch(new Request("https://x.test/voices/nobody.png"), {}, {})).status, 404);
});
test("House slash commands carry their host as the embed author; readings stay Oracle Iris", () => {
  assert.equal(commandAuthor("tonight").name, SPEAKERS.observatory.name);
  assert.equal(commandAuthor("booking").name, SPEAKERS.parlour.name);
  assert.equal(commandAuthor("tarot"), null);
  const m = oracleMessages({ embeds: [{ title: "Tonight" }] }, {}, "x", { COMMAND: "tonight" });
  assert.equal(m[0].embeds[0].author.name, SPEAKERS.observatory.name);
});
test("voices() reuses one webhook per channel and posts with the host's name and avatar", async () => {
  const calls = [];
  const api = async (path, o = {}) => {
    calls.push([o.method || "GET", path, o.body && JSON.parse(o.body)]);
    if (path.endsWith("/webhooks") && !o.method) return [{ id: "w1", token: "t", name: WEBHOOK_NAME }];
    return { id: "m1", webhook_id: "w1" };
  };
  const V = voices(api);
  const ch = HOSTS[2].channelIds[0];
  await V.postAs(ch, { content: "hi" });
  await V.postAs(ch, { content: "again" });
  await V.editAs(ch, "m1", { content: "edit" });
  assert.equal(calls.filter(([, p]) => p.endsWith("/webhooks")).length, 1, "webhook looked up once");
  const post = calls.find(([m, p]) => m === "POST" && p.startsWith("/webhooks/w1/t?wait=true"));
  assert.equal(post[2].username, HOSTS[2].name); assert.match(post[2].avatar_url, new RegExp(`/voices/${HOSTS[2].id}\\.png$`));
  assert.ok(calls.some(([m, p]) => m === "PATCH" && p.startsWith("/webhooks/w1/t/messages/m1")));
  assert.equal(await V.hookId(ch), "w1");
  assert.equal(await voices(async () => [])["hookId"]("123"), null, "plan never creates a webhook");
});
test("play cards are found whether the bot or the voices webhook posted them", () => {
  const comp = [{ components: [{ custom_id: PLAY_ID }] }];
  assert.ok(isPlayCard({ author: { id: "bot" }, components: comp }, ["bot", "w1"]));
  assert.ok(isPlayCard({ author: { id: "w1" }, webhook_id: "w1", components: comp }, ["bot", "w1"]));
  assert.ok(isPlayCard({ author: { id: "bot" }, components: comp }, "bot"));
  assert.ok(!isPlayCard({ author: { id: "u" }, components: comp }, ["bot", null]));
});
