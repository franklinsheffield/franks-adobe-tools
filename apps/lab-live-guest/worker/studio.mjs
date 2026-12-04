// Studio room chat: one Durable Object per Cast Spells session.
// Guests chat over a WebSocket (their slot's guest key); the host reads and
// posts over HTTP with the studio host key. Keeps the newest 200 messages.

import { CommentFeed, MAX_GUESTS, cleanAccounts, publicAccounts, mergeKeys, chatSources } from "./comments.mjs";
import qrcode from "qrcode-generator";
import { askOracle, costUsd, day, gate, oracleQuestion } from "./oracle.mjs";

const MAX_KEEP = 200;
const MAX_TEXT = 500;
const RATE_MS = 700; // one message per 0.7 s per guest
const CONTROL_RATE_MS = 1000; // one control command per second per guest
const MAX_LOBBY = 30;
const MAX_COMMANDS = 50;
const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
const KEY_RE = /^[A-Za-z0-9_-]{16,80}$/;
export const CONTROL_ACTIONS = ["layout", "spotlight", "scene"];
export const MODES = ["host", "assigned", "everyone"];
const STREAMS_RATE_MS = 2000;

// Who may work the stage controls. host: only the Cast Spells host.
// assigned: the host plus one chosen guest. everyone: every guest in the room.
export function canControl(studio, room) {
  const mode = studio.mode || "host";
  return mode === "everyone" || (mode === "assigned" && !!room && studio.controller === room);
}

// Checks a guest's control command against what the host published. Returns
// the cleaned command or null.
export function checkControl(stage, msg) {
  if (!stage || !msg || !CONTROL_ACTIONS.includes(msg.action)) return null;
  const value = String(msg.value ?? "").slice(0, 80);
  if (msg.action === "layout" && !(stage.layouts || []).some((l) => l.id === value)) return null;
  if (msg.action === "scene" && !(stage.scenes || []).includes(value)) return null;
  if (msg.action === "spotlight" && value && !(stage.people || []).some((p) => p.room === value)) return null;
  return { action: msg.action, value };
}

export function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true });
}

// Small word filter for guest messages (host messages are not filtered).
const BLOCK = ["fuck", "shit", "cunt", "nigger", "nigga", "faggot", "retard", "whore", "slut"];

