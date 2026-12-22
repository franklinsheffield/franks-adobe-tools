// Oracle Chamber Activity Worker: serves the Chamber (static build in dist/) and two small APIs.
//   POST /api/token   { code } -> { access_token }   (Discord sign-in; the client secret stays here)
//   DELETE /api/profile  Bearer <access_token> -> { ok } (removes the saved /profile)
//   GET  /api/profile  Bearer <access_token> -> { profile } (the member's own saved /profile, opened with ORACLE_KEY)
//   GET/PUT /api/progress  Bearer <access_token> -> { progress }  (the Chamber game layer: codex, streak, unlocks)
//   GET/POST /api/daily/<game>  Bearer <access_token> -> today's shared daily-challenge board (src/daily.js)
//   POST /api/share  Bearer <access_token> { channelId, title, lines, color } -> { ok }  (a Grimoire page posted by the bot)
//   POST /api/boost  Bearer <access_token> { guildId } -> { boosting, fresh, reward }  (server boosts pay Essence once each)
//   GET/POST /api/party/<star|meteor>  Bearer <access_token> { add } -> the shared Star Party / meteor count (src/starparty/shared.js)
//   POST /api/level  Bearer <access_token> { guildId } -> { gate, grant, founding, roles }  (House gate + bot role sync, src/levels.js)
//   GET  /api/wallet  Bearer <access_token> -> { credits }  (Essence earned outside the game: Scholar's Path, Trial prizes; src/wallet.js)
//   POST /api/wallet/grant  x-wallet-key: WALLET_KEY { userId, key, amount } -> { ok, fresh }  (Trial runner and staff)
//   GET/POST /api/arcade/<game>  Bearer <access_token> [{ score, secs, house }] -> this week's Arcade board (src/arcade/board.js)
//   POST /api/pass  Bearer <access_token> { item, guildId } -> { ok, until, progress }  (buy a pass, e.g. Pixel Scape, with Essence)
//   GET  /api/board-want  Bearer <access_token> -> { game }  (the game picked in the forum, opened once in #board-room; then forgotten)
//   GET  /api/forum-game?channel=<thread id>  Bearer <access_token> -> { game }  (the ♟-board-room-games post the Activity was launched from)
//   GET  /api/gateway  -> { connected, ready, messageContent }  (wakes the bot's Gateway listener: Essence gifts by text, gateway.mjs)
//   GET/POST /api/fate/exchange  Bearer <access_token> { op: post|take|cancel|collect } -> the Decks of Fate Exchange board (src/fate/exchange.js)
//   POST /api/ring  Bearer <access_token> { word, credit } -> { ok, fresh }  (the Last Trick's last step, src/hosts/lasttrick.js)
//   POST /api/ring/secret  Bearer <access_token> { text } -> { ok, secret }  (a ring holder's one secret, waits for staff)
//   GET  /api/ring/credits -> { names }  ·  GET /api/ring/whispers -> { line }  (approved names and secrets, for the game)
//   GET  /api/ring/ledger, POST /api/ring/approve { userId, ok }  x-wallet-key: WALLET_KEY  (staff only: holders, secrets)
//   GET  /api/gkey, POST /api/gkey/door, POST /api/gkey/speak { word }, POST /api/gkey/lantern  Bearer <access_token>  (the Watcher's Green Key, the ½)
//   GET  /api/live  Bearer <access_token> -> House Cup, Great Work, study partners, play by post, Exhibition (src/live/api.js)
//   POST /api/live/post  Bearer <access_token> { op: new|accept|cancel|view|move, id, game, move }  ·  GET /api/live/exhibit -> the picture
//   GET  /api/tables?game=&instance=  (WebSocket) -> the call's shared table for a game room (tables.mjs, multiplayer)
import { ARCADE_BOARD_GAMES, plausible, addRun, arcadeView, weekOf, BOARD_TTL } from "./src/arcade/board.js";
import { PASSES, buyPass, expired, validGrant } from "./src/wallet.js";
import { loadProfile, deleteProfile } from "../src/profiles.js";
import { Tables, tableRoute } from "./tables.mjs";
export { Tables };
import { Gateway, useCredit } from "./gateway.mjs";
export { Gateway };
import { settleBoost } from "./src/boost.js";
import { partyKey, addToParty, partyView } from "./src/starparty/shared.js";
import { grantFor, rolesWanted, rolesDiff, levelOf } from "./src/levels.js";
import { checkWord, actsDone, secretText } from "./src/hosts/lasttrick.js";
import { clueCount, CLUES } from "./src/hosts/disguise.js";
import { gkeyState, gkeyDoor, gkeySpeak, gkeyLantern } from "./src/greenkey-kv.js";
import { liveJob, overCap, monthOf, dayOf, LIVE_MODEL } from "./src/livevoice.js";
import { castOf } from "./src/voices.js";
import CAST from "./voice/cast.json" with { type: "json" };
import { gameOfMessage, BOARD_WANT } from "../src/board-forum.js";
import { join as wagerJoin, report as wagerReport, settle as wagerSettle, view as wagerView, recOf as wagerRec } from "./src/boardroom/wagers.js";
import { rankOf } from "./src/game.js";
import { BALANCE_GAMES, BALANCE_TTL, balanceEntry, balancePrefix, summarize } from "./src/boardroom/balance.js";
import { discord as liveDiscord, dayKey, isOn, loadConfig } from "../src/live/core.js";
import { tick } from "../src/live/tick.js";
import { touch } from "../src/live/pulse.js";
import { onProgress } from "../src/live/moments.js";
import { exhibitImage, liveView } from "../src/live/api.js";
import { postRoute } from "../src/live/bypost.js";
import { freshBoard, xPost, xTake, xCancel, xExpire, xView } from "./src/fate/exchange.js";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function exchange(env, code, fetchImpl = fetch) {
  const body = new URLSearchParams({ client_id: env.DISCORD_APP_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code });
  const r = await fetchImpl("https://discord.com/api/v10/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) return { status: r.ok ? 502 : r.status, body: { error: j.error || "token exchange failed" } };
  return { status: 200, body: { access_token: j.access_token } };
}

export async function whoIs(token, fetchImpl = fetch) {
  const r = await fetchImpl("https://discord.com/api/v10/users/@me", { headers: { authorization: "Bearer " + token } });
  return r.ok ? r.json() : null;
}

/** Daily boards: KV "daily:<game>:<day>" = { e: { [userId]: { n, s, w, d, t } } }. First score per player per day counts. */
const DAILY_MAX = 2000; // not exported: a Worker module may only export handlers and classes
export function boardView(doc, meId, day) {
  const all = Object.entries((doc && doc.e) || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.s - a.s || a.t - b.t);
  const row = (x) => ({ name: x.n, score: x.s, won: !!x.w, detail: x.d || "", me: x.id === meId });
  const i = all.findIndex((x) => x.id === meId);
  return { day, count: all.length, top: all.slice(0, 10).map(row), me: i >= 0 ? { rank: i + 1, ...row(all[i]) } : null };
}
async function daily(req, env, game, url) {
  if (!/^[a-z0-9-]{1,24}$/.test(game)) return json({ error: "unknown game" }, 404);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
  if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
  const me = await whoIs(token);
  if (!me || !me.id) return json({ error: "sign in first" }, 401);
  const today = new Date().toISOString().slice(0, 10), yday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  if (req.method === "GET") {
    const day = url.searchParams.get("day") === yday ? yday : today;
    return json(boardView(await env.PROFILES.get(`daily:${game}:${day}`, "json"), me.id, day));
  }
  if (req.method !== "POST") return json({ error: "GET or POST" }, 405);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.score !== "number" || !Number.isFinite(b.score) || Math.abs(b.score) > 1e7) return json({ error: "bad score" }, 400);
  const day = b.day === yday ? yday : today, key = `daily:${game}:${day}`; // a run started just before midnight still counts for its day
  const doc = (await env.PROFILES.get(key, "json")) || { e: {} };
  if (!doc.e[me.id] && Object.keys(doc.e).length < DAILY_MAX) {
    doc.e[me.id] = { n: String(me.global_name || me.username || "traveller").slice(0, 32), s: Math.round(b.score), w: b.won ? 1 : 0, d: String(b.detail || "").slice(0, 80), t: Date.now() };
    await env.PROFILES.put(key, JSON.stringify(doc), { expirationTtl: 60 * 60 * 24 * 8 });
  }
  return json(boardView(doc, me.id, day));
}

