// Undo / redo for the standalone Labs (Lab Studio, Mosh Lab, Material Lab). No DOM.
//   const h = createHistory({ get, set, ignore: ["sel"], limit: 200, wait: 350, held: () => mouseIsDown });
//   h.touch()   call after any change; changes that land within `wait` ms (or during one drag) become one step
//   h.absorb()  take the current state as the present without a new step (e.g. a new picture was opened)
//   h.reset()   forget everything (e.g. a new clip was opened)
// `ignore` lists top-level keys that never make a step on their own (selection, open tab) but are restored with one.
// Canonical copy: shared/lab-state/. Copies are made by tools/sync-lab-state.js.
"use strict";

// typed arrays (mosh map pictures) are never edited in place, so snapshots share them instead of copying them
function clone(v) {
  if (v === null || typeof v !== "object" || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) return v.map(clone);
  const o = {};
  for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = clone(v[k]);
  return o;
}
const ids = new WeakMap(); let nextId = 1;
function keyOf(state, ignore) {
  return JSON.stringify(state, function (k, v) {
    if (this === state && ignore.indexOf(k) >= 0) return undefined;
    if (v && ArrayBuffer.isView(v)) { if (!ids.has(v)) ids.set(v, nextId++); return "#data" + ids.get(v); }
    return v;
  });
}
function createHistory(o) {
  const ignore = o.ignore || [], limit = o.limit || 200, wait = o.wait == null ? 350 : o.wait;
  let past = [], at = -1, timer = 0;
  const snap = () => { const state = clone(o.get()); return { state, key: keyOf(state, ignore) }; };
  const changed = () => { if (o.onChange) o.onChange(api); };
  function commit() {
    clearTimeout(timer); timer = 0;
    const s = snap();
    if (at >= 0 && past[at].key === s.key) { past[at] = s; return false; }   // only ignored keys moved: keep them current
    past = past.slice(0, at + 1); past.push(s);
    if (past.length > limit + 1) past.shift();
    at = past.length - 1; changed();
    return true;
  }
  function later() { clearTimeout(timer); timer = setTimeout(() => (o.held && o.held() ? later() : commit()), wait); }
  function go(d) {
    if (timer) commit();
    if (at + d < 0 || at + d >= past.length) return false;
    at += d;
    o.set(clone(past[at].state));
    clearTimeout(timer); timer = 0;
    past[at] = snap();   // the app may have tidied a value while restoring
    changed();
    return true;
  }
  const api = {
    touch: later, commit,
    undo: () => go(-1), redo: () => go(1),
    canUndo: () => at > 0 || (!!timer && at >= 0 && past[at].key !== snap().key), canRedo: () => at < past.length - 1,
    absorb() { clearTimeout(timer); timer = 0; if (at < 0) return void commit(); past[at] = snap(); },
    reset() { clearTimeout(timer); timer = 0; past = []; at = -1; commit(); changed(); },
    get steps() { return past.length; }
  };
  commit();
  return api;
}
module.exports = { createHistory, clone, keyOf };
