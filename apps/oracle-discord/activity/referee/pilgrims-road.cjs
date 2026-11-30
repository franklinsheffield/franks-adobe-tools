// Pilgrim's Road: backgammon with hidden Omens in Mystical mode. Original code; backgammon rules are public domain.
// Points 1..24. Sol ('w') travels 24 -> 1 and bears off below 1; Luna ('b') travels 1 -> 24 and bears off above 24.
// pts[p] > 0: Sol checkers, < 0: Luna checkers. bar/off per side. Dice are seeded so every game can be replayed.
// Turn: (offer the cube) -> roll -> move one checker per die until the dice are spent or nothing can move.
// Standard rules: use as many dice as possible; if only one die can be used, use the larger. Doubles play four times.
// Mystical: 5 hidden Omens on points 7..18 fire when a checker ends a step there (never while bearing off).
// When all 5 have fired they reset onto new random points, silently, even under standing checkers.
(function (root) {
  'use strict';
  const opp = c => (c === 'w' ? 'b' : 'w');
  const DIR = { w: -1, b: 1 }, BAR = { w: 25, b: 0 }, OFF = { w: 0, b: 25 };
  const OMENS = {
    blessing:   { name: "Pilgrim's Blessing", kind: 'Good',  text: 'Roll again and play an extra turn.' },
    safe:       { name: 'Safe Passage',       kind: 'Good',  text: 'Checkers on that point cannot be hit for your opponent’s next 2 turns.' },
    toll:       { name: 'Toll of the Road',   kind: 'Bad',   text: 'Checkers on that point are sent back 6 pips toward their start.' },
    lost:       { name: 'Lost Way',           kind: 'Bad',   text: 'On your next roll you play only the lower die.' },
    crossroads: { name: 'The Crossroads',     kind: 'Chaos', text: 'Every lone checker on the board slides forward 1 to 6 pips. Hits happen as they land.' },
  };
  const OMEN_IDS = Object.keys(OMENS);

  function rngNext(s) { let a = s.rng >>> 0; a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); s.rng = a; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const die = s => 1 + Math.floor(rngNext(s) * 6);

  function placeOmens(s) {
    const pts = []; for (let p = 7; p <= 18; p++) pts.push(p);
    const ids = OMEN_IDS.slice();
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rngNext(s) * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    s.omens = {};
    for (const id of ids) { const k = Math.floor(rngNext(s) * pts.length); s.omens[pts.splice(k, 1)[0]] = id; }
    s.omenRound++;
  }

  function newGame(opts) {
    opts = opts || {};
    const s = { pts: new Array(26).fill(0), bar: { w: 0, b: 0 }, off: { w: 0, b: 0 }, turn: 'w', phase: 'move', dice: [], rolled: [],
      cube: 1, cubeOwner: null, mystical: !!opts.mystical, house: { w: opts.houseW || null, b: opts.houseB || null },
      rng: (opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31)) >>> 0,
      omens: {}, omenRound: 0, fired: [], safe: [], lost: { w: false, b: false }, extraTurn: null,
      log: [], result: null, turnNo: 0 };
    s.pts[24] = 2; s.pts[13] = 5; s.pts[8] = 3; s.pts[6] = 5;
    s.pts[1] = -2; s.pts[12] = -5; s.pts[17] = -3; s.pts[19] = -5;
    if (s.mystical) placeOmens(s);
    // opening roll: each side rolls one die, higher goes first and plays both
    let a, b; do { a = die(s); b = die(s); } while (a === b);
    s.turn = a > b ? 'w' : 'b'; s.dice = [a, b]; s.rolled = [a, b]; s.phase = 'move'; s.log.push({ c: s.turn, opening: [a, b] });
    return s;
  }
  const clone = o => JSON.parse(JSON.stringify(o));
  const mine = (pts, c, p) => (c === 'w' ? pts[p] > 0 : pts[p] < 0);
  const cnt = (pts, p) => Math.abs(pts[p]);
  const actor = s => (s.phase === 'double' ? opp(s.turn) : s.turn);

  // light board for move generation
  const lite = s => ({ pts: s.pts.slice(), bar: { w: s.bar.w, b: s.bar.b }, off: { w: s.off.w, b: s.off.b }, safe: s.safe });
  function isSafe(b, p, owner) { return b.safe.some(x => x.pt === p && x.c === owner); }
  function blocked(b, c, to) {
    const o = opp(c);
    if (!mine(b.pts, o, to)) return false;
    if (cnt(b.pts, to) >= 2) return true;
    return isSafe(b, to, o);
  }
  function allHome(b, c) {
    if (b.bar[c]) return false;
    for (let p = 1; p <= 24; p++) if (mine(b.pts, c, p) && (c === 'w' ? p > 6 : p < 19)) return false;
    return true;
  }
  function stepsFor(b, c, d) {
    const out = [];
    if (b.bar[c]) { const to = c === 'w' ? 25 - d : d; if (!blocked(b, c, to)) out.push({ from: BAR[c], to, die: d }); return out; }
    const home = allHome(b, c);
    for (let p = 1; p <= 24; p++) {
      if (!mine(b.pts, c, p)) continue;
      const to = p + DIR[c] * d;
      if (to >= 1 && to <= 24) { if (!blocked(b, c, to)) out.push({ from: p, to, die: d }); continue; }
      if (!home) continue;
      const exact = c === 'w' ? to === 0 : to === 25;
      let further = false; if (!exact) for (let q = 1; q <= 24; q++) if (mine(b.pts, c, q) && (c === 'w' ? q > p : q < p)) { further = true; break; }
      if (exact || !further) out.push({ from: p, to: OFF[c], die: d });
    }
    return out;
  }
  function doStep(b, c, m) {
    const sg = c === 'w' ? 1 : -1, o = opp(c); let hit = false;
    if (m.from === BAR[c]) b.bar[c]--; else b.pts[m.from] -= sg;
    if (m.to === OFF[c]) { b.off[c]++; return hit; }
    if (mine(b.pts, o, m.to) && cnt(b.pts, m.to) === 1) { b.pts[m.to] = 0; b.bar[o]++; hit = true; }
    b.pts[m.to] += sg; return hit;
  }
  // every maximal sequence of steps for the remaining dice
  function sequences(b, c, dice) {
    const out = []; let best = 0;
    (function rec(bb, rem, seq) {
      let any = false; const tried = new Set();
      for (let k = 0; k < rem.length; k++) {
        if (tried.has(rem[k])) continue; tried.add(rem[k]);
        const rest = rem.slice(0, k).concat(rem.slice(k + 1));
        for (const st of stepsFor(bb, c, rem[k])) { any = true; const nb = { pts: bb.pts.slice(), bar: { w: bb.bar.w, b: bb.bar.b }, off: { w: bb.off.w, b: bb.off.b }, safe: bb.safe }; doStep(nb, c, st); rec(nb, rest, seq.concat([st])); }
      }
      if (!any) { if (seq.length > best) best = seq.length; out.push({ seq, board: bb }); }
    })(b, dice, []);
    let full = out.filter(x => x.seq.length === best && best > 0);
    if (best === 1 && dice.length === 2 && dice[0] !== dice[1]) { const hi = Math.max(...dice); const big = full.filter(x => x.seq[0].die === hi); if (big.length) full = big; }
    return full;
  }

  function legalMoves(s) {
    if (s.result) return [];
    const c = actor(s);
    if (s.phase === 'double') return [{ type: 'take' }, { type: 'drop' }];
    if (s.phase === 'roll') { const out = [{ type: 'roll' }]; if (s.cube < 64 && (s.cubeOwner == null || s.cubeOwner === c)) out.push({ type: 'double' }); return out; }
    const seen = new Set(), out = [];
    for (const x of sequences(lite(s), c, s.dice)) { const st = x.seq[0], k = st.from + '>' + st.to + ':' + st.die; if (!seen.has(k)) { seen.add(k); out.push({ type: 'move', from: st.from, to: st.to, die: st.die }); } }
    return out;
  }

  function pip(b, c) { let n = b.bar[c] * 25; for (let p = 1; p <= 24; p++) if (mine(b.pts, c, p)) n += cnt(b.pts, p) * (c === 'w' ? p : 25 - p); return n; }

  function endTurn(s) {
    const c = s.turn, o = opp(c);
    // Safe Passage counts the opponent's turns: tick entries owned by the side whose opponent just finished
    s.safe = s.safe.map(x => (x.c === o ? Object.assign({}, x, { turns: x.turns - 1 }) : x)).filter(x => x.turns > 0 && mine(s.pts, x.c, x.pt));
    s.dice = []; s.phase = 'roll'; s.turnNo++;
    if (s.extraTurn === c) { s.extraTurn = null; return; }
    s.turn = o;
  }
  function checkWin(s, c) {
    if (s.off[c] < 15) return;
    const o = opp(c); let mult = 1;
    if (s.off[o] === 0) { mult = 2; let back = s.bar[o] > 0; for (let p = 1; p <= 24; p++) if (mine(s.pts, o, p) && (c === 'w' ? p <= 6 : p >= 19)) back = true; if (back) mult = 3; }
    s.result = { kind: mult === 3 ? 'backgammon' : mult === 2 ? 'gammon' : 'single', winner: c, draw: false, points: mult * s.cube };
  }

  function fireOmen(s, c, pt, ev) {
    const id = s.omens[pt]; delete s.omens[pt];
    const fx = { id, pt, moved: [] }; ev.omen = fx; s.fired.push({ id, pt, c, round: s.omenRound });
    const sg = c === 'w' ? 1 : -1, o = opp(c);
    if (id === 'blessing') s.extraTurn = c;
    if (id === 'safe') s.safe.push({ pt, c, turns: 2 });
    if (id === 'lost') s.lost[c] = true;
    if (id === 'toll') {
      const n = cnt(s.pts, pt); let dest = pt;
      for (let k = 6; k >= 1; k--) { const t = Math.max(1, Math.min(24, pt - DIR[c] * k)); if (t === pt) continue; if (!(mine(s.pts, o, t) && cnt(s.pts, t) >= 2)) { dest = t; break; } }
      if (dest !== pt) { s.pts[pt] = 0; if (mine(s.pts, o, dest) && cnt(s.pts, dest) === 1) { s.pts[dest] = 0; s.bar[o]++; fx.hit = dest; } s.pts[dest] += sg * n; fx.moved.push({ from: pt, to: dest, c, n }); }
    }
    if (id === 'crossroads') {
      const blots = []; for (let p = 1; p <= 24; p++) if (cnt(s.pts, p) === 1) blots.push({ p, c: s.pts[p] > 0 ? 'w' : 'b' });
      for (const bl of blots) {
        if (cnt(s.pts, bl.p) !== 1 || !mine(s.pts, bl.c, bl.p)) continue; // already moved or hit
        const k = 1 + Math.floor(rngNext(s) * 6), t = Math.max(1, Math.min(24, bl.p + DIR[bl.c] * k)), bo = opp(bl.c), bs = bl.c === 'w' ? 1 : -1;
        if (t === bl.p || (mine(s.pts, bo, t) && (cnt(s.pts, t) >= 2 || s.safe.some(x => x.pt === t && x.c === bo)))) continue;
        s.pts[bl.p] = 0; if (mine(s.pts, bo, t)) { s.pts[t] = 0; s.bar[bo]++; fx.moved.push({ hit: t, c: bo }); }
        s.pts[t] += bs; fx.moved.push({ from: bl.p, to: t, c: bl.c, n: 1 });
      }
    }
    if (!Object.keys(s.omens).length) { placeOmens(s); fx.reset = true; }
  }

  function apply(s0, m) {
    const s = clone(s0), c = actor(s);
    if (s.result) throw new Error('game over');
    if (m.type === 'resign') { const rc = (m.c === 'w' || m.c === 'b' ? m.c : c); s.result = { kind: 'resign', winner: opp(rc), draw: false, points: s.cube }; return s; }
    if (m.type === 'double') {
      if (s.phase !== 'roll' || !(s.cubeOwner == null || s.cubeOwner === c) || s.cube >= 64) throw new Error('illegal double');
      s.phase = 'double'; s.log.push({ c, double: s.cube * 2 }); return s;
    }
    if (m.type === 'take') { if (s.phase !== 'double') throw new Error('illegal'); s.cube *= 2; s.cubeOwner = c; s.phase = 'roll'; s.log.push({ c, take: s.cube }); return s; }
    if (m.type === 'drop') { if (s.phase !== 'double') throw new Error('illegal'); s.result = { kind: 'drop', winner: opp(c), draw: false, points: s.cube }; s.log.push({ c, drop: true }); return s; }
    if (m.type === 'roll') {
      if (s.phase !== 'roll') throw new Error('illegal roll');
      const a = die(s), b = die(s); s.rolled = [a, b];
      s.dice = a === b ? [a, a, a, a] : [a, b];
      const ev = { c, roll: [a, b] };
      if (s.lost[c]) { s.dice = [Math.min(a, b)]; s.lost[c] = false; ev.lost = true; }
      s.phase = 'move'; s.log.push(ev);
      if (!legalMoves(s).length) { ev.blocked = true; endTurn(s); }
      return s;
    }
    if (m.type === 'move') {
      if (s.phase !== 'move') throw new Error('illegal');
      const lm = legalMoves(s).find(x => x.from === m.from && x.to === m.to && (m.die == null || x.die === m.die));
      if (!lm) throw new Error('illegal move');
      const b = lite(s), hit = doStep(b, c, lm); s.pts = b.pts; s.bar = b.bar; s.off = b.off;
      s.dice.splice(s.dice.indexOf(lm.die), 1);
      const ev = { c, from: lm.from, to: lm.to, die: lm.die, hit }; s.log.push(ev);
      if (s.mystical && lm.to >= 1 && lm.to <= 24 && s.omens[lm.to] && !allHome(lite(s), c)) fireOmen(s, c, lm.to, ev);
      checkWin(s, c); if (!s.result) checkWin(s, opp(c));
      if (s.result) return s;
      if (!s.dice.length || !legalMoves(s).length) endTurn(s);
      return s;
    }
    throw new Error('unknown move');
  }
  const result = s => s.result;
  function view(s) { const v = clone(s); v.omensHidden = Object.keys(s.omens).length; v.omens = {}; v.rng = 0; return v; }

  // The Watcher: picks the full sequence with the best position, plays it one step at a time. Ignores Omens it cannot see.
  function evalBoard(b, c) {
    const o = opp(c); let v = (pip(b, o) - pip(b, c)) * 1.0 + (b.off[c] - b.off[o]) * 3 + b.bar[o] * 10 - b.bar[c] * 10;
    let run = 0;
    for (let p = 1; p <= 24; p++) {
      if (mine(b.pts, c, p)) {
        const n = cnt(b.pts, p), homeP = c === 'w' ? p <= 6 : p >= 19;
        if (n >= 2) { v += homeP ? 4 : 2.2; run++; if (run >= 3) v += run; }
        else { run = 0; if (!isSafe(b, p, c)) { let threat = b.bar[o] ? (c === 'w' ? p >= 19 : p <= 6) : false; for (let q = 1; q <= 24 && !threat; q++) if (mine(b.pts, o, q)) { const d = (q - p) * (c === 'w' ? -1 : 1); if (d < 0 && -d <= 11) threat = true; } v -= threat ? 6 : 1.5; } }
      } else run = 0;
    }
    return v;
  }
  function aiMove(s) {
    const c = actor(s), o = opp(c), b = lite(s);
    if (s.phase === 'double') return pip(b, c) <= pip(b, o) * 1.22 ? { type: 'take' } : { type: 'drop' };
    if (s.phase === 'roll') {
      const lead = pip(b, o) - pip(b, c);
      if ((s.cubeOwner == null || s.cubeOwner === c) && s.cube < 8 && !b.bar[c] && lead > Math.max(12, pip(b, c) * .12) && pip(b, c) < 110) return { type: 'double' };
      return { type: 'roll' };
    }
    let best = null, bv = -Infinity;
    for (const x of sequences(b, c, s.dice)) { const v = evalBoard(x.board, c) + Math.random() * .01; if (v > bv) { bv = v; best = x.seq[0]; } }
    return { type: 'move', from: best.from, to: best.to, die: best.die };
  }

  const PR = { OMENS, OMEN_IDS, BAR, OFF, DIR, newGame, legalMoves, apply, result, view, actor, pip: (s, c) => pip(lite(s), c), allHome: (s, c) => allHome(lite(s), c), aiMove };
  if (typeof module !== 'undefined' && module.exports) module.exports = PR; else root.PR = PR;
})(typeof window !== 'undefined' ? window : globalThis);
