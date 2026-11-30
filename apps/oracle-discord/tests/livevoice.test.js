import { test } from "node:test";
import assert from "node:assert/strict";
import { liveJob, overCap, LIVE_MAX } from "../activity/src/livevoice.js";
import { planFor, lineKey } from "../activity/src/voicebank.js";

test("live voice: known roles only, short lines only, and the member's name is never sent or spoken", () => {
  assert.ok(liveJob({ role: "nobody:x", tpl: "Hi." }).error);
  assert.ok(liveJob({ role: "oracle:oracle-warm", tpl: "x".repeat(LIVE_MAX + 1) }).error);
  const j = liveJob({ role: "persona:pirate", tpl: "Ahoy, {name}. [laughs] The Tower is up." });
  assert.equal(j.text, "Ahoy, matey. The Tower is up."); assert.match(j.key, /^tts:persona:pirate:/);
});

test("live voice caps: the server's month and one member's day", () => {
  assert.equal(overCap(100, { month: 0, day: 0 }), null);
  assert.equal(overCap(100, { month: 39950, day: 0 }), "month");
  assert.equal(overCap(100, { month: 0, day: 3950 }), "day");
  assert.equal(overCap(100, { month: 0, day: 0 }, { month: 50 }), "month");
});

test("a line is planned as recordings plus live parts in order", () => {
  const M = { "oracle:x": [lineKey("Return when the question changes.")] };
  const plan = planFor(["oracle:x"], "There. Do you see it? Six of Swords. Return when the question changes.", "Ada", M);
  assert.deepEqual(plan, [{ live: "There. Do you see it? Six of Swords." }, { url: `voice/oracle-x/${M["oracle:x"][0]}.mp3` }]);
  assert.deepEqual(planFor(["oracle:x"], "Hello, Ada.", "Ada", M), [{ live: "Hello, {name}." }]);
});

test("the Worker voices a missing line once, keeps it, serves it by GET, and stops at the cap", async () => {
  const { default: worker } = await import("../activity/worker.mjs");
  const kv = new Map(), calls = [];
  const PROFILES = { get: async (k, t) => { const v = kv.get(k); if (v == null) return null; if (t === "arrayBuffer") return v; if (t === "stream") return { cancel() {} }; return v; },
    put: async (k, v) => { kv.set(k, v); } };
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { calls.push(String(u));
    if (String(u).includes("users/@me")) return new Response(JSON.stringify({ id: "42" }));
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } }); };
  try {
    const env = { PROFILES, ELEVENLABS_KEY: "k", TTS_MONTH_CHARS: "60" };
    const post = (tpl) => worker.fetch(new Request("https://x/api/voice", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ role: "oracle:oracle-warm", tpl }) }), env);
    const r = await post("The cards are cold tonight, {name}."); const j = await r.json();
    assert.equal(r.status, 200); assert.match(j.url, /^api\/voice\/oracle-oracle-warm\/\w+\.mp3$/);
    assert.equal(calls.filter((u) => u.includes("elevenlabs")).length, 1);
    assert.doesNotMatch(calls.join(" "), /Ada/);
    await post("The cards are cold tonight, {name}."); // kept: no second charge
    assert.equal(calls.filter((u) => u.includes("elevenlabs")).length, 1);
    const g = await worker.fetch(new Request("https://x/" + j.url), env); assert.equal(g.status, 200); assert.equal(g.headers.get("content-type"), "audio/mpeg");
    const c = await post("A brand new line that is long enough to go over the small cap here."); assert.equal(c.status, 429);
  } finally { globalThis.fetch = real; }
});
