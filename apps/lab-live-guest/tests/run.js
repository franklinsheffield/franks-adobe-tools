// Fast checks for the Cast Spells guest relay (no network, no browser).
// The full end-to-end test (two browsers + wrangler dev) is tests/e2e.mjs.
import assert from "node:assert/strict";
import worker, { GuestRoom, iceConfig } from "../worker/index.mjs";
import { GUEST_HTML, RECEIVER_HTML, COMMON_JS } from "../worker/pages.mjs";
import { oracleQuestion, costUsd, gate, day } from "../worker/oracle.mjs";
import { JOIN_HTML } from "../worker/pages.mjs";
import { canControl, checkControl, qrSvg } from "../worker/studio.mjs";
import { cleanAccounts, publicAccounts, mergeKeys, twitchChannel, kickChannel, youtubeSource, parseTwitchLine, parseKickFrame, chatSources, MAX_GUESTS } from "../worker/comments.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok -", name); };

// Minimal Durable Object stand-in: storage + websocket list.
function fakeEnv() {
  const rooms = new Map();
  return {
    ROOMS: {
      idFromName: (n) => n,
      get: (id) => {
        if (!rooms.has(id)) {
          const store = new Map();
          const state = {
            storage: { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); } },
            getWebSockets: () => [],
            getTags: () => [],
          };
          rooms.set(id, new GuestRoom(state));
        }
        const room = rooms.get(id);
        return { fetch: (url, init) => room.fetch(new Request(url, init)) };
      },
    },
  };
}
const call = (env, path, init) => worker.fetch(new Request("https://relay.test" + path, init), env);

await test("pages are served", async () => {
  const env = fakeEnv();
  assert.equal((await call(env, "/g/abcdefgh12")).status, 200);
  assert.equal((await call(env, "/r/abcdefgh12")).status, 200);
  assert.equal((await call(env, "/g/x")).status, 404);
  assert.match(GUEST_HTML, /Cast Spells guest/);
  assert.match(RECEIVER_HTML, /Waiting for guest/);
  assert.match(COMMON_JS, /export function signal/);
});

await test("register, then host-key gated status/tally/talkback", async () => {
  const env = fakeEnv();
  const body = JSON.stringify({ room: "room123456", guestKey: "g".repeat(20), hostKey: "h".repeat(20), name: "Cam" });
  assert.equal((await call(env, "/api/room", { method: "POST", body })).status, 200);
  assert.equal((await call(env, "/api/room", { method: "POST", body })).status, 200, "same keys re-register");
  const steal = JSON.stringify({ room: "room123456", guestKey: "x".repeat(20), hostKey: "y".repeat(20) });
  assert.equal((await call(env, "/api/room", { method: "POST", body: steal })).status, 409);
  assert.equal((await call(env, "/api/room/room123456/status", { headers: { "x-host-key": "nope" } })).status, 403);
  const ok = await call(env, "/api/room/room123456/status", { headers: { "x-host-key": "h".repeat(20) } });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { guest: false, receiver: false, name: "Cam", guestName: "" });
  const tally = await call(env, "/api/room/room123456/tally", { method: "POST", headers: { "x-host-key": "h".repeat(20) }, body: '{"on":true}' });
  assert.equal(tally.status, 200);
});

await test("ICE: STUN only by default, coturn creds with TURN_SECRET", async () => {
  const plain = await (await worker.fetch(new Request("https://x/api/ice"), {})).json();
  assert.ok(plain.iceServers.every((s) => !s.credential));
  const now = Date.UTC(2026, 11, 12);
  const { iceServers } = await iceConfig({ TURN_SECRET: "s3cret", TURN_HOST: "castrooms.example.com" }, now);
  const turn = iceServers[0];
  assert.match(turn.username, /^\d+:castspells$/);
  assert.equal(Number(turn.username.split(":")[0]), now / 1000 + 86400);
  const { createHmac } = await import("node:crypto");
  assert.equal(turn.credential, createHmac("sha1", "s3cret").update(turn.username).digest("base64"));
  assert.ok(turn.urls.includes("turn:castrooms.example.com:3478?transport=udp"));
  assert.ok(COMMON_JS.includes("export async function iceServers()"));
  assert.ok(!GUEST_HTML.includes("iceServers: ICE }") && !RECEIVER_HTML.includes("iceServers: ICE }"));
});

await test("bad input is refused", async () => {
  const env = fakeEnv();
  assert.equal((await call(env, "/api/room", { method: "POST", body: "{" })).status, 400);
  assert.equal((await call(env, "/api/room", { method: "POST", body: JSON.stringify({ room: "a", guestKey: "b", hostKey: "c" }) })).status, 400);
  assert.equal((await call(env, "/api/room/room123456/status", { headers: { "x-host-key": "h".repeat(20) } })).status, 404);
  assert.equal((await call(env, "/ws/room123456")).status, 426);
});

await test("oracle trigger, cost and gate", async () => {
  assert.equal(oracleQuestion("@Oracle what scene is next?"), "what scene is next?");
  assert.equal(oracleQuestion("hey oracle, how long have we been live"), "how long have we been live");
  assert.equal(oracleQuestion("Oracle"), "");
  assert.equal(oracleQuestion("oracles are cool"), null);
  assert.equal(oracleQuestion("I asked the oracle"), null);
  assert.ok(Math.abs(costUsd({ input_tokens: 1e6, output_tokens: 1e5 }) - 6) < 1e-9);
  assert.equal(gate({}, {}).ok, false);
  assert.match(gate({}, {}).reply, /API key/);
  const env = { ANTHROPIC_API_KEY: "x", ORACLE_DAILY_CAP_USD: "1" };
  assert.equal(gate(env, { lastAt: 0, spent: {} }).ok, true);
  assert.equal(gate(env, { lastAt: Date.now(), spent: {} }).reply, null);
  assert.match(gate(env, { lastAt: 0, spent: { [day()]: 1.2 } }).reply, /resting/);
});

