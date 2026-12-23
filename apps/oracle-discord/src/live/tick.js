// The Living Server's clock: the Activity Worker's 10-minute cron calls tick(). Each morning job marks itself done for the
// day only after it worked, so a failed post is tried again at the next tick and a finished one never repeats.
import { addDays, dayKey, dayMs, discord, GUILD, isMorning, isOn, loadConfig } from "./core.js";
import { runDispatch } from "./dispatch.js";
import { runRiddle } from "./riddle.js";
import { runPulse } from "./pulse.js";
import { closePost, cupKey, cupPost, FIRST_DAY, runsOf, seasonOf, settleCup } from "./cup.js";
import { advance, finishedPost, WORKS, workPost } from "./greatwork.js";
import { settlePartners } from "./partners.js";
import { runNight } from "./night.js";
import { runExhibition } from "./exhibition.js";

export async function tick(env, now = Date.now(), fetchImpl = fetch) {
  const kv = env.PROFILES, cfg = await loadConfig(kv), did = []; if (!kv || !Object.values(cfg.on).some(Boolean)) return did;
  const api = discord(env, fetchImpl), guild = env.GUILD_ID || GUILD, day = dayKey(now), yday = addDays(day, -1), monday = new Date(dayMs(day)).getUTCDay() === 1;
  const attempt = async (name, fn) => { try { const r = await fn(); if (r) did.push(name + (typeof r === "string" ? ":" + r : "")); return r; } catch (e) { console.error("live " + name, String((e && e.message) || e)); return null; } };
  if (isOn(cfg, "night")) await attempt("night", () => runNight({ kv, cfg, api, now }));
  if (!isMorning(now)) return did;

  const key = "live:done:" + day, done = (await kv.get(key, "json")) || {};
  const once = async (name, on, fn) => { if (!on || done[name]) return; if (await attempt(name, fn)) { done[name] = 1; await kv.put(key, JSON.stringify(done), { expirationTtl: 60 * 60 * 24 * 3 }); } };
  const counts = ["cup", "greatwork", "partners"].some((f) => isOn(cfg, f)) && !["cup", "greatwork", "partners"].every((f) => !isOn(cfg, f) || done["settle-" + f]) ? await runsOf(kv, yday) : null;

  await once("settle-partners", isOn(cfg, "partners") && counts, async () => { await settlePartners({ kv, day: yday, runs: counts.runs }); return true; });
  await once("settle-cup", isOn(cfg, "cup") && counts, async () => {
    const { closed } = await settleCup({ kv, day: yday, runs: counts.runs });
    if (closed) await kv.put("cup:announce", JSON.stringify(closed)); return true; });
  await once("cup-closed", isOn(cfg, "cup") && done["settle-cup"], async () => { const c = await kv.get("cup:announce", "json"); if (!c) return true; const ok = (await api.post(cfg.ch.cup, closePost(c))).ok; if (ok) await kv.delete("cup:announce"); return ok; });
  await once("cup-card", isOn(cfg, "cup") && done["settle-cup"] && monday && yday >= FIRST_DAY, async () => { const s = seasonOf(yday); return (await api.post(cfg.ch.cup, cupPost(s, await kv.get(cupKey(s), "json"), await kv.get("cup:conch", "json"), { role: cfg.roles.cup }), [cfg.roles.cup])).ok; });
  await once("settle-greatwork", isOn(cfg, "greatwork") && counts, async () => {
    const had = await kv.get("gw", "json"), { doc, finished } = advance(had, yday, counts.count, now); await kv.put("gw", JSON.stringify(doc)); if (finished) await kv.put("gw:announce", finished.id); return true; });
  await once("work-card", isOn(cfg, "greatwork") && done["settle-greatwork"], async () => { // a finished work, the very first one, and each Thursday
    const id = await kv.get("gw:announce"), doc = (await kv.get("gw", "json")) || { i: 0, n: 0 }, w = WORKS[doc.i], ch = cfg.ch.greatwork || cfg.ch.path;
    if (id) { const r = await api.post(ch, finishedPost(WORKS.find((x) => x.id === id), w)); if (r.ok) await kv.delete("gw:announce"); return r.ok; }
    const first = !(await kv.get("gw:hello")); if (!w || !(first || new Date(dayMs(day)).getUTCDay() === 4)) return true;
    const r = await api.post(ch, workPost(w, doc.n)); if (r.ok && first) await kv.put("gw:hello", "1"); return r.ok; });
  await once("dispatch", isOn(cfg, "dispatch"), () => runDispatch({ kv, cfg, api, day }));
  await once("riddle", isOn(cfg, "riddle"), () => runRiddle({ kv, cfg, api, day }));
  await once("pulse", isOn(cfg, "pulse") && monday, () => runPulse({ kv, api, guild, day }));
  if (isOn(cfg, "exhibition") && +day.slice(8) <= 12) await attempt("exhibition", () => runExhibition({ kv, cfg, api, day, guild, fetchImpl }));
  return did;
}
