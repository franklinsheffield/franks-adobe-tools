import test from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../worker/index.js";

test("oracle dispatch uses the self-hosted job runner when JOB_URL is set", async () => {
  const calls = []; const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return { status: 202 }; };
  try {
    await dispatch({ JOB_URL: "http://runner:8090/jobs/oracle", JOB_KEY: "k" }, { command: "iching", token: "t" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://runner:8090/jobs/oracle");
    assert.equal(JSON.parse(calls[0].init.body).inputs.command, "iching");
  } finally { globalThis.fetch = real; }
});
