import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { jobEnv } = createRequire(import.meta.url)("../scripts/render-helper.js");

test("render helper maps runner inputs onto job.js env with the workflow defaults", () => {
  const env = jobEnv({ token: "t", place: "Phoenix", user: "frank" }, { DISCORD_APP_ID: "app", PATH: "/bin" }, "/chrome");
  assert.equal(env.TOKEN, "t"); assert.equal(env.PLACE, "Phoenix"); assert.equal(env.SIZE, "10");
  assert.equal(env.VIEW, "oblique"); assert.equal(env.FORMAT, "both"); assert.equal(env.RELIEF, "auto");
  assert.equal(env.DISCORD_APP_ID, "app"); assert.equal(env.CHROMIUM_PATH, "/chrome"); assert.equal(env.PATH, "/bin");
});
