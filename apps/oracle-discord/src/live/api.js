// The Activity Worker's side: GET /api/live (everything the in-game page shows), POST /api/live/post (play by post) and
// GET /api/live/exhibit (the winning picture). worker.mjs signs the member in first; the picture is public.
import { isOn, loadConfig } from "./core.js";
import { cupKey, FIRST_DAY, seasonNo, seasonOf, standings } from "./cup.js";
import { workView } from "./greatwork.js";
import { pactOf } from "./partners.js";
import { myGames, openGames } from "./bypost.js";

export async function liveView(env, me, day) {
  const kv = env.PROFILES, cfg = await loadConfig(kv), id = String(me.id), on = Object.fromEntries(["cup", "greatwork", "partners", "bypost", "exhibition"].map((f) => [f, isOn(cfg, f)])), out = { on };
  if (on.cup) { const s = seasonOf(day < FIRST_DAY ? FIRST_DAY : day), doc = await kv.get(cupKey(s), "json"); out.cup = { season: seasonNo(s), started: day >= FIRST_DAY, houses: standings(doc), mine: (doc && doc.e[id] && doc.e[id].p) || 0, conch: await kv.get("cup:conch", "json") }; }
  if (on.greatwork) out.work = workView(await kv.get("gw", "json"));
  if (on.partners) { const p = await pactOf(kv, id); out.partners = p ? { names: p.m.filter((x) => x.id !== id).map((x) => x.n), streak: p.streak, best: p.best, paused: p.paused } : null; }
  if (on.bypost) out.post = { mine: await myGames(env, id), open: await openGames(kv, id) };
  if (on.exhibition) out.exhibit = await kv.get("exh:winner", "json");
  return out;
}
export async function exhibitImage(env) {
  const r = await env.PROFILES.getWithMetadata("exh:img", "arrayBuffer"); if (!r || !r.value) return new Response("Not found", { status: 404 });
  return new Response(r.value, { headers: { "content-type": (r.metadata && r.metadata.type) || "image/png", "x-content-type-options": "nosniff", "cache-control": "public, max-age=3600" } });
}
