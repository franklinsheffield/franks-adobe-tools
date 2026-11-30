// Passage of the Dead: Senet with Anubis Judgment squares in Mystical mode. Original code; Senet rules are a
// public-domain reconstruction (30 squares, 4 throwing sticks, swap-attacks, protected pairs, blockades, final houses).
// Squares 1..30 run in an S: row 1 is 1-10 left to right, row 2 is 11-20 right to left, row 3 is 21-30 left to right.
// OFF = 31. Sol ('w') starts on 1,3,5,7,9 and moves first; Luna ('b') starts on 2,4,6,8,10.
// Sticks: 4 two-sided sticks. Light faces up = the throw (1-4); no light faces = 5. Throws of 1, 4 and 5 throw again.
// A piece moves forward exactly the throw. It cannot land on its own piece. Landing on a lone enemy swaps them.
// Two or more enemy pieces in a row protect each other; three or more in a row cannot be passed.
// Every piece must stop on 26 (House of Beauty). From 26: 1 = House of Water (back to 15, Rebirth), 2 = 28, 3 = 29,
// 4 = 30, 5 = off. From 28, 29, 30 a piece leaves only with the exact throw (3, 2, 1). Pieces on 26 and 28-30 are safe.
// No legal move: the throw is lost and the turn passes. First to bear off all 5 wins.
// Mystical: 3 Judgment squares (12, 18, 24). Ending a move there makes Anubis weigh the heart:
//   Light (3/8): glide forward up to 3 squares to an empty square (never past 26) and be warded for 2 enemy turns.
//   Balanced (3/8): earn one of Ma'at's Feathers (hold up to 2). Spend a Feather to throw the sticks again.
//   Heavy (2/8): Ammit takes the piece back: to Rebirth (15) if it was past it, else to the first empty square from 1.
(function (root) {
  'use strict';
  const opp = c => (c === 'w' ? 'b' : 'w');
  const OFF = 31, N = 5, REBIRTH = 15, BEAUTY = 26, WATER = 27;
  const SAFE = [26, 28, 29, 30];
  const JUDGMENT = [12, 18, 24];
  const HOUSES = {
    15: { name: 'House of Rebirth', short: 'Rebirth' },
    26: { name: 'House of Beauty', short: 'Beauty', text: 'Every piece must stop here. Safe.' },
    27: { name: 'House of Water', short: 'Water', text: 'Sends a piece back to Rebirth (15).' },
    28: { name: 'House of Three Truths', short: 'Three Truths', text: 'Leave only with a 3. Safe.' },
    29: { name: 'House of Re-Atum', short: 'Re-Atum', text: 'Leave only with a 2. Safe.' },
    30: { name: 'House of Re-Horakhty', short: 'Horakhty', text: 'Leave only with a 1. Safe.' },
  };
  const VERDICTS = {
    light:    { name: 'Lighter than the Feather', kind: 'Good', text: 'The piece glides up to 3 squares ahead and is warded for 2 enemy turns.' },
    balanced: { name: 'Balanced Scales',          kind: 'Gift', text: 'You earn one of Ma’at’s Feathers (hold up to 2). Spend it to throw the sticks again.' },
    heavy:    { name: 'Heavy Heart',              kind: 'Bad',  text: 'Ammit drags the piece back to Rebirth (15), or to the start if it had not reached 15.' },
  };

  function rngNext(s) { let a = s.rng >>> 0; a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); s.rng = a; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  function throwSticks(s) { const st = [0, 1, 2, 3].map(() => (rngNext(s) < 0.5 ? 1 : 0)); const n = st.reduce((a, b) => a + b, 0); return { sticks: st, value: n || 5 }; }
  const EXTRA = v => v === 1 || v === 4 || v === 5;
  const PROB = { 1: 4 / 16, 2: 6 / 16, 3: 4 / 16, 4: 1 / 16, 5: 1 / 16 };

  function newGame(opts) {
    opts = opts || {};
    const s = { sq: new Array(32).fill(null), off: { w: 0, b: 0 }, turn: 'w', phase: 'throw', value: 0, sticks: [0, 0, 0, 0],
      mystical: !!opts.mystical, house: { w: opts.houseW || null, b: opts.houseB || null },
      rng: (opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31)) >>> 0,
      feathers: { w: 0, b: 0 }, wards: [], fx: null, log: [], result: null, ply: 0 };
    for (let i = 1; i <= 10; i++) s.sq[i] = i % 2 ? 'w' : 'b';
    return s;
  }
  const clone = o => JSON.parse(JSON.stringify(o));
  const actor = s => s.turn;
  const warded = (s, q) => s.wards.some(w => w.sq === q && w.c === s.sq[q]);
  function protectedAt(sq, q) { const c = sq[q]; return !!c && ((q > 1 && sq[q - 1] === c) || (q < 30 && sq[q + 1] === c)); }
  function runLen(sq, q) { const c = sq[q]; if (!c) return 0; let a = q, b = q; while (a > 1 && sq[a - 1] === c) a--; while (b < 30 && sq[b + 1] === c) b++; return b - a + 1; }

  // target square for piece at p with throw n, or null if illegal (ignores occupancy)
  function targetOf(p, n) {
    if (p >= 28) return p + n === OFF ? OFF : null;
    if (p === BEAUTY) return p + n;          // 27..31
    const t = p + n; return t > BEAUTY ? null : t;
  }
  function canMove(s, c, p, n) {
    const t = targetOf(p, n); if (t == null) return null;
    const o = opp(c);
    for (let q = p + 1; q < Math.min(t, 31); q++) if (s.sq[q] === o && runLen(s.sq, q) >= 3) return null;
    if (t === OFF) return t;
    if (t === WATER) return t;
    if (s.sq[t] === c) return null;
    if (s.sq[t] === o) { if (SAFE.includes(t) || protectedAt(s.sq, t) || (s.mystical && warded(s, t))) return null; }
    return t;
  }
  function legalMoves(s) {
    if (s.result) return [];
    const c = s.turn;
    if (s.phase === 'throw') return [{ type: 'throw' }];
    const ms = [];
    for (let p = 1; p <= 30; p++) if (s.sq[p] === c) { const t = canMove(s, c, p, s.value); if (t != null) ms.push({ type: 'move', from: p, to: t }); }
    if (!ms.length) ms.push({ type: 'pass' });
    if (s.mystical && s.feathers[c] > 0) ms.push({ type: 'feather' });
    return ms;
  }
  function rebirthSquare(sq) { for (let q = REBIRTH; q >= 1; q--) if (!sq[q]) return q; for (let q = REBIRTH + 1; q <= 25; q++) if (!sq[q]) return q; return 1; }
  function startSquare(sq) { for (let q = 1; q <= 25; q++) if (!sq[q]) return q; return 1; }

  function endTurn(s, again) {
    if (again) { s.phase = 'throw'; return; }
    const o = opp(s.turn);
    // wards protect for 2 of the warding player's opponent's turns: count down when that opponent's turn ends
    s.wards = s.wards.filter(w => s.sq[w.sq] === w.c).map(w => (w.c === o ? Object.assign({}, w, { turns: w.turns - 1 }) : w)).filter(w => w.turns > 0);
    s.turn = o; s.phase = 'throw';
  }
  function judge(s, c, q, fx) {
    const r = rngNext(s);
    const verdict = r < 0.375 ? 'light' : r < 0.75 ? 'balanced' : 'heavy';
    const j = { sq: q, verdict, to: q };
    if (verdict === 'light') {
      let to = q; for (let k = 1; k <= 3; k++) { const t = q + k; if (t > BEAUTY) break; if (!s.sq[t]) to = t; }
      // only glide across squares not blocked by a 3-run
      for (let t = q + 1; t < to; t++) if (s.sq[t] === opp(c) && runLen(s.sq, t) >= 3) { to = q; break; }
      if (to !== q) { s.sq[q] = null; s.sq[to] = c; }
      j.to = to; s.wards = s.wards.filter(w => w.sq !== to); s.wards.push({ sq: to, c, turns: 2 });
    } else if (verdict === 'balanced') {
      s.feathers[c] = Math.min(2, s.feathers[c] + 1); j.feathers = s.feathers[c];
    } else {
      s.sq[q] = null; const to = q > REBIRTH ? rebirthSquare(s.sq) : startSquare(s.sq); s.sq[to] = c; j.to = to;
    }
    fx.judgment = j;
  }
  function apply(s0, m) {
    const s = clone(s0), c = s.turn;
    if (s.result) throw new Error('game over');
    s.fx = null;
    if (m.type === 'resign') { const rc = (m.c === 'w' || m.c === 'b' ? m.c : c); s.result = { winner: opp(rc), kind: 'resign', reason: 'resignation' }; s.phase = 'over'; s.log.push({ c: rc, resign: true }); return s; }
    if (m.type === 'throw') {
      if (s.phase !== 'throw') throw new Error('illegal');
      const t = throwSticks(s); s.value = t.value; s.sticks = t.sticks; s.phase = 'move'; s.fx = { thrown: t.value };
      s.log.push({ c, throw: t.value }); return s;
    }
    if (s.phase !== 'move') throw new Error('illegal');
    if (m.type === 'feather') {
      if (!s.mystical || s.feathers[c] < 1) throw new Error('illegal');
      s.feathers[c]--; const t = throwSticks(s); s.value = t.value; s.sticks = t.sticks; s.fx = { thrown: t.value, feather: true };
      s.log.push({ c, feather: t.value }); return s;
    }
    if (m.type === 'pass') {
      if (legalMoves(s).some(x => x.type === 'move')) throw new Error('illegal');
      s.log.push({ c, pass: s.value }); s.fx = { pass: true }; s.ply++; endTurn(s, false); return s;
    }
    if (m.type !== 'move') throw new Error('illegal');
    const t = canMove(s, c, m.from, s.value);
    if (s.sq[m.from] !== c || t == null || t !== m.to) throw new Error('illegal');
    const fx = { from: m.from, to: t }; const o = opp(c);
    s.sq[m.from] = null; s.wards = s.wards.filter(w => w.sq !== m.from);
    if (t === OFF) { s.off[c]++; fx.off = true; }
    else if (t === WATER) { const r = rebirthSquare(s.sq); s.sq[r] = c; fx.water = r; }
    else {
      if (s.sq[t] === o) { s.sq[m.from] = o; fx.swap = { sq: m.from }; s.wards = s.wards.filter(w => w.sq !== t); }
      s.sq[t] = c;
      if (s.mystical && JUDGMENT.includes(t)) judge(s, c, t, fx);
    }
    s.fx = fx; s.log.push({ c, from: m.from, to: t, value: s.value }); s.ply++;
    if (s.off[c] >= N) { s.result = { winner: c, kind: 'off', reason: 'bore off all 5' }; s.phase = 'over'; return s; }
    if (s.ply >= 800) { s.result = { winner: null, draw: true, reason: 'the night ran out (800 moves)' }; s.phase = 'over'; return s; }
    endTurn(s, EXTRA(s.value));
    return s;
  }
  const result = s => s.result;
  function view(s) { const v = clone(s); v.rng = 0; return v; }

  // ---- Watcher AI: greedy over the current throw with an exposure model ----
  function progress(s, c) { let v = s.off[c] * 40; for (let p = 1; p <= 30; p++) if (s.sq[p] === c) v += p + (p >= 28 ? 6 : p === 26 ? 3 : 0); return v; }
  function exposure(s, c) {
    // expected loss from enemy swap-attacks next turn: enemy behind a lone piece of ours by d steps with throw d
    const o = opp(c); let risk = 0;
    for (let q = 1; q <= 25; q++) {
      if (s.sq[q] !== c || protectedAt(s.sq, q) || SAFE.includes(q) || (s.mystical && warded(s, q))) continue;
      let pr = 0; for (let d = 1; d <= 5; d++) { const p = q - d; if (p >= 1 && s.sq[p] === o && canMove(s, o, p, d) === q) pr += PROB[d]; }
      risk += Math.min(1, pr) * 2 * Math.min(q, 12);
    }
    return risk;
  }
  function structure(s, c) { let v = 0; for (let q = 1; q <= 25; q++) if (s.sq[q] === c) { if (protectedAt(s.sq, q)) v += 1.5; if (runLen(s.sq, q) >= 3) v += 1; } return v; }
  function evalPos(s, c) {
    const o = opp(c);
    return progress(s, c) - progress(s, o) + structure(s, c) - structure(s, o) - exposure(s, c) * 0.9 + exposure(s, o) * 0.3 + (s.feathers[c] - s.feathers[o]) * 3;
  }
  // look one throw ahead: after our move, whoever acts next throws each value with its odds and plays greedily
  function reply(n, c) {
    if (n.result) return n.result.winner === c ? 1e4 : -1e4;
    const who = n.turn; let v = 0;
    for (let d = 1; d <= 5; d++) {
      const t = Object.assign({}, n, { phase: 'move', value: d });
      const ms = legalMoves(t).filter(m => m.type === 'move');
      let bv = null;
      for (const m of ms) { const e = evalPos(simple(t, m), c); if (bv == null || (who === c ? e > bv : e < bv)) bv = e; }
      v += PROB[d] * (bv == null ? evalPos(n, c) : bv);
    }
    return v;
  }
  function simple(s, m) { const t = clone(s); t.mystical = false; return apply(t, m); }
  function expectedAfter(s, m, c) {
    if (!s.mystical || m.type !== 'move' || !JUDGMENT.includes(m.to)) { const n = simple(s, m); n.mystical = s.mystical; return reply(n, c); }
    let v = 0;
    for (const [r, w] of [[0.1, 0.375], [0.5, 0.375], [0.9, 0.25]]) { const n = applyForced(s, m, r); n.turn = EXTRA(s.value) ? c : opp(c); n.phase = 'throw'; v += w * reply(n, c); }
    return v;
  }
  function applyForced(s, m, r) {
    const c = s.turn, q = m.to, base = clone(s);
    base.sq[m.from] = null; if (base.sq[q] === opp(c)) base.sq[m.from] = opp(c); base.sq[q] = c;
    if (r < 0.375) { let to = q; for (let k = 1; k <= 3; k++) { const t = q + k; if (t > BEAUTY) break; if (!base.sq[t]) to = t; } if (to !== q) { base.sq[q] = null; base.sq[to] = c; } base.wards.push({ sq: to, c, turns: 2 }); }
    else if (r < 0.75) base.feathers[c] = Math.min(2, base.feathers[c] + 1);
    else { base.sq[q] = null; const to = q > REBIRTH ? rebirthSquare(base.sq) : startSquare(base.sq); base.sq[to] = c; }
    base.turn = opp(c); return base;
  }
  function aiMove(s) {
    const c = s.turn, lm = legalMoves(s);
    if (s.phase === 'throw') return { type: 'throw' };
    const moves = lm.filter(m => m.type === 'move');
    const base = evalPos(s, c);
    let best = moves.length ? null : lm.find(m => m.type === 'pass'), bv = -Infinity;
    for (const m of moves) { const v = expectedAfter(s, m, c) + Math.random() * 0.01; if (v > bv) { bv = v; best = m; } }
    if (lm.some(m => m.type === 'feather') && (!moves.length || bv < base - 6)) return { type: 'feather' };
    return best;
  }

  const PD = { OFF, N, REBIRTH, BEAUTY, WATER, SAFE, JUDGMENT, HOUSES, VERDICTS, PROB, EXTRA, newGame, legalMoves, apply, result, view, actor, aiMove,
    protectedAt: (s, q) => protectedAt(s.sq, q), runLen: (s, q) => runLen(s.sq, q), warded };
  if (typeof module !== 'undefined' && module.exports) module.exports = PD; else root.PD = PD;
})(typeof window !== 'undefined' ? window : globalThis);
