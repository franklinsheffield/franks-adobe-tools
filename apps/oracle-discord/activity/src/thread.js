// "Save this reading thread" (Alchemist's Gambit playtest P3, Frank 2026-11-30): one tap keeps the whole reading in the
// Journal: what the Oracle said, every Go deeper, each follow-up question and its answer. Saving again later updates
// the same Journal entry instead of adding a second one.

/** A running list of what was said, numbered so a thread can ask for "everything since line n". */
export function lineLog(max = 400) {
  const L = { n: 0, items: [] };
  L.add = (text, who = "oracle") => { const t = String(text || "").trim(); if (!t || t === "…") return L.n; L.items.push({ n: ++L.n, who, t }); if (L.items.length > max) L.items.shift(); return L.n; };
  L.since = (n) => L.items.filter((x) => x.n > n);
  return L;
}

/** The Journal entry for a thread. `T` = { at, sys: {key,label,emoji}, title, embeds, files }, lines from lineLog.since(). */
export function threadEntry(T, lines) {
  const said = lines.map((x) => (x.who === "you" ? `❓ You asked: ${x.t}` : x.t));
  const asks = lines.filter((x) => x.who === "you").length, words = said.join("\n\n");
  return { at: T.at, key: T.sys.key, label: T.sys.label, emoji: T.sys.emoji, thread: true,
    title: T.title || T.sys.label, words, lines: said.length, asks,
    embeds: [...(T.embeds || []).slice(0, 4), { title: "🧵 The whole thread", description: words.slice(0, 4000) }], files: T.files || [] };
}

/** Put `entry` into a Journal list: replace the entry with the same `at`, else add it on top. Keeps `max` entries. */
export function upsertJournal(list, entry, max = 60) {
  const rest = (list || []).filter((e) => e.at !== entry.at);
  return [entry, ...rest].slice(0, max);
}
