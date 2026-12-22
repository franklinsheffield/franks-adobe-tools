// The Living Server (Frank approved all three packs 2026-12-21): shared pieces for every feature in src/live/.
// Every feature is OFF until its name is true in the KV document "live:config", which only the "Living server"
// workflow writes (scripts/live-setup.js). Deploying this code therefore changes nothing anyone can see.
//   live:config = { on: { dispatch: true, ... }, ch: { path, dispatch, cup, night, riddle, intro, exhibition },
//                   roles: { dispatch, tables, night, cup }, night: { dow, hour, minute } }
// Runs in two Workers that share the PROFILES namespace: the bot (buttons.js) and the Activity (tick.js, api.js).
export const CONFIG_KEY = "live:config";
export const GUILD = "1530029383404884069";
export const FEATURES = ["dispatch", "moments", "pings", "pulse", "cup", "tables", "greatwork", "night", "riddle", "start", "partners", "bypost", "exhibition"];
export const DAY = 864e5;

export async function loadConfig(kv) {
  const c = kv ? await kv.get(CONFIG_KEY, "json").catch(() => null) : null;
  return { on: {}, ch: {}, roles: {}, ...(c || {}) };
}
export const isOn = (cfg, f) => !!(cfg && cfg.on && cfg.on[f] === true);

/** The UTC day, "YYYY-MM-DD": the same day the daily puzzles use. */
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
export const dayMs = (day) => Date.parse(day + "T00:00:00Z");
export const addDays = (day, n) => dayKey(dayMs(day) + n * DAY);
/** Monday of the week a day falls in. */
export const mondayOf = (day) => addDays(day, -((new Date(dayMs(day)).getUTCDay() + 6) % 7));

/** The morning posts go out at the first 10-minute tick after 13:10 UTC (6:10 AM Phoenix). */
export const MORNING = 13 * 60 + 10;
export const isMorning = (ms) => { const d = new Date(ms); return d.getUTCHours() * 60 + d.getUTCMinutes() >= MORNING; };

/** The five hosts as they speak in Discord (names from activity/src/hosts; kept here so the bot Worker stays small). */
export const HOSTS = [
  { id: "oracle", house: "The Oracle Chamber", name: "Oracle Iris", emoji: "🔮", color: 0xff4fb3 },
  { id: "alchemist", house: "The Alchemist's House", name: "Magister Vell", emoji: "⚗️", color: 0xe89a55 },
  { id: "observatory", house: "The Observatory", name: "Keeper Altair", emoji: "🔭", color: 0x8fb8ff },
  { id: "parlour", house: "The Séance Parlour", name: "Madame Rook", emoji: "🕯️", color: 0xc3a6ff },
  { id: "scriptorium", house: "The Scriptorium", name: "Wren", emoji: "🪶", color: 0xe8483b },
];
/** The Arcade boards call the Parlour "seance"; everything else says "parlour". */
export const houseId = (h) => (h === "seance" ? "parlour" : h);
export const hostOf = (h) => HOSTS.find((x) => x.id === houseId(h)) || null;
/** A different host speaks each day, in turn. */
export const hostOfDay = (day) => HOSTS[(((dayMs(day) / DAY) % 5) + 5) % 5];

/** Text from a member (name, title, answer) made safe to post: no pings, no markdown, no links. */
export const clean = (t, n = 80) => String(t ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/@/g, "@\u200b").replace(/[<>*_~`|\\[\]()#]/g, "").replace(/https?:\/\/\S*/gi, "").replace(/\s+/g, " ").trim().slice(0, n);

/** Every key under a prefix, with its metadata. */
export async function listAll(kv, prefix, max = 5000) {
  const out = []; let cursor;
  do { const r = await kv.list({ prefix, cursor }); out.push(...r.keys); cursor = r.list_complete ? null : r.cursor; } while (cursor && out.length < max);
  return out;
}

/** Discord REST as the bot. call() -> { ok, status, data }; it never throws. */
export function discord(env, fetchImpl = fetch) {
  const call = async (method, path, body, reason) => {
    if (!env.DISCORD_BOT_TOKEN) return { ok: false, status: 0, data: null };
    const headers = { authorization: "Bot " + env.DISCORD_BOT_TOKEN, ...(body ? { "content-type": "application/json" } : {}), ...(reason ? { "x-audit-log-reason": reason } : {}) };
    const r = await fetchImpl("https://discord.com/api/v10" + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
    if (!r) return { ok: false, status: 0, data: null };
    return { ok: !!r.ok, status: r.status, data: r.status === 204 ? null : await r.json().catch(() => null) };
  };
  return {
    call,
    /** Post as the bot. Only the roles named may be pinged, never members or everyone. */
    post: (channel, body, roles = []) => call("POST", `/channels/${channel}/messages`, { ...body, allowed_mentions: { parse: [], roles: roles.filter(Boolean) } }),
    async dm(userId, body) {
      const ch = await call("POST", "/users/@me/channels", { recipient_id: String(userId) });
      return ch.ok && ch.data ? call("POST", `/channels/${ch.data.id}/messages`, { ...body, allowed_mentions: { parse: [] } }) : ch;
    },
  };
}

// ---- message parts ----
export const PLAY = "house:play"; // src/play-posts.js PLAY_ID: the Worker answers it by launching the Activity
export const btn = (custom_id, label, emoji, style = 2) => ({ type: 2, style, custom_id, label, ...(emoji ? { emoji: { name: emoji } } : {}) });
export const row = (...c) => ({ type: 1, components: c });
/** A card spoken by one of the hosts. */
export const card = (host, title, lines, extra = {}) => ({ author: { name: `${host.emoji} ${host.name}` }, title, description: lines.filter((l) => l != null).join("\n").slice(0, 4000), color: host.color, ...extra });
export const mention = (id) => (id ? `<@&${id}>` : "");
