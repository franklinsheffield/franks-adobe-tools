import test from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../worker/index.mjs";

test("dispatch posts to the self-hosted job runner when JOB_URL is set", async () => {
  const calls = []; const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return { status: 202 }; };
  try {
    await dispatch({ JOB_URL: "http://runner:8090/jobs/terrain", JOB_KEY: "k" }, { place: "Phoenix", token: "t" });
    assert.equal(calls[0].url, "http://runner:8090/jobs/terrain");
    assert.equal(calls[0].init.headers.authorization, "Bearer k");
    assert.deepEqual(JSON.parse(calls[0].init.body), { inputs: { place: "Phoenix", token: "t" } });
    globalThis.fetch = async () => ({ status: 503 });
    await assert.rejects(dispatch({ JOB_URL: "http://x", JOB_KEY: "k" }, {}), /503/);
  } finally { globalThis.fetch = real; }
});
