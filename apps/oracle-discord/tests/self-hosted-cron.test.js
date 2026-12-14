import test from "node:test";
import assert from "node:assert/strict";
import { cronRoute } from "../activity/worker.mjs";

const req = (auth, method = "POST") => new Request("https://x/api/__cron?cron=*/10%20*%20*%20*%20*", { method, headers: auth ? { authorization: auth } : {} });

test("self-hosted cron route: hidden without CRON_KEY or with a wrong key", async () => {
  assert.equal(await cronRoute(req("Bearer k"), {}, "/api/other"), null);
  assert.equal((await cronRoute(req("Bearer k"), {}, "/api/__cron")).status, 404);
  assert.equal((await cronRoute(req("Bearer nope"), { CRON_KEY: "k" }, "/api/__cron")).status, 404);
  assert.equal((await cronRoute(req("Bearer k", "GET"), { CRON_KEY: "k" }, "/api/__cron")).status, 404);
});

test("self-hosted cron route wakes the Gateway unless GATEWAY_OFF=1", async () => {
  let woke = 0;
  const GATEWAY = { idFromName: () => "id", get: () => ({ fetch: async () => { woke++; return new Response("{}"); } }) };
  assert.equal((await cronRoute(req("Bearer k"), { CRON_KEY: "k", GATEWAY }, "/api/__cron")).status, 200);
  assert.equal(woke, 1);
  await cronRoute(req("Bearer k"), { CRON_KEY: "k", GATEWAY, GATEWAY_OFF: "1" }, "/api/__cron");
  assert.equal(woke, 1);
});

test("Gateway Durable Object stays closed with GATEWAY_OFF=1", async () => {
  const { Gateway } = await import("../activity/gateway.mjs");
  let deleted = 0, set = 0;
  const storage = { get: async () => null, delete: async () => {}, getAlarm: async () => null, setAlarm: async () => { set++; }, deleteAlarm: async () => { deleted++; } };
  const g = new Gateway({ storage }, { DISCORD_BOT_TOKEN: "t", GATEWAY_OFF: "1" });
  let connected = 0; g.connect = async () => { connected++; };
  await g.ensure();
  assert.equal(connected, 0); assert.equal(set, 0); assert.equal(deleted, 1);
});
