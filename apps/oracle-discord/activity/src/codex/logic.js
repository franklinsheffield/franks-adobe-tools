// Codex Clash rules (The Board Room). Houses take turns picking a category, answer its next card, miss it and the
// next house can steal it for half. The house with the most right answers in a category claims it; a majority of
// claims wins at once. Spaced-repetition study for the same cards. The cards (cards.gen.js, ~190 KB) load on demand,
// so every function here takes the decks object: const C = codex(DECKS).
// Pure rules, no DOM: the host's client runs the game in a call (net.js) and sends view() to the table.

export const HOUSES = {
  oracle:      { name: "The Oracle Chamber",    short: "Oracle Chamber",    emoji: "🔮", color: "#FF3DB8" },
  alchemist:   { name: "The Alchemist's House", short: "Alchemist's House", emoji: "⚗️", color: "#7BD88F" },
  observatory: { name: "The Observatory",       short: "Observatory",       emoji: "🔭", color: "#22E5FF" },
  parlour:     { name: "The Séance Parlour",    short: "Séance Parlour",    emoji: "🕯️", color: "#B48CFF" },
  scriptorium: { name: "The Scriptorium",       short: "Scriptorium",       emoji: "🪶", color: "#F2B63C" },
};
export const HOUSE_IDS = Object.keys(HOUSES);
export const PTS = { 1: 100, 2: 200, 3: 300 };
export const WAKE = 2; // powers wake on your house's 2nd pick
export const POWER_DEFS = { oracle: "foresight", alchemist: "transmute", observatory: "starlight", parlour: "echo", scriptorium: "rewrite" };
export const POWER_INFO = {
  foresight: { name: "Foresight", text: "Strike out two wrong answers." },
  transmute: { name: "Transmute", text: "Swap this card for a fresh one from the same category." },
  starlight: { name: "Starlight", text: "Double the points for this card if you get it on your own turn." },
  echo:      { name: "Echo", text: "Use while stealing: a right steal scores full points plus 50." },
  rewrite:   { name: "Rewrite", text: "If you miss, try once more before anyone can steal." },
};
export const SECS = 20; // answer clock in a call (the host runs it)
export const BOX_DAYS = [0, 1, 3, 7, 16, 35]; // Leitner boxes: 0 = new or missed
const DAY = 86400000;

/** Seeded random (mulberry32), same as the Arcade kit, so a game replays from its seed. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, shuffle(arr) { const b = arr.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; } };
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const clone = (s) => JSON.parse(JSON.stringify(s));

/** Progress kept in prog.rooms.codexclash (small: the study boxes live in this browser, see room.js, because the
 *  whole saved progress must stay under 32 KB). */
export function room(p) {
  p.rooms = p.rooms || {}; const r = (p.rooms.codexclash = p.rooms.codexclash || {});
  r.plays ||= 0; r.wins ||= 0; r.games ||= 0; r.studied ||= 0; r.calls ||= 0;
  return r;
}

/** Rewards: ✦ only. Board Room games pay no Essence (Frank, 2026-11-29). */
export function settleGame(r, { won, draw, online }) {
  r.games++; r.plays++; if (won) r.wins++; if (online) r.calls++;
  return { xp: won ? (online ? 25 : 15) : draw ? 10 : 6, essence: 0 };
}

