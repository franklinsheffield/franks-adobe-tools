// Cast Spells guest relay.
//
//  POST /api/room                 {room, guestKey, hostKey, name}  register a guest slot (first time only)
//  POST /api/room/<id>/tally      {on}     X-Host-Key   guest sees LIVE / standby
//  POST /api/room/<id>/talkback   {text}   X-Host-Key   message shown on the guest's screen
//  GET  /api/room/<id>/status              X-Host-Key   {guest, receiver, guestName}
//  GET  /g/<id>                   guest page (key in the #hash)
//  GET  /r/<id>                   receiver page for the Cast Spells browser source (host key in the #hash)
//  GET  /ws/<id>?role=guest|receiver&key=...   signaling WebSocket
//
// Studio room chat (one studio per Cast Spells session, shared by all guests):
//  POST /api/studio                      {studio, hostKey, name}        register (first time only)
//  POST /api/studio/<id>/guests          {room, guestKey, name} or {room, remove:true}  X-Host-Key   allow / remove a guest
//  GET  /api/studio/<id>/messages?after=N                        X-Host-Key   host reads new messages
//  POST /api/studio/<id>/messages        {text}                  X-Host-Key   host posts
//  POST /api/studio/<id>/mute            {room, muted}           X-Host-Key
//  POST /api/studio/<id>/clear                                   X-Host-Key
//  GET  /chat/<id>?room=..&key=..        guest chat WebSocket (key = that slot's guest key)
//
// Waiting room, stage and controls:
//  POST /api/studio/<id>/lobby           {open, joinKey}                X-Host-Key   open / close the waiting room
//  GET  /api/studio/<id>/lobby                                          X-Host-Key   {open, waiting:[{id,name,at}]}
//  POST /api/studio/<id>/lobby/admit     {id, room, guestKey, link}     X-Host-Key   let someone in (link = their guest page path)
//  POST /api/studio/<id>/lobby/decline   {id}                           X-Host-Key
//  GET  /api/studio/<id>/qr                                             X-Host-Key   {link, svg} join link + QR code
//  POST /api/studio/<id>/stage           {layouts, scenes, people, layout, scene, spotlight, mode, controller}  X-Host-Key
//  GET  /join/<id>                       join page (join key in the #hash): name, camera check, waiting room
//  GET  /lobby/<id>?key=..&name=..       waiting-room WebSocket
// Stream accounts + comments (rooms hold up to 6 people: host + 5 guests):
//  GET  /api/studio/<id>/streams                                        X-Host-Key   {rev, people:[{room,name,list}]} every guest's accounts
//  POST /api/studio/<id>/streams/status  {status:{room:{id:state}}}     X-Host-Key   shown on each guest's page
//  POST /api/studio/<id>/live            {on, chat:[{platform,channel}]} X-Host-Key  show live: read comments from every account
//  GET  /api/studio/<id>/feed                                          X-Host-Key   comments feed health per source
//  GET  messages?...&c=N also returns comments after N and streamsRev.
// Guests send {type:"streams", list:[{id,name,platform,server,key,chat,on}]} (up to 10).
// Guests send {type:"state", hand, sharing} and {type:"control", action, value}
// on the chat socket; the host reads states + commands from GET messages?cmd=N.
import { GUEST_HTML, RECEIVER_HTML, JOIN_HTML, COMMON_JS } from "./pages.mjs";
import { Studio } from "./studio.mjs";

export { Studio };

const ROOM_RE = /^[A-Za-z0-9_-]{8,40}$/;
const KEY_RE = /^[A-Za-z0-9_-]{16,80}$/;
const MAX_MSG = 64 * 1024;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const html = (body) =>
  new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "permissions-policy": "camera=(self), microphone=(self), display-capture=(self)",
      "referrer-policy": "no-referrer",
    },
  });

