// Essence by text (activity/src/gifts.js + gateway.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { parse, handle, toAmount, CONFIRM_OVER } from "../activity/src/gifts.js";
import { intentsFor } from "../activity/gateway.mjs";
import { settle } from "../activity/src/wallet.js";

const BOT = "999990000011111", FRANK = "111110000011111", MIRA = "222220000022222", JUNO = "333330000033333";

test("parser reads the forgiving forms", () => {
  const g = (t) => parse(t, BOT);
  assert.deepEqual(g(`<@${MIRA}> +500 essence`), { kind: "grant", amount: 500, users: [MIRA], name: "" });
  assert.equal(g(`give <@${MIRA}> 1,000 essence`).amount, 1000);
  assert.equal(g(`+2k 💎 <@${MIRA}>`).amount, 2000);
  assert.equal(g(`💎250 to <@!${MIRA}>`).amount, 250);
  assert.equal(g(`<@${BOT}> <@${MIRA}> +2.5k Essence`).amount, 2500);
  assert.deepEqual(g(`+100 gems <@${MIRA}> <@${JUNO}> <@${MIRA}>`).users, [MIRA, JUNO]);
  assert.deepEqual(g(`award Mira 300 essence`), { kind: "grant", amount: 300, users: [], name: "Mira" });
  assert.equal(g(`give 40 essence to Star Child`).name, "Star Child");
  assert.deepEqual(g(`+75 essence ${MIRA}`).users, [MIRA]);
  assert.equal(g("yes").kind, "yes");
  assert.equal(g(`<@${BOT}> Yes!`).kind, "yes");
  assert.equal(g("cancel").kind, "no");
  assert.equal(g("essence log").kind, "log");
  assert.deepEqual(g(`add granter <@${JUNO}>`), { kind: "granter", op: "add", users: [JUNO] });
  assert.equal(g(`<@${MIRA}> -500 essence`).kind, "take");
  assert.equal(toAmount("1,250", ""), 1250);
});

test("parser ignores chatter", () => {
  for (const t of [`<@${MIRA}> you have 500 essence?`, "I spent 300 essence today", `<@${MIRA}> +5 points`, "lol", "", `+500 <@${MIRA}>`, "give it 500 tries"])
    assert.equal(parse(t, BOT), null, t);
});

function rig(over = {}) {
  const said = [], dms = [], credits = {}, log = [], pend = {};
  const io = {
    botId: BOT, owner: FRANK, granters: [], extraGranters: [], now: 1e12,
    reply: async (t) => { said.push(t); }, dm: async (id, t) => { dms.push([id, t]); },
    findMember: async (n) => (n.toLowerCase() === "mira" ? [{ id: MIRA, bot: false }] : n === "Sam" ? [{ id: "1" }, { id: "2" }] : []),
    credit: async ({ userId, key, amount }) => { const d = (credits[userId] = credits[userId] || {}); if (d[key] != null) return { ok: true, fresh: false }; d[key] = amount; return { ok: true, fresh: true }; },
    log: async (e) => { log.unshift(e); }, readLog: async (n) => log.slice(0, n), setGranters: async (ids) => { io.extraGranters = ids; },
    pending: { get: async (k) => pend[k], set: async (k, v) => { pend[k] = v; }, del: async (k) => { delete pend[k]; } }, ...over,
  };
  return { io, said, dms, credits, log };
}
const msg = (content, o = {}) => ({ id: String(o.id || 555), channel_id: "777", guild_id: o.dm ? undefined : "1530029383404884069", author: { id: o.by || FRANK }, content, mentions: o.mentions || [] });

test("only the owner (and named granters) can give", async () => {
  const r = rig();
  assert.equal((await handle(msg(`<@${MIRA}> +500 essence`, { by: MIRA }), r.io)).ignored, true);
  assert.deepEqual(r.credits, {}); assert.equal(r.said.length, 0);
  await handle(msg(`<@${MIRA}> +500 essence`), r.io);
  assert.equal(r.credits[MIRA]["gift:555:" + MIRA], 500);
  assert.match(r.said[0], /\+500 Essence/);
  // the game pays it once
  assert.equal(settle(r.credits[MIRA], {}).add, 500);
  // a repeat of the same message pays nothing
  await handle(msg(`<@${MIRA}> +500 essence`), r.io);
  assert.equal(r.log.length, 1); assert.match(r.said[1], /Already sent/);
  // granters
  await handle(msg(`add granter <@${JUNO}>`), r.io);
  r.io.granters = r.io.extraGranters;
  await handle(msg(`<@${MIRA}> +20 essence`, { by: JUNO, id: 556 }), r.io);
  assert.equal(r.credits[MIRA]["gift:556:" + MIRA], 20);
  assert.equal((await handle(msg(`add granter <@${MIRA}>`, { by: JUNO }), r.io)).denied, true);
});

test("big gifts wait for yes; no cancels", async () => {
  const r = rig();
  const out = await handle(msg(`<@${MIRA}> <@${JUNO}> +3000 essence`), r.io);
  assert.equal(out.pending, 6000); assert.ok(6000 > CONFIRM_OVER);
  assert.deepEqual(r.credits, {});
  await handle(msg("yes", { id: 600 }), r.io);
  assert.equal(r.credits[MIRA]["gift:555:" + MIRA], 3000);
  assert.equal(r.credits[JUNO]["gift:555:" + JUNO], 3000);
  await handle(msg(`<@${MIRA}> +9000 essence`, { id: 601 }), r.io);
  await handle(msg("no", { id: 602 }), r.io);
  assert.equal(r.credits[MIRA]["gift:601:" + MIRA], undefined);
  assert.equal((await handle(msg("yes", { id: 603 }), r.io)).ignored, true);
  // stale confirmations drop
  await handle(msg(`<@${MIRA}> +9000 essence`, { id: 604 }), r.io);
  r.io.now += 11 * 60000;
  assert.equal((await handle(msg("yes", { id: 605 }), r.io)).expired, true);
});

test("limits, bots, takes, and DM name lookup", async () => {
  const r = rig();
  assert.ok((await handle(msg(`<@${MIRA}> +200000 essence`), r.io)).error);
  assert.equal((await handle(msg(`<@${BOT}2> +5 essence`, { mentions: [{ id: BOT + "2", bot: true }] }), r.io)).error, "bot");
  assert.equal((await handle(msg(`<@${MIRA}> -50 essence`), r.io)).took, false);
  const d = await handle(msg("give Mira 40 essence", { dm: true, id: 700 }), r.io);
  assert.equal(d.sent, 1); assert.equal(r.credits[MIRA]["gift:700:" + MIRA], 40);
  assert.equal(r.dms[0][0], MIRA);
  assert.equal((await handle(msg("give Sam 40 essence", { dm: true, id: 701 }), r.io)).error, "who");
  assert.equal((await handle(msg("give Nobody 40 essence", { dm: true, id: 702 }), r.io)).error, "who");
});

test("gateway asks for message content only when allowed", () => {
  assert.equal(intentsFor(true), 1 | 512 | 4096 | 32768);
  assert.equal(intentsFor(false), 1 | 512 | 4096);
});
