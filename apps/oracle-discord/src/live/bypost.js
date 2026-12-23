// Play by post: the refereed Board Room games, one move at a time over days. The game lives in a table object
// (activity/tables.mjs, name "bypost:<id>"), so moves are checked and saved in order and each player only ever sees
// their own view. A player gets a direct message when it is their turn, a reminder after three quiet days, and forfeits after seven.
// KV only holds the lists: "bpo:<id>" open challenges, "bpu:<member>:<id>" a member's games.
import { btn, clean, DAY, listAll, PLAY, row } from "./core.js";
import { POST_GAMES, TABLES } from "./games.js";
import { actorOf, playMove, REFEREES, startGame, viewFor } from "../../activity/referee.mjs";

export const REMIND = 3 * DAY, FORFEIT = 7 * DAY, MAX_GAMES = 5, TTL = 60 * 60 * 24 * 30;
export const label = (game) => `${TABLES[game][0]} ${TABLES[game][1]}`;
const seatOf = (rec, id) => Object.keys(rec.ref.seats).find((k) => rec.ref.seats[k] === id) || null;
export const other = (rec, id) => rec.players.find((p) => p.id !== id);
export const turnId = (rec) => (rec.ref && !rec.ref.s.result ? rec.ref.seats[String(actorOf(REFEREES[rec.game], rec.ref.s))] : null);
/** The winner's id, "draw", or null while it runs. */
export function resultOf(rec) { const r = rec.ref && rec.ref.s.result; if (!r) return null; const w = r.winner ?? r.w ?? null; return w && rec.ref.seats[w] ? rec.ref.seats[w] : "draw"; }

/** The table object's side. storage: Durable Object storage; dm(userId, body) sends a message. Returns { status, body }. */
export async function postTable(storage, x, { dm, now = Date.now(), seed } = {}) {
  const rec = await storage.get("bp"), bad = (error, status = 400) => ({ status, body: { error } });
  const view = (r, id) => ({ status: 200, body: { id: r.id, game: r.game, players: r.players, you: id, turn: turnId(r), result: resultOf(r), view: r.ref ? viewFor(r.ref, id) : null } });
  if (x.op === "new") {
    if (rec) return bad("already open"); if (!Object.hasOwn(POST_GAMES, x.game)) return bad("that game can't be played by post");
    await storage.put("bp", { id: x.id, game: x.game, players: [x.me], ref: null, at: now }); return { status: 200, body: { ok: true } };
  }
  if (!rec) return bad("that game is gone", 404);
  if (x.op === "accept") {
    if (rec.ref || rec.players.length > 1) return bad("someone else got there first", 409); if (rec.players[0].id === x.me.id) return bad("that's your own challenge");
    rec.players.push(x.me); const [a, b] = rec.players; // the challenged player moves second
    rec.ref = startGame(rec.game, { mode: "classical", names: { w: a.name, b: b.name }, matchId: "post-" + rec.id }, { w: a.id, b: b.id }, ...(seed == null ? [] : [seed]));
    await commit(storage, rec, now); await tell(rec, dm); return view(rec, x.me.id);
  }
  if (x.op === "cancel") { if (rec.ref || rec.players[0].id !== x.me.id) return bad("that game has started"); await storage.delete("bp"); return { status: 200, body: { ok: true } }; }
  if (!rec.players.some((p) => p.id === x.me.id)) return bad("not your game", 403);
  if (x.op === "view" || !rec.ref) return view(rec, x.me.id);
  if (x.op === "move") {
    const was = turnId(rec); try { rec.ref = playMove(rec.ref, x.me.id, x.move); } catch (e) { return bad(e.message || "that move doesn't fit"); }
    await commit(storage, rec, now); if (turnId(rec) !== was) await tell(rec, dm); return view(rec, x.me.id);
  }
  return bad("unknown");
}
async function commit(storage, rec, now) { rec.at = now; rec.reminded = false; await storage.put("bp", rec); if (rec.ref.s.result) { if (storage.deleteAlarm) await storage.deleteAlarm(); } else if (storage.setAlarm) await storage.setAlarm(now + REMIND); }
const open = (label) => [row(btn(PLAY, label, "♟️", 1))], WHERE = "In the game: Your things, The Living Server.";
async function tell(rec, dm) {
  if (!dm) return; const win = resultOf(rec), t = turnId(rec);
  if (win) { for (const p of rec.players) await dm(p.id, { content: `${label(rec.game)} by post is over. ${win === "draw" ? "It's a draw." : win === p.id ? "You won." : `**${clean(other(rec, p.id).name, 32)}** won.`}` }); return; }
  await dm(t, { content: `${label(rec.game)} by post: **your turn** against **${clean(other(rec, t).name, 32)}**. ${WHERE}`, components: open("Open the game") });
}
/** The alarm: remind the player to move, then end a game left for a week. Returns true when this object is a by-post game. */
export async function postAlarm(storage, { dm, now = Date.now() }) {
  const rec = await storage.get("bp"); if (!rec) return false; const t = turnId(rec); if (!t) return true;
  if (now - rec.at >= FORFEIT) { rec.ref = playMove(rec.ref, t, { type: "resign" }); await commit(storage, rec, now); await tell(rec, dm); return true; }
  if (!rec.reminded && now - rec.at >= REMIND) { rec.reminded = true; await storage.put("bp", rec); await dm(t, { content: `${label(rec.game)} by post: **${clean(other(rec, t).name, 32)}** is waiting for your move. The game ends after a week without one. ${WHERE}`, components: open("Open the game") }); }
  await storage.setAlarm(rec.at + (rec.reminded ? FORFEIT : REMIND)); return true;
}

