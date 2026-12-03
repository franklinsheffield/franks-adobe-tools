import { test } from "node:test";
import assert from "node:assert/strict";
import { helloLine } from "../activity/src/welcome.js";
import { BOOSTER_HELLO } from "../activity/src/boost.js";

const welcomes = (s) => (s.match(/\bwelcom/gi) || []).length;

test("a returning member is welcomed once, never twice", () => {
  const twice = helloLine("Welcome back to the chamber, Frank. The ball is warm. What would you know?", { back: true, rank: "Adept" });
  assert.equal(welcomes(twice), 1); assert.match(twice, /Good to see you, Adept\./);
  const once = helloLine("Sit, Frank. Choose where we dip our hands.", { back: true, rank: "Adept", streak: "3 days in a row now… the stars notice." });
  assert.equal(once, "Sit, Frank. Choose where we dip our hands. Welcome back, Adept. 3 days in a row now… the stars notice.");
  assert.equal(helloLine("Welcome to the lab, Frank.", { back: false, rank: "Adept" }), "Welcome to the lab, Frank.");
});

test("the booster hello that follows her greeting never says welcome", () => {
  for (const l of BOOSTER_HELLO) assert.equal(welcomes(l), 0, l);
});
