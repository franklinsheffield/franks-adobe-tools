// Studio room chat: one Durable Object per Cast Spells session.
// Guests chat over a WebSocket (their slot's guest key); the host reads and
// posts over HTTP with the studio host key. Keeps the newest 200 messages.

import { askOracle, costUsd, day, gate, oracleQuestion } from "./oracle.mjs";

const MAX_KEEP = 200;
const MAX_TEXT = 500;
const RATE_MS = 700; // one message per 0.7 s per guest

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
  }

  async data() {
    return (await this.state.storage.get("studio")) || null;
  }

  async messages() {
    return (await this.state.storage.get("messages")) || [];
  }

  broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.state.getWebSockets()) {
      try { ws.send(text); } catch { /* closed */ }
    }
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

    if (path === "/ws") {
      const room = url.searchParams.get("room") || "";
      const key = url.searchParams.get("key") || "";
      const guest = studio.guests[room];
      if (!guest || !safeEqual(guest.guestKey, key)) return json({ error: "forbidden" }, 403);
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [room]);
      pair[1].send(JSON.stringify({ type: "history", studio: studio.name, messages: await this.messages(), muted: studio.muted.includes(room) }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (!safeEqual(request.headers.get("x-host-key") || "", studio.hostKey)) return json({ error: "forbidden" }, 403);

    if (path === "/guests") {
      const body = await request.json().catch(() => ({}));
      if (body.remove && body.room) {
        delete studio.guests[body.room];
        await this.state.storage.put("studio", studio);
        for (const ws of this.state.getWebSockets(body.room)) { try { ws.close(4003, "removed"); } catch { /* closed */ } }
        return json({ ok: true });
      }
      if (!body.room || !body.guestKey) return json({ error: "room and guestKey needed" }, 400);
      studio.guests[body.room] = { guestKey: body.guestKey, name: String(body.name || "Guest").slice(0, 60) };
      await this.state.storage.put("studio", studio);
      return json({ ok: true });
    }
    if (path === "/messages" && request.method === "GET") {
      const after = Number(url.searchParams.get("after") || 0);
      const online = this.state.getWebSockets().map((ws) => this.state.getTags(ws)[0]);
      return json({ messages: (await this.messages()).filter((m) => m.id > after), online });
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
    if (path === "/clear") {
      await this.state.storage.put("messages", []);
      this.broadcast({ type: "cleared" });
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > 4096) return;
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (msg.type !== "chat") return;
    const [room] = this.state.getTags(ws);
    const studio = await this.data();
    if (!studio || !studio.guests[room] || studio.muted.includes(room)) return;
    const now = Date.now();
    if (now - (this.lastPost.get(room) || 0) < RATE_MS) return;
    this.lastPost.set(room, now);
    const text = cleanText(msg.text);
    if (!text) return;
    const name = cleanText(msg.name || studio.guests[room].name).slice(0, 60) || studio.guests[room].name;
    await this.add({ role: "guest", room, name, text });
  }
}