// ICE for guest and receiver pages. With TURN_SECRET + TURN_HOST set (self-hosted castrooms),
// adds a coturn server with time-limited credentials (coturn use-auth-secret / REST API scheme).
export async function iceConfig(env, now = Date.now()) {
  const iceServers = [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: "stun:stun.l.google.com:19302" }];
  if (env.TURN_SECRET && env.TURN_HOST) {
    const username = `${Math.floor(now / 1000) + 24 * 3600}:castspells`;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TURN_SECRET), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(username)));
    const credential = btoa(String.fromCharCode(...sig));
    const h = env.TURN_HOST;
    iceServers.unshift({ urls: [`stun:${h}:3478`, `turn:${h}:3478?transport=udp`, `turn:${h}:3478?transport=tcp`], username, credential });
  }
  return { iceServers };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);

    if (url.pathname === "/" || url.pathname === "")
      return new Response("Cast Spells guest relay", { headers: { "content-type": "text/plain" } });
    if (url.pathname === "/common.js")
      return new Response(COMMON_JS, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });

    if (parts[0] === "g" && ROOM_RE.test(parts[1] || "")) return html(GUEST_HTML);
    if (parts[0] === "r" && ROOM_RE.test(parts[1] || "")) return html(RECEIVER_HTML);
    if (parts[0] === "join" && ROOM_RE.test(parts[1] || "")) return html(JOIN_HTML);

    if (url.pathname === "/api/ice") return json(await iceConfig(env));

    if (parts[0] === "lobby" && ROOM_RE.test(parts[1] || "")) {
      if (request.headers.get("upgrade") !== "websocket") return json({ error: "websocket only" }, 426);
      return studioStub(env, parts[1]).fetch(`https://studio/lobby-ws${url.search}`, request);
    }

    if (parts[0] === "api" && parts[1] === "studio") {
      if (parts.length === 2 && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
        if (!ROOM_RE.test(body.studio || "") || !KEY_RE.test(body.hostKey || "")) return json({ error: "bad studio or key" }, 400);
        return studioStub(env, body.studio).fetch("https://studio/register", {
          method: "POST",
          body: JSON.stringify({ hostKey: body.hostKey, name: String(body.name || "").slice(0, 60) }),
        });
      }
      const id = parts[2];
      const action = parts.slice(3).join("/");
      if (!ROOM_RE.test(id || "") || !["guests", "messages", "mute", "clear", "lobby", "lobby/admit", "lobby/decline", "qr", "stage", "streams", "streams/status", "live", "feed"].includes(action))
        return json({ error: "not found" }, 404);
      const init = { method: request.method, headers: { "x-host-key": request.headers.get("x-host-key") || "" } };
      if (request.method === "POST") init.body = await request.text();
      const search = action === "qr" ? `?origin=${encodeURIComponent(url.origin)}&studio=${encodeURIComponent(id)}` : url.search;
      return studioStub(env, id).fetch(`https://studio/${action}${search}`, init);
    }

    if (parts[0] === "chat" && ROOM_RE.test(parts[1] || "")) {
      if (request.headers.get("upgrade") !== "websocket") return json({ error: "websocket only" }, 426);
      return studioStub(env, parts[1]).fetch(`https://studio/ws${url.search}`, request);
    }

    if (parts[0] === "api" && parts[1] === "room") {
      if (parts.length === 2 && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
        if (!ROOM_RE.test(body.room || "") || !KEY_RE.test(body.guestKey || "") || !KEY_RE.test(body.hostKey || ""))
          return json({ error: "bad room or keys" }, 400);
        return roomStub(env, body.room).fetch("https://room/register", {
          method: "POST",
          body: JSON.stringify({ guestKey: body.guestKey, hostKey: body.hostKey, name: String(body.name || "").slice(0, 60), studio: ROOM_RE.test(body.studio || "") ? body.studio : "" }),
        });
      }
      const id = parts[2];
      if (!ROOM_RE.test(id || "")) return json({ error: "bad room" }, 400);
      const action = parts[3];
      if (!["tally", "talkback", "status"].includes(action)) return json({ error: "not found" }, 404);
      const init = { method: request.method, headers: { "x-host-key": request.headers.get("x-host-key") || "" } };
      if (request.method === "POST") init.body = await request.text();
      return roomStub(env, id).fetch(`https://room/${action}`, init);
    }

    if (parts[0] === "ws" && ROOM_RE.test(parts[1] || "")) {
      if (request.headers.get("upgrade") !== "websocket") return json({ error: "websocket only" }, 426);
      return roomStub(env, parts[1]).fetch(`https://room/ws${url.search}`, request);
    }

    return json({ error: "not found" }, 404);
  },
};