await test("control modes, command checks, QR", async () => {
  const st = { mode: "host", controller: "roomA" };
  assert.equal(canControl(st, "roomA"), false);
  assert.equal(canControl({ ...st, mode: "assigned" }, "roomA"), true);
  assert.equal(canControl({ ...st, mode: "assigned" }, "roomB"), false);
  assert.equal(canControl({ mode: "everyone" }, "roomB"), true);
  assert.equal(canControl({}, "roomA"), false);
  const stage = { layouts: [{ id: "hotseat", label: "Hot seat" }], scenes: ["Intro"], people: [{ room: "roomA", name: "Sam" }] };
  assert.deepEqual(checkControl(stage, { action: "layout", value: "hotseat" }), { action: "layout", value: "hotseat" });
  assert.equal(checkControl(stage, { action: "layout", value: "nope" }), null);
  assert.equal(checkControl(stage, { action: "scene", value: "Outro" }), null);
  assert.deepEqual(checkControl(stage, { action: "spotlight", value: "" }), { action: "spotlight", value: "" });
  assert.equal(checkControl(stage, { action: "spotlight", value: "roomZ" }), null);
  assert.equal(checkControl(stage, { action: "stream", value: "stop" }), null);
  assert.match(qrSvg("https://relay.test/join/studio12345#k"), /^<svg/);
  assert.match(JOIN_HTML, /Ask to join/);
  // Every inline page script parses.
  for (const page of [GUEST_HTML, JOIN_HTML, RECEIVER_HTML]) {
    const code = page.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*$/m, "");
    // Module scripts may use top-level await, so parse them as an async body.
    new (Object.getPrototypeOf(async function () {}).constructor)(code);
  }
  new Function(COMMON_JS.replace(/^export /gm, ""));
});

await test("stream accounts, room cap and comment parsing", () => {
  assert.equal(MAX_GUESTS, 5);
  const acc = (n, extra = {}) => ({ id: "a" + n, name: "YT " + n, platform: "youtube", server: "rtmp://a.rtmp.youtube.com/live2", key: "abcd-efgh-" + n, chat: "@me", ...extra });
  const ten = Array.from({ length: 10 }, (_, i) => acc(i));
  assert.equal(cleanAccounts(ten).list.length, 10);
  assert.match(cleanAccounts([...ten, acc(11)]).error, /up to 10/);
  assert.match(cleanAccounts([acc(1, { server: "http://x" })]).error, /rtmp/);
  assert.match(cleanAccounts([acc(1, { key: "" })]).error, /key/);
  assert.equal(cleanAccounts([acc(1, { server: "srt://host:9000", key: "" })]).error, "");
  assert.equal(cleanAccounts([acc(1, { platform: "facebook", chat: "x" })]).list[0].chat, "", "facebook comments not readable");
  const pub = publicAccounts(cleanAccounts([acc(1)]).list);
  assert.equal(pub[0].key, "\u2022\u2022\u2022\u2022" + "gh-1");
  assert.ok(!JSON.stringify(pub).includes("abcd"));
  const kept = mergeKeys(pub, cleanAccounts([acc(1)]).list);
  assert.equal(kept[0].key, "abcd-efgh-1", "masked key round-trips to the saved key");
  assert.equal(twitchChannel("https://www.twitch.tv/Some_Streamer"), "some_streamer");
  assert.equal(twitchChannel("x"), "");
  assert.equal(kickChannel("kick.com/my-chan"), "my-chan");
  assert.deepEqual(youtubeSource("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), { video: "dQw4w9WgXcQ" });
  assert.deepEqual(youtubeSource("https://youtube.com/live/dQw4w9WgXcQ?si=1"), { video: "dQw4w9WgXcQ" });
  assert.deepEqual(youtubeSource("@CastSpells"), { handle: "CastSpells" });
  assert.equal(youtubeSource("??"), null);
  assert.deepEqual(parseTwitchLine("@badge-info=;display-name=Pat\\sB;color= :pat!pat@pat.tmi.twitch.tv PRIVMSG #chan :hello there"), { name: "Pat B", text: "hello there" });
  assert.deepEqual(parseTwitchLine("PING :tmi.twitch.tv"), { ping: ":tmi.twitch.tv" });
  assert.equal(parseTwitchLine(":tmi.twitch.tv 001 justinfan1 :Welcome"), null);
  const kick = JSON.stringify({ event: "App\\Events\\ChatMessageEvent", data: JSON.stringify({ content: "hi [emote:37226:KEKW]", sender: { username: "kv" } }) });
  assert.deepEqual(parseKickFrame(kick), { name: "kv", text: "hi :KEKW:" });
  const src = chatSources([{ platform: "twitch", channel: "HostChan" }], { r1: [acc(1, { platform: "twitch", chat: "hostchan" }), acc(2, { platform: "kick", chat: "pat" }), acc(3, { on: false })], gone: [acc(4)] }, { r1: { name: "Pat" } });
  assert.deepEqual(src.map((s) => s.key), ["twitch:hostchan", "kick:pat"], "deduped, off accounts and removed guests skipped");
  assert.match(GUEST_HTML, /My stream accounts/);
});

console.log(`\n${passed} passed`);
