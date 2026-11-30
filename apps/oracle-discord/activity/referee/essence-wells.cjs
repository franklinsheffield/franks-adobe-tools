// Essence Wells: Kalah (mancala) with hidden Snares in Mystical mode. Original code; Kalah rules are public domain.
// Pits 0..5 are Sol's wells (left to right on the near side), 6 is Sol's store. 7..12 are Luna's wells, 13 Luna's store.
// Sowing runs counter-clockwise (index +1), skipping the opponent's store. Last seed in your store: go again.
// Last seed in your own empty well with seeds opposite: capture both into your store. When one side is empty,
// the other side banks what is left. Most essence in the store wins.
// Mystical Snares: each player has 2, one set at a time, hidden under one of their own wells before a sowing.
//   catch:   the opponent's last seed lands in your snared well -> all its seeds go to your store, their extra turn is lost
//   block:   the opponent tries to capture your snared well -> capture fails, those seeds go to your store
//   backfire: you sow from your snared well, or your own last seed lands in it -> its seeds go to the opponent's store
//   A sprung or backfired Snare is gone. Passing seeds never trigger it.
(function (root) {
  'use strict';
  const opp = c => (c === 'w' ? 'b' : 'w');
  const STORE = { w: 6, b: 13 };
  const own = (c, i) => (c === 'w' ? i >= 0 && i <= 5 : i >= 7 && i <= 12);
  const opposite = i => 12 - i;
  const SEEDS = 4, SNARES = 2;

  function newGame(opts) {
    opts = opts || {};
    const n = [3, 4, 5, 6].includes(+opts.seeds) ? +opts.seeds : SEEDS;
    const pits = new Array(14).fill(n); pits[6] = 0; pits[13] = 0;
    return { pits, turn: 'w', mystical: !!opts.mystical, house: { w: opts.houseW || null, b: opts.houseB || null },
      snare: { w: null, b: null }, snaresLeft: { w: opts.mystical ? SNARES : 0, b: opts.mystical ? SNARES : 0 },
      moved: { w: 0, b: 0 }, log: [], result: null, last: null };
  }
  const clone = o => JSON.parse(JSON.stringify(o));
  const wells = c => (c === 'w' ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);

  function legalMoves(s) {
    if (s.result) return [];
    const c = s.turn, out = [];
    const canSnare = s.mystical && s.snaresLeft[c] > 0 && s.snare[c] == null;
    for (const p of wells(c)) if (s.pits[p] > 0) {
      out.push({ type: 'sow', pit: p });
      if (canSnare) for (const q of wells(c)) if (q !== p) out.push({ type: 'sow', pit: p, snare: q });
    }
    return out;
  }

  function endCheck(s) {
    const sideEmpty = c => wells(c).every(i => s.pits[i] === 0);
    if (sideEmpty('w') || sideEmpty('b')) {
      for (const c of ['w', 'b']) for (const i of wells(c)) { s.pits[STORE[c]] += s.pits[i]; s.pits[i] = 0; }
      const w = s.pits[6], b = s.pits[13];
      s.result = { kind: 'wells', winner: w === b ? null : w > b ? 'w' : 'b', draw: w === b, score: { w, b } };
    }
  }

  function apply(s0, m) {
    const s = clone(s0), c = s.turn, o = opp(c);
    if (s.result) throw new Error('game over');
    if (m.type === 'resign') { s.result = { kind: 'resign', winner: m.c === 'w' ? 'b' : m.c === 'b' ? 'w' : o, draw: false }; return s; }
    if (m.type !== 'sow' || !own(c, m.pit) || !s.pits[m.pit]) throw new Error('illegal');
    const ev = { c, pit: m.pit, path: [], set: false, sprung: null };
    if (m.snare != null) {
      if (!s.mystical || s.snaresLeft[c] <= 0 || s.snare[c] != null || !own(c, m.snare) || m.snare === m.pit) throw new Error('illegal snare');
      s.snare[c] = m.snare; s.snaresLeft[c]--; ev.set = true;
    }
    s.moved[c]++;
    // backfire: sowing from your own snared well
    if (s.snare[c] === m.pit) {
      const n = s.pits[m.pit]; s.pits[STORE[o]] += n; s.pits[m.pit] = 0; s.snare[c] = null;
      ev.sprung = { kind: 'backfire', by: c, at: m.pit, n }; s.log.push(ev); s.last = m.pit;
      s.turn = o; endCheck(s); return s;
    }
    let n = s.pits[m.pit], i = m.pit; s.pits[m.pit] = 0;
    while (n > 0) { i = (i + 1) % 14; if (i === STORE[o]) continue; s.pits[i]++; n--; ev.path.push(i); }
    s.last = i;
    let again = i === STORE[c];
    if (s.snare[o] === i) { // caught in the opponent's snare
      const k = s.pits[i]; s.pits[STORE[o]] += k; s.pits[i] = 0; s.snare[o] = null; again = false;
      ev.sprung = { kind: 'catch', by: o, at: i, n: k };
    } else if (s.snare[c] === i) { // own last seed in own snare
      const k = s.pits[i]; s.pits[STORE[o]] += k; s.pits[i] = 0; s.snare[c] = null;
      ev.sprung = { kind: 'backfire', by: c, at: i, n: k };
    } else if (own(c, i) && s.pits[i] === 1 && s.pits[opposite(i)] > 0) {
      const q = opposite(i);
      if (s.snare[o] === q) { const k = s.pits[q]; s.pits[STORE[o]] += k; s.pits[q] = 0; s.snare[o] = null; ev.sprung = { kind: 'block', by: o, at: q, n: k }; }
      else { const k = s.pits[q] + 1; s.pits[STORE[c]] += k; s.pits[q] = 0; s.pits[i] = 0; ev.capture = { at: q, n: k }; }
    }
    ev.again = again; s.log.push(ev);
    if (!again) s.turn = o;
    endCheck(s);
    return s;
  }
  const result = s => s.result;
  // What player p may see: the opponent's snare location is hidden (only that one is set).
  function view(s, p) { const v = clone(s); const o = opp(p); if (v.snare[o] != null) v.snare[o] = 'hidden'; return v; }

  // The Watcher: alpha-beta on store difference. It plays from its own view, so it never sees your Snare.
  function evalFor(s, me) {
    const o = opp(me);
    if (s.result) return s.result.draw ? 0 : s.result.winner === me ? 1000 + s.pits[STORE[me]] - s.pits[STORE[o]] : -1000;
    let side = 0; for (const i of wells(me)) side += s.pits[i]; for (const i of wells(o)) side -= s.pits[i];
    return 3 * (s.pits[STORE[me]] - s.pits[STORE[o]]) + side * .3;
  }
  function search(s, d, a, b, me, dl) {
    if (d <= 0 || s.result || Date.now() > dl) return evalFor(s, me);
    const mv = legalMoves(s).filter(m => m.snare == null);
    const max = s.turn === me; let best = max ? -Infinity : Infinity;
    for (const m of mv) {
      const t = apply(s, m);
      const v = search(t, t.turn === s.turn ? d - .5 : d - 1, a, b, me, dl);
      if (max) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; }
      if (a >= b) break;
    }
    return best;
  }
  function aiMove(s0, opts) {
    const me = s0.turn, s = view(s0, me); if (s.snare[opp(me)] === 'hidden') s.snare[opp(me)] = null; // unknown: plan as if none
    const depth = (opts && opts.depth) || 7, dl = Date.now() + ((opts && opts.ms) || 600);
    let best = null, bv = -Infinity;
    for (const m of legalMoves(s).filter(x => x.snare == null)) { const t = apply(s, m); const v = search(t, t.turn === me ? depth - .5 : depth - 1, -Infinity, Infinity, me, dl) + Math.random() * .2; if (v > bv) { bv = v; best = m; } }
    // set a Snare under the well most at risk of capture, if one is free and it is not the well being sown
    if (s.mystical && s.snaresLeft[me] > 0 && s.snare[me] == null) {
      let risk = -1, pick = null;
      for (const q of wells(me)) if (q !== best.pit && s.pits[q] >= 4) { const o = opposite(q); if (s.pits[o] === 0 && s.pits[q] > risk) { risk = s.pits[q]; pick = q; } }
      if (pick != null && Math.random() < .7) best = { type: 'sow', pit: best.pit, snare: pick };
    }
    return best;
  }

  const EW = { STORE, SEEDS, SNARES, opposite, wells, own, newGame, legalMoves, apply, result, view, aiMove };
  if (typeof module !== 'undefined' && module.exports) module.exports = EW; else root.EW = EW;
})(typeof window !== 'undefined' ? window : globalThis);
