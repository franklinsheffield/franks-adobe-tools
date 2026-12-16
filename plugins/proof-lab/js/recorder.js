"use strict";
// Proof Lab: when to take a snapshot. Host-neutral so it runs the same in Photoshop and Lab Studio, and in tests.
// The host gives: readState() -> { docId, key, name, layers, w, h, hist? } | null   (key changes whenever the work changes)
//                 snapshot()  -> Promise<{ bytes, type } | null>
// Rule: every change is noticed; a snapshot is taken at most once per minGapS. A change that arrives too soon
// is kept as "pending" and captured as soon as the gap has passed, so the last change before a pause is never lost.
(function (root) {
  function createRecorder(o) {
    const now = o.now || (() => Date.now());
    let session = null, docId = null, lastKey = null, lastAt = -Infinity, pending = null, busy = false, errors = 0, seenHist = null, back = 0;
    const api = {
      get recording() { return !!session && !session.paused; },
      get session() { return session; },
      get docId() { return docId; },
      get pending() { return !!pending; },
      get errors() { return errors; },
      start(s, state) { session = s; docId = state ? state.docId : null; lastKey = null; lastAt = -Infinity; pending = null; errors = 0; seenHist = null; back = 0; return api.tick(true); },
      stop() { const s = session; session = null; pending = null; return s; },
      setGap(sec) { o.minGapS = sec; },
      // force: capture a pending change now even inside the gap (Start always captures the opening state)
      async tick(force) {
        if (!session || session.paused || busy) return null;
        const st = o.readState();
        if (!st || (docId != null && st.docId !== docId)) return null;   // another document is in front: ignore it
        if (st.hist != null) { if (seenHist != null && st.hist < seenHist) back++; seenHist = st.hist; }   // count every undo, even between snapshots
        if (st.key !== lastKey) { pending = st; lastKey = st.key; }
        if (!pending && (!force || lastAt > -Infinity)) return null;   // nothing new since the last capture: no duplicate step
        const t = now();
        if (!force && t - lastAt < (o.minGapS || 0) * 1000) return null;
        const info = pending || st;
        busy = true;
        try {
          let snap = null;
          try { snap = await o.snapshot(); errors = 0; } catch (e) { errors++; if (errors < 3) return null; }   // Photoshop busy: try again next tick
          if (!session || session.paused) return null;
          const step = session.step({ name: info.name, layers: info.layers, w: info.w, h: info.h, hist: info.hist, back }, snap || undefined);
          lastAt = t; pending = null; back = 0;
          return step;
        } finally { busy = false; }
      },
    };
    return api;
  }
  const api = { createRecorder };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ProofRecorder = api;
})(typeof self !== "undefined" ? self : this);