// ---- the Activity's API side ----
const ask = async (env, id, body) => { const r = await env.TABLES.get(env.TABLES.idFromName("bypost:" + id)).fetch("https://table/bypost", { method: "POST", body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
export async function myGames(env, id) {
  const out = []; for (const k of (await listAll(env.PROFILES, `bpu:${id}:`)).slice(0, 12)) { const g = k.name.split(":")[2], r = await ask(env, g, { op: "view", me: { id } }); if (r.status === 404) { await env.PROFILES.delete(k.name); continue; } if (r.status === 200) { const { view, ...x } = r.body; out.push(x); } }
  return out;
}
export const openGames = async (kv, me) => (await listAll(kv, "bpo:")).slice(0, 30).map((k) => ({ id: k.name.slice(4), ...(k.metadata || {}), mine: (k.metadata || {}).uid === me })).filter((x) => Object.hasOwn(POST_GAMES, x.game || ""));
export async function postRoute(env, me, b) {
  const kv = env.PROFILES, who = { id: String(me.id), name: clean(me.global_name || me.username, 32) || "A seeker" }, id = String(b.id || "");
  if (b.op === "new") {
    if (!Object.hasOwn(POST_GAMES, b.game || "")) return { status: 400, body: { error: "that game can't be played by post" } };
    if ((await myGames(env, who.id)).filter((g) => !g.result).length >= MAX_GAMES) return { status: 400, body: { error: `${MAX_GAMES} games at a time is the limit` } };
    const fresh = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join(""), r = await ask(env, fresh, { op: "new", id: fresh, game: b.game, me: who }); if (r.status !== 200) return r;
    await Promise.all([kv.put("bpo:" + fresh, "1", { metadata: { game: b.game, name: who.name, uid: who.id }, expirationTtl: 60 * 60 * 24 * 14 }), kv.put(`bpu:${who.id}:${fresh}`, "1", { expirationTtl: TTL })]);
    return { status: 200, body: { ok: true, id: fresh, fresh: true } };
  }
  if (!/^[0-9a-f]{16}$/.test(id) || !["accept", "cancel", "view", "move"].includes(b.op)) return { status: 400, body: { error: "unknown game" } };
  const r = await ask(env, id, { op: b.op, me: who, move: b.move });
  if (b.op === "accept" && r.status === 200) await Promise.all([kv.delete("bpo:" + id), kv.put(`bpu:${who.id}:${id}`, "1", { expirationTtl: TTL }), kv.put(`bpu:${r.body.players[0].id}:${id}`, "1", { expirationTtl: TTL })]);
  if ((b.op === "accept" && r.status === 409) || (b.op === "cancel" && r.status === 200)) await kv.delete("bpo:" + id);
  return r;
}
