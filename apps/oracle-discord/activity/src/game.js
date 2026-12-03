// The Chamber's light game layer: a Codex of everything a member has drawn, a daily streak with moon tokens,
// seeker ranks from points, and cosmetic unlocks (table cloths, crystal-ball colours). Cosmetic only: readings are
// never gated. Progress lives in localStorage and, when signed in to Discord, on the Chamber Worker (KV), so it
// follows the member between devices.
import { newerPrefs } from "./prefs.js";

/** What each system adds to the Codex: total possible entries, a name for them, and the entries in a reading. */
export const CODEX = {
  iching: { total: 64, label: "hexagrams", items: (r) => { const m = /I Ching · (\d+)/.exec(r.embeds[0].title || ""); return m ? ["Hexagram " + m[1]] : []; } },
  tarot: { total: 78, label: "cards", items: (r) => (r.reading?.cards || []).map((x) => x.name) },
  lenormand: { total: 36, label: "cards", items: (r) => (r.reading?.cards || []).map((x) => x.name) },
  magicdeck: { total: 44, label: "cards", items: (r) => (r.reading?.cards || []).map((x) => x.name) },
  runes: { total: 24, label: "runes", items: (r) => (r.reading?.runes || []).map((x) => x.name) },
  oraclebones: { total: 60, label: "cycle days", items: (r) => (r.reading?.day ? [r.reading.day] : []) },
  ifa: { total: 256, label: "Odù", items: (r) => (r.reading?.odu ? [r.reading.odu] : []) },
  astrology: { total: 12, label: "Sun signs", items: (r) => { for (const f of r.embeds[0].fields || []) { const m = /Sun in (\w+)/.exec(f.name); if (m) return ["Sun in " + m[1]]; } return []; } },
  humandesign: { total: 5, label: "types", items: (r) => { const t = (r.embeds[0].title || "").split(" · ")[1]; return t ? [t.trim()] : []; } },
  numerology: { total: 12, label: "life paths", items: (r) => (r.reading?.lifePath ? ["Life Path " + r.reading.lifePath.value] : []) },
  chinesezodiac: { total: 12, label: "animals", items: (r) => { const a = (r.headline || "").split(" · ")[0].split(" ").pop(); return a ? [a] : []; } },
  mayan: { total: 20, label: "day signs", items: (r) => (r.reading?.signName ? [r.reading.signName] : []) },
  egyptian: { total: 12, label: "gods", items: (r) => (r.reading?.god ? [r.reading.god] : []) },
  celtic: { total: 13, label: "trees", items: (r) => (r.reading?.tree ? [r.reading.tree] : []) },
};

export const RANKS = [
  { name: "Seeker", at: 0 }, { name: "Spark", at: 60 }, { name: "Flame", at: 200 }, { name: "Star", at: 500 }, { name: "Oracle-touched", at: 1200 },
];
export const rankOf = (xp) => RANKS.reduce((a, r) => (xp >= r.at ? r : a), RANKS[0]);
export const nextRank = (xp) => RANKS.find((r) => r.at > xp) || null;

const sysCount = (p) => Object.keys(p.systems).length;
const codexCount = (p) => Object.values(p.codex).reduce((n, a) => n + a.length, 0);

