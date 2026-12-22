"use strict";
// Proof Lab: the process card, a share image of the build-up (up to 8 stages + stats + artist ID).
// Browser/Electron canvas only (Verify page and Lab Studio). images: decoded snapshots (Image/ImageBitmap) in step order.
(function (root) {
  const req = typeof require === "function" && typeof module !== "undefined";
  const R = req ? require("./record.js") : root.ProofRecord;
  const AI = req ? require("./aiuse.js") : root.ProofAI;
  const CORAL = "#ff7eb6";

  // pick n evenly spaced items, always keeping the first and last
  function pickStages(list, n) {
    if (list.length <= n) return list.slice();
    const out = [];
    for (let k = 0; k < n; k++) out.push(list[Math.round((k * (list.length - 1)) / (n - 1))]);
    return out;
  }

  function draw(canvas, manifest, images, stats) {
    const W = 1200, H = 1200, ctx = canvas.getContext("2d");
    canvas.width = W; canvas.height = H;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2; ctx.strokeRect(24, 24, W - 48, H - 48);
    // header
    ctx.fillStyle = CORAL; ctx.font = "600 22px Orbitron, Menlo, monospace"; ctx.fillText("PF-13", 60, 86);
    ctx.fillStyle = "#fff"; ctx.font = "700 40px Orbitron, Helvetica, sans-serif"; ctx.fillText("PROCESS RECORD", 160, 90);
    ctx.font = "26px Helvetica, Arial, sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.fillText(clip(ctx, "“" + manifest.title + "”", W - 120), 60, 140);
    // grid of stages, 4 x 2
    const stages = pickStages(images, 8), cols = 4, gw = (W - 120 - (cols - 1) * 16) / cols, gh = gw;
    stages.forEach((img, k) => {
      const x = 60 + (k % cols) * (gw + 16), y = 180 + Math.floor(k / cols) * (gh + 52);
      ctx.fillStyle = "#0a0a0a"; ctx.fillRect(x, y, gw, gh);
      const s = Math.min(gw / img.width, gh / img.height), w = img.width * s, h = img.height * s;
      ctx.drawImage(img, x + (gw - w) / 2, y + (gh - h) / 2, w, h);
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, gw - 1, gh - 1);
      ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = "18px Menlo, monospace";
      ctx.fillText(k === 0 ? "start" : k === stages.length - 1 ? "final" : "stage " + (k + 1), x, y + gh + 28);
    });
    // stats
    const y0 = 180 + 2 * (gh + 52) + 24;
    const pr = stats.process || {};
    const rows = [["Steps recorded", String(stats.steps)], ["Active time", R.fmtDuration(stats.activeSeconds)],
      ["Sessions", String(stats.sessions)], ["Most layers", String(stats.maxLayers)],
      ["Undos · erases", (pr.undos == null ? "-" : pr.undos) + " · " + (pr.erases || 0)], ["Layer changes · step types", (pr.layerChanges || 0) + " · " + (pr.tools || 0)],
      ["Recorded", stats.first.slice(0, 10) + " → " + stats.last.slice(0, 10)], ["Artist key", manifest.artistId]];
    rows.forEach(([k, v], i) => {
      const x = 60 + (i % 2) * 560, y = y0 + Math.floor(i / 2) * 68;
      ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = "16px Helvetica, Arial, sans-serif"; ctx.fillText(k.toUpperCase(), x, y);
      ctx.fillStyle = i === 7 ? CORAL : "#fff"; ctx.font = "600 26px Menlo, monospace"; ctx.fillText(v, x, y + 30);
    });
    if (manifest.aiUse) { ctx.fillStyle = "#fff"; ctx.font = "20px Helvetica, Arial, sans-serif"; ctx.fillText(clip(ctx, "Artist's statement: " + AI.wording(manifest.aiUse), W - 120), 60, H - 92); }
    ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = "18px Helvetica, Arial, sans-serif";
    ctx.fillText("Signed process record made with Proof Lab: evidence of the steps, not a certificate. Check the .proof file on the Verify page.", 60, H - 60);
    return canvas;
  }
  function clip(ctx, s, max) { while (s.length > 4 && ctx.measureText(s).width > max) s = s.slice(0, -2) + "…"; return s; }

  const api = { draw, pickStages, CORAL };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ProofCard = api;
})(typeof self !== "undefined" ? self : this);
