"use strict";
// Seamless loop export: the clip's end melts into its own start, so the film always runs forward and has no jump where it repeats.
// The first `lead` frames are kept back and laid under the last ones. What is exported is frames lead..n-1: its last picture is
// (nearly) frame lead-1, and the next one, when it repeats, is frame lead. No DOM.
const MAX_BYTES = 400e6;   // the kept frames stay in memory
// how many frames melt: `secs` seconds, at most a third of the clip, as many as fit in memory
function leadFor(secs, fps, n, w, h) { return !(secs > 0) ? 0 : Math.max(0, Math.min(Math.round(secs * fps), Math.floor(n / 3), Math.floor(MAX_BYTES / (w * h * 4)))); }
function looper(n, lead) {
  const head = [];
  return {
    lead, count: n - lead,
    // k = frame number from the start of the part. Returns the picture to export, or null for a frame that is kept back
    push(f, k) {
      if (!lead) return f;
      if (k < lead) { head.push(new Uint8Array(f.data)); return null; }
      const j = k - (n - lead); if (j < 0) return f;
      const x = (j + 1) / (lead + 1), t = x * x * (3 - 2 * x), a = f.data, b = head[j], o = new Uint8Array(a.length);
      for (let i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * t + 0.5;
      head[j] = null; return { w: f.w, h: f.h, data: o };
    }
  };
}
module.exports = { leadFor, looper };
