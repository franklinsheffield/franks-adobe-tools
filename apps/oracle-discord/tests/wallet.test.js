// One Essence (activity/src/wallet.js + the Chamber Worker's /api/wallet, /api/wallet/grant, /api/pass, daily pass expiry).
import { test } from "node:test";
import assert from "node:assert/strict";
import { settle, buyPass, expired, validGrant, PASSES, sourceName } from "../activity/src/wallet.js";
import { merge } from "../activity/src/game.js";
import chamber, { scholarPoints, walletCredits, grantCredit, buyPassFor, expirePasses } from "../activity/worker.mjs";

const kv = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), put: async (k, v) => m.set(k, v), m }; };
const ok = (body) => new Response(JSON.stringify(body), { status: 200 });

test("credits pay only what is new, and a growing total pays the difference", () => {
  let r = settle({ "scholars-path": 40, "trial:t1": 375 }, {});
  assert.equal(r.add, 415); assert.deepEqual(r.credited, { "scholars-path": 40, "trial:t1": 375 });
  r = settle({ "scholars-path": 40, "trial:t1": 375 }, r.credited); assert.equal(r.add, 0);
  r = settle({ "scholars-path": 55, "trial:t1": 375 }, r.credited); assert.equal(r.add, 15); assert.equal(r.lines[0].key, "scholars-path");
  assert.equal(settle({ x: -5, y: "abc" }, {}).add, 0);
  assert.equal(sourceName("scholars-path"), "Scholar's Path"); assert.equal(sourceName("trial:q1"), "the Arcade Trial");
});

test("a pass costs Essence, extends from its end, and refuses when short", () => {
  const p = { essence: 700 }, now = Date.UTC(2026, 11, 1);
  const a = buyPass(p, "pixel-scape", now); assert.ok(a.ok); assert.equal(p.essence, 400); assert.equal(a.until, now + 30 * 86400000);
  const b = buyPass(p, "pixel-scape", now); assert.equal(b.until, now + 60 * 86400000);
  const c = buyPass({ essence: 10 }, "pixel-scape", now); assert.equal(c.ok, false); assert.match(c.error, /300/);
  assert.equal(PASSES["pixel-scape"].cost, 300);
  assert.deepEqual(expired({ a: 5, b: 50 }, 10), ["a"]);
});

test("merge keeps credited and passes from both copies", () => {
  const a = { readings: 9, credited: { "scholars-path": 10 }, passes: {} }, b = { readings: 2, credited: { "scholars-path": 40 }, passes: { "pixel-scape": 99 } };
  const m = merge(a, b); assert.equal(m.readings, 9); assert.equal(m.credited["scholars-path"], 40); assert.equal(m.passes["pixel-scape"], 99);
});

test("grants: valid keys only, each paid once, Scholar's Path key reserved", async () => {
  const env = { PROFILES: kv() };
  assert.equal(validGrant({ userId: "1234567", key: "scholars-path", amount: 5 }), false);
  assert.equal(validGrant({ userId: "1234567", key: "trial:q1", amount: 1.5 }), false);
  assert.deepEqual(await grantCredit(env, { userId: "1234567", key: "trial:q1", amount: 750 }), { ok: true, fresh: true });
  assert.deepEqual(await grantCredit(env, { userId: "1234567", key: "trial:q1", amount: 999 }), { ok: true, fresh: false });
  assert.deepEqual(await walletCredits(env, "1234567"), { "trial:q1": 750 });
  const deny = await chamber.fetch(new Request("https://x/api/wallet/grant", { method: "POST", body: "{}" }), { PROFILES: kv(), WALLET_KEY: "k" });
  assert.equal(deny.status, 403);
  const yes = await chamber.fetch(new Request("https://x/api/wallet/grant", { method: "POST", headers: { "x-wallet-key": "k" }, body: JSON.stringify({ userId: "1234567", key: "trial:q2", amount: 375 }) }), { PROFILES: kv(), WALLET_KEY: "k" });
  assert.equal(yes.status, 200);
});