export function cleanText(text) {
  let t = String(text || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, MAX_TEXT);
  for (const w of BLOCK) {
    const re = new RegExp(`\\b${w}\\w*`, "gi");
    t = t.replace(re, (m) => m[0] + "*".repeat(Math.max(1, m.length - 1)));
  }
  return t;
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export class Studio {
  constructor(state, env) {
    this.state = state;
    this.env = env || {};
    this.lastPost = new Map();
    this.feed = new CommentFeed(this);
  }

  clean(text) {
    return cleanText(text);
  }

  async streams() {
    return (await this.state.storage.get("streams")) || {};
  }

  async bumpStreams() {
    await this.state.storage.put("streamsRev", ((await this.state.storage.get("streamsRev")) || 0) + 1);
  }

  // Re-reads every chat source while the show is live (also after a restart).
  async syncFeed(studio) {
    const live = await this.state.storage.get("live");
    if (!live || !live.on) { this.feed.stopAll(); return 60000; }
    await this.feed.sync(chatSources(live.hostChat, await this.streams(), (studio || (await this.data()) || {}).guests));
    return this.feed.pollYouTube();
  }

  async alarm() {
    const live = await this.state.storage.get("live");
    if (!live || !live.on) return;
    const next = await this.syncFeed();
    await this.state.storage.setAlarm(Date.now() + Math.min(Math.max(next, 2000), 15000));
  }

  // People in the room are capped (host + MAX_GUESTS). Re-admitting a seat is fine.
  roomFull(studio, room) {
    return !studio.guests[room] && Object.keys(studio.guests).length >= MAX_GUESTS;
  }

  async data() {
    return (await this.state.storage.get("studio")) || null;
  }

  async messages() {
    return (await this.state.storage.get("messages")) || [];
  }

  // Guests in the room (chat sockets), not people in the waiting room.
  roomSockets() {
    return this.state.getWebSockets().filter((ws) => this.state.getTags(ws)[0] !== "lobby");
  }

  broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.roomSockets()) {
      try { ws.send(text); } catch { /* closed */ }
    }
  }

  lobbySockets() {
    return this.state.getWebSockets("lobby");
  }

  waiting() {
    return this.lobbySockets()
      .map((ws) => { try { return ws.deserializeAttachment(); } catch { return null; } })
      .filter((a) => a && a.id)
      .map(({ id, name, at }) => ({ id, name, at }));
  }

  stageFor(studio, room) {
    const stage = studio.stage || {};
    const controller = studio.controller && studio.guests[studio.controller] ? studio.guests[studio.controller].name : "";
    return { type: "stage", ...stage, mode: studio.mode || "host", controller, canControl: canControl(studio, room) };
  }

  sendStage(studio) {
    for (const ws of this.roomSockets()) {
      const [room] = this.state.getTags(ws);
      try { ws.send(JSON.stringify(this.stageFor(studio, room))); } catch { /* closed */ }
    }
  }

  async addCommand(cmd) {
    const list = (await this.state.storage.get("commands")) || [];
    const seq = ((await this.state.storage.get("cmdSeq")) || 0) + 1;
    list.push({ id: seq, at: Date.now(), ...cmd });
    while (list.length > MAX_COMMANDS) list.shift();
    await this.state.storage.put({ commands: list, cmdSeq: seq });
  }

  async add(entry) {
    const list = await this.messages();
    const seq = ((await this.state.storage.get("seq")) || 0) + 1;
    const msg = { id: seq, at: Date.now(), ...entry };
    list.push(msg);
    while (list.length > MAX_KEEP) list.shift();
    await this.state.storage.put({ messages: list, seq });
    this.broadcast({ type: "chat", message: msg });
    if (entry.role !== "oracle") {
      const q = oracleQuestion(entry.text);
      if (q !== null) this.pendingOracle = this.runOracle(q, entry, list).catch(() => {});
    }
    return msg;
  }

  async runOracle(question, entry, list) {
    const state = (await this.state.storage.get("oracle")) || { lastAt: 0, spent: {} };
    const verdict = gate(this.env, state);
    if (!verdict.ok) {
      if (verdict.reply) await this.add({ role: "oracle", name: "Oracle", text: verdict.reply });
      return;
    }
    state.lastAt = Date.now();
    await this.state.storage.put("oracle", state);
    this.broadcast({ type: "oracle", thinking: true });
    let text;
    try {
      const history = list.filter((m) => m.role !== "system").map((m) => ({ role: m.role, name: m.name, text: m.text }));
      const answer = await askOracle(this.env, history.slice(0, -1), question, entry.name || entry.role);
      text = answer.text;
      const today = day();
      const fresh = (await this.state.storage.get("oracle")) || state;
      fresh.spent = { [today]: (fresh.spent?.[today] || 0) + costUsd(answer.usage) };
      await this.state.storage.put("oracle", fresh);
    } catch (e) {
      text = "The Oracle lost the thread for a moment. Ask again.";
    }
    await this.add({ role: "oracle", name: "Oracle", text: String(text).slice(0, 1200) });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/register") {
      const body = await request.json();
      const existing = await this.data();
      if (existing) {
        if (!safeEqual(existing.hostKey, body.hostKey)) return json({ error: "studio taken" }, 409);
        await this.state.storage.put("studio", { ...existing, name: body.name || existing.name });
        return json({ ok: true });
      }
      await this.state.storage.put("studio", { hostKey: body.hostKey, name: body.name || "", guests: {}, muted: [] });
      return json({ ok: true });
    }

    const studio = await this.data();
    if (!studio) return json({ error: "unknown studio" }, 404);

    if (path === "/lobby-ws") {
      const key = url.searchParams.get("key") || "";
      if (!studio.lobbyOpen || !studio.joinKey || !safeEqual(studio.joinKey, key)) return json({ error: "the waiting room is closed" }, 403);
      if (this.lobbySockets().length >= MAX_LOBBY) return json({ error: "the waiting room is full" }, 429);
      const name = cleanText(url.searchParams.get("name") || "").slice(0, 60) || "Guest";
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], ["lobby", "lobby:" + id]);
      pair[1].serializeAttachment({ id, name, at: Date.now() });
      pair[1].send(JSON.stringify({ type: "waiting", studio: studio.name || "" }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (path === "/ws") {
      const room = url.searchParams.get("room") || "";
      const key = url.searchParams.get("key") || "";
      const guest = studio.guests[room];
      if (!guest || !safeEqual(guest.guestKey, key)) return json({ error: "forbidden" }, 403);
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [room]);
      pair[1].send(JSON.stringify({ type: "history", studio: studio.name, messages: await this.messages(), muted: studio.muted.includes(room) }));
      pair[1].send(JSON.stringify(this.stageFor(studio, room)));
      pair[1].send(JSON.stringify({ type: "states", states: (await this.state.storage.get("states")) || {} }));
      const live = (await this.state.storage.get("live")) || {};
      pair[1].send(JSON.stringify({ type: "streams", list: publicAccounts((await this.streams())[room]), live: !!live.on, status: (live.status || {})[room] || {} }));
      pair[1].send(JSON.stringify({ type: "comments", comments: (await this.feed.comments()).slice(-50), history: true }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (!safeEqual(request.headers.get("x-host-key") || "", studio.hostKey)) return json({ error: "forbidden" }, 403);

    if (path === "/guests") {
      const body = await request.json().catch(() => ({}));
      if (body.remove && body.room) {
        delete studio.guests[body.room];
        if (studio.controller === body.room) studio.controller = "";
        await this.state.storage.put("studio", studio);
        const states = (await this.state.storage.get("states")) || {};
        if (states[body.room]) { delete states[body.room]; await this.state.storage.put("states", states); }
        const streams = await this.streams();
        if (streams[body.room]) {
          delete streams[body.room];
          await this.state.storage.put("streams", streams);
          await this.bumpStreams();
          await this.syncFeed(studio);
        }
        for (const ws of this.state.getWebSockets(body.room)) { try { ws.close(4003, "removed"); } catch { /* closed */ } }
        return json({ ok: true });
      }
      if (!body.room || !body.guestKey) return json({ error: "room and guestKey needed" }, 400);
      if (this.roomFull(studio, body.room)) return json({ error: `the room is full (${MAX_GUESTS + 1} people)` }, 409);
      studio.guests[body.room] = { guestKey: body.guestKey, name: String(body.name || "Guest").slice(0, 60) };
      await this.state.storage.put("studio", studio);
      return json({ ok: true });
    }
    if (path === "/messages" && request.method === "GET") {
      const after = Number(url.searchParams.get("after") || 0);
      const cmdAfter = Number(url.searchParams.get("cmd") || 0);
      const online = this.roomSockets().map((ws) => this.state.getTags(ws)[0]);
      const commands = ((await this.state.storage.get("commands")) || []).filter((c) => c.id > cmdAfter);
      const states = (await this.state.storage.get("states")) || {};
      const cAfter = Number(url.searchParams.get("c") || 0);
      const comments = url.searchParams.has("c") ? (await this.feed.comments()).filter((c) => c.id > cAfter).slice(-100) : undefined;
      const streamsRev = (await this.state.storage.get("streamsRev")) || 0;
      return json({ messages: (await this.messages()).filter((m) => m.id > after), online, states, commands, waiting: this.waiting().length, comments, streamsRev });
    }
    if (path === "/messages" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const text = String(body.text || "").trim().slice(0, MAX_TEXT);
      if (!text) return json({ error: "empty" }, 400);
      const msg = await this.add({ role: "host", name: String(body.name || studio.name || "Host").slice(0, 60), text });
      return json({ ok: true, message: msg });
    }
    if (path === "/mute") {
      const body = await request.json().catch(() => ({}));
      const muted = new Set(studio.muted);
      if (body.muted) muted.add(body.room); else muted.delete(body.room);
      studio.muted = [...muted];
      await this.state.storage.put("studio", studio);
      for (const ws of this.state.getWebSockets(body.room)) {
        try { ws.send(JSON.stringify({ type: "muted", muted: !!body.muted })); } catch { /* closed */ }
      }
      return json({ ok: true });
    }
    if (path === "/lobby" && request.method === "GET") {
      return json({ open: !!studio.lobbyOpen, waiting: this.waiting() });
    }
    if (path === "/lobby" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (body.open) {
        if (!KEY_RE.test(body.joinKey || "")) return json({ error: "joinKey needed" }, 400);
        studio.lobbyOpen = true;
        studio.joinKey = body.joinKey;
      } else {
        studio.lobbyOpen = false;
        for (const ws of this.lobbySockets()) {
          try { ws.send(JSON.stringify({ type: "declined", reason: "closed" })); ws.close(4004, "closed"); } catch { /* closed */ }
        }
      }
      await this.state.storage.put("studio", studio);
      return json({ ok: true, open: studio.lobbyOpen });
    }
    if (path === "/lobby/admit" || path === "/lobby/decline") {
      const body = await request.json().catch(() => ({}));
      const [ws] = this.state.getWebSockets("lobby:" + String(body.id || ""));
      if (!ws) return json({ error: "no longer waiting" }, 404);
      if (path === "/lobby/decline") {
        try { ws.send(JSON.stringify({ type: "declined" })); ws.close(4004, "declined"); } catch { /* closed */ }
        return json({ ok: true });
      }
      const link = String(body.link || "");
      if (!ID_RE.test(body.room || "") || !KEY_RE.test(body.guestKey || "") || !link.startsWith("/g/" + body.room + "?"))
        return json({ error: "room, guestKey and link needed" }, 400);
      if (this.roomFull(studio, body.room)) return json({ error: `the room is full (${MAX_GUESTS + 1} people)` }, 409);
      const { name } = ws.deserializeAttachment() || {};
      studio.guests[body.room] = { guestKey: body.guestKey, name: String(body.name || name || "Guest").slice(0, 60) };
      await this.state.storage.put("studio", studio);
      try { ws.send(JSON.stringify({ type: "admitted", link })); ws.close(1000, "admitted"); } catch { /* closed */ }
      return json({ ok: true });
    }
    if (path === "/qr") {
      if (!studio.joinKey) return json({ error: "open the waiting room first" }, 409);
      const origin = url.searchParams.get("origin") || "";
      const link = `${origin}/join/${url.searchParams.get("studio") || ""}#${studio.joinKey}`;
      return json({ link, svg: qrSvg(link) });
    }
    if (path === "/stage") {
      const body = await request.json().catch(() => ({}));
      const str = (v, n = 80) => String(v ?? "").slice(0, n);
      studio.stage = {
        layouts: (Array.isArray(body.layouts) ? body.layouts : []).slice(0, 16).map((l) => ({ id: str(l.id, 30), label: str(l.label, 40) })),
        scenes: (Array.isArray(body.scenes) ? body.scenes : []).slice(0, 40).map((x) => str(x)),
        people: (Array.isArray(body.people) ? body.people : []).slice(0, 24).map((p) => ({ room: str(p.room, 40), name: str(p.name, 60) })),
        layout: str(body.layout, 30),
        scene: str(body.scene),
        spotlight: str(body.spotlight, 40),
      };
      if (MODES.includes(body.mode)) studio.mode = body.mode;
      studio.controller = studio.mode === "assigned" ? str(body.controller, 40) : "";
      await this.state.storage.put("studio", studio);
      this.sendStage(studio);
      return json({ ok: true });
    }
    if (path === "/streams" && request.method === "GET") {
      const rev = (await this.state.storage.get("streamsRev")) || 0;
      const streams = await this.streams();
      const people = Object.entries(streams)
        .filter(([room]) => studio.guests[room])
        .map(([room, list]) => ({ room, name: studio.guests[room].name, list }));
      return json({ rev, people });
    }
    if (path === "/streams/status") {
      const body = await request.json().catch(() => ({}));
      const live = (await this.state.storage.get("live")) || {};
      const status = {};
      for (const [room, map] of Object.entries(body.status || {})) {
        if (!studio.guests[room] || !map || typeof map !== "object") continue;
        status[room] = {};
        for (const [id, st] of Object.entries(map).slice(0, 10)) status[room][String(id).slice(0, 24)] = String(st).slice(0, 60);
      }
      live.status = status;
      await this.state.storage.put("live", live);
      for (const ws of this.roomSockets()) {
        const [room] = this.state.getTags(ws);
        try { ws.send(JSON.stringify({ type: "stream-status", live: !!live.on, status: status[room] || {} })); } catch { /* closed */ }
      }
      return json({ ok: true });
    }
    if (path === "/live") {
      const body = await request.json().catch(() => ({}));
      const hostChat = (Array.isArray(body.chat) ? body.chat : []).slice(0, 10).map((c) => ({ platform: String(c.platform || ""), channel: String(c.channel || "").slice(0, 200) }));
      const live = { on: !!body.on, hostChat, status: body.on ? ((await this.state.storage.get("live")) || {}).status || {} : {} };
      await this.state.storage.put("live", live);
      if (live.on) {
        await this.syncFeed(studio);
        await this.state.storage.setAlarm(Date.now() + 5000);
      } else {
        this.feed.stopAll();
        await this.state.storage.deleteAlarm();
      }
      for (const ws of this.roomSockets()) {
        try { ws.send(JSON.stringify({ type: "stream-status", live: live.on, status: {} })); } catch { /* closed */ }
      }
      return json({ ok: true, sources: chatSources(hostChat, await this.streams(), studio.guests).map((s) => s.key) });
    }
    if (path === "/feed") {
      // Comments feed health: one row per chat source (state, lines seen, comments, last error).
      const live = (await this.state.storage.get("live")) || {};
      return json({ live: !!live.on, open: [...this.feed.sockets.keys()], youtube: [...this.feed.yt.keys()], status: this.feed.status, stored: (await this.feed.comments()).length, now: Date.now() });
    }
    if (path === "/clear") {
      await this.state.storage.put("messages", []);
      this.broadcast({ type: "cleared" });
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > 16384) return;
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    const [room] = this.state.getTags(ws);
    if (room === "lobby") return;
    const studio = await this.data();
    if (!studio || !studio.guests[room]) return;
    if (msg.type === "state") {
      const states = (await this.state.storage.get("states")) || {};
      const before = states[room] || {};
      const now = { hand: !!msg.hand, sharing: !!msg.sharing, at: Date.now() };
      states[room] = now;
      await this.state.storage.put("states", states);
      this.broadcast({ type: "states", states });
      if (now.hand && !before.hand) await this.add({ role: "system", name: "Room", text: `${studio.guests[room].name} raised a hand` });
      return;
    }
    if (msg.type === "control") {
      if (!canControl(studio, room)) return;
      const t = Date.now();
      if (t - (this.lastControl?.get(room) || 0) < CONTROL_RATE_MS) return;
      (this.lastControl ||= new Map()).set(room, t);
      const cmd = checkControl(studio.stage, msg);
      if (cmd) await this.addCommand({ room, name: studio.guests[room].name, ...cmd });
      return;
    }
    if (msg.type === "streams") {
      const t = Date.now();
      if (t - (this.lastStreams?.get(room) || 0) < STREAMS_RATE_MS) return;
      (this.lastStreams ||= new Map()).set(room, t);
      const streams = await this.streams();
      const incoming = (Array.isArray(msg.list) ? msg.list : []).map((x) => ({ ...(x || {}), key: String(x?.key ?? ""), id: String(x?.id ?? "") }));
      const { list, error } = cleanAccounts(mergeKeys(incoming, streams[room]));
      if (error) { try { ws.send(JSON.stringify({ type: "streams-error", error })); } catch { /* closed */ } return; }
      if (list.length) streams[room] = list; else delete streams[room];
      await this.state.storage.put("streams", streams);
      await this.bumpStreams();
      try { ws.send(JSON.stringify({ type: "streams", list: publicAccounts(list), saved: true })); } catch { /* closed */ }
      await this.syncFeed(studio);
      return;
    }
    if (msg.type !== "chat") return;
    if (studio.muted.includes(room)) return;
    const now = Date.now();
    if (now - (this.lastPost.get(room) || 0) < RATE_MS) return;
    this.lastPost.set(room, now);
    const text = cleanText(msg.text);
    if (!text) return;
    const name = cleanText(msg.name || studio.guests[room].name).slice(0, 60) || studio.guests[room].name;
    await this.add({ role: "guest", room, name, text });
  }
}
