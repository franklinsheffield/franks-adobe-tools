// The Living Server on the real Discord server (rules in src/live/setup.js). Run by hand only, by .github/workflows/live-server.yml:
//   plan       read only: what map, setup and cards would do, and which features are on
//   setup      makes the ping roles, three rooms and the weekly game night event, and saves their ids. Turns nothing on.
//   map        hides the ten Guild Halls and the quiet Wing rooms (nothing is deleted)   ·   map-undo shows them again
//   cards      posts (or edits) and pins the two button cards
//   on | off   switches features (FEATURES="dispatch,riddle" or "all")
//   unhang     takes the Exhibition's picture down
// Every mode can be run again safely. This repository is public, so the log names only the rooms it touches.
import { CONFIG_KEY, discord, FEATURES, GUILD } from "../src/live/core.js";
import { bare, flip, hideList, NEW_ROOMS, NIGHT, nightEvent, quietRooms, roomBody, showList } from "../src/live/setup.js";
import { PINGS, pingsPost } from "../src/live/pings.js";
import { startPost } from "../src/live/start.js";
import { nextNight } from "../src/live/night.js";
import { CLASSES } from "../activity/src/levels.js";
import { CHOOSE_CHANNEL, GAME_CHANNELS } from "../src/play-posts.js";

const mode = process.argv[2], MODES = ["plan", "setup", "map", "map-undo", "cards", "on", "off", "unhang"], env = process.env, guild = env.GUILD_ID || GUILD, dry = mode === "plan";
const stop = (m) => { console.error(m); process.exit(1); };
if (!MODES.includes(mode)) stop("usage: live-setup.js " + MODES.join("|"));
for (const k of ["DISCORD_BOT_TOKEN", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"]) if (!env[k]) stop(k + " missing");
if (!dry && env.CONFIRM !== "yes") stop("This changes the live server: run it with confirm = yes.");

// Discord, waiting out rate limits
const patient = async (url, o) => { for (let i = 0; i < 6; i++) { const r = await fetch(url, o); if (r.status !== 429) return r; const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.ceil((j.retry_after || 1) * 1000))); } return fetch(url, o); };
const bot = discord(env, patient), WHY = "The Living Server (approved by Frank)";
const api = async (method, path, body) => { const r = await bot.call(method, path, body, WHY); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
// the shared KV namespace, over Cloudflare's API
const CF = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/storage/kv/namespaces`, auth = { authorization: "Bearer " + env.CLOUDFLARE_API_TOKEN };
const ns = ((await fetch(CF + "?per_page=100", { headers: auth }).then((r) => r.json())).result || []).find((x) => x.title === "oracle-profiles"); if (!ns) stop("KV namespace oracle-profiles not found");
const kv = async (method, key, body) => { const r = await fetch(`${CF}/${ns.id}/values/${encodeURIComponent(key)}`, { method, headers: auth, body }); if (r.status === 404) return null; if (!r.ok) throw new Error(`KV ${method} ${key}: ${r.status}`); return method === "GET" ? r.json() : true; };
const cfg = { on: {}, ch: {}, roles: {}, ...((await kv("GET", CONFIG_KEY)) || {}) }, save = (c = cfg) => kv("PUT", CONFIG_KEY, JSON.stringify(c));

if (mode === "on" || mode === "off") {
  const { cfg: next, problems } = flip(cfg, String(env.FEATURES || "").split(/[\s,]+/).filter(Boolean), mode === "on"); if (problems.length) stop(problems.join("\n"));
  await save(next); console.log("On now:", FEATURES.filter((f) => next.on[f]).join(", ") || "nothing"); process.exit(0);
}
if (mode === "unhang") { await kv("DELETE", "exh:winner"); await kv("DELETE", "exh:img"); console.log("The frame is empty."); process.exit(0); }

const [chans, roles, me] = await Promise.all([api("GET", `/guilds/${guild}/channels`), api("GET", `/guilds/${guild}/roles`), api("GET", "/users/@me")]);
const roleId = (name) => (roles.find((r) => r.name === name) || {}).id, staff = roleId("Hierophant"); if (!staff) stop("staff role not found");
const keep = [guild, staff, ...roles.filter((r) => r.managed).map((r) => r.id)];

if (dry || mode === "map" || mode === "map-undo") {
  const back = mode === "map-undo", saved = cfg.hidden || [], rooms = back ? chans.filter((c) => saved.includes(c.id)) : quietRooms(chans, Date.now()); let n = 0; const done = new Set(saved);
  const jobs = [];
  for (const c of rooms) {
    const list = (back ? showList : hideList)(c.permission_overwrites || [], keep); if (!list) { if (!back && !saved.includes(c.id)) console.log(`skip ${c.name}: already hidden, or has its own rules`); continue; }
    jobs.push([c, list]); done.add(c.id);
  }
  if (!dry && !back && jobs.length) { cfg.hidden = [...done]; await save(); } // remembered first, so undo always knows; one write, as KV takes one a second per key
  for (const [c, list] of jobs) { console.log(`${back ? "show" : "hide"} ${c.name}`); n++; if (!dry) await api("PATCH", `/channels/${c.id}`, { permission_overwrites: list }); }
  if (back) { cfg.hidden = []; await save(); }
  console.log(`${n} rooms ${back ? "shown again" : dry ? "would be hidden" : "hidden"}`); if (!dry) process.exit(0);
}
if (dry || mode === "setup") {
  for (const p of PINGS) { let id = roleId(p.role); console.log(`role ${p.role}: ${id ? "exists" : "new"}`); if (!id && !dry) id = (await api("POST", `/guilds/${guild}/roles`, { name: p.role, permissions: "0", mentionable: false })).id; if (id) cfg.roles[p.key] = id; }
  const classRoles = Object.values(CLASSES).map((c) => roleId(c.name)).filter(Boolean);
  for (const r of NEW_ROOMS) {
    let c = chans.find((x) => x.type === r.type && x.name === r.name); console.log(`room ${r.name}: ${c ? "exists" : "new"}`);
    if (!c && !dry) { const parent = chans.find((x) => x.type === 4 && bare(x.name) === r.parent); if (!parent) stop(`category "${r.parent}" not found`); c = await api("POST", `/guilds/${guild}/channels`, roomBody(r, { guild, staff, bot: me.id, classRoles, parentId: parent.id })); }
    if (c) cfg.ch[r.key] = c.id;
  }
  const path = chans.find((c) => c.type === 0 && bare(c.name) === "your-path"); console.log(`your-path: ${path ? "found" : "MISSING"}`); if (path) cfg.ch.path = cfg.ch.intro = path.id;
  if (cfg.ch.dispatch) for (const k of ["riddle", "cup", "greatwork", "night", "exhibitvote"]) cfg.ch[k] = cfg.ch.dispatch;
  cfg.ch.voice = GAME_CHANNELS.voice; cfg.night = { ...NIGHT, ...(cfg.night || {}) };
  const start = nextNight(Date.now() + 3 * 864e5, cfg.night), ev = nightEvent(start, cfg.ch.voice), evs = await api("GET", `/guilds/${guild}/scheduled-events`), had = evs.find((e) => e.name === ev.name);
  console.log(`event "${ev.name}": ${had ? "exists" : "new, weekly from " + ev.scheduled_start_time}`); if (!dry) { if (!had) await api("POST", `/guilds/${guild}/scheduled-events`, ev); await save(); console.log("saved. Nothing is switched on by setup."); }
}
if (dry || mode === "cards") {
  for (const [ch, body, name] of [[cfg.ch.dispatch, pingsPost(), "Choose what you hear about"], [CHOOSE_CHANNEL, startPost(), "New here?"]]) {
    if (!ch) { console.log(`card "${name}": waits for setup`); continue; }
    const have = (await api("GET", `/channels/${ch}/messages?limit=50`)).find((m) => m.author.id === me.id && m.embeds[0] && m.embeds[0].title === body.embeds[0].title); console.log(`card "${name}": ${have ? "edit" : "new"}`); if (dry) continue;
    const m = have ? await api("PATCH", `/channels/${ch}/messages/${have.id}`, body) : await api("POST", `/channels/${ch}/messages`, { ...body, allowed_mentions: { parse: [] } });
    if (!m.pinned) await api("PUT", `/channels/${ch}/pins/${m.id}`);
  }
}
if (dry) console.log("On now:", FEATURES.filter((f) => cfg.on[f]).join(", ") || "nothing", "\nplan only, nothing changed");
