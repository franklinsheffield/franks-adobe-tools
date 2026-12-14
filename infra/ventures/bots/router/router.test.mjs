import test from "node:test";
import assert from "node:assert/strict";
import { route } from "./router.mjs";
test("router sends /oracle to the bot (prefix stripped) and the rest to the Chamber", () => {
  assert.deepEqual(route(new URL("https://b/oracle")), { to: "BOT", path: "/" });
  assert.deepEqual(route(new URL("https://b/oracle/x")), { to: "BOT", path: "/x" });
  assert.deepEqual(route(new URL("https://h/api/daily/x")), { to: "CHAMBER", path: "/api/daily/x" });
  assert.deepEqual(route(new URL("https://h/oraclex")), { to: "CHAMBER", path: "/oraclex" });
});
