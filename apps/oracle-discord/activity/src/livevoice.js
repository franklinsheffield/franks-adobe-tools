// Live voice (Frank 2026-11-30: "voice should work in all modes"). Lines with no pre-rendered recording are voiced on
// demand by the Worker through ElevenLabs, then kept in KV so each line is paid for once and shared by every player.
// The member's name never leaves the game: the client sends the line template ({name} in place of the name) and the
// recording says the role's address word, exactly like the pre-rendered clips.
import { castOf, ROLES } from "./voices.js";
import { script, lineKey, speakable } from "./voicebank.js";

export const LIVE_MAX = 400; // characters per request: one or a few sentences
export const LIVE_MODEL = "eleven_flash_v2_5";
/** Default caps: characters a month for all players (0.5 credit each on Flash), and a day for one player. */
export const LIVE_MONTH = 40000, LIVE_DAY = 4000;

/** Check a request: a known role and a short line. Returns { role, tpl, text, key } or { error }. */
export function liveJob(body) {
  const role = body && String(body.role || ""), tpl = body && speakable(String(body.tpl || ""));
  if (!ROLES.includes(role)) return { error: "unknown voice" };
  if (!tpl || tpl.length > LIVE_MAX) return { error: "line missing or too long" };
  const text = script(tpl, castOf(role).address);
  if (!/[\p{L}\p{N}]/u.test(text)) return { error: "nothing to say" };
  return { role, tpl, text, key: `tts:${role}:${lineKey(tpl)}` };
}

/** Month and day buckets for the caps (UTC). */
export const monthOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
export const dayOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** Would this line go over a cap? usage = { month, day } characters already spent. */
export function overCap(len, usage, caps = {}) {
  const m = caps.month ?? LIVE_MONTH, d = caps.day ?? LIVE_DAY;
  return (usage.month || 0) + len > m ? "month" : (usage.day || 0) + len > d ? "day" : null;
}