/** 🕹️ Arcade weekly boards (src/arcade/board.js): GET this week's board, POST { score, secs, house } a finished run. */
async function arcadeBoard(req, env, game) {
  if (!ARCADE_BOARD_GAMES.includes(game)) return json({ error: "unknown game" }, 404);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
  if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
  const me = await whoIs(token);
  if (!me || !me.id) return json({ error: "sign in first" }, 401);
  const week = weekOf(), key = `arcade:${game}:${week}`;
  if (req.method === "GET") return json(arcadeView(await env.PROFILES.get(key, "json"), me.id, week));
  if (req.method !== "POST") return json({ error: "GET or POST" }, 405);
  const b = await req.json().catch(() => null);
  if (!b || !plausible(game, b.score, b.secs)) return json({ error: "that run doesn't add up" }, 400);
  const doc = (await env.PROFILES.get(key, "json")) || { e: {} };
  if (addRun(doc, me, b.house, b.score)) await env.PROFILES.put(key, JSON.stringify(doc), { expirationTtl: BOARD_TTL });
  return json(arcadeView(doc, me.id, week));
}

/** The Decks of Fate Exchange board: KV "fate:exchange" = the board, "fate:mail:<id>" = cards waiting for a member.
 *  KV has no transactions: two members taking the same listing in the same instant could both succeed (a card is
 *  duplicated, never lost). Low stakes for cards that cost nothing; a Durable Object is the fix if that ever matters. */
async function fateExchange(req, env) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
  if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
  const me = await whoIs(token);
  if (!me || !me.id) return json({ error: "sign in first" }, 401);
  const doc = (await env.PROFILES.get("fate:exchange", "json")) || freshBoard(), now = Date.now();
  const mailKey = (id) => "fate:mail:" + id, mailOf = async (id) => (await env.PROFILES.get(mailKey(id), "json")) || [];
  const post = async (id, cards) => { if (!cards.length) return; const m = await mailOf(id); m.push(...cards); await env.PROFILES.put(mailKey(id), JSON.stringify(m.slice(-100))); };
  const save = () => env.PROFILES.put("fate:exchange", JSON.stringify(doc));
  for (const x of xExpire(doc, now)) await post(x.by, [{ id: x.give, why: "expired" }]);
  if (req.method === "GET") return json({ ...xView(doc, me.id, now), mail: (await mailOf(me.id)).length });
  if (req.method !== "POST") return json({ error: "GET or POST" }, 405);
  const b = await req.json().catch(() => null) || {};
  let out = {};
  if (b.op === "post") { out = xPost(doc, me.id, me.global_name || me.username, b.give, b.want, now); if (!out.error) await save(); }
  else if (b.op === "take") { out = xTake(doc, me.id, +b.lid); if (!out.error) { if (out.listing.want !== b.give) return json({ error: "that listing wants a different card" }, 409); await save(); await post(out.listing.by, [{ id: out.listing.want, why: "traded", from: String(me.global_name || me.username || "a collector").slice(0, 32) }]); } }
  else if (b.op === "cancel") { out = xCancel(doc, me.id, +b.lid); if (!out.error) await save(); }
  else if (b.op === "collect") { const m = await mailOf(me.id); if (m.length) await env.PROFILES.delete(mailKey(me.id)); out = { mail: m }; }
  else return json({ error: "unknown op" }, 400);
  if (out.error) return json(out, 409);
  return json({ ...out, ...xView(doc, me.id, now) });
}

