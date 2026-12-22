// The bot Worker's side: every "live:" button, menu and form. Returns a Discord interaction response, or null if it isn't ours.
import { discord, GUILD, isOn, loadConfig } from "./core.js";
import { togglePing } from "./pings.js";
import { toggleMoments } from "./moments.js";
import { answerRiddle } from "./riddle.js";
import { introModal, startReply, stepsOf, submitIntro } from "./start.js";
import { accept, invite, leave, partnersReply } from "./partners.js";
import { castVote } from "./exhibition.js";

const quiet = (data) => ({ type: 4, data: { flags: 64, allowed_mentions: { parse: [] }, ...(typeof data === "string" ? { content: data } : data) } });
const NEEDS = { ping: "pings", mom: "moments", rid: "riddle", start: "start", intro: "start", sp: "partners", exh: "exhibition" };
export async function liveInteraction(env, it, { now = Date.now(), fetchImpl = fetch } = {}) {
  const id = String((it.data && it.data.custom_id) || ""); if (![3, 5].includes(it.type) || !id.startsWith("live:")) return null;
  const [, what, a, b] = id.split(":"), user = (it.member && it.member.user) || it.user || {}, kv = env.PROFILES, cfg = await loadConfig(kv);
  if (!kv || !user.id || !NEEDS[what] || !isOn(cfg, NEEDS[what])) return quiet("That isn't open right now.");
  const api = discord(env, fetchImpl), me = String(user.id);
  if (what === "ping") return quiet(await togglePing({ cfg, api, it, key: a, guild: env.GUILD_ID || GUILD }));
  if (what === "mom") return quiet((await toggleMoments(kv, me)) ? "🔔 Your moments are **on**: the server hears when you level up." : "🔕 Your moments are **off**: nothing about you is announced.");
  if (what === "rid") return quiet(await answerRiddle(kv, a, me, +b, now));
  if (what === "start") return quiet(startReply(await stepsOf(kv, me)));
  if (what === "intro" && it.type === 3) return { type: 9, data: introModal() };
  if (what === "intro") return quiet(await submitIntro({ kv, cfg, api, user, raw: ((it.data.components || []).flatMap((r) => r.components || []).find((c) => c.custom_id === "line") || {}).value }));
  if (what === "exh") return quiet(await castVote(kv, a, me, +((it.data.values || [])[0])));
  if (a === "ask") { const to = (it.data.values || [])[0], u = to && it.data.resolved && it.data.resolved.users && it.data.resolved.users[to]; return quiet(await invite({ kv, api, from: user, to: u })); }
  if (a === "yes") return quiet(await accept({ kv, api, me: user, from: b }));
  if (a === "leave") return quiet(await leave(kv, me));
  return quiet(await partnersReply(kv, me));
}
