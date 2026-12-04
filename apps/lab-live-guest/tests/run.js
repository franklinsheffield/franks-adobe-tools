// Fast checks for the Lab Live guest relay (no network, no browser).
// The full end-to-end test (two browsers + wrangler dev) is tests/e2e.mjs.
import assert from "node:assert/strict";
import worker, { GuestRoom } from "../worker/index.mjs";
import { GUEST_HTML, RECEIVER_HTML, COMMON_JS } from "../worker/pages.mjs";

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
  assert.match(GUEST_HTML, /Lab Live guest/);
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

await test("bad input is refused", async () => {
  const env = fakeEnv();
  assert.equal((await call(env, "/api/room", { method: "POST", body: "{" })).status, 400);
  assert.equal((await call(env, "/api/room", { method: "POST", body: JSON.stringify({ room: "a", guestKey: "b", hostKey: "c" }) })).status, 400);
  assert.equal((await call(env, "/api/room/room123456/status", { headers: { "x-host-key": "h".repeat(20) } })).status, 404);
  assert.equal((await call(env, "/ws/room123456")).status, 426);
});

console.log(`\n${passed} passed`);
