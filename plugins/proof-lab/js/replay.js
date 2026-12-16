"use strict";
// Proof Lab 2.0: the signed replay. A timelapse video made FROM the record: every frame shows the step it
// comes from (number, time, name and the first 8 characters of that step's hash), and the last card shows the
// record's chain head and final-image hash. Anyone can open the .proof on the Verify page and match each frame
// to its step, so this replay can be checked, unlike a plain screen recording.
// plan() is pure (tests); render() needs a browser/Electron canvas + MediaRecorder (Verify page, Lab Studio).
(function (root) {
  const ROSE = "#ff7eb6";
  const MAX_SECONDS = 60;

  // steps with a snapshot -> frames. perStep shrinks so long records still fit in about a minute.
  function plan(manifest, opts) {
    opts = opts || {};
    const fps = opts.fps || 30, endSeconds = opts.endSeconds == null ? 3 : opts.endSeconds;
    let steps = (manifest.steps || []).filter((s) => s.snap);
    const cap = Math.floor((MAX_SECONDS - endSeconds - 1) * fps);   // very long records: evenly spaced steps, first and last kept
    if (steps.length > cap) { const all = steps; steps = []; for (let k = 0; k < cap; k++) steps.push(all[Math.round((k * (all.length - 1)) / (cap - 1))]); }
    const total = steps.length;
    const perStep = Math.max(1 / fps, Math.min(opts.maxPerStep || 0.5, (MAX_SECONDS - endSeconds - 1) / Math.max(1, total)));
    const frames = steps.map((s, k) => ({
      k, step: s, ms: Math.round(perStep * 1000),
      line1: "#" + (s.i + 1) + " of " + manifest.steps.length + "   " + s.t.replace("T", " ").slice(0, 19) + " UTC",
      line2: s.name,
      code: "step " + String(s.hash).slice(0, 8),
      progress: total > 1 ? k / (total - 1) : 1,
    }));
    const end = {
      ms: endSeconds * 1000,
      lines: [
        "Record chain head  " + String(manifest.chainHead).slice(0, 16),
        "Final image SHA-256  " + (manifest.final ? String(manifest.final.hash).slice(0, 16) : "not finished"),
        "Artist key  " + manifest.artistId,
      ],
      note: "Check it: open the .proof file on the Proof Lab Verify page. Each frame's step code matches a step in the record.",
    };
    return { fps, perStep, frames, end, seconds: frames.length * perStep + endSeconds };
  }

  function draw(ctx, W, H, img, f, manifest) {
    const bar = Math.round(H * 0.12);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if (img) {
      const s = Math.min(W / img.width, (H - bar) / img.height), w = img.width * s, h = img.height * s;
      ctx.drawImage(img, (W - w) / 2, (H - bar - h) / 2, w, h);
    }
    ctx.fillStyle = "#000"; ctx.fillRect(0, H - bar, W, bar);
    ctx.fillStyle = ROSE; ctx.fillRect(0, H - bar, Math.round(W * f.progress), 3);
    const fs = Math.max(12, Math.round(bar * 0.24));
    ctx.font = "600 " + fs + "px Menlo, monospace"; ctx.fillStyle = ROSE;
    ctx.fillText("PF-13  " + f.code, 16, H - bar + fs * 1.5);
    ctx.fillStyle = "#fff"; ctx.font = fs + "px Menlo, monospace";
    ctx.fillText(f.line1, 16, H - bar + fs * 2.9);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(clip(ctx, f.line2, W * 0.45), W * 0.52, H - bar + fs * 1.5);
    ctx.fillText(clip(ctx, "“" + manifest.title + "”  ·  " + manifest.artistId, W * 0.45), W * 0.52, H - bar + fs * 2.9);
  }
  function drawEnd(ctx, W, H, end, lastImg) {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if (lastImg) { ctx.globalAlpha = 0.18; const s = Math.max(W / lastImg.width, H / lastImg.height); ctx.drawImage(lastImg, (W - lastImg.width * s) / 2, (H - lastImg.height * s) / 2, lastImg.width * s, lastImg.height * s); ctx.globalAlpha = 1; }
    const fs = Math.max(14, Math.round(H * 0.04));
    ctx.fillStyle = ROSE; ctx.font = "700 " + Math.round(fs * 1.3) + "px Orbitron, Helvetica, sans-serif";
    ctx.fillText("SIGNED PROCESS RECORD", 40, H * 0.3);
    ctx.fillStyle = "#fff"; ctx.font = fs + "px Menlo, monospace";
    end.lines.forEach((l, i) => ctx.fillText(l, 40, H * 0.3 + fs * 2.2 * (i + 1.4)));
    ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.font = Math.round(fs * 0.7) + "px Helvetica, Arial, sans-serif";
    ctx.fillText(clip(ctx, end.note, W - 80), 40, H * 0.85);
  }
  function clip(ctx, s, max) { s = String(s); while (s.length > 4 && ctx.measureText(s).width > max) s = s.slice(0, -2) + "…"; return s; }

  // load(step) -> Promise<ImageBitmap|Image>: decodes one snapshot (called once per frame, so memory stays low).
  // Returns a WebM Blob.
  async function render(canvas, manifest, load, opts) {
    opts = opts || {};
    const p = plan(manifest, opts);
    const W = opts.width || 1280, H = opts.height || 720;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const stream = canvas.captureStream(p.fps);
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error("This browser cannot record video");
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: opts.bitrate || 6e6 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((ok) => (rec.onstop = ok));
    const sleep = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, ms)));
    // canvas streams only send a frame when the canvas is drawn, so hold each picture by redrawing it every frame
    const hold = async (ms, paint) => { const end = Date.now() + ms; do { paint(); await sleep(Math.min(1000 / p.fps, end - Date.now())); } while (Date.now() < end); };
    if (!p.frames.length) throw new Error("This record has no snapshots to replay");
    let img = await load(p.frames[0].step), next = null;
    draw(ctx, W, H, img, p.frames[0], manifest);
    rec.start(250);
    for (let k = 0; k < p.frames.length; k++) {
      const t0 = Date.now();
      if (opts.onProgress) opts.onProgress(k / p.frames.length);
      next = k + 1 < p.frames.length ? load(p.frames[k + 1].step) : null;   // decode the next frame while this one shows
      const cur = img;
      await hold(p.frames[k].ms - (Date.now() - t0), () => draw(ctx, W, H, cur, p.frames[k], manifest));
      if (next) img = await next;
    }
    await hold(p.end.ms, () => drawEnd(ctx, W, H, p.end, img));
    rec.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    return new Blob(chunks, { type: "video/webm" });
  }

  const api = { plan, render, MAX_SECONDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ProofReplay = api;
})(typeof self !== "undefined" ? self : this);
