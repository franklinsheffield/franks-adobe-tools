// Room stream accounts + live comments feed.
//
// Everyone in a room (host + up to 5 guests, 6 people) can list up to 10
// stream accounts. Guests' accounts are kept here only while they hold a seat
// (deleted when the host removes them) so the host's Cast Spells can send the
// show to them; only the host key can read them back.
//
// Comments: while the show is live the studio reads the public chat of every
// account that names a chat channel and passes it into one feed:
//   Twitch   anonymous read-only IRC (free, no login)
//   YouTube  YouTube Data API (needs the YOUTUBE_API_KEY secret; daily quota)
//   Kick     Kick's public chat socket (unofficial; best effort)
// Facebook and TikTok have no public way to read live comments without a
// business app review, so they are not read.

export const MAX_PEOPLE = 6; // host + 5 guests
export const MAX_GUESTS = MAX_PEOPLE - 1;
export const MAX_ACCOUNTS = 10;
export const PLATFORMS = ["youtube", "twitch", "facebook", "kick", "tiktok", "custom"];
export const COMMENT_PLATFORMS = ["twitch", "youtube", "kick"];
const MAX_COMMENTS = 300;

const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);

// Cleans one person's account list. Returns { list, error }.
export function cleanAccounts(input) {
  if (!Array.isArray(input)) return { list: [], error: "list needed" };
  if (input.length > MAX_ACCOUNTS) return { list: [], error: `up to ${MAX_ACCOUNTS} accounts each` };
  const list = [];
  const seen = new Set();
  for (const a of input) {
    if (!a || typeof a !== "object") continue;
    const platform = PLATFORMS.includes(a.platform) ? a.platform : "custom";
    const server = str(a.server, 300);
    const lower = server.toLowerCase();
    if (!/^(rtmps?|srt|rist):\/\//.test(lower)) return { list: [], error: `"${str(a.name, 40) || platform}": server must start with rtmp://, rtmps:// or srt://` };
    const key = str(a.key, 300);
    if (!key && !/^(srt|rist):/.test(lower)) return { list: [], error: `"${str(a.name, 40) || platform}": stream key missing` };
    let id = str(a.id, 24).replace(/[^A-Za-z0-9_-]/g, "");
    if (!id || seen.has(id)) id = Math.random().toString(36).slice(2, 10);
    seen.add(id);
    list.push({
      id,
      name: str(a.name, 40) || platform,
      platform,
      server,
      key,
      chat: COMMENT_PLATFORMS.includes(platform) ? str(a.chat, 120) : "",
      on: a.on !== false,
    });
  }
  return { list, error: "" };
}

// What a guest's page may see of their own list (keys masked).
export function publicAccounts(list) {
  return (list || []).map(({ key, ...rest }) => ({ ...rest, key: key ? "••••" + key.slice(-4) : "" }));
}

// Keeps the saved key when the guest page sends back a masked one.
export function mergeKeys(next, prev) {
  const byId = new Map((prev || []).map((a) => [a.id, a]));
  return next.map((a) => (a.key.startsWith("•") && byId.has(a.id) ? { ...a, key: byId.get(a.id).key } : a));
}

// ---- chat source parsing ----

// "twitch.tv/name", "@name", "name" -> "name" (lower case), or "".
export function twitchChannel(input) {
  const m = str(input, 120).toLowerCase().replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//, "").replace(/^[@#]/, "").match(/^[a-z0-9_]{3,25}/);
  return m ? m[0] : "";
}

export function kickChannel(input) {
  const m = str(input, 120).toLowerCase().replace(/^(https?:\/\/)?(www\.)?kick\.com\//, "").replace(/^@/, "").match(/^[a-z0-9_-]{3,40}/);
  return m ? m[0] : "";
}

// YouTube: a video link/id (watch?v=, youtu.be/, /live/) or a channel handle.
export function youtubeSource(input) {
  const s = str(input, 200);
  const vid = s.match(/(?:v=|youtu\.be\/|\/live\/|\/shorts\/)([A-Za-z0-9_-]{11})/) || s.match(/^([A-Za-z0-9_-]{11})$/);
  if (vid) return { video: vid[1] };
  const handle = s.match(/(?:youtube\.com\/)?@([A-Za-z0-9._-]{3,30})/);
  if (handle) return { handle: handle[1] };
  const chan = s.match(/(?:channel\/)?(UC[A-Za-z0-9_-]{22})/);
  if (chan) return { channelId: chan[1] };
  return null;
}

// One IRC line from Twitch -> { name, text } for chat messages, { ping } or null.
export function parseTwitchLine(line) {
  if (line.startsWith("PING")) return { ping: line.slice(5) };
  const m = line.match(/^(?:@(\S+) )?:([^!\s]+)!\S+ PRIVMSG #\S+ :(.*)$/);
  if (!m) return null;
  let name = m[2];
  if (m[1]) {
    const dn = m[1].split(";").find((t) => t.startsWith("display-name="));
    if (dn && dn.length > 13) name = dn.slice(13).replace(/\\s/g, " ");
  }
  return { name, text: m[3] };
}

// One Pusher frame from Kick -> { name, text } or null.
export function parseKickFrame(raw) {
  let f;
  try { f = JSON.parse(raw); } catch { return null; }
  if (!f || !String(f.event || "").endsWith("ChatMessageEvent")) return null;
  let d = f.data;
  if (typeof d === "string") { try { d = JSON.parse(d); } catch { return null; } }
  if (!d || typeof d.content !== "string") return null;
  return { name: d.sender?.username || "viewer", text: d.content.replace(/\[emote:\d+:([^\]]+)\]/g, ":$1:") };
}

// The chat sources to read for a studio: host's own list + every guest's.
export function chatSources(hostChat, streams, guests) {
  const out = [];
  const seen = new Set();
  const push = (platform, raw, owner) => {
    const channel = platform === "twitch" ? twitchChannel(raw) : platform === "kick" ? kickChannel(raw) : platform === "youtube" && youtubeSource(raw) ? str(raw, 200) : "";
    if (!channel) return;
    const k = platform + ":" + channel.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ key: k, platform, channel, owner });
  };
  for (const c of hostChat || []) push(c.platform, c.channel, "Host");
  for (const [room, list] of Object.entries(streams || {})) {
    if (!guests || !guests[room]) continue;
    for (const a of list) if (a.on !== false && a.chat) push(a.platform, a.chat, guests[room].name);
  }
  return out;
}