test("Scholar's Path points come from Airtable, cached an hour, and feed the House gate key", async () => {
  const env = { PROFILES: kv(), AIRTABLE_TOKEN: "t" }; let calls = 0;
  const f = async (url, o) => { calls++; assert.match(url, /api\.airtable\.com\/v0\/appvyWc7chBbKdt6P\/tblAMCtKSeGzB4L0s/); assert.equal(o.headers.authorization, "Bearer t");
    return ok({ records: [{ fields: { fldesYdggzAXYxxSv: "977889496987238490", fldREwFg1NDvE2ZiV: 55 } }] }); };
  assert.equal(await scholarPoints(env, "977889496987238490", f, 1000), 55);
  assert.equal(await scholarPoints(env, "977889496987238490", f, 2000), 55); assert.equal(calls, 1, "cached");
  assert.equal(await env.PROFILES.get("scholar:977889496987238490"), 55);
  assert.equal(await scholarPoints(env, "111111", f, 3000), 0);
  assert.deepEqual(await walletCredits(env, "977889496987238490", f), { "scholars-path": 55 });
  assert.equal(await scholarPoints({ PROFILES: kv() }, "977889496987238490", f), 0, "no token, no points");
});

test("buying a pass spends from the saved copy, gives the role, and only then saves", async () => {
  const env = { PROFILES: kv(), DISCORD_BOT_TOKEN: "bot" }, seen = [];
  await env.PROFILES.put("progress:42424242", JSON.stringify({ v: 1, essence: 350 }));
  const f = async (url, o) => { seen.push([o.method, url]); return new Response(null, { status: 204 }); };
  const r = await buyPassFor(env, "42424242", "pixel-scape", "1530029383404884069", f, 1000);
  assert.ok(r.ok); assert.equal(r.progress.essence, 50);
  assert.deepEqual(seen[0], ["PUT", "https://discord.com/api/v10/guilds/1530029383404884069/members/42424242/roles/1575316203621060638"]);
  assert.equal((await env.PROFILES.get("progress:42424242")).essence, 50);
  assert.equal((await env.PROFILES.get("passes:pixel-scape"))["42424242"], r.until);
  const fail = await buyPassFor({ PROFILES: kv(), DISCORD_BOT_TOKEN: "bot" }, "42424242", "pixel-scape", "1530029383404884069", f);
  assert.equal(fail.ok, false);
  const env2 = { PROFILES: kv(), DISCORD_BOT_TOKEN: "bot" }; await env2.PROFILES.put("progress:7777777", JSON.stringify({ v: 1, essence: 400 }));
  const bad = await buyPassFor(env2, "7777777", "pixel-scape", "1530029383404884069", async () => new Response("", { status: 403 }));
  assert.equal(bad.ok, false); assert.equal((await env2.PROFILES.get("progress:7777777")).essence, 400, "role failed, nothing spent");
});

test("daily expiry takes the role back unless the member is boosting", async () => {
  const env = { PROFILES: kv(), DISCORD_BOT_TOKEN: "bot" }, seen = [];
  await env.PROFILES.put("passes:pixel-scape", JSON.stringify({ _guild: "1530029383404884069", "11111111": 5, "22222222": 5, "33333333": 9e15 }));
  const f = async (url, o = {}) => { seen.push([o.method || "GET", url]); if ((o.method || "GET") === "GET") return ok({ premium_since: url.endsWith("22222222") ? "2026-11-01T00:00:00Z" : null }); return new Response(null, { status: 204 }); };
  const out = await expirePasses(env, f, 100);
  assert.deepEqual(out, { removed: 1, kept: 1 });
  assert.ok(seen.some(([m, u]) => m === "DELETE" && u.includes("/members/11111111/roles/1575316203621060638")));
  assert.deepEqual(Object.keys(await env.PROFILES.get("passes:pixel-scape")).sort(), ["33333333", "_guild"]);
});

test("/api/wallet and /api/pass need a signed-in member", async () => {
  const e = { PROFILES: kv(), ASSETS: { fetch: () => new Response("") } };
  assert.equal((await chamber.fetch(new Request("https://x/api/wallet"), e)).status, 401);
  assert.equal((await chamber.fetch(new Request("https://x/api/pass", { method: "POST", body: "{}" }), e)).status, 401);
});
