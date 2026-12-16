// The Green Key's server side (greenkey.js), shared by the Worker (/api/gkey) and the Gateway listener (gateway.mjs).
// KV "gkey:<id>" = { door, read, make, play } (when each step was found); KV "half:<id>" = { at } once the word is spoken.
import { STEPS, MIN_LEVEL, letterFor, wordFor, canonKey, greenToday, nextStep, lanternFor, LANTERN_COST } from "./greenkey.js";
import { levelOf } from "./levels.js";

const keyOf = (env) => env.ORACLE_KEY || env.WALLET_KEY || "";
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
/** Wins against other members in the saved progress (rivals.js record: g[game].p = [w, l, d]). */
export const peopleWins = (p = {}) => Object.values(((p.rooms || {}).record || {}).g || {}).reduce((n, x) => n + ((x && Array.isArray(x.p) && Number(x.p[0])) || 0), 0);
export const levelFor = (env, userId, p = {}) => levelOf({ ...p, grant: Math.max(Number(parse(env.LEVEL_GRANTS, {})[userId]) || 0, Number(p.grant) || 0), ring: null });

/** Mark one step found (idempotent). Returns true when it is new. */
export async function gkeyMark(env, userId, step, now = Date.now()) {
  if (!env.PROFILES || !STEPS.some((s) => s.id === step) || !/^\d{5,25}$/.test(String(userId))) return false;
  const k = "gkey:" + userId, st = (await env.PROFILES.get(k, "json")) || {};
  if (st[step]) return false; st[step] = now; await env.PROFILES.put(k, JSON.stringify(st)); return true;
}
/** { steps, letters (found steps only), half, level }. Picks up a member win from the saved progress on the way. */
export async function gkeyState(env, userId) {
  const p = (await env.PROFILES.get("progress:" + userId, "json")) || {}, level = levelFor(env, userId, p);
  let st = (await env.PROFILES.get("gkey:" + userId, "json")) || {};
  if (level >= MIN_LEVEL && !st.play && peopleWins(p) > 0) { await gkeyMark(env, userId, "play"); st = { ...st, play: Date.now() }; }
  const half = await env.PROFILES.get("half:" + userId, "json"), letters = {};
  if (keyOf(env)) for (const s of STEPS) if (st[s.id]) letters[s.id] = await letterFor(keyOf(env), userId, s.id);
  const litAt = (await env.PROFILES.get("gkey-lit:" + userId, "json")) || {}, lit = {};
  for (const s of STEPS) if (litAt[s.id]) lit[s.id] = lanternFor(s.id, userId);
  return { steps: st, letters, lit, half: !!(half && half.at), level };
}
/** The Lantern: 💎 LANTERN_COST from the saved progress (the client saves first, then takes the returned progress,
 *  like a pass), lights the next unfound step. A step already lit costs nothing. KV "gkey-lit:<id>" = { step: at }. */
export async function gkeyLantern(env, userId, now = Date.now()) {
  const key = "progress:" + userId, p = await env.PROFILES.get(key, "json");
  if (!p || p.v !== 1) return { ok: false, status: 401, error: "Sign in first." };
  if (levelFor(env, userId, p) < MIN_LEVEL) return { ok: false, status: 403, error: "Not yet." };
  const s = await gkeyState(env, userId), step = nextStep(s.steps);
  if (s.half || !step) return { ok: false, status: 409, error: "Nothing left to light. Speak the word." };
  if (s.lit[step]) return { ok: true, fresh: false, step, where: s.lit[step] };
  if ((p.essence || 0) < LANTERN_COST) return { ok: false, status: 402, error: `A Lantern costs 💎 ${LANTERN_COST}. You have 💎 ${p.essence || 0}.` };
  p.essence -= LANTERN_COST; await env.PROFILES.put(key, JSON.stringify(p));
  const lk = "gkey-lit:" + userId, litAt = (await env.PROFILES.get(lk, "json")) || {};
  litAt[step] = now; await env.PROFILES.put(lk, JSON.stringify(litAt));
  return { ok: true, fresh: true, step, where: lanternFor(step, userId), progress: p };
}
/** Step 1, claimed by the Chamber: level 4+, and today is the member's green day (UTC, checked here too). */
export async function gkeyDoor(env, userId, now = new Date()) {
  const p = (await env.PROFILES.get("progress:" + userId, "json")) || {};
  if (levelFor(env, userId, p) < MIN_LEVEL) return { ok: false, status: 403, error: "Not yet." };
  if (!greenToday(userId, now)) return { ok: false, status: 409, error: "The eye isn't green today." };
  await gkeyMark(env, userId, "door", now.getTime()); return { ok: true, ...(await gkeyState(env, userId)) };
}
export const HALF_NOTE = "🗝️ The Watcher saw you. Read, made, played, and spoke the word. You're half in the act now: no longer only the audience.\n\n" +
  "There's a Dressing Room backstage, and a green door past it. Tell no one.";
/** Step 5: the four letters in order. Records the ½ once; dm(text) sends the private note (Worker or Gateway). */
export async function gkeySpeak(env, userId, word, dm = null, now = Date.now()) {
  if (!keyOf(env)) return { ok: false, status: 503, error: "The Watcher is asleep. Try later." };
  const s = await gkeyState(env, userId);
  if (s.half) return { ok: true, fresh: false, half: true };
  if (STEPS.some((x) => !s.steps[x.id])) return { ok: false, status: 403, error: "You haven't gathered every letter yet." };
  if (canonKey(word) !== (await wordFor(keyOf(env), userId))) return { ok: false, status: 400, error: "The Watcher doesn't know that word." };
  await env.PROFILES.put("half:" + userId, JSON.stringify({ at: now }));
  const sent = dm ? await dm(HALF_NOTE).catch(() => false) : false;
  return { ok: true, fresh: true, half: true, dm: !!sent };
}