// ---- readers (run inside the Studio durable object) ----

async function openSocket(url) {
  const resp = await fetch(url, { headers: { Upgrade: "websocket" } });
  const ws = resp.webSocket;
  if (!ws) throw new Error(`no websocket (${resp.status})`);
  ws.accept();
  return ws;
}

export class CommentFeed {
  constructor(studio) {
    this.studio = studio; // Studio durable object (has state, env, broadcast)
    this.sockets = new Map(); // source key -> WebSocket
    this.yt = new Map(); // source key -> { chatId, pageToken, nextAt, tries, note }
    this.buffer = [];
    this.flushing = null;
    this.status = {}; // source key -> { state, lines, comments, error, at } (GET /feed)
  }

  mark(key, patch) {
    this.status[key] = { ...(this.status[key] || { lines: 0, comments: 0 }), ...patch, at: Date.now() };
  }

  get storage() {
    return this.studio.state.storage;
  }

  async comments() {
    return (await this.storage.get("comments")) || [];
  }

  push(platform, channel, name, text) {
    const clean = this.studio.clean(text);
    if (!clean) return;
    this.buffer.push({ platform, channel, name: str(name, 60) || "viewer", text: clean });
    if (this.buffer.length > 200) this.buffer.splice(0, this.buffer.length - 200);
    if (!this.flushing) this.flushing = new Promise((r) => setTimeout(r, 800)).then(() => this.flush());
  }

  note(platform, channel, text) {
    this.buffer.push({ platform, channel, name: "Cast Spells", text, system: true });
    if (!this.flushing) this.flushing = new Promise((r) => setTimeout(r, 100)).then(() => this.flush());
  }

