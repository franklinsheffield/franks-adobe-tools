// The Oracle's ears: one Durable Object holds the bot's Discord Gateway connection so it can read typed Essence gifts
// (src/gifts.js). The rest of the Oracle is slash commands and the Activity, which need no Gateway.
//   - Intents: GUILDS, GUILD_MESSAGES, DIRECT_MESSAGES, plus MESSAGE_CONTENT when the Developer Portal allows it.
//     Without MESSAGE_CONTENT (Discord closes with 4014) it reconnects without it: DMs and messages that @mention the
//     Oracle still carry their text, so "@Oracle @Mira +500 essence" works either way.
//   - It tries MESSAGE_CONTENT again every 30 minutes, so switching it on in the portal is picked up by itself.
//   - An alarm every minute checks the heartbeat and reconnects if needed; the Worker's cron and /api/gateway wake it.
// Outbound sockets keep a Durable Object alive (Cloudflare changelog 2026-06-19).
import { handle } from "./src/gifts.js";
import { GUILD } from "./src/library.js";

const API = "https://discord.com/api/v10", GW = "https://gateway.discord.gg/?v=10&encoding=json";
export const INTENTS = { GUILDS: 1, GUILD_MESSAGES: 1 << 9, DIRECT_MESSAGES: 1 << 12, MESSAGE_CONTENT: 1 << 15 };
export const intentsFor = (content) => INTENTS.GUILDS | INTENTS.GUILD_MESSAGES | INTENTS.DIRECT_MESSAGES | (content ? INTENTS.MESSAGE_CONTENT : 0);
const TICK = 60000, RETRY_CONTENT = 30 * 60000;

export class Gateway {
  constructor(state, env) {
    this.state = state; this.env = env;
    this.ws = null; this.seq = null; this.beat = 0; this.lastAck = 0; this.hb = null; this.me = null; this.connecting = false;
    this.owner = null; this.ownerAt = 0; this.dms = {};
  }

  async fetch(req) {
    await this.ensure();
    const noContent = !!(await this.state.storage.get("noContent"));
    return new Response(JSON.stringify({ connected: !!this.ws, ready: !!this.me, messageContent: !noContent, lastAck: this.lastAck }), { headers: { "content-type": "application/json" } });
  }

  async alarm() { await this.ensure(); }

  async ensure() {
    if (!this.env.DISCORD_BOT_TOKEN) return;
    // GATEWAY_OFF=1: this copy must not listen (another server holds the Gateway). Close and stop the alarm.
    if (this.env.GATEWAY_OFF === "1") { if (this.ws) this.drop(); await this.state.storage.deleteAlarm(); return; }
    const stale = this.ws && this.beat && Date.now() - this.lastAck > this.beat * 3;
    // Turned on in the portal since? Try MESSAGE_CONTENT again every RETRY_CONTENT.
    const nc = await this.state.storage.get("noContent");
    if (nc && Date.now() - Number(nc) > RETRY_CONTENT) { await this.state.storage.delete("noContent"); if (this.ws) this.drop(); }
    if (stale) this.drop();
    if (!this.ws && !this.connecting) await this.connect().catch((e) => console.log("gateway connect failed", String(e)));
    const at = await this.state.storage.getAlarm();
    if (!at || at < Date.now()) await this.state.storage.setAlarm(Date.now() + TICK);
  }

  drop() {
    clearInterval(this.hb); this.hb = null;
    const ws = this.ws; this.ws = null; this.me = null;
    try { ws && ws.close(1000, "reconnect"); } catch (e) { /* gone */ }
  }

  async connect() {
    this.connecting = true;
    try {
      const r = await fetch(GW, { headers: { Upgrade: "websocket" } });
      const ws = r.webSocket;
      if (!ws) throw new Error("no websocket (" + r.status + ")");
      ws.accept();
      this.ws = ws; this.seq = null; this.lastAck = Date.now();
      ws.addEventListener("message", (e) => { let f; try { f = JSON.parse(e.data); } catch (x) { return; } this.frame(ws, f).catch((x) => console.log("gateway frame", String(x))); });
      ws.addEventListener("close", (e) => this.closed(ws, e.code));
      ws.addEventListener("error", () => this.closed(ws, 0));
    } finally { this.connecting = false; }
  }