function studioStub(env, studio) {
  return env.STUDIOS.get(env.STUDIOS.idFromName(studio));
}

function roomStub(env, room) {
  return env.ROOMS.get(env.ROOMS.idFromName(room));
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export class GuestRoom {
  constructor(state) {
    this.state = state;
  }

  async keys() {
    return (await this.state.storage.get("keys")) || null;
  }

  sockets(role) {
    return this.state.getWebSockets(role);
  }

  send(role, msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.sockets(role)) {
      try { ws.send(text); } catch { /* closed */ }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/register") {
      const body = await request.json();
      const existing = await this.keys();
      if (existing) {
        // Re-registering with the same keys is fine (Cast Spells does it on every start).
        if (safeEqual(existing.guestKey, body.guestKey) && safeEqual(existing.hostKey, body.hostKey)) {
          await this.state.storage.put("keys", { ...existing, name: body.name || existing.name, studio: body.studio || existing.studio || "" });
          return json({ ok: true });
        }
        return json({ error: "room taken" }, 409);
      }
      await this.state.storage.put("keys", { guestKey: body.guestKey, hostKey: body.hostKey, name: body.name || "", studio: body.studio || "" });
      return json({ ok: true });
    }

    const keys = await this.keys();
    if (!keys) return json({ error: "unknown room" }, 404);

    if (path === "/ws") {
      const role = url.searchParams.get("role");
      const key = url.searchParams.get("key") || "";
      const ok = (role === "guest" && safeEqual(key, keys.guestKey)) || (role === "receiver" && safeEqual(key, keys.hostKey));
      if (!ok) return json({ error: "forbidden" }, 403);

      // One guest and one receiver per room: a new connection replaces the old one.
      for (const old of this.sockets(role)) {
        try { old.close(4000, "replaced"); } catch { /* closed */ }
      }
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [role]);
      const other = role === "guest" ? "receiver" : "guest";
      pair[1].send(JSON.stringify({ type: "welcome", role, name: keys.name, studio: keys.studio || "", tally: !!keys.tally, peer: this.sockets(other).length > 0 }));
      this.send(other, { type: "peer-joined", role });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (!safeEqual(request.headers.get("x-host-key") || "", keys.hostKey)) return json({ error: "forbidden" }, 403);

    if (path === "/status") {
      return json({ guest: this.sockets("guest").length > 0, receiver: this.sockets("receiver").length > 0, name: keys.name, guestName: keys.guestName || "" });
    }
    if (path === "/tally") {
      const { on } = await request.json().catch(() => ({}));
      await this.state.storage.put("keys", { ...keys, tally: !!on });
      this.send("guest", { type: "tally", on: !!on });
      return json({ ok: true });
    }
    if (path === "/talkback") {
      const { text } = await request.json().catch(() => ({}));
      this.send("guest", { type: "talkback", text: String(text || "").slice(0, 280) });
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > MAX_MSG) return;
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    const [role] = this.state.getTags(ws);
    const other = role === "guest" ? "receiver" : "guest";
    if (msg.type === "hello" && role === "guest" && typeof msg.name === "string") {
      const keys = await this.keys();
      await this.state.storage.put("keys", { ...keys, guestName: msg.name.slice(0, 60) });
    }
    // Relay signaling only; never anything else.
    if (["offer", "answer", "ice", "hello", "bye", "restart"].includes(msg.type)) this.send(other, msg);
  }

  async webSocketClose(ws) {
    const [role] = this.state.getTags(ws);
    const other = role === "guest" ? "receiver" : "guest";
    if (this.sockets(role).filter((s) => s !== ws).length === 0) this.send(other, { type: "peer-left", role });
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}