  async flush() {
    this.flushing = null;
    if (!this.buffer.length) return;
    const batch = this.buffer.splice(0);
    const list = await this.comments();
    let seq = (await this.storage.get("commentSeq")) || 0;
    const now = Date.now();
    const added = batch.map((c) => ({ id: ++seq, at: now, ...c }));
    list.push(...added);
    while (list.length > MAX_COMMENTS) list.shift();
    await this.storage.put({ comments: list, commentSeq: seq });
    this.studio.broadcast({ type: "comments", comments: added });
  }

  // Bring the open readers in line with the wanted sources.
  async sync(sources) {
    const wanted = new Map(sources.map((s) => [s.key, s]));
    for (const [k, ws] of this.sockets) {
      if (!wanted.has(k)) { try { ws.close(1000, "done"); } catch { /* closed */ } this.sockets.delete(k); }
    }
    for (const k of [...this.yt.keys()]) if (!wanted.has(k)) this.yt.delete(k);
    for (const s of sources) {
      if (s.platform === "twitch" && !this.sockets.has(s.key)) await this.openTwitch(s).catch((e) => this.note("twitch", s.channel, `Twitch comments for ${s.channel} couldn't connect (${e.message}).`));
      if (s.platform === "kick" && !this.sockets.has(s.key)) await this.openKick(s).catch(() => this.note("kick", s.channel, `Kick comments for ${s.channel} couldn't connect (Kick may be blocking outside readers).`));
      if (s.platform === "youtube" && !this.yt.has(s.key)) this.yt.set(s.key, { source: s, nextAt: 0, tries: 0 });
    }
    if (this.yt.size) await this.pollYouTube();
  }

  stopAll() {
    for (const ws of this.sockets.values()) { try { ws.close(1000, "off air"); } catch { /* closed */ } }
    this.sockets.clear();
    this.yt.clear();
  }

