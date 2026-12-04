// Finds the guide entry that answers a member's question: plain keyword scoring over each entry's title, search words
// and text, weighted so rare words count more. No AI and no network: $0 and instant.
import { ENTRIES } from "./knowledge.js";

const STOP = new Set("a an the i me my we you your to of in on at for and or is are am be do does did how what when where which who why can could should would will it its this that with from get got there here any about please just much many some".split(" "));
// Member words -> the guide's words.
const SYN = { bet: "wager", bets: "wager", betting: "wager", gamble: "wager", stake: "wager", stakes: "wager", xp: "star", exp: "star", experience: "star", "✦": "star",
  money: "essence", coins: "essence", coin: "essence", gems: "essence", gem: "essence", currency: "essence", cash: "essence", shop: "store", buy: "store",
  chess: "gambit", checkers: "sigil", draughts: "sigil", mancala: "wells", kalah: "wells", backgammon: "pilgrim's", senet: "passage",
  hnefatafl: "hierophant's", tafl: "hierophant's", gomoku: "pointed", morris: "seals", "dots": "grimoire", hex: "hexcraft", flashcards: "codex", quiz: "codex",
  séance: "seance", ghost: "seance", multiplayer: "party", friends: "party", friend: "party", together: "party", ranked: "battle", alone: "practice", solo: "practice",
  ai: "watcher", computer: "watcher", rank: "rank", ranks: "rank", level: "levels", lvl: "levels", points: "points", house: "house", houses: "houses" };

export function tokens(text) {
  return String(text || "").toLowerCase().replace(/[’`]/g, "'").split(/[^\p{L}\p{N}'✦-]+/u)
    .map((w) => w.replace(/^'+|'+$/g, "").replace(/'s$/, "")).filter((w) => w && !STOP.has(w)).map((w) => SYN[w] || w)
    .map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

const DOCS = ENTRIES.map((e) => ({ e, head: new Set(tokens(e.title)), title: new Set(tokens(e.title + " " + e.keys)), body: new Set(tokens(e.lines.join(" "))) }));
const DF = new Map();
for (const d of DOCS) for (const w of new Set([...d.title, ...d.body])) DF.set(w, (DF.get(w) || 0) + 1);
const idf = (w) => Math.log(1 + DOCS.length / (DF.get(w) || DOCS.length));

/** The best entries for a question, best first: [{ entry, score }]. Empty when nothing matches well enough. */
export function search(question, { limit = 3, min = 1.2 } = {}) {
  const q = [...new Set(tokens(question))];
  if (!q.length) return [];
  return DOCS.map((d) => ({ entry: d.e, score: q.reduce((s, w) => s + (d.head.has(w) ? 2.6 * idf(w) : d.title.has(w) ? 2 * idf(w) : d.body.has(w) ? 0.6 * idf(w) : 0), 0) }))
    .filter((r) => r.score >= min).sort((a, b) => b.score - a.score).slice(0, limit);
}
