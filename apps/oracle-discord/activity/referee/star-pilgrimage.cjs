// Star Pilgrimage: Chinese checkers with Shifting Rings and Five-House Chaos. Original code; the rules of Chinese
// checkers (Sternhalma) are public domain.
// Board: 121 holes in axial coords (q, r), the union of two big triangles. The central hexagon (61 holes) is the
// centre plus rings 1-4 (6, 12, 18, 24 holes). Six tips of 10 holes, numbered clockwise from the top (0..5);
// a seat starting in tip t aims for tip (t + 3) % 6.
// Move: step to an adjacent empty hole, or a chain of jumps over any single marble into the empty hole beyond.
// Win: every hole of your target tip is filled and at least one of them is yours (stops spoiling by squatters).
// Shifting Rings (toggle): once per game each seat may turn any ring one step instead of moving. In Five-House Chaos
// The Watcher also turns a random ring every 3 full rounds (Chaos only since the 03/12/2026 playtest); once per game
// each seat may turn any ring one step instead of moving.
// Five-House Chaos: 5 seats (one per house) plus The Watcher, whose 10 marbles start scattered in the central
// hexagon and re-scatter every 3 rounds when a ring shifts. 3 wormhole mouths sit on rings 1-4; each exit hides on
// a different ring. Ending a move on a mouth reveals the exit and jumps there (if empty); revealed wormholes work
// both ways. Wormholes ride with their ring. Watcher marbles can be hopped but never move on a turn of their own.
(function (root) {
  'use strict';
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const HOLES = [], KEY = {};
  for (let q = -8; q <= 8; q++) for (let r = -8; r <= 8; r++) {
    const s = -q - r;
    const t1 = q >= -4 && r >= -4 && s >= -4, t2 = q <= 4 && r <= 4 && s <= 4;
    if (t1 || t2) { KEY[q + ',' + r] = HOLES.length; HOLES.push({ q, r, s, ring: Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) }); }
  }
  const N = HOLES.length; // 121
  const NB = HOLES.map(h => DIRS.map(([dq, dr]) => KEY[(h.q + dq) + ',' + (h.r + dr)]));
  // pixel position (pointy-top axial), used for tip ordering and ring order
  const px = h => [Math.sqrt(3) * (h.q + h.r / 2), 1.5 * h.r];
  // tips: holes outside the hexagon, grouped by the coordinate that overflows
  const tipOf = h => (h.ring <= 4 ? -1 : h.r < -4 ? 0 : h.q > 4 ? 1 : h.s < -4 ? 2 : h.r > 4 ? 3 : h.q < -4 ? 4 : 5);
  const TIPS = [[], [], [], [], [], []];
  HOLES.forEach((h, i) => { h.tip = tipOf(h); if (h.tip >= 0) TIPS[h.tip].push(i); });
  // apex of each tip = the hole farthest from the centre
  const APEX = TIPS.map(t => t.reduce((a, b) => (HOLES[b].ring > HOLES[a].ring ? b : a)));
  // rings 1..4 in clockwise order (by angle)
  const RINGS = [[KEY['0,0']]];
  for (let k = 1; k <= 4; k++) { const ids = HOLES.map((h, i) => i).filter(i => HOLES[i].ring === k && HOLES[i].tip < 0); ids.sort((a, b) => { const [ax, ay] = px(HOLES[a]), [bx, by] = px(HOLES[b]); return Math.atan2(ay, ax) - Math.atan2(by, bx); }); RINGS.push(ids); }
  const SEATS = { 2: [0, 3], 3: [0, 2, 4], 4: [1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
  const hexDist = (a, b) => { const A = HOLES[a], B = HOLES[b]; return Math.max(Math.abs(A.q - B.q), Math.abs(A.r - B.r), Math.abs(A.s - B.s)); };

  function rngNext(s) { let a = s.rng >>> 0; a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); s.rng = a; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const rint = (s, n) => Math.floor(rngNext(s) * n);

  // seat ids are tip numbers; 'W' marks Watcher marbles on the board
  function newGame(opts) {
    opts = opts || {};
    const chaos = !!opts.chaos, players = chaos ? 5 : (SEATS[opts.players] ? opts.players : 2);
    const s = { board: new Array(N).fill(null), chaos, rings: chaos || !!opts.rings, seats: [], turn: 0, round: 1, ply: 0,
      houses: opts.houses || {}, shiftUsed: {}, wormholes: [], watcherTip: null,
      rng: (opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31)) >>> 0, last: {}, log: [], fx: null, result: null };
    if (chaos) { const w = opts.watcherTip != null ? opts.watcherTip : 3; s.watcherTip = w; s.seats = [0, 1, 2, 3, 4, 5].filter(t => t !== w); }
    else s.seats = SEATS[players].slice();
    for (const t of s.seats) { for (const i of TIPS[t]) s.board[i] = t; s.shiftUsed[t] = 0; }
    if (chaos) {
      // wormholes: 3 mouths on different rings (1..4); each exit on a different ring from its mouth
      const used = new Set(), ringsFree = [1, 2, 3, 4];
      for (let k = 0; k < 3; k++) {
        const ra = ringsFree.splice(rint(s, ringsFree.length), 1)[0]; let rb; do { rb = 1 + rint(s, 4); } while (rb === ra);
        const pick = rr => { let p; do { p = rint(s, RINGS[rr].length); } while (used.has(rr + ':' + p)); used.add(rr + ':' + p); return p; };
        s.wormholes.push({ a: { ring: ra, pos: pick(ra) }, b: { ring: rb, pos: pick(rb) }, revealed: false });
      }
      scatterWatcher(s);
    }
    return s;
  }
  const clone = o => JSON.parse(JSON.stringify(o));
  const wormHole = w => RINGS[w.ring][w.pos];
  function wormAt(s, i) { for (const w of s.wormholes) { if (wormHole(w.a) === i) return { w, end: 'a' }; if (w.revealed && wormHole(w.b) === i) return { w, end: 'b' }; } return null; }
  const isWormCell = (s, i) => s.wormholes.some(w => wormHole(w.a) === i || wormHole(w.b) === i);
  function scatterWatcher(s) {
    for (let i = 0; i < N; i++) if (s.board[i] === 'W') s.board[i] = null;
    const free = []; for (let k = 0; k <= 4; k++) for (const i of RINGS[k]) if (s.board[i] == null && !isWormCell(s, i)) free.push(i);
    for (let k = 0; k < 10 && free.length; k++) { const i = free.splice(rint(s, free.length), 1)[0]; s.board[i] = 'W'; }
  }
  // Ring turns per seat (playtest 03/12/2026): 2 players 3 each, 3 players 2, 4 to 6 players 1. In a 2-player game
  // nobody turns a ring straight after the other player did (no back-to-back shifts).
  const shiftLimit = s => (s.seats.length <= 2 ? 3 : s.seats.length === 3 ? 2 : 1);
  const shiftsLeft = (s, c) => (s.rings ? Math.max(0, shiftLimit(s) - (+s.shiftUsed[c] || 0)) : 0);
  function canShift(s, c) {
    if (!shiftsLeft(s, c)) return false;
    const L = s.log[s.log.length - 1];
    return !(s.seats.length === 2 && L && L.shift && L.c !== c);
  }
  function shiftRing(s, k, dir) {
    const ids = RINGS[k], L = ids.length, vals = ids.map(i => s.board[i]);
    for (let p = 0; p < L; p++) s.board[ids[(p + dir + L) % L]] = vals[p];
    for (const w of s.wormholes) for (const e of [w.a, w.b]) if (e.ring === k) e.pos = (e.pos + dir + L) % L;
  }
  const actor = s => s.seats[s.turn];
  function jumpsFrom(s, from) {
    const seen = new Set([from]), out = [], q = [[from]];
    while (q.length) { const path = q.shift(), at = path[path.length - 1];
      for (let d = 0; d < 6; d++) { const mid = NB[at][d]; if (mid == null || s.board[mid] == null) continue; const to = NB[mid][d];
        if (to == null || s.board[to] != null || seen.has(to)) continue; seen.add(to); const p2 = path.concat(to); out.push(p2); q.push(p2); } }
    return out;
  }
  function legalMoves(s) {
    if (s.result) return [];
    const c = actor(s), out = [];
    for (let i = 0; i < N; i++) if (s.board[i] === c) {
      for (const j of NB[i]) if (j != null && s.board[j] == null) out.push({ type: 'move', path: [i, j] });
      for (const p of jumpsFrom(s, i)) out.push({ type: 'move', path: p });
    }
    if (canShift(s, c)) for (let k = 1; k <= 4; k++) for (const dir of [1, -1]) out.push({ type: 'shift', ring: k, dir });
    return out;
  }
  function targetOf(t) { return (t + 3) % 6; }
  function won(s, t) { const tg = TIPS[targetOf(t)]; let mine = 0; for (const i of tg) { if (s.board[i] == null) return false; if (s.board[i] === t) mine++; } return mine > 0; }
  function inTarget(s, t) { return TIPS[targetOf(t)].filter(i => s.board[i] === t).length; }
  function advance(s) {
    s.turn = (s.turn + 1) % s.seats.length; s.ply++;
    if (s.turn === 0) {
      s.round++;
      if (s.chaos && (s.round - 1) % 3 === 0) { const k = 1 + rint(s, 4), dir = rngNext(s) < 0.5 ? 1 : -1; shiftRing(s, k, dir); s.fx = Object.assign(s.fx || {}, { watcherShift: { ring: k, dir } }); if (s.chaos) { scatterWatcher(s); s.fx.scatter = true; } }
    }
    if (s.ply >= 300 * s.seats.length) { const best = s.seats.slice().sort((a, b) => inTarget(s, b) - inTarget(s, a)); s.result = { winner: best[0], reason: 'the night ended: most marbles home' }; }
  }
  function apply(s0, m) {
    const s = clone(s0), c = actor(s);
    if (s.result) throw new Error('game over');
    s.fx = null;
    if (m.type === 'resign') { // m.c: the seat that resigns (online, any seat may leave at any time); else the seat to move
      const rc = m.c != null && s.seats.includes(m.c) ? m.c : c, k = s.seats.indexOf(rc);
      s.log.push({ c: rc, resign: true }); s.seats.splice(k, 1);
      if (s.seats.length === 1) s.result = { winner: s.seats[0], reason: 'everyone else resigned' }; else { if (k < s.turn) s.turn--; s.turn = s.turn % s.seats.length; }
      return s;
    }
    if (m.type === 'shift') {
      if (!canShift(s, c) || !(m.ring >= 1 && m.ring <= 4) || Math.abs(m.dir) !== 1) throw new Error('illegal');
      shiftRing(s, m.ring, m.dir); s.shiftUsed[c] = (+s.shiftUsed[c] || 0) + 1; s.log.push({ c, shift: m.ring, dir: m.dir }); s.fx = { shift: { ring: m.ring, dir: m.dir } };
      for (const t of s.seats) if (won(s, t)) { s.result = { winner: t, reason: 'filled the far tip' }; return s; }
      advance(s); return s;
    }
    const p = m.path; if (!p || p.length < 2 || s.board[p[0]] !== c) throw new Error('illegal');
    const ok = legalMoves(s).some(x => x.type === 'move' && x.path[0] === p[0] && x.path[x.path.length - 1] === p[p.length - 1]);
    if (!ok) throw new Error('illegal');
    const from = p[0]; let to = p[p.length - 1];
    s.board[from] = null; s.board[to] = c; const fx = { path: p };
    if (s.chaos) { const wh = wormAt(s, to); if (wh) { const other = wh.end === 'a' ? wormHole(wh.w.b) : wormHole(wh.w.a); const first = !wh.w.revealed; wh.w.revealed = true;
      if (s.board[other] == null) { s.board[to] = null; s.board[other] = c; fx.worm = { from: to, to: other, first }; to = other; } else fx.worm = { from: to, to: other, first, blocked: true }; } }
    s.last[c] = { from, to }; s.log.push({ c, from, to }); s.fx = fx;
    if (won(s, c)) { s.result = { winner: c, reason: 'filled the far tip' }; return s; }
    advance(s); if (s.fx === null) s.fx = fx; else s.fx = Object.assign(fx, s.fx);
    return s;
  }
  const result = s => s.result;
  function view(s) { const v = clone(s); for (const w of v.wormholes) if (!w.revealed) w.b = null; v.rng = 0; return v; }

  // ---- Watcher AI: greedy distance-to-home with anti-backtracking ----
  function evalSeat(board, t) {
    const tg = TIPS[targetOf(t)], apex = APEX[targetOf(t)];
    let d = 0, worst = 0, cnt = 0;
    for (let i = 0; i < N; i++) if (board[i] === t) { const k = hexDist(i, apex); d += k; worst = Math.max(worst, k); cnt++; }
    const emptyTarget = tg.filter(i => board[i] == null).length;
    return -(d + worst * 1.5) - (cnt && emptyTarget ? 0 : 0);
  }
  function aiMove(s) {
    const c = actor(s), lm = legalMoves(s), base = evalSeat(s.board, c), L = s.last[c];
    let best = null, bv = -Infinity;
    for (const m of lm) {
      if (m.type !== 'move') continue;
      const b = s.board.slice(), f = m.path[0], t = m.path[m.path.length - 1]; b[f] = null; b[t] = c;
      let v = evalSeat(b, c) - base;
      if (L && L.to === f && L.from === t) v -= 3;
      // leaving a marble in the start tip late is costly; prefer moving the rearmost
      v += hexDist(f, APEX[targetOf(c)]) * 0.05;
      if (s.board[t] == null) { const tmp = s.board.slice(); tmp[f] = null; tmp[t] = c; if (won({ board: tmp }, c)) v += 1000; }
      v += rngNext({ rng: (s.ply * 7919 + f * 31 + t) >>> 0 }) * 0.01;
      if (v > bv) { bv = v; best = m; }
    }
    if (canShift(s, c) && s.ply > s.seats.length * 4) {
      for (let k = 1; k <= 4; k++) for (const dir of [1, -1]) { const t = clone({ board: s.board, wormholes: s.wormholes }); shiftRing(t, k, dir); const v = evalSeat(t.board, c) - base; let hurt = 0; for (const o of s.seats) if (o !== c) hurt += evalSeat(s.board, o) - evalSeat(t.board, o); if (v + hurt * 0.3 > bv + 2) { bv = v + hurt * 0.3; best = { type: 'shift', ring: k, dir }; } }
    }
    return best || lm[0];
  }
  // shortest path (as a hole list) for a given from/to, used by the UI to animate
  function pathFor(s, from, to) { const m = legalMoves(s).filter(x => x.type === 'move' && x.path[0] === from && x.path[x.path.length - 1] === to).sort((a, b) => a.path.length - b.path.length)[0]; return m ? m.path : null; }

  const SP = { HOLES, KEY, NB, TIPS, APEX, RINGS, SEATS, N, px, newGame, legalMoves, apply, result, view, actor, aiMove, targetOf, won, inTarget, wormHole, pathFor, hexDist, canShift, shiftLimit, shiftsLeft };
  if (typeof module !== 'undefined' && module.exports) module.exports = SP; else root.SP = SP;
})(typeof window !== 'undefined' ? window : globalThis);