  async openTwitch(s) {
    this.mark(s.key, { state: "connecting" });
    let ws;
    try {
      ws = await openSocket("https://irc-ws.chat.twitch.tv/");
    } catch (e) {
      this.mark(s.key, { state: "error", error: String(e.message || e) });
      throw e;
    }
    this.sockets.set(s.key, ws);
    this.mark(s.key, { state: "open" });
    ws.addEventListener("message", (e) => {
      const text = typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data);
      for (const line of text.split("\r\n")) {
        if (!line) continue;
        const st = this.status[s.key] || {};
        this.mark(s.key, { lines: (st.lines || 0) + 1, last: line.replace(/^@\S+ /, "").slice(0, 120) });
        if (/ 366 /.test(line)) { this.mark(s.key, { state: "joined" }); this.note("twitch", s.channel, `Reading Twitch comments for ${s.channel}.`); }
        if (/ NOTICE /.test(line)) this.mark(s.key, { error: line.slice(0, 200) });
        const p = parseTwitchLine(line);
        if (!p) continue;
        if (p.ping !== undefined) { try { ws.send("PONG " + p.ping); } catch { /* closed */ } continue; }
        this.mark(s.key, { comments: ((this.status[s.key] || {}).comments || 0) + 1 });
        this.push("twitch", s.channel, p.name, p.text);
      }
    });
    ws.addEventListener("close", (e) => {
      this.mark(s.key, { state: "closed", error: `closed ${e.code} ${e.reason || ""}`.trim() });
      if (this.sockets.get(s.key) === ws) this.sockets.delete(s.key);
    });
    ws.addEventListener("error", (e) => this.mark(s.key, { state: "error", error: String(e.message || "socket error") }));
    ws.send("CAP REQ :twitch.tv/tags");
    ws.send("PASS SCHMOOPIIE");
    ws.send("NICK justinfan" + (10000 + Math.floor(Math.random() * 80000)));
    ws.send("JOIN #" + s.channel);
  }

  async openKick(s) {
    const info = await fetch(`https://kick.com/api/v2/channels/${s.channel}`, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 CastSpells" } });
    if (!info.ok) throw new Error("channel lookup " + info.status);
    const room = (await info.json())?.chatroom?.id;
    if (!room) throw new Error("no chatroom");
    const ws = await openSocket("https://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false");
    this.sockets.set(s.key, ws);
    ws.addEventListener("message", (e) => {
      const p = parseKickFrame(String(e.data));
      if (p) this.push("kick", s.channel, p.name, p.text);
      else if (String(e.data).includes("pusher:ping")) { try { ws.send(JSON.stringify({ event: "pusher:pong", data: {} })); } catch { /* closed */ } }
    });
    ws.addEventListener("close", () => { if (this.sockets.get(s.key) === ws) this.sockets.delete(s.key); });
    ws.send(JSON.stringify({ event: "pusher:subscribe", data: { auth: "", channel: `chatrooms.${room}.v2` } }));
  }

  async yt_get(path, params) {
    const key = this.studio.env.YOUTUBE_API_KEY;
    const q = new URLSearchParams({ ...params, key });
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${q}`);
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      const reason = body?.error?.errors?.[0]?.reason || r.status;
      throw new Error(String(reason));
    }
    return body;
  }

  // Polls every YouTube source that is due; returns ms until the next one is due.
  async pollYouTube() {
    let next = 60000;
    if (!this.studio.env.YOUTUBE_API_KEY) {
      for (const [k, y] of this.yt) {
        if (!y.warned) { y.warned = true; this.note("youtube", y.source.channel, "YouTube comments need the relay's YouTube API key (not set yet)."); }
      }
      return next;
    }
    const now = Date.now();
    for (const [k, y] of this.yt) {
      if (y.nextAt > now) { next = Math.min(next, y.nextAt - now); continue; }
      try {
        if (!y.chatId) {
          const src = youtubeSource(y.source.channel) || {};
          let video = src.video;
          if (!video) {
            let channelId = src.channelId;
            if (!channelId) channelId = (await this.yt_get("channels", { part: "id", forHandle: "@" + src.handle })).items?.[0]?.id;
            if (channelId) video = (await this.yt_get("search", { part: "id", channelId, eventType: "live", type: "video", maxResults: "1" })).items?.[0]?.id?.videoId;
          }
          const chatId = video && (await this.yt_get("videos", { part: "liveStreamingDetails", id: video })).items?.[0]?.liveStreamingDetails?.activeLiveChatId;
          if (!chatId) {
            y.tries++;
            y.nextAt = now + 120000; // live may not have started yet; look again in 2 min
            if (y.tries === 1) this.note("youtube", y.source.channel, `Waiting for the YouTube live on ${y.source.channel} to start.`);
            if (y.tries >= 8) { this.yt.delete(k); this.note("youtube", y.source.channel, `No YouTube live found for ${y.source.channel}; paste the live video link instead.`); }
            continue;
          }
          y.chatId = chatId;
          y.first = true;
        }
        const page = await this.yt_get("liveChat/messages", { liveChatId: y.chatId, part: "snippet,authorDetails", maxResults: "200", ...(y.pageToken ? { pageToken: y.pageToken } : {}) });
        y.pageToken = page.nextPageToken;
        const items = page.items || [];
        for (const it of y.first ? items.slice(-5) : items) {
          const text = it.snippet?.displayMessage;
          if (text) this.push("youtube", y.source.channel, it.authorDetails?.displayName, text);
        }
        y.first = false;
        y.nextAt = now + Math.max(10000, page.pollingIntervalMillis || 0); // 10 s minimum saves daily quota
      } catch (e) {
        if (e.message === "quotaExceeded") {
          this.yt.delete(k);
          this.note("youtube", y.source.channel, "YouTube comments paused: the relay's daily YouTube quota is used up (resets at midnight Pacific).");
          continue;
        }
        if (e.message === "liveChatEnded" || e.message === "liveChatNotFound") { y.chatId = ""; y.pageToken = ""; }
        y.nextAt = now + 30000;
      }
      next = Math.min(next, Math.max(1000, y.nextAt - now));
    }
    return next;
  }
}
