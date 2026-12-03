// Settings that follow the member's Discord account (playtest 03/12/2026: "settings should save to the account").
// Each setting still lives in this device's storage under its own key (the code that reads it is unchanged); a copy
// rides in progress as prog.prefs = { at, v: { key: value } }, which /api/progress already syncs. The newest copy wins:
// a device whose own copy is older takes the account's values when it opens. Values read at start-up (speech, sound,
// lite mode) take effect from the next open on that device.

/** The device settings that follow the account. Game pages (arcade-*) share this origin's storage, so theirs count too. */
export const PREF_KEYS = [
  "oracle-speech", "oracle-mic", "oracle-feed-mini", "oracle-lite", "oracle-voice-muted", "oracle-sfx", "oracle-panes",
  "oracle-menu", "oracle-home-tab", "oracle-quiet-games", "al-music", "arcade-muted", "ag-settings-v2", "oracle-br-last",
];
/** When this device last took or made a copy (ms). */
export const PREFS_AT = "oracle-prefs-at";

/** The settings on this device now: { key: value } for every key that is set. get(key) -> string | null. */
export function snapPrefs(get) {
  const v = {};
  for (const k of PREF_KEYS) { let x = null; try { x = get(k); } catch { x = null; } if (x != null && String(x).length <= 400) v[k] = String(x); } // small values only: progress has a 32 KB cap
  return v;
}
const same = (a, b) => { const ka = Object.keys(a || {}), kb = Object.keys(b || {}); return ka.length === kb.length && ka.every((k) => a[k] === b[k]); };

/** Before a save: copy this device's settings into progress when they changed. Returns true when the copy changed. */
export function stampPrefs(prog, get, now = Date.now()) {
  const v = snapPrefs(get);
  if (prog.prefs && same(prog.prefs.v, v)) return false;
  prog.prefs = { at: now, v };
  return true;
}
/** After loading progress: take the account's settings when they are newer than this device's. Returns true when applied. */
export function applyPrefs(prog, set, localAt) {
  const P = prog && prog.prefs;
  if (!P || !P.v || !(P.at > (+localAt || 0))) return false;
  for (const k of PREF_KEYS) if (Object.prototype.hasOwnProperty.call(P.v, k)) { try { set(k, P.v[k]); } catch { /* storage blocked */ } }
  return true;
}
/** Two copies of progress merged: keep the newer settings, whichever copy wins the rest. */
export function newerPrefs(a, b) {
  const x = a && a.prefs, y = b && b.prefs;
  if (!x) return y || null; if (!y) return x;
  return (y.at || 0) > (x.at || 0) ? y : x;
}
