// Grimoire Grid: dots and boxes with hidden spell words. Original code; dots-and-boxes rules are public domain.
// Players 'w' (Sol, first) and 'b' (Luna). Board = N x N boxes. Lines: horizontal h(r,c) r=0..N, c<N then vertical v(r,c) r<N, c=0..N.
// Classic: completing a box scores it and gives another line. Most boxes wins (N*N is odd, so no ties).
// Mystical: spell words hide under boxes as connected paths. Claiming a box reveals its letter. When every box of a
// word is claimed, whoever holds most of its letters casts it at the opponent at once. Target choices are made by the
// spell itself (seeded), so every effect resolves in one step.
(function (root) {
  'use strict';
  const opp = c => (c === 'w' ? 'b' : 'w');
  const SPELLS = {
    HEX: 'Their next completed box gives no extra turn.',
    LUX: 'You see the letters under 3 unclaimed boxes.',
    NOX: 'Their next line is drawn at random.',
    CURSE: 'Steal 1 of their boxes.',
    SIGIL: 'Seal 2 empty lines: nobody may draw them for 3 rounds.',
    GLYPH: 'You draw 2 lines on your next turn.',
    ECLIPSE: 'Erase up to 3 lines that are not part of a finished box.',
    PHANTOM: 'Steal 2 of their boxes.',
    CONJURE: 'The next box they complete becomes yours.',
    TEMPEST: 'Chaos: every unclaimed box with exactly 2 sides loses one side at random.',
    HOROSCOPE: 'You see every hidden letter for the rest of the game, plus an extra turn.',
    TALISMANS: 'Your boxes cannot be stolen for the rest of the game.',
    ABRACADABRA: 'Steal 3 of their boxes and take an extra turn.',
    AUGUR: 'Reveal every letter of one unfinished spell to you.',
    AZOTH: 'Mark one unclaimed box: it becomes yours whoever completes it.',
    COMET: 'Erase 1 line, then draw 1 extra line yourself.',
    GHOST: 'Haunt an empty line: whoever draws it next loses their extra turn.',
    QUILL: 'Move one line already on the board to another empty spot.',
  };
  const BY_LEN = { 3: ['HEX', 'LUX', 'NOX'], 5: ['CURSE', 'SIGIL', 'GLYPH'], 7: ['ECLIPSE', 'PHANTOM', 'CONJURE', 'TEMPEST'], 9: ['HOROSCOPE', 'TALISMANS'], 11: ['ABRACADABRA'] };
  const HOUSE_WORD = { oracle: 'AUGUR', alchemist: 'AZOTH', observatory: 'COMET', seance: 'GHOST', scriptorium: 'QUILL' };

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pick = (r, a) => a[Math.floor(r() * a.length)];

  // geometry
  const nLines = N => 2 * N * (N + 1);
  const H = (N, r, c) => r * N + c;                    // r 0..N, c 0..N-1
  const V = (N, r, c) => N * (N + 1) + r * (N + 1) + c; // r 0..N-1, c 0..N
  const boxLines = (N, b) => { const r = (b / N) | 0, c = b % N; return [H(N, r, c), H(N, r + 1, c), V(N, r, c), V(N, r, c + 1)]; };
  function lineBoxes(N, l) {
    const out = [];
    if (l < N * (N + 1)) { const r = (l / N) | 0, c = l % N; if (r > 0) out.push((r - 1) * N + c); if (r < N) out.push(r * N + c); }
    else { const k = l - N * (N + 1), r = (k / (N + 1)) | 0, c = k % (N + 1); if (c > 0) out.push(r * N + c - 1); if (c < N) out.push(r * N + c); }
    return out;
  }
  const sides = (s, b) => boxLines(s.N, b).filter(l => s.lines[l]).length;

  // Lay words as connected paths of boxes (orthogonal steps), no overlaps.
  function layWords(N, words, r) {
    const used = new Array(N * N).fill(null), out = [];
    for (const w of words) {
      for (let tries = 0; tries < 400; tries++) {
        let b = Math.floor(r() * N * N); if (used[b]) continue;
        const path = [b], seen = new Set([b]);
        while (path.length < w.length) {
          const cur = path[path.length - 1], cr = (cur / N) | 0, cc = cur % N;
          const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dr, dc]) => [cr + dr, cc + dc]).filter(([y, x]) => y >= 0 && x >= 0 && y < N && x < N).map(([y, x]) => y * N + x).filter(q => !used[q] && !seen.has(q));
          if (!nb.length) break; const q = pick(r, nb); path.push(q); seen.add(q);
        }
        if (path.length === w.length) { path.forEach((q, k) => used[q] = { w: out.length, ch: w[k] }); out.push({ word: w, boxes: path, cast: false, by: null }); break; }
      }
    }
    return { words: out, letters: used };
  }

  function newGame(opts) {
    opts = opts || {};
    const N = opts.grand ? 9 : 7, seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31), r = rng(seed);
    const s = { N, seed, lines: new Array(nLines(N)).fill(null), boxes: new Array(N * N).fill(null), turn: 'w', linesLeft: 1, mystical: !!opts.mystical,
      house: { w: opts.houseW || null, b: opts.houseB || null }, words: [], letters: new Array(N * N).fill(null), seen: { w: [], b: [] }, seeAll: { w: false, b: false },
      fx: { hex: { w: false, b: false }, nox: { w: false, b: false }, glyph: { w: 0, b: 0 }, conjure: { w: null, b: null }, talisman: { w: false, b: false }, azoth: {}, haunted: {}, sealed: {} },
      rngState: Math.floor(r() * 2 ** 31), log: [], casts: [], result: null, last: null };
    if (s.mystical) {
      const pool5 = BY_LEN[5].slice(); for (const c of ['w', 'b']) if (s.house[c] && HOUSE_WORD[s.house[c]]) pool5.push(HOUSE_WORD[s.house[c]]);
      const words = [pick(r, BY_LEN[3]), pick(r, pool5), pick(r, BY_LEN[7])];
      if (opts.grand) words.push(r() < .5 ? pick(r, BY_LEN[9]) : 'ABRACADABRA');
      const L = layWords(N, words.sort((a, b) => b.length - a.length), r); s.words = L.words; s.letters = L.letters.map(x => x && { w: x.w, ch: x.ch });
    }
    return s;
  }
  const copy = s => JSON.parse(JSON.stringify(s));
  function srand(s) { const r = rng(s.rngState); const v = r(); s.rngState = Math.floor(v * 2 ** 31) ^ (s.rngState + 7919); return v; }
  const spick = (s, a) => a[Math.floor(srand(s) * a.length)];

  const open = s => s.lines.map((v, l) => (v ? -1 : l)).filter(l => l >= 0);
  const drawable = (s, l) => !s.lines[l] && !s.fx.sealed[l];
  function legalMoves(s) {
    if (s.result) return [];
    const ls = open(s).filter(l => !s.fx.sealed[l]);
    return (ls.length ? ls : open(s)).map(l => ({ type: 'line', l }));
  }

  function claim(s, b, c) {
    let owner = c;
    if (s.fx.azoth[b]) owner = s.fx.azoth[b];
    else if (s.fx.conjure[c]) { owner = s.fx.conjure[c]; s.fx.conjure[c] = null; }
    s.boxes[b] = owner; return owner;
  }
  function steal(s, caster, n) {
    const victim = opp(caster); if (s.fx.talisman[victim] === undefined) return 0;
    if (s.fx.talisman[victim]) return 0;
    const theirs = s.boxes.map((o, b) => (o === victim ? b : -1)).filter(b => b >= 0); let k = 0;
    while (k < n && theirs.length) { const i = Math.floor(srand(s) * theirs.length); s.boxes[theirs.splice(i, 1)[0]] = caster; k++; }
    return k;
  }
  function eraseable(s) { return s.lines.map((v, l) => (v && lineBoxes(s.N, l).every(b => !s.boxes[b]) ? l : -1)).filter(l => l >= 0); }

  // Cast word w by caster at the opponent. Returns {extra} (extra turn for caster).
  function cast(s, w, caster) {
    const e = opp(caster), N = s.N, word = w.word; let extra = false, note = '';
    const unclaimed = () => s.boxes.map((o, b) => (o ? -1 : b)).filter(b => b >= 0);
    switch (word) {
      case 'HEX': s.fx.hex[e] = true; break;
      case 'LUX': { const hid = unclaimed().filter(b => s.letters[b] && !s.seen[caster].includes(b)); for (let k = 0; k < 3 && hid.length; k++) s.seen[caster].push(hid.splice(Math.floor(srand(s) * hid.length), 1)[0]); break; }
      case 'NOX': s.fx.nox[e] = true; break;
      case 'CURSE': note = steal(s, caster, 1) + ' stolen'; break;
      case 'PHANTOM': note = steal(s, caster, 2) + ' stolen'; break;
      case 'ABRACADABRA': note = steal(s, caster, 3) + ' stolen'; extra = true; break;
      case 'SIGIL': { const ls = open(s).filter(l => !s.fx.sealed[l]); for (let k = 0; k < 2 && ls.length; k++) s.fx.sealed[ls.splice(Math.floor(srand(s) * ls.length), 1)[0]] = 6; break; }
      case 'GLYPH': s.fx.glyph[caster] = 1; break;
      case 'ECLIPSE': { const ls = eraseable(s); for (let k = 0; k < 3 && ls.length; k++) s.lines[ls.splice(Math.floor(srand(s) * ls.length), 1)[0]] = null; break; }
      case 'CONJURE': s.fx.conjure[e] = caster; break;
      case 'TEMPEST': for (const b of unclaimed()) if (sides(s, b) === 2) { const on = boxLines(N, b).filter(l => s.lines[l]); s.lines[spick(s, on)] = null; } break;
      case 'HOROSCOPE': s.seeAll[caster] = true; extra = true; break;
      case 'TALISMANS': s.fx.talisman[caster] = true; break;
      case 'AUGUR': { const un = s.words.filter(x => !x.cast && x !== w); const t = un.length ? spick(s, un) : null; if (t) for (const b of t.boxes) if (!s.seen[caster].includes(b)) s.seen[caster].push(b); break; }
      case 'AZOTH': { const un = unclaimed(); if (un.length) { un.sort((a, b) => sides(s, b) - sides(s, a)); s.fx.azoth[un[0]] = caster; } break; }
      case 'COMET': { const ls = eraseable(s); if (ls.length) s.lines[spick(s, ls)] = null; extra = 'line'; break; }
      case 'GHOST': { const ls = open(s); if (ls.length) s.fx.haunted[spick(s, ls)] = true; break; }
      case 'QUILL': { const from = eraseable(s), to = open(s); if (from.length && to.length) { const f = spick(s, from); s.lines[f] = null; const t = spick(s, open(s).filter(l => l !== f)); if (t != null) { s.lines[t] = caster; for (const q of lineBoxes(N, t)) if (!s.boxes[q] && sides(s, q) === 4) claim(s, q, caster); } } break; }
    }
    w.cast = true; w.by = caster; s.casts.push({ word, by: caster, note });
    return extra;
  }

  function settleWords(s, c) {
    let extra = false, again = true;
    while (again) { again = false;
    for (const w of s.words) {
      if (w.cast || !w.boxes.every(b => s.boxes[b])) continue;
      const mine = w.boxes.filter(b => s.boxes[b] === 'w').length;
      const caster = mine * 2 > w.boxes.length ? 'w' : 'b';
      const x = cast(s, w, caster);
      if (x && caster === c) extra = extra || x;
      if (x === 'line' && caster !== c) s.fx.glyph[caster] = Math.max(s.fx.glyph[caster], 1);
      again = true;
    } }
    return extra;
  }

  function endTurn(s) {
    const c = s.turn;
    s.turn = opp(c);
    s.linesLeft = 1 + (s.fx.glyph[s.turn] || 0); s.fx.glyph[s.turn] = 0;
    for (const l in s.fx.sealed) { s.fx.sealed[l]--; if (s.fx.sealed[l] <= 0 || s.lines[l]) delete s.fx.sealed[l]; }
  }

  function finish(s) {
    if (s.boxes.every(Boolean)) {
      const w = s.boxes.filter(o => o === 'w').length, b = s.boxes.length - w;
      s.result = { kind: 'boxes', winner: w > b ? 'w' : 'b', draw: false, score: { w, b } };
    }
  }

  function drawLine(s, l, c) {
    const haunted = !!s.fx.haunted[l]; delete s.fx.haunted[l];
    s.lines[l] = c; s.last = l;
    const done = lineBoxes(s.N, l).filter(b => !s.boxes[b] && sides(s, b) === 4);
    const got = done.map(b => ({ b, owner: claim(s, b, c) }));
    let keep = got.length > 0;
    if (keep && s.fx.hex[c]) { s.fx.hex[c] = false; keep = false; }
    if (haunted) keep = false;
    return { got, keep, haunted };
  }

  function apply(s0, m) {
    const s = copy(s0), c = s.turn;
    if (s.result) throw new Error('game over');
    if (m.type === 'resign') { s.result = { kind: 'resign', winner: opp((m.c === 'w' || m.c === 'b' ? m.c : c)), draw: false }; return s; }
    if (m.type !== 'line') throw new Error('unknown move');
    let l = m.l, random = false;
    if (s.fx.nox[c]) { const ls = legalMoves(s).map(x => x.l); l = spick(s, ls); s.fx.nox[c] = false; random = true; }
    else if (!legalMoves(s).some(x => x.l === l)) throw new Error('illegal');
    const castsBefore = s.casts.length;
    const r = drawLine(s, l, c);
    let extra = s.mystical ? settleWords(s, c) : false;
    s.log.push({ c, l, got: r.got.map(x => x.b), owners: r.got.map(x => x.owner), random, haunted: r.haunted, casts: s.casts.slice(castsBefore) });
    finish(s); if (s.result) return s;
    if (r.keep || extra === true) { s.linesLeft = Math.max(s.linesLeft, 1); return s; }
    if (extra === 'line') { return s; }
    s.linesLeft--; if (s.linesLeft <= 0) endTurn(s);
    if (!legalMoves(s).length) finish(s);
    return s;
  }
  const result = s => s.result;
  // What player p may see: letters under claimed boxes, plus spells' reveals.
  function visibleLetter(s, b, p) { const L = s.letters[b]; if (!L) return null; if (s.boxes[b] || (p && (s.seeAll[p] || s.seen[p].includes(b)))) return L.ch; return null; }
  function view(s, p) { const v = copy(s); v.letters = s.letters.map((L, b) => (L && visibleLetter(s, b, p) ? L : (L ? { w: L.w, ch: null } : null))); return v; }

  // The Watcher: take any box, avoid giving a third side, else give away the shortest chain.
  function chainIfGiven(s, l) {
    const t = copy(s); t.lines[l] = 'x'; let n = 0, again = true;
    while (again) { again = false; for (let b = 0; b < t.boxes.length; b++) if (!t.boxes[b] && sides(t, b) === 3) { const miss = boxLines(t.N, b).find(q => !t.lines[q]); t.lines[miss] = 'x'; for (const q of lineBoxes(t.N, miss)) if (!t.boxes[q] && sides(t, q) === 4) { t.boxes[q] = 'x'; n++; } again = true; } }
    for (let b = 0; b < t.boxes.length; b++) if (!t.boxes[b] && sides(t, b) === 4) { t.boxes[b] = 'x'; n++; }
    return n;
  }
  function aiMove(s) {
    const mv = legalMoves(s).map(m => m.l);
    const takes = mv.filter(l => lineBoxes(s.N, l).some(b => !s.boxes[b] && sides(s, b) === 3) && !s.fx.haunted[l]);
    if (takes.length) return { type: 'line', l: takes[Math.floor(Math.random() * takes.length)] };
    const safe = mv.filter(l => lineBoxes(s.N, l).every(b => sides(s, b) < 2) && !s.fx.haunted[l]);
    if (safe.length) return { type: 'line', l: safe[Math.floor(Math.random() * safe.length)] };
    let best = mv[0], bn = Infinity;
    for (const l of mv) { const n = chainIfGiven(s, l) + Math.random() * .1; if (n < bn) { bn = n; best = l; } }
    return { type: 'line', l: best };
  }

  const GG = { SPELLS, BY_LEN, HOUSE_WORD, newGame, legalMoves, apply, result, view, visibleLetter, aiMove, boxLines, lineBoxes, H, V, nLines };
  if (typeof module !== 'undefined' && module.exports) module.exports = GG; else root.GG = GG;
})(typeof window !== 'undefined' ? window : globalThis);