  async closed(ws, code) {
    if (ws !== this.ws) return;
    console.log("gateway closed", code);
    if (code === 4014) await this.state.storage.put("noContent", Date.now());   // MESSAGE_CONTENT not enabled in the portal
    if (code === 4004) { this.drop(); return; }                            // bad token: stop until the next deploy
    this.drop();
    await this.state.storage.setAlarm(Date.now() + 5000);
  }

  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch (e) { /* closing */ } }

  async frame(ws, f) {
    if (f.s != null) this.seq = f.s;
    if (f.op === 10) {
      this.beat = f.d.heartbeat_interval; this.lastAck = Date.now();
      clearInterval(this.hb);
      this.hb = setInterval(() => this.send(ws, { op: 1, d: this.seq }), this.beat);
      const noContent = !!(await this.state.storage.get("noContent"));
      this.send(ws, { op: 2, d: { token: this.env.DISCORD_BOT_TOKEN, intents: intentsFor(!noContent), properties: { os: "linux", browser: "oracle-chamber", device: "oracle-chamber" } } });
    } else if (f.op === 11) this.lastAck = Date.now();
    else if (f.op === 1) this.send(ws, { op: 1, d: this.seq });
    else if (f.op === 7 || f.op === 9) { this.drop(); await this.state.storage.setAlarm(Date.now() + 2000); }
    else if (f.op === 0 && f.t === "READY") { this.me = f.d.user; console.log("gateway ready as", this.me && this.me.username); }
    else if (f.op === 0 && f.t === "MESSAGE_CREATE") await this.message(f.d);
  }

  // ---- Discord REST + KV for gifts ----
  api(method, path, body) {
    return fetch(API + path, { method, headers: { authorization: "Bot " + this.env.DISCORD_BOT_TOKEN, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  }
  async ownerId() {
    if (this.owner && Date.now() - this.ownerAt < 3600000) return this.owner;
    const r = await this.api("GET", `/guilds/${this.env.GUILD_ID || GUILD}`).catch(() => null);
    const g = r && r.ok ? await r.json().catch(() => null) : null;
    if (g && g.owner_id) { this.owner = String(g.owner_id); this.ownerAt = Date.now(); }
    return this.owner;
  }
  async message(m) {
    if (!m || !m.author || m.author.bot || !m.content) return;
    if (m.guild_id && String(m.guild_id) !== String(this.env.GUILD_ID || GUILD)) return;
    const kv = this.env.PROFILES, owner = await this.ownerId();
    const extra = (kv && (await kv.get("gifts:granters", "json"))) || [];
    const envList = String(this.env.ESSENCE_GRANTERS || "").split(/[\s,]+/).filter((x) => /^\d{5,25}$/.test(x));
    const st = this.state.storage, self = this;
    const out = await handle(m, {
      botId: this.me ? this.me.id : "", owner, granters: [...envList, ...extra], extraGranters: extra, now: Date.now(),
      reply: (text, ping) => self.api("POST", `/channels/${m.channel_id}/messages`, { content: text, allowed_mentions: ping ? { parse: ["users"], replied_user: false } : { parse: [] }, message_reference: { message_id: m.id, fail_if_not_exists: false } }),
      dm: async (userId, text) => {
        let ch = self.dms[userId];
        if (!ch) { const r = await self.api("POST", "/users/@me/channels", { recipient_id: userId }); const j = r.ok ? await r.json() : null; ch = j && j.id; if (ch) self.dms[userId] = ch; }
        if (ch) await self.api("POST", `/channels/${ch}/messages`, { content: text, allowed_mentions: { parse: [] } });
      },
      findMember: async (name) => {
        const r = await self.api("GET", `/guilds/${self.env.GUILD_ID || GUILD}/members/search?limit=10&query=${encodeURIComponent(name)}`).catch(() => null);
        const list = r && r.ok ? await r.json().catch(() => []) : [];
        const want = name.toLowerCase(), all = list.map((x) => ({ id: String(x.user.id), bot: !!x.user.bot, names: [x.nick, x.user.global_name, x.user.username].filter(Boolean).map((s) => s.toLowerCase()) }));
        const exact = all.filter((u) => u.names.includes(want));
        return exact.length ? exact : all;
      },
      credit: (g) => creditFn(self.env, g),
      log: async (e) => { if (!kv) return; const l = (await kv.get("gifts:log", "json")) || []; l.unshift(e); await kv.put("gifts:log", JSON.stringify(l.slice(0, 500))); },
      readLog: async (n) => (kv ? ((await kv.get("gifts:log", "json")) || []).slice(0, n) : []),
      setGranters: (ids) => kv && kv.put("gifts:granters", JSON.stringify(ids)),
      pending: { get: (k) => st.get("p:" + k), set: (k, v) => st.put("p:" + k, v), del: (k) => st.delete("p:" + k) },
    });
    if (!out.ignored) console.log("gift", m.author.id, JSON.stringify(out));
  }
}

// worker.mjs sets this to grantCredit (kept as a hook so this file doesn't import the Worker).
let creditFn = async (_env, _g) => ({ ok: false });
export const useCredit = (fn) => { creditFn = fn; };