/** Cosmetics and how they're earned. kind "cloth" recolours the table; kind "orb" recolours the crystal ball. */
export const UNLOCKS = [
  { id: "velvet", kind: "cloth", name: "Violet velvet", how: "Yours from the start", ok: () => true, c: ["#5a2a8a", "#36185e", "#170a2e"] },
  { id: "starchart", kind: "cloth", name: "Star chart", how: "Try 3 different systems", ok: (p) => sysCount(p) >= 3, c: ["#1d3a6e", "#122450", "#060d24"] },
  { id: "goldleaf", kind: "cloth", name: "Gold leaf", how: "Keep a 7-day streak", ok: (p) => p.best >= 7, c: ["#8a6420", "#5a3e10", "#24180a"] },
  { id: "moonlit", kind: "cloth", name: "Moonlit silver", how: "Collect 15 moon tokens", ok: (p) => p.tokens >= 15, c: ["#56607a", "#343a4e", "#12141e"] },
  { id: "obsidian", kind: "cloth", name: "Obsidian", how: "Read with all 11 systems", ok: (p) => sysCount(p) >= 11, c: ["#2a2a2e", "#151518", "#050506"] },
  { id: "amethyst", kind: "orb", name: "Amethyst", how: "Yours from the start", ok: () => true, f: "none" },
  { id: "teal", kind: "orb", name: "Teal tide", how: "Do 5 readings", ok: (p) => p.readings >= 5, f: "hue-rotate(-115deg) saturate(1.2)" },
  { id: "rose", kind: "orb", name: "Rose quartz", how: "Fill 25 Codex entries", ok: (p) => codexCount(p) >= 25, f: "hue-rotate(40deg) saturate(1.3) brightness(1.1)" },
  { id: "sunfire", kind: "orb", name: "Sunfire", how: "Reach the rank of Flame", ok: (p) => p.xp >= 200, f: "hue-rotate(120deg) saturate(1.6) brightness(1.15)" },
];

export const fresh = () => ({ v: 1, xp: 0, readings: 0, tokens: 0, streak: 0, best: 0, last: "", systems: {}, codex: {}, unlocked: ["velvet", "amethyst"], cloth: "velvet", orb: "amethyst",
  essence: 0, owned: ["midnight", "classic", "goldflame", "oracle-warm"], outfit: "midnight", avatar: "classic", flame: "goldflame", voice: "oracle-warm", vibe: "chamber", day: null, heard: [], seen: {} });

const today = (d = new Date()) => d.toLocaleDateString("en-CA");
const yesterday = (d = new Date()) => today(new Date(d.getTime() - 86400000));

