// Hexcraft: Hex with fog tiles and house powers in Mystical mode. Original code; Hex rules are public domain.
// Rhombus of n x n hexes (9 or 11). Cell i = r * n + c. Sol ('w') joins the top and bottom edges; Luna ('b') joins
// left and right. Sol places first. Pie rule: on Luna's first turn she may swap, taking Sol's stone (mirrored).
// Hex cannot end in a draw.
// Mystical: 5 fog tiles (point-symmetric). Placing on fog lifts it: Clear (nothing), Wellspring (place again),
// Mirage (the stone fades and the turn ends). Each house brings one power, used once, waking after 5 stones.
(function (root) {
  'use strict';
  const opp = c => (c === 'w' ? 'b' : 'w');
  const POWER_WAKE = 5;
  const POWERS = {
    oracle:      { id: 'foresight', name: 'Foresight', free: true,  text: 'Free action: lift every fog tile so both players see what lies beneath.' },
    alchemist:   { id: 'transmute', name: 'Transmute', free: false, text: 'Turn one enemy stone that touches at least two of yours into your own.' },
    observatory: { id: 'eclipse',   name: 'Eclipse',   free: true,  text: 'Free action: darken one empty hex. Nobody can play there for the next 4 turns.' },
    seance:      { id: 'banish',    name: 'Banish',    free: false, text: 'Remove one enemy stone. Its hex stays sealed for 2 turns.' },
    scriptorium: { id: 'rewrite',   name: 'Rewrite',   free: false, text: 'Move one of your stones to an empty hex next to it.' },
  };
  const FOG = {
    clear:      { name: 'Clear Sky',  kind: 'Calm', text: 'The fog lifts. Nothing else happens.' },
    wellspring: { name: 'Wellspring', kind: 'Good', text: 'Place another stone right away.' },
    mirage:     { name: 'Mirage',     kind: 'Bad',  text: 'Your stone fades away and your turn ends.' },
  };

  function rngNext(s) { let a = s.rng >>> 0; a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); s.rng = a; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const NB = [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, -1]];
  function neighbors(n, i) { const r = Math.floor(i / n), c = i % n, out = []; for (const [dr, dc] of NB) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < n && cc >= 0 && cc < n) out.push(rr * n + cc); } return out; }

  function newGame(opts) {
    opts = opts || {};
    const n = opts.size === 9 ? 9 : 11;
    const s = { n, board: new Array(n * n).fill(null), turn: 'w', mystical: !!opts.mystical,
      house: { w: opts.houseW || null, b: opts.houseB || null }, used: { w: [], b: [] }, stones: { w: 0, b: 0 },
      rng: (opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31)) >>> 0,
      fog: {}, revealed: false, sealed: [], ply: 0, swapped: false, log: [], fx: null, result: null };
    if (s.mystical) {
      const mid = (n - 1) / 2, cells = [];
      for (let r = 2; r < n - 2; r++) for (let c = 2; c < n - 2; c++) { const i = r * n + c, j = (n - 1 - r) * n + (n - 1 - c); if (i < j) cells.push([i, j]); }
      const pick = []; while (pick.length < 2) { const k = Math.floor(rngNext(s) * cells.length); const [i, j] = cells.splice(k, 1)[0]; if (pick.flat().some(x => neighbors(n, x).includes(i) || x === i)) continue; pick.push([i, j]); }
      const spots = [mid * n + mid].concat(pick.flat());
      const kinds = ['clear', 'clear', 'wellspring', 'wellspring', 'mirage'];
      for (let k = kinds.length - 1; k > 0; k--) { const j = Math.floor(rngNext(s) * (k + 1)); [kinds[k], kinds[j]] = [kinds[j], kinds[k]]; }
      spots.forEach((i, k) => { s.fog[i] = kinds[k]; });
    }
    return s;
  }
  const clone = o => JSON.parse(JSON.stringify(o));
  const isSealed = (s, i) => s.sealed.some(x => x.i === i && x.until > s.ply);
  const actor = s => s.turn;

  function connected(s, c) {
    const n = s.n, seen = new Uint8Array(n * n), q = [];
    for (let k = 0; k < n; k++) { const i = c === 'w' ? k : k * n; if (s.board[i] === c) { seen[i] = 1; q.push(i); } }
    while (q.length) { const i = q.pop(); const r = Math.floor(i / n), cc = i % n; if ((c === 'w' && r === n - 1) || (c === 'b' && cc === n - 1)) return true;
      for (const j of neighbors(n, i)) if (!seen[j] && s.board[j] === c) { seen[j] = 1; q.push(j); } }
    return false;
  }
  function winningPath(s, c) {
    const n = s.n, prev = new Int32Array(n * n).fill(-2), q = [];
    for (let k = 0; k < n; k++) { const i = c === 'w' ? k : k * n; if (s.board[i] === c) { prev[i] = -1; q.push(i); } }
    for (let h = 0; h < q.length; h++) { const i = q[h], r = Math.floor(i / n), cc = i % n;
      if ((c === 'w' && r === n - 1) || (c === 'b' && cc === n - 1)) { const p = []; for (let x = i; x !== -1; x = prev[x]) p.push(x); return p; }
      for (const j of neighbors(n, i)) if (prev[j] === -2 && s.board[j] === c) { prev[j] = i; q.push(j); } }
    return [];
  }

  const powerOf = (s, c) => (s.mystical && s.house[c] && POWERS[s.house[c]] ? POWERS[s.house[c]] : null);
  function powerReady(s, c, id) { const P = powerOf(s, c); return !!P && P.id === id && !s.result && s.turn === c && !s.used[c].includes(id) && s.stones[c] >= POWER_WAKE; }
  function powerTargets(s, id) {
    const c = s.turn, o = opp(c), n = s.n, out = [];
    if (id === 'foresight') return Object.keys(s.fog).length && !s.revealed ? [{}] : [];
    for (let i = 0; i < n * n; i++) {
      if (id === 'transmute' && s.board[i] === o && neighbors(n, i).filter(j => s.board[j] === c).length >= 2) out.push({ i });
      if (id === 'eclipse' && !s.board[i] && !isSealed(s, i)) out.push({ i });
      if (id === 'banish' && s.board[i] === o) out.push({ i });
      if (id === 'rewrite' && s.board[i] === c) for (const j of neighbors(n, i)) if (!s.board[j] && !isSealed(s, j) && !(j in s.fog)) out.push({ from: i, to: j });
    }
    return out;
  }
  function legalMoves(s) {
    if (s.result) return [];
    const out = [];
    for (let i = 0; i < s.n * s.n; i++) if (!s.board[i] && !isSealed(s, i)) out.push({ type: 'place', i });
    if (s.turn === 'b' && s.ply === 1 && !s.swapped && s.log.length === 1 && s.log[0].type === 'place') out.push({ type: 'swap' });
    const P = powerOf(s, s.turn);
    if (P && powerReady(s, s.turn, P.id)) for (const t of powerTargets(s, P.id)) out.push({ type: 'power', id: P.id, target: t });
    return out;
  }
  function endTurn(s) {
    if (connected(s, s.turn)) { s.result = { winner: s.turn, path: winningPath(s, s.turn) }; return; }
    const o = opp(s.turn); if (connected(s, o)) { s.result = { winner: o, path: winningPath(s, o) }; return; }
    s.ply++; s.turn = opp(s.turn); s.sealed = s.sealed.filter(x => x.until > s.ply);
  }
  function apply(s0, m) {
    const s = clone(s0), c = s.turn, o = opp(c), n = s.n;
    if (s.result) throw new Error('game over');
    s.fx = null;
    if (m.type === 'place') {
      const i = m.i; if (s.board[i] || isSealed(s, i) || i < 0 || i >= n * n) throw new Error('illegal');
      s.board[i] = c; s.stones[c]++; s.log.push({ type: 'place', c, i });
      if (i in s.fog) {
        const kind = s.fog[i]; delete s.fog[i]; s.fx = { fog: kind, i };
        if (kind === 'mirage') { s.board[i] = null; s.stones[c]--; endTurn(s); return s; }
        if (kind === 'wellspring') { if (connected(s, c)) { s.result = { winner: c, path: winningPath(s, c) }; return s; } s.ply++; s.sealed = s.sealed.filter(x => x.until > s.ply); return s; }
      }
      endTurn(s); return s;
    }
    if (m.type === 'swap') {
      if (!legalMoves(s).some(x => x.type === 'swap')) throw new Error('illegal');
      const i = s.log[0].i, r = Math.floor(i / n), cc = i % n, j = cc * n + r;
      s.board[i] = null; s.board[j] = 'b'; s.stones.w--; s.stones.b++; s.swapped = true; s.log.push({ type: 'swap', c, from: i, i: j }); s.fx = { swap: j };
      endTurn(s); return s;
    }
    if (m.type === 'power') {
      const P = powerOf(s, c); if (!P || P.id !== m.id || !powerReady(s, c, m.id)) throw new Error('illegal');
      const t = m.target || {};
      if (!powerTargets(s, m.id).some(x => x.i === t.i && x.from === t.from && x.to === t.to)) throw new Error('illegal');
      s.used[c].push(m.id); s.log.push({ type: 'power', c, id: m.id, target: t }); s.fx = { power: m.id, target: t };
      if (m.id === 'foresight') { s.revealed = true; return s; }
      if (m.id === 'eclipse') { s.sealed.push({ i: t.i, until: s.ply + 4 }); return s; }
      if (m.id === 'transmute') { s.board[t.i] = c; s.stones[o]--; s.stones[c]++; }
      if (m.id === 'banish') { s.board[t.i] = null; s.stones[o]--; s.sealed.push({ i: t.i, until: s.ply + 3 }); }
      if (m.id === 'rewrite') { s.board[t.from] = null; s.board[t.to] = c; }
      endTurn(s); return s;
    }
    if (m.type === 'resign') { const rc = m.c === 'w' || m.c === 'b' ? m.c : c; s.result = { winner: opp(rc), resign: true, path: [] }; s.log.push({ type: 'resign', c: rc }); return s; }
    throw new Error('illegal');
  }
  const result = s => s.result;
  function view(s) { const v = clone(s); if (!s.revealed) v.fog = Object.fromEntries(Object.keys(s.fog).map(k => [k, 'hidden'])); v.rng = 0; return v; }

  // ---- Watcher AI: shortest-path resistance (0-1 BFS) with a short look-ahead on the best candidates ----
  function dist(board, n, c, sealedSet) {
    const INF = 1e9, d = new Array(n * n).fill(INF), dq = [];
    const cost = i => (board[i] === c ? 0 : board[i] === null && !sealedSet.has(i) ? 1 : INF);
    for (let k = 0; k < n; k++) { const i = c === 'w' ? k : k * n, w = cost(i); if (w < INF && w < d[i]) { d[i] = w; w ? dq.push(i) : dq.unshift(i); } }
    while (dq.length) { const i = dq.shift(), r = Math.floor(i / n), cc = i % n;
      if ((c === 'w' && r === n - 1) || (c === 'b' && cc === n - 1)) return d[i];
      for (const j of neighbors(n, i)) { const w = cost(j); if (w >= INF) continue; if (d[i] + w < d[j]) { d[j] = d[i] + w; w ? dq.push(j) : dq.unshift(j); } } }
    return 99;
  }
  function score(board, n, c, sealedSet) { const a = dist(board, n, c, sealedSet), b = dist(board, n, opp(c), sealedSet); if (a === 0) return 1000; if (b === 0) return -1000; return b - a; }
  function centrality(n, i) { const r = Math.floor(i / n), c = i % n, m = (n - 1) / 2; return -(Math.abs(r - m) + Math.abs(c - m) + Math.abs(r + c - 2 * m)) * 0.02; }
  function aiMove(s) {
    const c = s.turn, o = opp(c), n = s.n, sealedSet = new Set(s.sealed.filter(x => x.until > s.ply).map(x => x.i));
    const lm = legalMoves(s);
    if (lm.some(m => m.type === 'swap')) { const i = s.log[0].i, r = Math.floor(i / n), cc = i % n, m = (n - 1) / 2; if (Math.abs(r - m) + Math.abs(cc - m) <= 3) return { type: 'swap' }; }
    const fogRisk = i => (i in s.fog ? (s.revealed ? (s.fog[i] === 'mirage' ? -5 : s.fog[i] === 'wellspring' ? 1.5 : 0) : 0.1) : 0);
    const places = lm.filter(m => m.type === 'place');
    const scored = places.map(m => { const b = s.board.slice(); b[m.i] = c; return { m, v: score(b, n, c, sealedSet) + centrality(n, m.i) + fogRisk(m.i) + Math.random() * 0.001 }; }).sort((a, b) => b.v - a.v);
    if (scored.length && scored[0].v >= 1000) return scored[0].m;
    // look-ahead: opponent's best reply among their top candidates
    const top = scored.slice(0, 10), oppCands = places.map(m => m.i);
    let best = top[0], bv = -Infinity;
    for (const t of top) {
      const b = s.board.slice(); b[t.m.i] = c;
      let worst = Infinity;
      const replies = oppCands.filter(i => i !== t.m.i).map(i => { const bb = b.slice(); bb[i] = o; return score(bb, n, c, sealedSet); }).sort((x, y) => x - y).slice(0, 1);
      for (const v of replies) worst = Math.min(worst, v);
      const v = (worst === Infinity ? t.v : worst) + centrality(n, t.m.i) + fogRisk(t.m.i);
      if (v > bv) { bv = v; best = t; }
    }
    // powers: use when they beat the best placement
    const P = powerOf(s, c);
    if (P && powerReady(s, c, P.id)) {
      if (P.id === 'foresight' && Object.keys(s.fog).length >= 2) return { type: 'power', id: 'foresight', target: {} };
      const base = score(s.board, n, c, sealedSet);
      let pb = null, pv = -Infinity;
      for (const t of powerTargets(s, P.id)) {
        const b = s.board.slice();
        if (P.id === 'transmute') b[t.i] = c; else if (P.id === 'banish') b[t.i] = null; else if (P.id === 'rewrite') { b[t.from] = null; b[t.to] = c; } else continue;
        const v = score(b, n, c, sealedSet); if (v > pv) { pv = v; pb = t; }
      }
      if (P.id === 'eclipse') { const os = places.map(m => { const b = s.board.slice(); b[m.i] = o; return { i: m.i, v: score(b, n, o, sealedSet) }; }).sort((a, b) => b.v - a.v)[0]; if (os && os.v >= 1000) return { type: 'power', id: 'eclipse', target: { i: os.i } }; }
      if (pb && (pv >= 1000 || pv - base >= 3)) return { type: 'power', id: P.id, target: pb };
    }
    return best.m;
  }

  const HX = { POWER_WAKE, POWERS, FOG, neighbors, newGame, legalMoves, apply, result, view, actor, powerReady, powerTargets, powerOf, connected, winningPath, isSealed, aiMove, dist };
  if (typeof module !== 'undefined' && module.exports) module.exports = HX; else root.HX = HX;
})(typeof window !== 'undefined' ? window : globalThis);