export function codex(DECKS) {
  const CARD = {};
  for (const [cat, d] of Object.entries(DECKS)) d.cards.forEach((c, i) => { c.id = cat + ":" + i; c.cat = cat; CARD[c.id] = c; });

  function choicesFor(cardId, salt) {
    const c = CARD[cardId], r = rng(hash(cardId) ^ (salt >>> 0));
    let wrong = c.opts ? c.opts.slice() : [...new Set(DECKS[c.cat].cards.filter((x) => x.k === c.k && x.a !== c.a).map((x) => x.a))];
    const choices = r.shuffle([c.a].concat(r.shuffle(wrong).slice(0, 3)));
    return { choices, correct: choices.indexOf(c.a) };
  }

  /** opts: { seed, mystical, perCat, cats: [deckId], players: [{ id, house, ai? }] } (2 to 5 houses, one seat each). */
  function newGame(o) {
    const seed = (o.seed >>> 0) || 1, r = rng(seed);
    const players = o.players.map((p, i) => ({ id: p.id || "p" + (i + 1), house: p.house, ai: !!p.ai }));
    if (players.length < 2 || players.length > 5) throw new Error("2 to 5 houses");
    if (new Set(players.map((p) => p.house)).size !== players.length) throw new Error("each house sits once");
    const ids = players.map((p) => p.id), cats = (o.cats || Object.keys(DECKS).slice(0, 5)).filter((c) => DECKS[c]);
    const per = Math.max(2, Math.min(8, o.perCat || 4)), queue = {}, reserve = {};
    for (const c of cats) { const deck = r.shuffle(DECKS[c].cards.map((x) => x.id)); queue[c] = deck.slice(0, per).sort((a, b) => CARD[a].d - CARD[b].d); reserve[c] = deck.slice(per, per + 3); }
    const zero = () => Object.fromEntries(ids.map((i) => [i, 0]));
    return { seed, mystical: !!o.mystical, players, order: ids, cats, perCat: per, queue, reserve, score: zero(),
      catScore: Object.fromEntries(cats.map((c) => [c, zero()])), claimed: Object.fromEntries(cats.map((c) => [c, null])),
      picks: zero(), used: Object.fromEntries(ids.map((i) => [i, []])), turn: 0, phase: "pick", cur: null, n: 0, log: [], last: null };
  }
  const houseOf = (s, p) => s.players.find((x) => x.id === p).house;
  const picker = (s) => s.order[s.turn];
  const actor = (s) => (s.phase === "pick" ? picker(s) : s.phase === "answer" ? s.cur.answerer : null);

  function powersFor(s, p) {
    if (!s.mystical || s.phase !== "answer" || s.cur.answerer !== p || s.picks[p] < WAKE) return [];
    const id = POWER_DEFS[houseOf(s, p)], cur = s.cur, own = !cur.steal;
    if (!id || s.used[p].includes(id)) return [];
    const ok = (id === "foresight" && !cur.removed.length) || (id === "transmute" && own && !cur.missed && s.reserve[cur.cat].length > 0) ||
      (id === "starlight" && own && !cur.missed && cur.mult === 1) || (id === "echo" && cur.steal && !cur.echo) || (id === "rewrite" && !cur.rewrite && !cur.missed);
    return ok ? [id] : [];
  }
  function legalMoves(s, p) {
    if (s.phase === "pick") return p === picker(s) ? s.cats.filter((c) => s.queue[c].length).map((cat) => ({ type: "pick", cat })) : [];
    if (s.phase !== "answer" || s.cur.answerer !== p) return [];
    const mv = s.cur.choices.map((_, i) => i).filter((i) => !s.cur.removed.includes(i)).map((choice) => ({ type: "answer", choice }));
    mv.push({ type: "answer", choice: -1 }); // the clock ran out
    if (s.cur.steal) mv.push({ type: "pass" });
    return mv.concat(powersFor(s, p).map((id) => ({ type: "power", id })));
  }
  function nextStealer(s) {
    const cur = s.cur, start = s.order.indexOf(cur.answerer);
    if (cur.choices.length - cur.removed.length <= 1) return null; // only the answer is left: nobody scores
    for (let k = 1; k < s.order.length; k++) { const p = s.order[(start + k) % s.order.length]; if (!cur.tried.includes(p)) return p; }
    return null;
  }
  function resolve(s, scorer, pts) {
    const cur = s.cur, c = CARD[cur.card];
    if (scorer) { s.score[scorer] += pts; s.catScore[cur.cat][scorer] += 1; }
    s.log.push({ n: s.n, cat: cur.cat, card: cur.card, scorer: scorer || null, pts: pts || 0, steal: !!(scorer && scorer !== picker(s)) });
    s.n++;
    if (!s.queue[cur.cat].length) {
      const cs = s.catScore[cur.cat], top = Math.max(...Object.values(cs)), lead = Object.keys(cs).filter((k) => cs[k] === top);
      s.claimed[cur.cat] = top > 0 && lead.length === 1 ? lead[0] : "sealed";
    }
    s.last = { card: cur.card, answer: c.a, choices: cur.choices, correct: cur.correct, picked: cur.picked ?? -1, scorer: scorer || null, pts: pts || 0, claimed: s.queue[cur.cat].length ? null : s.claimed[cur.cat] };
    s.cur = null;
    const need = Math.floor(s.cats.length / 2) + 1, claims = (p) => s.cats.filter((c2) => s.claimed[c2] === p).length;
    if (s.cats.every((c2) => !s.queue[c2].length) || s.order.some((p) => claims(p) >= need)) { s.phase = "done"; return; }
    s.turn = (s.turn + 1) % s.order.length; s.phase = "pick";
  }
  /** Apply a move for whoever's turn it is. Throws on an illegal move (a stale tap from a member is simply dropped). */
  function apply(s0, mv) {
    const p = actor(s0);
    if (!legalMoves(s0, p).some((m) => m.type === mv.type && m.cat === mv.cat && m.choice === mv.choice && m.id === mv.id)) throw new Error("illegal move");
    const s = clone(s0);
    if (mv.type === "pick") {
      s.picks[p]++; const card = s.queue[mv.cat].shift();
      s.cur = { cat: mv.cat, card, answerer: p, tried: [], removed: [], mult: 1, steal: false, echo: false, rewrite: false, missed: false, ...choicesFor(card, s.seed + s.n * 977) };
      s.phase = "answer"; s.last = null; return s;
    }
    const cur = s.cur, c = CARD[cur.card];
    if (mv.type === "power") {
      s.used[p].push(mv.id);
      if (mv.id === "foresight") cur.removed = rng(hash(cur.card) + s.n).shuffle(cur.choices.map((_, i) => i).filter((i) => i !== cur.correct)).slice(0, 2);
      if (mv.id === "transmute") { cur.card = s.reserve[cur.cat].shift(); Object.assign(cur, choicesFor(cur.card, s.seed + s.n * 977), { removed: [] }); }
      if (mv.id === "starlight") cur.mult = 2;
      if (mv.id === "echo") cur.echo = true;
      if (mv.id === "rewrite") cur.rewrite = true;
      return s;
    }
    if (mv.type === "answer") cur.picked = mv.choice;
    if (mv.type === "answer" && mv.choice === cur.correct) {
      const base = PTS[c.d] * cur.mult;
      resolve(s, p, cur.steal ? (cur.echo ? base + 50 : base / 2) : base); return s;
    }
    if (mv.type === "answer" && mv.choice >= 0) cur.removed.push(mv.choice);
    if (mv.type === "answer" && cur.rewrite && !cur.missed) { cur.missed = true; if (cur.choices.length - cur.removed.length > 1) return s; }
    cur.tried.push(p);
    const nx = nextStealer(s);
    if (!nx) { resolve(s, null, 0); return s; }
    Object.assign(cur, { answerer: nx, steal: true, mult: 1, echo: false, rewrite: false, missed: false });
    return s;
  }
  const standings = (s) => s.order.map((p) => ({ id: p, house: houseOf(s, p), ai: s.players.find((x) => x.id === p).ai, claims: s.cats.filter((c) => s.claimed[c] === p).length, score: s.score[p] }))
    .sort((a, b) => b.claims - a.claims || b.score - a.score);
  function result(s) {
    if (s.phase !== "done") return null;
    const st = standings(s), [a, b] = st, draw = a.claims === b.claims && a.score === b.score;
    return { kind: a.claims > b.claims ? "claims" : "points", winner: draw ? null : a.id, draw, standings: st };
  }
  /** What everyone at the table may see: no right answer until the card is over, no hidden cards. */
  function view(s) {
    const v = clone(s); if (v.cur) delete v.cur.correct;
    v.reserve = Object.fromEntries(Object.entries(v.reserve).map(([k, a]) => [k, a.length]));
    v.queue = Object.fromEntries(Object.entries(v.queue).map(([k, a]) => [k, a.map((id) => CARD[id].d)]));
    return v;
  }
  /** The Oracle as an opponent: she knows a card with a chance set by its difficulty. */
  const AI_SKILL = { 1: 0.85, 2: 0.7, 3: 0.55 };
  function aiMove(s, p, rand = Math.random) {
    const moves = legalMoves(s, p); if (!moves.length) return null;
    if (s.phase === "pick") { const open = moves.map((m) => m.cat); return { type: "pick", cat: open[Math.floor(rand() * open.length)] }; }
    const pw = moves.filter((m) => m.type === "power"), c = CARD[s.cur.card];
    if (pw.length && (c.d === 3 || s.cur.steal) && rand() < 0.7) return pw[0];
    if (rand() < AI_SKILL[c.d]) return { type: "answer", choice: s.cur.correct };
    if (s.cur.steal && rand() < 0.4) return { type: "pass" };
    const wrong = moves.filter((m) => m.type === "answer" && m.choice >= 0 && m.choice !== s.cur.correct);
    return wrong[Math.floor(rand() * wrong.length)] || { type: "answer", choice: -1 };
  }

  // ---- Study: Leitner spaced repetition ----
  function grade(entry, ok, now) {
    const box = ok ? Math.min(BOX_DAYS.length - 1, (entry ? entry.b : 0) + 1) : 0;
    return { b: box, due: now + BOX_DAYS[box] * DAY };
  }
  function studyQueue(cats, srs, now, limit = 15) {
    const all = cats.flatMap((c) => DECKS[c].cards);
    const due = all.filter((c) => srs[c.id] && srs[c.id].due <= now).sort((a, b) => srs[a.id].due - srs[b.id].due);
    const fresh = all.filter((c) => !srs[c.id]).sort((a, b) => a.d - b.d || hash(a.id) - hash(b.id));
    return due.concat(fresh).slice(0, limit).map((c) => c.id);
  }
  const mastery = (cat, srs) => DECKS[cat].cards.filter((c) => srs[c.id] && srs[c.id].b >= 3).length / DECKS[cat].cards.length;

  return { DECKS, CARD, choicesFor, newGame, legalMoves, apply, result, standings, view, actor, picker, houseOf, powersFor, aiMove, grade, studyQueue, mastery };
}
