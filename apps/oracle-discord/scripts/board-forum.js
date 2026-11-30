// The ♟-board-room-games forum (src/board-forum.js), run by .github/workflows/board-forum.yml. Re-runnable.
//   node scripts/board-forum.js plan   read only: prints the forum, each game's post, and what a send would do
//   node scripts/board-forum.js send   creates the forum in the Proving Hall if it is missing, posts one thread per game
//                                      (or edits the one already there), tags it Open now / Coming soon and pins its Enter card.
// A game's post turns live when its BOARD_GAMES status (activity/src/boardroom/room.js) is "live": run send again after that.
// Never deletes a channel, a thread or a message.
import { readFileSync } from "node:fs";
import { FORUM_NAME, FORUM_TOPIC, TAG_LIVE, TAG_SOON, FORUM_GAMES, forumPost, gameOfMessage, guidePost, isGuide } from "../src/board-forum.js";
import { PROVING_HALL } from "../src/play-posts.js";
import { BOARD_GAMES } from "../activity/src/boardroom/room.js";

const mode = process.argv[2], GUILD = process.env.GUILD_ID || "1530029383404884069", token = process.env.DISCORD_BOT_TOKEN;
if (!["plan", "send"].includes(mode)) { console.error("usage: board-forum.js plan|send"); process.exit(2); }
if (!token) { console.error("DISCORD_BOT_TOKEN missing"); process.exit(1); }
const send = mode === "send";
const api = async (path, o = {}) => {
  const form = o.body instanceof FormData;
  for (let i = 0; i < 5; i++) {
    const r = await fetch("https://discord.com/api/v10" + path, { ...o, headers: { authorization: "Bot " + token, ...(o.body && !form ? { "content-type": "application/json" } : {}), "x-audit-log-reason": "Science is Magic Board Room forum" } });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.ceil((j.retry_after || 1) * 1000))); continue; }
    if (!r.ok) throw new Error(`${o.method || "GET"} ${path}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }
  throw new Error("rate limited: " + path);
};
const isLive = (id) => { const g = BOARD_GAMES.find((x) => x.id === id); return !!(g && g.status === "live" && g.room); };
const P = { VIEW: 1n << 10n, SEND: 1n << 11n, EMBED: 1n << 14n, ATTACH: 1n << 15n, HISTORY: 1n << 16n, MANAGE_MESSAGES: 1n << 13n, MANAGE_THREADS: 1n << 34n, SEND_IN_THREADS: 1n << 38n };
const link = (c, m) => `https://discord.com/channels/${GUILD}/${c}${m ? "/" + m : ""}`;

const me = await api("/users/@me"), chans = await api(`/guilds/${GUILD}/channels`);
const board = chans.find((c) => c.id === PROVING_HALL.board);
if (!board || !board.parent_id) { console.error(`::error::#board-room (${PROVING_HALL.board}) or its Proving Hall category not found`); process.exit(1); }
const category = chans.find((c) => c.id === board.parent_id);
console.log(`Proving Hall category: ${category ? category.name : "?"} (${board.parent_id})`);

// 1. The forum: found by name anywhere in the server (so a forum Frank made by hand is used too), else created in the Proving Hall.
let forum = chans.find((c) => c.type === 15 && c.name === FORUM_NAME);
const wantTags = [{ name: TAG_LIVE, emoji_name: "🟢" }, { name: TAG_SOON, emoji_name: "🔒" }];
if (forum) console.log(`forum #${forum.name} = ${forum.id} (exists)`);
else {
  // Members reply in each game's thread but don't start new posts: @everyone loses Create Posts (SEND) here only; the bot keeps it.
  const overwrites = ((category && category.permission_overwrites) || []).map((o) => ({ ...o }));
  let ev = overwrites.find((o) => o.id === GUILD);
  if (!ev) { ev = { id: GUILD, type: 0, allow: "0", deny: "0" }; overwrites.push(ev); }
  ev.deny = String(BigInt(ev.deny) | P.SEND); ev.allow = String(BigInt(ev.allow) & ~P.SEND);
  overwrites.push({ id: me.id, type: 1, deny: "0", allow: String(P.VIEW | P.SEND | P.EMBED | P.ATTACH | P.HISTORY | P.MANAGE_MESSAGES | P.MANAGE_THREADS | P.SEND_IN_THREADS) });
  const body = { name: FORUM_NAME, type: 15, parent_id: board.parent_id, topic: FORUM_TOPIC, default_forum_layout: 2, default_sort_order: 1,
    default_auto_archive_duration: 10080, available_tags: wantTags, permission_overwrites: overwrites };
  console.log(`forum #${FORUM_NAME}: new, in ${category ? category.name : board.parent_id}, gallery view, tags ${wantTags.map((t) => t.name).join(" / ")}, members reply but can't start posts`);
  if (send) {
    forum = await api(`/guilds/${GUILD}/channels`, { method: "POST", body: JSON.stringify(body) }).catch((e) => {
      console.error(`::error::could not create the forum (the bot needs Manage Channels in the Proving Hall). Create a forum named ${FORUM_NAME} there by hand, then run send again. ${e.message}`);
      process.exit(1);
    });
    console.log("  created:", link(forum.id));
  }
}
let tags = (forum && forum.available_tags) || [];
if (forum && send && wantTags.some((w) => !tags.some((t) => t.name === w.name))) {
  forum = await api(`/channels/${forum.id}`, { method: "PATCH", body: JSON.stringify({ available_tags: [...tags, ...wantTags.filter((w) => !tags.some((t) => t.name === w.name))] }) });
  tags = forum.available_tags;
}
const tagId = (name) => (tags.find((t) => t.name === name) || {}).id;

// 2. Posts we already made: the forum's threads owned by the bot, keyed by the game on their first message (button or title).
const have = new Map(); let guide = null;
if (forum && forum.id) {
  const active = (await api(`/guilds/${GUILD}/threads/active`)).threads.filter((t) => t.parent_id === forum.id);
  const archived = (await api(`/channels/${forum.id}/threads/archived/public?limit=100`).catch(() => ({ threads: [] }))).threads;
  for (const t of [...active, ...archived].filter((x) => x.owner_id === me.id)) {
    const m = await api(`/channels/${t.id}/messages/${t.id}`).catch(() => null), g = gameOfMessage(m);
    if (g && !have.has(g)) have.set(g, { thread: t, msg: m });
    else if (!g && !guide && isGuide(m)) guide = { thread: t, msg: m };
  }
}

// 3. One post per game. New posts go up in reverse so the forum (sorted newest first) reads in FORUM_GAMES order.
for (const g of [...FORUM_GAMES].reverse()) {
  const live = isLive(g.id), post = forumPost(g, live), tag = tagId(live ? TAG_LIVE : TAG_SOON);
  const old = have.get(g.id);
  console.log(`${post.name}: ${live ? "OPEN" : "coming soon"}, ${post.message.embeds[0].description.length} chars; ${old ? `edit ${old.thread.id}` : "new post"}`);
  if (!send) continue;
  let threadId, msgId;
  if (old) {
    threadId = old.thread.id; msgId = old.msg.id;
    if (old.thread.thread_metadata && old.thread.thread_metadata.archived) await api(`/channels/${threadId}`, { method: "PATCH", body: JSON.stringify({ archived: false }) });
    await api(`/channels/${threadId}/messages/${msgId}`, { method: "PATCH", body: JSON.stringify(post.message) }); // attachments are kept
    await api(`/channels/${threadId}`, { method: "PATCH", body: JSON.stringify({ name: post.name, ...(tag ? { applied_tags: [tag] } : {}) }) });
  } else {
    const fd = new FormData();
    fd.append("payload_json", JSON.stringify({ name: post.name, auto_archive_duration: 10080, ...(tag ? { applied_tags: [tag] } : {}),
      message: { ...post.message, attachments: [{ id: 0, filename: post.art }] } }));
    fd.append("files[0]", new Blob([readFileSync(new URL(`../assets/board-forum/${post.art}`, import.meta.url))], { type: "image/jpeg" }), post.art);
    const t = await api(`/channels/${forum.id}/threads`, { method: "POST", body: fd });
    threadId = t.id; msgId = (t.message && t.message.id) || t.id;
    have.set(g.id, { thread: t, msg: { id: msgId } });
  }
  await api(`/channels/${threadId}/pins/${msgId}`, { method: "PUT" }).catch((e) => console.warn(`::warning::could not pin in ${post.name}: ${e.message}`));
  console.log("  done:", link(threadId));
}

// 4. The one pinned guide post at the top of the forum, with the working link to #♟️-board-room's Enter card and a link to every game post.
const threads = Object.fromEntries([...have].map(([g, x]) => [g, x.thread.id]));
const gp = guidePost(threads, { hallVoice: PROVING_HALL.voice });
console.log(`${gp.name}: ${gp.message.embeds[0].description.length} chars; ${guide ? `edit ${guide.thread.id}` : "new post"}, pinned to the top of the forum`);
if (send && forum && forum.id) {
  let tid, mid;
  if (guide) {
    tid = guide.thread.id; mid = guide.msg.id;
    if (guide.thread.thread_metadata && guide.thread.thread_metadata.archived) await api(`/channels/${tid}`, { method: "PATCH", body: JSON.stringify({ archived: false }) });
    await api(`/channels/${tid}/messages/${mid}`, { method: "PATCH", body: JSON.stringify(gp.message) });
  } else {
    const t = await api(`/channels/${forum.id}/threads`, { method: "POST", body: JSON.stringify({ name: gp.name, auto_archive_duration: 10080, message: gp.message }) });
    tid = t.id; mid = (t.message && t.message.id) || t.id;
  }
  await api(`/channels/${tid}`, { method: "PATCH", body: JSON.stringify({ name: gp.name, flags: 2 }) }) // 2 = PINNED: stays at the top of the forum
    .catch((e) => console.warn(`::warning::could not pin the guide post: ${e.message}`));
  await api(`/channels/${tid}/pins/${mid}`, { method: "PUT" }).catch(() => {});
  console.log("  done:", link(tid));
}