const BIRTH = { astrology: "astrology", humandesign: "Human Design", numerology: "numerology", chinesezodiac: "Chinese zodiac", mayan: "Maya calendar", egyptian: "Egyptian", celtic: "Celtic tree" };
const andList = (a) => (a.length < 3 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

// How each birth system is named when the Oracle speaks of it: "Because your Chinese zodiac is Horse…".
const YOURS = {
  astrology: (x) => `your Sun is in ${x.replace(/^Sun in /, "")}`, humandesign: (x) => `your Human Design type is ${x}`, numerology: (x) => `your Life Path is ${x.replace(/^Life Path /, "")}`,
  chinesezodiac: (x) => `your Chinese zodiac is ${x}`, mayan: (x) => `your Maya day sign is ${x}`, egyptian: (x) => `your Egyptian sign is ${x}`, celtic: (x) => `your Celtic tree is ${x}`,
};
// Go deeper's cross-Codex lines (Frank 2026-11-30: "a much larger response pool… especially cross codex go deeper").
// Every line starts "Because …" and offers something to consider; none advises, predicts or gives a tally.
// a = the member's themes, x = this reading's theme.
const SUGGEST = [
  (a, x) => `you may consider how ${x} looks from the side of you that tradition sums up as ${a}: whether it comes easily or takes effort.`,
  (a, x) => `you may consider whether ${x} is the part of this reading that a nature summed up as ${a} would be quickest to pass over.`,
  (a, x) => `you may consider ${x} as the less familiar ground here, and ${a} as what you bring to it.`,
  (a, x) => `you may consider where ${a} and ${x} have already met in your life, and what came of it.`,
  (a, x) => `you may consider what ${x} would ask of someone known for ${a}, and what it would give back.`,
  (a, x) => `you may consider whether ${a} makes ${x} feel like a challenge or like home.`,
  (a, x) => `you may consider ${x} as the note this reading adds to a tune already built on ${a}.`,
  (a, x) => `you may consider which comes first for you, ${a} or ${x}, and what happens when the order flips.`,
  (a, x) => `you may consider whether ${x} is something you tend to give others, or something you wait to receive, given ${a}.`,
  (a, x) => `you may consider how ${a} might colour the way you read ${x} here.`,
  (a, x) => `you may consider ${x} the stranger at the table, and ${a} the host who decides how to greet it.`,
  (a, x) => `you may consider whether ${x} has been missing lately from a life shaped by ${a}.`,
  (a, x) => `you may consider what a small step toward ${x} would look like for someone who leads with ${a}.`,
  (a, x) => `you may consider whether ${a} and ${x} pull the same way here, or quietly in opposite directions.`,
  (a, x) => `you may consider ${x} as a question this reading puts to your ${a}.`,
  (a, x) => `you may consider where in your week ${x} and ${a} would most likely cross paths.`,
  (a, x) => `you may consider whether ${x} feels earned or arrived unasked, set beside ${a}.`,
  (a, x) => `you may consider how a person known for ${a} would describe ${x} to a friend.`,
  (a, x) => `you may consider ${x} the counterweight here, and ${a} the side it balances.`,
  (a, x) => `you may consider which of the two, ${a} or ${x}, you would rather have more of right now.`,
];
// When the member's own chart and this reading share a theme (w).
const SHARED = [
  (w) => `both point to ${w}, so you may consider ${w.split(" and ")[0]} the thread worth following here.`,
  (w) => `both turn toward ${w}, so you may consider that this reading is speaking your own language.`,
  (w) => `the two meet at ${w}, so you may consider what ${w.split(" and ")[0]} has been asking of you lately.`,
  (w) => `both carry ${w}, so you may consider whether this is a theme you already live, now seen from outside.`,
  (w) => `they agree on ${w}, so you may consider this the most personal part of the reading.`,
  (w) => `${w} sits in both, so you may consider where ${w.split(" and ")[0]} is strongest in you, and where it is thinnest.`,
];
const AGAIN = [
  (i, t, k) => `Because ${i} has come to you ${t} before (${k.join(", ")}), you may consider that ${k[0]} is still an open question for you, and what has changed since it last appeared.`,
  (i, t, k) => `Because ${i} has come to you ${t} before (${k.join(", ")}), you may consider what you were facing the last time it appeared, and whether ${k[0]} meant the same then.`,
  (i, t, k) => `Because ${i} has come to you ${t} before (${k.join(", ")}), you may consider it a familiar voice, and listen for what it says differently tonight.`,
  (i, t, k) => `Because ${i} has come to you ${t} before (${k.join(", ")}), you may consider whether ${k[0]} is a lesson still being learned, or one nearly finished.`,
  (i, t, k) => `Because ${i} has come to you ${t} before (${k.join(", ")}), you may consider what would let ${k[0]} finally feel settled.`,
];
const MOST = [
  (top, k, here) => `Because ${top} is what your readings have turned to most (${k}), and ${here}, you may consider whether the subject has changed, or whether this is the same story seen from another side.`,
  (top, k, here) => `Because ${top} is what your readings have turned to most (${k}), and ${here}, you may consider what the two would say to each other.`,
  (top, k, here) => `Because ${top} is what your readings have turned to most (${k}), and ${here}, you may consider this reading a step away from familiar ground, or a step further into it.`,
  (top, k, here) => `Because ${top} is what your readings have turned to most (${k}), and ${here}, you may consider which of them feels closer to where you are now.`,
];
const NEW = [
  (i, k) => `Because ${i} has never come up for you before, you may consider its themes (${k}) as the new information in this reading, set against what is familiar.`,
  (i, k) => `Because ${i} has never come up for you before, you may consider its themes (${k}) a door you have not opened yet.`,
  (i, k) => `Because ${i} has never come up for you before, you may consider what made tonight the night for ${k.split(", ")[0]}.`,
  (i, k) => `Because ${i} has never come up for you before, you may consider whether ${k.split(", ")[0]} is new to your life, or only new to your readings.`,
];
// Across systems: an entry from another tradition the member often draws, set beside this reading.
const ACROSS = [
  (o, sys, ok, here, w) => `Because ${o} keeps appearing in your ${sys} readings (${ok}), and ${here}, ${w ? `two traditions agree on ${w}, so you may consider that a theme worth trusting.` : `you may consider how one tradition's ${ok.split(", ")[0]} sits beside another's.`}`,
  (o, sys, ok, here, w) => `Because your ${sys} readings often bring ${o} (${ok}), and ${here}, ${w ? `you may consider ${w} the common ground between them.` : `you may consider whether the two describe one situation from different sides.`}`,
  (o, sys, ok, here, w) => `Because ${o} is a regular in your ${sys} readings (${ok}), and ${here}, ${w ? `you may consider why ${w} keeps finding you, whatever you ask.` : `you may consider what each would notice that the other misses.`}`,
];
const SYS_NAME = { tarot: "tarot", lenormand: "Lenormand", magicdeck: "Magic Deck", runes: "rune", iching: "I Ching", ifa: "Ifá", oraclebones: "oracle bone" };
const seedOf = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/**
 * Personal examinations for "Go deeper": the member's own data (birth charts and earlier draws, both kept in the
 * Codex) cross-compared with the active reading. One sentence each, in the form
 * "Because your Chinese zodiac is Horse (…), and this reading turns on The Moon (…), you may consider …".
 * The Codex is never named and no tallies are given. themeOf(systemKey, entryName) gives an entry's keywords
 * (see codexthemes.js). Call BEFORE record(). At most eight, most specific first. The wording varies from reading
 * to reading (seeded by the reading and the member's count), so the same history doesn't repeat the same sentence.
 */
export function codexNotes(p, key, r, themeOf = () => []) {
  const def = CODEX[key]; if (!def || !p) return [];
  const items = [...new Set(def.items(r).filter(Boolean))].filter((i) => (themeOf(key, i) || []).length); if (!items.length) return [];
  const kw = (k, name) => themeOf(k, name) || [], named = (k, name) => `${name} (${kw(k, name).join(", ")})`, low = (a) => a.map((x) => String(x).toLowerCase());
  const chart = !!BIRTH[key], turnsOn = (i) => (chart ? `this chart gives ${named(key, i)}` : `this reading turns on ${named(key, i)}`);
  let seed = seedOf(key + items.join() + (p.readings || 0)); const pickV = (pool) => pool[(seed = Math.imul(seed ^ (seed >>> 13), 2654435761) >>> 0) % pool.length];
  const out = []; let t = 0;
  const cross = (because, mine, i) => {
    const shared = low(mine).filter((w) => low(kw(key, i)).includes(w));
    out.push(`Because ${because}, and ${turnsOn(i)}, ${shared.length
      ? pickV(SHARED)(andList(shared))
      : pickV(SUGGEST)(andList(mine.slice(0, 2)), kw(key, i)[chart ? t++ % kw(key, i).length : (t++, 0)])}`);
  };
  const have = new Set((p.codex || {})[key] || []), seen = ((p.seen || {})[key]) || {}, n = (p.systems || {})[key] || 0;
  const old = chart ? [] : items.filter((i) => have.has(i)), fresh = chart || !n ? [] : items.filter((i) => !have.has(i));
  for (const i of old.slice(0, 2)) out.push(pickV(AGAIN)(i, times(seen[i] || 1), kw(key, i)));
  const charts = Object.keys(BIRTH).filter((k) => k !== key && ((p.codex || {})[k] || []).length === 1 && kw(k, p.codex[k][0]).length);
  charts.slice(0, 4).forEach((k, j) => { const x = p.codex[k][0]; cross(`${YOURS[k](x)} (${kw(k, x).join(", ")})`, kw(k, x), items[j % items.length]); });
  if (!chart) {
    const top = Object.entries(seen).filter(([name, c]) => !items.includes(name) && c >= 2 && kw(key, name).length).sort((a, b) => b[1] - a[1])[0];
    if (top) out.push(pickV(MOST)(top[0], kw(key, top[0]).join(", "), turnsOn(items[0])));
    if (fresh.length) out.push(pickV(NEW)(fresh[0], kw(key, fresh[0]).join(", ")));
  }
  // Cross-Codex between cast systems: the entry the member draws most in another tradition, beside this reading.
  const others = Object.keys(SYS_NAME).filter((k) => k !== key && !BIRTH[k]).map((k) => { const s = Object.entries(((p.seen || {})[k]) || {}).filter(([nm, c]) => c >= 2 && kw(k, nm).length).sort((a, b) => b[1] - a[1])[0]; return s && { k, name: s[0] }; }).filter(Boolean);
  for (const o of others.slice(0, 2)) {
    const i = items[out.length % items.length], shared = low(kw(o.k, o.name)).filter((w) => low(kw(key, i)).includes(w));
    out.push(pickV(ACROSS)(o.name, SYS_NAME[o.k], kw(o.k, o.name).join(", "), turnsOn(i), shared.length ? andList(shared) : ""));
  }
  return out.slice(0, 8);
}

/** Record a reading. Returns what happened, for the Oracle to announce. */
export function record(p, key, r, now = new Date()) {
  const out = { xp: 10, newItems: [], firstSystem: false, firstToday: false, streak: p.streak, unlocked: [], rankUp: null };
  const before = rankOf(p.xp).name;
  p.readings++;
  if (!p.systems[key]) { out.firstSystem = true; out.xp += 15; }
  p.systems[key] = (p.systems[key] || 0) + 1;
  const def = CODEX[key], have = new Set(p.codex[key] || []);
  const seen = ((p.seen ||= {})[key] ||= {});
  if (def) for (const it of def.items(r)) { if (!it) continue; seen[it] = (seen[it] || 0) + 1; if (!have.has(it)) { have.add(it); out.newItems.push(it); out.xp += 5; } }
  p.codex[key] = [...have];
  const t = today(now);
  if (p.last !== t) {
    out.firstToday = true; out.xp += 10; p.tokens++;
    p.streak = p.last === yesterday(now) ? p.streak + 1 : 1; p.best = Math.max(p.best, p.streak); p.last = t;
  }
  out.streak = p.streak;
  p.xp += out.xp;
  for (const u of UNLOCKS) if (!p.unlocked.includes(u.id) && u.ok(p)) { p.unlocked.push(u.id); out.unlocked.push(u); }
  const after = rankOf(p.xp).name;
  if (after !== before) out.rankUp = after;
  out.essence = out.xp + (out.rankUp ? 25 : 0); p.essence = (p.essence || 0) + out.essence;
  return out;
}

/** A streak that has lapsed (no reading yesterday or today) shows as 0. */
export const liveStreak = (p, now = new Date()) => (p.last === today(now) || p.last === yesterday(now) ? p.streak : 0);

/** Keep the better of two saved copies (most readings, counting room plays, wins; cosmetics chosen are kept from the newer). */
export function merge(a, b) {
  if (!a) return b; if (!b) return a;
  const w = activity(b) > activity(a) ? b : a, o = w === a ? b : a, mx = (x, y) => { const r = { ...(x || {}) }; for (const [k, v] of Object.entries(y || {})) r[k] = Math.max(r[k] || 0, v || 0); return r; };
  // Essence paid in from outside (wallet.js) and passes bought are kept from both copies, so nothing is paid or lost twice.
  // Settings (prefs.js) keep the newer copy, whichever copy wins the rest.
  const prefs = newerPrefs(a, b), keep = (r) => (prefs && r.prefs !== prefs ? { ...r, prefs } : r);
  if (o.credited || o.passes) return keep({ ...w, credited: mx(w.credited, o.credited), passes: mx(w.passes, o.passes) });
  return keep(w);
}
/** Readings plus plays in the Chamber's rooms (Séance and friends), so room progress isn't lost to a merge. */
export const activity = (p) => (p.readings || 0) + Object.values(p.rooms || {}).reduce((n, r) => n + ((r && r.plays) || 0), 0);

// ---- storage ----
const lk = (id) => "oracle-progress:" + id;
export function loadLocal(id) { try { const j = JSON.parse(localStorage.getItem(lk(id)) || "null"); return j && j.v === 1 ? { ...fresh(), ...j } : null; } catch { return null; } }
export function saveLocal(id, p) { try { localStorage.setItem(lk(id), JSON.stringify(p)); } catch {} }