/** Star Party and meteor-watch counts: KV "party:star:<week>" / "party:meteor:<shower-year>" = { total, e }. */
async function party(req, env, kind) {
  if (kind !== "star" && kind !== "meteor") return json({ error: "unknown party" }, 404);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
  if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
  const me = await whoIs(token);
  if (!me || !me.id) return json({ error: "sign in first" }, 401);
  const key = partyKey(kind);
  if (!key) return json({ key: null, total: 0, count: 0, top: [], you: 0 });
  if (req.method === "GET") return json(partyView(await env.PROFILES.get(key, "json"), me.id, key));
  if (req.method !== "POST") return json({ error: "GET or POST" }, 405);
  const b = await req.json().catch(() => null);
  const before = await env.PROFILES.get(key, "json"), was = JSON.stringify(before);
  const doc = addToParty(before, kind, { id: me.id, name: me.global_name || me.username }, b && b.add);
  if (JSON.stringify(doc) !== was) await env.PROFILES.put(key, JSON.stringify(doc), { expirationTtl: 60 * 60 * 24 * 60 });
  return json(partyView(doc, me.id, key));
}

/** Is this member boosting the guild? The bot reads their member record (premium_since); each boost pays once. */
/** Post a Grimoire page to the Activity's channel as an embed, from the bot. Text only, trimmed; one per member per minute. */
export async function sharePage(env, me, body, fetchImpl = fetch) {
  const { channelId, title, lines, color, kind } = body || {}, prof = kind === "profile"; // kind "profile": the member's profile card
  if (!env.DISCORD_BOT_TOKEN || !/^\d{5,25}$/.test(String(channelId || ""))) return { ok: false, error: "sharing is not available here" };
  if (env.PROFILES) { const k = "share:" + me.id, last = await env.PROFILES.get(k, "json"); if (last && Date.now() - last.at < 60000) return { ok: false, error: "one page a minute" }; await env.PROFILES.put(k, JSON.stringify({ at: Date.now() })); }
  const clean = (t, n) => String(t || "").replace(/@(everyone|here)/gi, "@\u200b$1").replace(/<@[!&]?\d+>/g, "").slice(0, n);
  const desc = (Array.isArray(lines) ? lines : []).slice(0, 14).map((l) => clean(l, 140)).join("\n");
  const name = me.global_name || me.username || "A seeker";
  const embed = { title: clean(`${prof ? "🪪" : "📖"} ${title || "A page from Your Grimoire"}`, 200), description: desc || "…", color: /^#?[0-9a-f]{6}$/i.test(String(color || "")) ? parseInt(String(color).replace("#", ""), 16) : 0xe2b04a,
    footer: { text: clean(prof ? `${name} · Science is Magic Oracle Chamber` : `From ${name}'s Grimoire · Science is Magic Oracle Chamber`, 120) } };
  const r = await fetchImpl(`https://discord.com/api/v10/channels/${channelId}/messages`, { method: "POST", headers: { authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" }, body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }) }).catch(() => null);
  return r && r.ok ? { ok: true } : { ok: false, error: "the bot could not post in this channel" };
}

export async function boostCheck(env, userId, guildId, fetchImpl = fetch) {
  if (!env.DISCORD_BOT_TOKEN || !/^\d{5,25}$/.test(String(guildId || ""))) return { boosting: false, fresh: false, reward: 0 };
  const r = await fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/members/${userId}`, { headers: { authorization: "Bot " + env.DISCORD_BOT_TOKEN } });
  const member = r.ok ? await r.json().catch(() => null) : null;
  const key = "boost:" + userId, out = settleBoost(member, await env.PROFILES.get(key, "json"));
  if (out.fresh) await env.PROFILES.put(key, JSON.stringify(out.ledger));
  return { boosting: out.boosting, fresh: out.fresh, reward: out.reward, since: out.since };
}

/** The House gate and the bot's role sync (server pitch, approved 2026-11-28). Env: HOUSE_GATE "on" switches the gate on;
 *  SWITCH_AT (ISO time) marks Founding Members (joined before it); LEVEL_GRANTS {"userId": level} (dev.n 6, Frank 12);
 *  ROLE_IDS {"roleKey": "roleId"} from scripts/house-roles.js. KV "scholar:<id>" = Scholar's Path points (migration).
 *  The game is the source of truth: each launch adds the roles the member has earned and removes managed roles they
 *  haven't; roles not in ROLE_IDS (staff and the rest) are never touched. Off or unconfigured, nothing changes. */
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export async function levelSync(env, userId, guildId, fetchImpl = fetch) {
  const gate = env.HOUSE_GATE === "on", out = { gate, grant: 0, founding: false, roles: null };
  if (!env.DISCORD_BOT_TOKEN || !/^\d{5,25}$/.test(String(guildId || "")) || (env.GUILD_ID && String(guildId) !== String(env.GUILD_ID))) return out;
  const base = `https://discord.com/api/v10/guilds/${guildId}/members/${userId}`, auth = { authorization: "Bot " + env.DISCORD_BOT_TOKEN };
  const r = await fetchImpl(base, { headers: auth }).catch(() => null);
  const member = r && r.ok ? await r.json().catch(() => null) : null;
  if (!member) return out;
  const scholar = env.PROFILES ? await env.PROFILES.get("scholar:" + userId, "json").catch(() => null) : null;
  const ringRec = env.PROFILES ? await env.PROFILES.get("ring:" + userId, "json").catch(() => null) : null;
  if (ringRec && ringRec.at) out.ring = { at: ringRec.at, credit: ringRec.credit !== false }; // the game restores the ring on a new device
  const halfRec = env.PROFILES ? await env.PROFILES.get("half:" + userId, "json").catch(() => null) : null;
  if (halfRec && halfRec.at) out.half = true;
  out.scholar = Number(scholar) || 0; // Scholar's Path points: Magus (MAGUS_POINTS) opens every House in the Board Room
  Object.assign(out, grantFor({ userId, joinedAt: member.joined_at, switchAt: env.SWITCH_AT, scholarPoints: Number(scholar) || 0, grants: parse(env.LEVEL_GRANTS, {}) }));
  const ids = parse(env.ROLE_IDS, null);
  if (!gate || !ids || !env.PROFILES) return out;
  const p = (await env.PROFILES.get("progress:" + userId, "json")) || {};
  // The hidden steps come from KV, never from the saved progress (which the client writes).
  const [ring, half] = await Promise.all([env.PROFILES.get("ring:" + userId, "json").catch(() => null), env.PROFILES.get("half:" + userId, "json").catch(() => null)]);
  const diff = rolesDiff(member.roles, rolesWanted({ ...p, grant: out.grant, founding: out.founding, ring: ring && ring.at ? ring : null, half: !!(half && half.at) }), ids);
  const ops = [...diff.add.map((id) => ["PUT", id]), ...diff.remove.map((id) => ["DELETE", id])].slice(0, 16);
  let failed = 0;
  for (const [method, id] of ops) {
    const x = await fetchImpl(`${base}/roles/${id}`, { method, headers: { ...auth, "x-audit-log-reason": "Science is Magic Server level sync" } }).catch(() => null);
    if (!x || !x.ok) failed++;
  }
  out.roles = { added: diff.add.length, removed: diff.remove.length, failed };
  return out;
}


/** ---- The Last Trick (src/hosts/lasttrick.js): the hidden level 11 ----
 *  KV "ring:<id>" = { at, n, credit } per holder; KV "ring:list" = { e: { [id]: { n, at, credit, secret? } } } (staff view,
 *  credits, whispers). Nothing is announced: the member gets one private note from the hosts. */
const RING_NOTE = "💍 A note slipped under your door, in five different hands that are somehow the same hand:\n\n" +
  "You saw through every hat and you finished the last trick. One proprietor, five Houses, and now you know how the show is run. " +
  "The ring is yours. There's a new door backstage, the workshop, where you'll see the work before anyone else does.\n\nTell no one. We never met.";
export async function dmMember(env, userId, content, fetchImpl = fetch) {
  if (!env.DISCORD_BOT_TOKEN) return false;
  const auth = { authorization: "Bot " + env.DISCORD_BOT_TOKEN, "content-type": "application/json" };
  const ch = await fetchImpl("https://discord.com/api/v10/users/@me/channels", { method: "POST", headers: auth, body: JSON.stringify({ recipient_id: String(userId) }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ch || !ch.id) return false;
  const m = await fetchImpl(`https://discord.com/api/v10/channels/${ch.id}/messages`, { method: "POST", headers: auth, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) }).catch(() => null);
  return !!(m && m.ok);
}
const ringList = async (env) => (await env.PROFILES.get("ring:list", "json").catch(() => null)) || { e: {} };
/** The last step: level 10 (earned or granted), the whole Dossier and five acts in the saved progress, then the word. */
export async function takeRing(env, me, body = {}, fetchImpl = fetch, now = Date.now(), check = checkWord) {
  const p = (await env.PROFILES.get("progress:" + me.id, "json")) || {};
  const g = Number(parse(env.LEVEL_GRANTS, {})[me.id]) || 0;
  if (levelOf({ ...p, grant: Math.max(g, Number(p.grant) || 0), ring: null }) < 10 || clueCount(p) < CLUES.length || actsDone(p) < 5) return { ok: false, status: 403, error: "The ring doesn't turn yet." };
  if (!(await check(String((body && body.word) || "").slice(0, 60)))) return { ok: false, status: 400, error: "The ring doesn't answer to that." };
  const key = "ring:" + me.id, had = await env.PROFILES.get(key, "json"), credit = !(body && body.credit === false);
  if (had && had.at) return { ok: true, fresh: false, ring: { at: had.at, credit: had.credit !== false } };
  const n = String(me.global_name || me.username || "a stagehand").slice(0, 32), rec = { at: now, n, credit };
  await env.PROFILES.put(key, JSON.stringify(rec));
  const L = await ringList(env); L.e[me.id] = { ...(L.e[me.id] || {}), n, at: now, credit }; await env.PROFILES.put("ring:list", JSON.stringify(L));
  const dm = await dmMember(env, me.id, RING_NOTE, fetchImpl);
  return { ok: true, fresh: true, dm, ring: { at: now, credit } };
}
/** A holder's settings: credits on or off, and their one secret (waits for staff; an approved one is final). */
export async function ringSecret(env, me, body = {}) {
  const had = await env.PROFILES.get("ring:" + me.id, "json"); if (!had || !had.at) return { ok: false, status: 403, error: "Only ring holders can do that." };
  const L = await ringList(env), e = (L.e[me.id] ||= { n: had.n, at: had.at, credit: had.credit !== false });
  if (typeof body.credit === "boolean") { e.credit = body.credit; await env.PROFILES.put("ring:" + me.id, JSON.stringify({ ...had, credit: body.credit })); }
  if (body.text !== undefined) {
    if (e.secret && e.secret.status === "approved") return { ok: false, status: 409, error: "Your secret is already in the game." };
    const text = secretText(body.text); if (text.length < 3) return { ok: false, status: 400, error: "Write a little more." };
    e.secret = { text, status: "waiting", at: Date.now() };
  }
  await env.PROFILES.put("ring:list", JSON.stringify(L));
  return { ok: true, credit: e.credit !== false, secret: e.secret || null };
}
export async function ringPublic(env, kind, rand = Math.random) {
  const L = await ringList(env), all = Object.values(L.e).sort((a, b) => a.at - b.at);
  if (kind === "credits") return { names: all.filter((x) => x.credit !== false).map((x) => x.n) };
  const lines = all.filter((x) => x.secret && x.secret.status === "approved").map((x) => ({ text: x.secret.text, by: x.credit !== false ? x.n : "a stagehand" }));
  return { line: lines.length ? lines[Math.floor(rand() * lines.length)] : null }; // one at a time: they're meant to be found
}
export async function ringStaff(env, req) {
  if (!env.WALLET_KEY || req.headers.get("x-wallet-key") !== env.WALLET_KEY) return { ok: false, status: 403, error: "not allowed" };
  const L = await ringList(env);
  if (req.method === "GET") return { ok: true, count: Object.keys(L.e).length, holders: Object.entries(L.e).map(([id, x]) => ({ id, ...x })) };
  const b = await req.json().catch(() => ({})), e = L.e[String(b.userId || "")];
  if (!e || !e.secret) return { ok: false, status: 404, error: "no secret for that member" };
  e.secret.status = b.ok ? "approved" : "declined"; await env.PROFILES.put("ring:list", JSON.stringify(L));
  return { ok: true, secret: e.secret };
}

/** ---- One Essence (src/wallet.js) ----
 *  Scholar's Path points come from the bot's Airtable mirror (Members table: Discord id, lifetime points), cached for an
 *  hour in KV "scholar:all"; each member's total is also kept in "scholar:<id>" for the House gate. Env: AIRTABLE_TOKEN
 *  (read-only token for the Social data base). Other credits: KV "credits:<id>" = { items: { key: amount } }. */
const AT = { base: "appvyWc7chBbKdt6P", table: "tblAMCtKSeGzB4L0s", id: "fldesYdggzAXYxxSv", points: "fldREwFg1NDvE2ZiV" };
export async function scholarPoints(env, userId, fetchImpl = fetch, now = Date.now()) {
  if (!env.PROFILES) return 0;
  let all = await env.PROFILES.get("scholar:all", "json").catch(() => null);
  if ((!all || now - (all.at || 0) > 3600000) && env.AIRTABLE_TOKEN) {
    const map = {}; let offset = "", ok = true;
    for (let i = 0; i < 20; i++) {
      const u = `https://api.airtable.com/v0/${AT.base}/${AT.table}?pageSize=100&returnFieldsByFieldId=true&fields%5B%5D=${AT.id}&fields%5B%5D=${AT.points}${offset ? "&offset=" + encodeURIComponent(offset) : ""}`;
      const r = await fetchImpl(u, { headers: { authorization: "Bearer " + env.AIRTABLE_TOKEN } }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (!j) { ok = false; break; }
      for (const rec of j.records || []) { const f = rec.fields || {}, id = String(f[AT.id] || ""); if (/^\d{5,25}$/.test(id)) map[id] = Math.max(0, Math.floor(Number(f[AT.points]) || 0)); }
      if (!j.offset) break; offset = j.offset;
    }
    if (ok) { all = { at: now, m: map }; await env.PROFILES.put("scholar:all", JSON.stringify(all)); }
  }
  const pts = (all && all.m && all.m[userId]) || 0;
  if (pts) await env.PROFILES.put("scholar:" + userId, JSON.stringify(pts)).catch(() => {});
  return pts;
}
export async function walletCredits(env, userId, fetchImpl = fetch) {
  const kv = env.PROFILES ? (await env.PROFILES.get("credits:" + userId, "json").catch(() => null)) || {} : {};
  const items = { ...(kv.items || {}) }, sp = await scholarPoints(env, userId, fetchImpl);
  if (sp > 0) items["scholars-path"] = sp;
  return items;
}
/** Staff and the Trial runner pay Essence in: each key is paid once (a repeat with the same key changes nothing). */
useCredit(grantCredit);   // the Gateway listener pays typed gifts through the same wallet
export async function grantCredit(env, g) {
  if (!validGrant(g)) return { ok: false, error: "bad grant" };
  const k = "credits:" + g.userId, doc = (await env.PROFILES.get(k, "json")) || { items: {} };
  doc.items = doc.items || {};
  if (doc.items[g.key] != null) return { ok: true, fresh: false };
  doc.items[g.key] = g.amount; await env.PROFILES.put(k, JSON.stringify(doc));
  return { ok: true, fresh: true };
}
/** Buy a pass from the member's saved progress (the client saves first), then give the role. */
export async function buyPassFor(env, userId, id, guildId, fetchImpl = fetch, now = Date.now()) {
  const it = PASSES[id]; if (!it) return { ok: false, error: "no such pass" };
  if (!env.DISCORD_BOT_TOKEN || !/^\d{5,25}$/.test(String(guildId || "")) || (env.GUILD_ID && String(guildId) !== String(env.GUILD_ID))) return { ok: false, error: "passes work inside the Science is Magic server" };
  const key = "progress:" + userId, p = await env.PROFILES.get(key, "json");
  if (!p || p.v !== 1) return { ok: false, error: "sign in first" };
  const r = buyPass(p, id, now); if (!r.ok) return r;
  const x = await fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/members/${userId}/roles/${it.role}`, { method: "PUT", headers: { authorization: "Bot " + env.DISCORD_BOT_TOKEN, "x-audit-log-reason": "Essence pass: " + it.name } }).catch(() => null);
  if (!x || !x.ok) return { ok: false, error: "the role could not be given, nothing was spent" };
  await env.PROFILES.put(key, JSON.stringify(p));
  const ik = "passes:" + id, idx = (await env.PROFILES.get(ik, "json")) || {};
  idx[userId] = r.until; idx._guild = String(guildId); await env.PROFILES.put(ik, JSON.stringify(idx));
  return { ok: true, until: r.until, progress: p };
}
/** Daily: take the role back from passes that ran out, unless the member is boosting (boosters keep Pixel Scape). */
export async function expirePasses(env, fetchImpl = fetch, now = Date.now()) {
  const out = { removed: 0, kept: 0 };
  if (!env.PROFILES || !env.DISCORD_BOT_TOKEN) return out;
  for (const [id, it] of Object.entries(PASSES)) {
    const ik = "passes:" + id, idx = (await env.PROFILES.get(ik, "json")) || {}, guild = idx._guild;
    if (!guild) continue;
    const people = { ...idx }; delete people._guild;
    for (const uid of expired(people, now)) {
      const base = `https://discord.com/api/v10/guilds/${guild}/members/${uid}`, auth = { authorization: "Bot " + env.DISCORD_BOT_TOKEN };
      const m = await fetchImpl(base, { headers: auth }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (m && m.premium_since) { out.kept++; } else { await fetchImpl(`${base}/roles/${it.role}`, { method: "DELETE", headers: { ...auth, "x-audit-log-reason": "Essence pass ended: " + it.name } }).catch(() => null); out.removed++; }
      delete idx[uid];
    }
    await env.PROFILES.put(ik, JSON.stringify(idx));
  }
  return out;
}

/** POST /api/voice { role, tpl }: a line with no recording, voiced live and kept in KV (src/livevoice.js). Signed-in
 *  members only, under a monthly cap for the whole server and a daily cap per member, so it can't outspend the plan. */
async function liveVoice(req, env, fetchImpl = fetch) {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!env.ELEVENLABS_KEY || !env.PROFILES) return json({ error: "live voice is off" }, 503);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
  const job = liveJob(await req.json().catch(() => null));
  if (job.error) return json({ error: job.error }, 400);
  // The audio itself is fetched with GET from this origin (Discord's frame allows media only from 'self', not blob:).
  const done = () => json({ url: `api/voice/${job.role.replace(":", "-")}/${job.key.split(":").pop()}.mp3` });
  if (await env.PROFILES.get(job.key, "stream").then((b) => (b ? (b.cancel(), true) : false))) return done();
  const me = await whoIs(token, fetchImpl);
  if (!me || !me.id) return json({ error: "sign in first" }, 401);
  const voiceId = CAST[job.role]; if (!voiceId) return json({ error: "no voice cast" }, 404);
  const mk = "ttsuse:" + monthOf(), dk = `ttsuse:${dayOf()}:${me.id}`;
  const usage = { month: Number(await env.PROFILES.get(mk)) || 0, day: Number(await env.PROFILES.get(dk)) || 0 };
  const cap = overCap(job.text.length, usage, { month: Number(env.TTS_MONTH_CHARS) || undefined, day: Number(env.TTS_DAY_CHARS) || undefined });
  if (cap) return json({ error: "cap", cap }, 429);
  const r = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_64`, { method: "POST",
    headers: { "content-type": "application/json", accept: "audio/mpeg", "xi-api-key": env.ELEVENLABS_KEY },
    body: JSON.stringify({ text: job.text, model_id: LIVE_MODEL, voice_settings: castOf(job.role).settings }) });
  if (!r.ok) { console.error("live voice", r.status, (await r.text()).slice(0, 200)); return json({ error: "voice failed" }, 502); }
  const buf = await r.arrayBuffer();
  await Promise.all([env.PROFILES.put(job.key, buf), env.PROFILES.put(mk, String(usage.month + job.text.length), { expirationTtl: 60 * 60 * 24 * 40 }),
    env.PROFILES.put(dk, String(usage.day + job.text.length), { expirationTtl: 60 * 60 * 48 })]);
  return done();
}
/** GET /api/voice/<role>/<key>.mp3: a live line already voiced and kept. Free to read; nothing is generated here. */
async function keptVoice(path, env) {
  const m = path.match(/^\/api\/voice\/([a-z]+)-([a-z0-9-]+)\/([a-z0-9]{1,13})\.mp3$/);
  if (!m || !env.PROFILES) return json({ error: "not found" }, 404);
  const b = await env.PROFILES.get(`tts:${m[1]}:${m[2]}:${m[3]}`, "arrayBuffer");
  return b ? new Response(b, { headers: { "content-type": "audio/mpeg", "cache-control": "public, max-age=31536000, immutable" } }) : json({ error: "not found" }, 404);
}

/** Which Board Room game a ♟-board-room-games post is for. A forum post's thread id is also its first message's id, and that
 * message (posted by our bot, scripts/board-forum.js) carries a button "house:play:<game>". Cached in KV for a day. */
export async function forumGame(env, channelId, fetchImpl = fetch) {
  if (!env.DISCORD_BOT_TOKEN || !/^\d{5,25}$/.test(String(channelId || ""))) return null;
  const key = "forumgame:" + channelId;
  if (env.PROFILES) { const hit = await env.PROFILES.get(key, "json"); if (hit) return hit.game; }
  const r = await fetchImpl(`https://discord.com/api/v10/channels/${channelId}/messages/${channelId}`, { headers: { authorization: "Bot " + env.DISCORD_BOT_TOKEN } }).catch(() => null);
  const m = r && r.ok ? await r.json().catch(() => null) : null;
  const game = m && m.author && String(m.author.id) === String(env.DISCORD_APP_ID) ? gameOfMessage(m) : null;
  if (env.PROFILES) await env.PROFILES.put(key, JSON.stringify({ game }), { expirationTtl: game ? 86400 : 3600 });
  return game;
}

/** The game a member picked with a forum post's Enter button (worker/index.js stores it for 15 minutes). Read once, then cleared. */
export async function boardWant(env, userId) {
  if (!env.PROFILES || !userId) return null;
  const w = await env.PROFILES.get(BOARD_WANT + userId, "json");
  if (w) await env.PROFILES.delete(BOARD_WANT + userId);
  return (w && w.game) || null;
}

/** Battle Grounds House wagers (src/boardroom/wagers.js): earned House points only, never bought or turned into Essence.
 *  GET /api/wager: your points (settles any match whose results are in). POST /api/wager/join { matchId, game, amount, house, opp }
 *  when a ranked game starts; POST /api/wager/result { matchId, result } when it ends. Each member writes only their own record. */
export async function wagerRoute(req, env, path, me, now = Date.now()) {
  const K = env.PROFILES, rk = "hp:" + me.id;
  const prog = await K.get("progress:" + me.id, "json"), rank = rankOf((prog && prog.xp) || 0).name;
  const settleMine = async (rec) => {
    const ids = Object.keys(wagerRec(rec, now).held), matches = {};
    for (const id of ids) matches[id] = await K.get("wm:" + id, "json");
    const out = wagerSettle(rec, matches, me.id, now);
    for (const st of out.settled) if (st.house && st.houseDelta) { const hk = "hp:house:" + st.house, cur = (await K.get(hk, "json")) || { points: 0 }; cur.points += st.houseDelta; await K.put(hk, JSON.stringify(cur)); }
    if (out.settled.length) await K.put(rk, JSON.stringify(out.rec));
    return out;
  };
  if (path === "/api/wager") { const out = await settleMine(await K.get(rk, "json")); return { ...wagerView(out.rec, rank), rank, settled: out.settled }; }
  if (req.method !== "POST") return { error: "POST only", status: 405 };
  const b = await req.json().catch(() => ({})), matchId = String(b.matchId || "");
  if (!/^[\w-]{4,60}$/.test(matchId)) return { error: "bad match", status: 400 };
  if (path === "/api/wager/join") {
    const r = wagerJoin(await K.get(rk, "json"), await K.get("wm:" + matchId, "json"), { me: me.id, matchId, amount: b.amount, house: b.house, opp: String(b.opp || ""), rank, game: b.game }, now);
    if (r.error) return { error: r.error, status: 400 };
    await K.put("wm:" + matchId, JSON.stringify(r.match), { expirationTtl: 60 * 60 * 24 * 14 }); await K.put(rk, JSON.stringify(r.rec));
    return { ok: true, ...wagerView(r.rec, rank) };
  }
  if (path === "/api/wager/result") {
    const r = wagerReport(await K.get("wm:" + matchId, "json"), me.id, String(b.result || ""));
    if (r.error) return { error: r.error, status: 400 };
    await K.put("wm:" + matchId, JSON.stringify(r.match), { expirationTtl: 60 * 60 * 24 * 14 });
    const rec = await K.get(rk, "json"), out = wagerSettle(rec, { [matchId]: r.match }, me.id, now);
    const mine = out.settled.find((x) => x.matchId === matchId);
    if (mine) { await K.put(rk, JSON.stringify(out.rec)); if (mine.houseDelta) { const hk = "hp:house:" + mine.house, cur = (await K.get(hk, "json")) || { points: 0 }; cur.points += mine.houseDelta; await K.put(hk, JSON.stringify(cur)); } }
    return { ok: true, settled: mine || null, ...wagerView(out.rec, rank) };
  }
  return { error: "not found", status: 404 };
}

/** Board Room balance reports (print edition Phase 1): POST one finished game (signed in), GET ?game= the summary.
 *  Each game is one KV key with its data in the metadata, so the summary is a list() with no per-game reads. */
export async function balanceRoute(req, env, url, me, now = Date.now()) {
  if (!env.PROFILES) return { error: "storage not set up", status: 503 };
  if (req.method === "GET") {
    const game = url.searchParams.get("game");
    if (!BALANCE_GAMES.includes(game)) return { error: "unknown game", status: 400 };
    const entries = []; let cursor;
    for (let page = 0; page < 20; page++) { // up to 20,000 games a summary
      const r = await env.PROFILES.list({ prefix: balancePrefix(game), cursor });
      entries.push(...r.keys); if (r.list_complete || !r.cursor) break; cursor = r.cursor;
    }
    return summarize(entries, game);
  }
  if (req.method !== "POST") return { error: "GET or POST", status: 405 };
  if (!me || !me.id) return { error: "sign in first", status: 401 };
  const e = balanceEntry(await req.json().catch(() => ({})), now);
  if (!e) return { error: "not a game report", status: 400 };
  await env.PROFILES.put(e.key, "1", { metadata: e.meta, expirationTtl: BALANCE_TTL });
  return { ok: true };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), path = url.pathname.replace(/^\/\.proxy/, "");
    if (path === "/api/token") {
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      if (!env.DISCORD_CLIENT_SECRET) return json({ error: "sign-in is not set up yet" }, 503);
      const { code } = await req.json().catch(() => ({}));
      if (!code || typeof code !== "string" || code.length > 200) return json({ error: "missing code" }, 400);
      const r = await exchange(env, code);
      if (r.status !== 200) console.error("token exchange failed", r.status, r.body.error);
      return json(r.body, r.status);
    }
    if (path === "/api/profile") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      if (req.method === "DELETE") { if (env.PROFILES) await deleteProfile(env, me.id); return json({ ok: true, profile: null }); } // "My charts" delete button
      return json({ profile: await loadProfile(env, me.id) });
    }
    if (path === "/api/progress") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      const key = "progress:" + me.id;
      const later = (p) => { const q = p.catch((e) => console.error("live progress", String(e))); if (ctx && ctx.waitUntil) ctx.waitUntil(q); }; // src/live: never slows or breaks a save
      if (req.method === "GET") { later(loadConfig(env.PROFILES).then((c) => (isOn(c, "pulse") ? touch(env.PROFILES, me.id, dayKey(Date.now())) : null))); return json({ progress: await env.PROFILES.get(key, "json") }); }
      if (req.method !== "PUT") return json({ error: "GET or PUT" }, 405);
      const text = await req.text();
      if (text.length > 32000) return json({ error: "too large" }, 413);
      let p; try { p = JSON.parse(text); } catch { return json({ error: "bad json" }, 400); }
      if (!p || typeof p !== "object" || p.v !== 1) return json({ error: "bad progress" }, 400);
      await env.PROFILES.put(key, JSON.stringify(p));
      later(loadConfig(env.PROFILES).then((cfg) => (isOn(cfg, "moments") ? onProgress({ kv: env.PROFILES, cfg, api: liveDiscord(env), me, p }) : null)));
      return json({ ok: true });
    }
    if (path === "/api/live/exhibit") return env.PROFILES ? exhibitImage(env) : json({ error: "storage not set up" }, 503);
    if (path === "/api/live" || path === "/api/live/post") { // the Living Server page (src/live/api.js)
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      if (path === "/api/live") return json(await liveView(env, me, dayKey(Date.now())));
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      if (!env.TABLES || !isOn(await loadConfig(env.PROFILES), "bypost")) return json({ error: "play by post isn't open right now" }, 503);
      const r = await postRoute(env, me, await req.json().catch(() => ({}))); return json(r.body, r.status);
    }
    if (path === "/api/voice") return liveVoice(req, env);
    if (path.startsWith("/api/voice/")) return keptVoice(path, env);
    if (path.startsWith("/api/daily/")) return daily(req, env, path.slice(11), url);
    if (path.startsWith("/api/arcade/")) return arcadeBoard(req, env, path.slice(12));
    if (path === "/api/fate/exchange") return fateExchange(req, env);
    if (path.startsWith("/api/party/")) return party(req, env, path.slice(11));
    if (path === "/api/wallet/grant") {
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      if (!env.WALLET_KEY || req.headers.get("x-wallet-key") !== env.WALLET_KEY) return json({ error: "not allowed" }, 403);
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const g = await req.json().catch(() => null);
      const r = await grantCredit(env, g); return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/wallet" || path === "/api/pass") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      if (path === "/api/wallet") return json({ credits: await walletCredits(env, me.id) });
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      const { item, guildId } = await req.json().catch(() => ({}));
      const r = await buyPassFor(env, me.id, String(item || ""), guildId); return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/boost") {
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      const { guildId } = await req.json().catch(() => ({}));
      return json(await boostCheck(env, me.id, guildId));
    }
    if (path === "/api/wager" || path.startsWith("/api/wager/")) {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      const r = await wagerRoute(req, env, path, me); return json(r, r.status || 200);
    }
    if (path === "/api/balance") {
      let me = null;
      if (req.method === "POST") {
        const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
        if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
        me = await whoIs(token);
      }
      const r = await balanceRoute(req, env, url, me); return json(r, r.status || 200);
    }
    if (path === "/api/board-want") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      return json({ game: await boardWant(env, me.id) });
    }
    if (path === "/api/forum-game") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      return json({ game: await forumGame(env, url.searchParams.get("channel")) });
    }
    if (path === "/api/level") {
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      const { guildId } = await req.json().catch(() => ({}));
      return json(await levelSync(env, me.id, guildId));
    }
    if (path === "/api/gkey" || path.startsWith("/api/gkey/")) {
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      if (path === "/api/gkey") return json(await gkeyState(env, me.id));
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      if (path === "/api/gkey/door") { const r = await gkeyDoor(env, me.id); return json(r, r.status || 200); }
      if (path === "/api/gkey/lantern") { const r = await gkeyLantern(env, me.id); return json(r, r.status || 200); }
      if (path === "/api/gkey/speak") { const b = await req.json().catch(() => ({}));
        const r = await gkeySpeak(env, me.id, b && b.word, (text) => dmMember(env, me.id, text)); return json(r, r.status || 200); }
      return json({ error: "not found" }, 404);
    }
    if (path.startsWith("/api/ring")) {
      if (!env.PROFILES) return json({ error: "storage not set up" }, 503);
      if (path === "/api/ring/credits" || path === "/api/ring/whispers") return json(await ringPublic(env, path.slice(10)));
      if (path === "/api/ring/ledger" || path === "/api/ring/approve") { const r = await ringStaff(env, req); return json(r, r.status || 200); }
      if (req.method !== "POST" || !["/api/ring", "/api/ring/secret"].includes(path)) return json({ error: "not found" }, 404);
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      const b = await req.json().catch(() => ({}));
      const r = path === "/api/ring" ? await takeRing(env, me, b) : await ringSecret(env, me, b); return json(r, r.status || 200);
    }
    if (path === "/api/share") {
      if (req.method !== "POST") return json({ error: "POST only" }, 405);
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token.length > 200) return json({ error: "sign in first" }, 401);
      const me = await whoIs(token);
      if (!me || !me.id) return json({ error: "sign in first" }, 401);
      return json(await sharePage(env, me, await req.json().catch(() => ({}))));
    }
    if (path === "/api/gateway") return env.GATEWAY ? env.GATEWAY.get(env.GATEWAY.idFromName("oracle")).fetch("https://gw/status") : json({ error: "no gateway" }, 503);
    if (path === "/api/tables") return tableRoute(req, env, url);
    if (path === "/api/health") return json({ ok: true, signIn: !!env.DISCORD_CLIENT_SECRET, profiles: !!env.PROFILES, tables: !!env.TABLES });
    return env.ASSETS.fetch(req);
  },
  // Crons (wrangler.toml [triggers]): daily, end Essence passes that ran out; every 10 minutes, make sure the Gateway listener is up.
  async scheduled(ev, env, ctx) {
    if (env.GATEWAY) ctx.waitUntil(env.GATEWAY.get(env.GATEWAY.idFromName("oracle")).fetch("https://gw/status").catch(() => null));
    if (!ev || !ev.cron || ev.cron === "17 13 * * *") ctx.waitUntil(expirePasses(env).then((o) => console.log("passes", JSON.stringify(o))));
    if (env.PROFILES && (!ev || !ev.cron || ev.cron === "*/10 * * * *")) ctx.waitUntil(tick(env).then((d) => d.length && console.log("live", d.join(" "))).catch((e) => console.error("live tick", String(e)))); // src/live
  },
};
