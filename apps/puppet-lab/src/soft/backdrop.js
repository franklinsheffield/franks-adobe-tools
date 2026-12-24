// Your own picture or video behind the puppet. It fills the frame; a video starts with the clip, runs in step with it and starts over when it is shorter.
const PICTURE = /^image\/(png|jpeg|webp|avif|gif|svg\+xml)$/, VIDEO = /^video\/(mp4|quicktime|webm|x-m4v|x-matroska)$/;
export const isBackdrop = (f) => PICTURE.test(f.type) || VIDEO.test(f.type);

/** Cut to fill W x H, whatever its shape. */
export const cover = (w, h, W, H) => { const k = Math.max(W / w, H / h); return [(W - w * k) / 2, (H - h * k) / 2, w * k, h * k]; };

/** file -> { kind, before(t): wait for the picture of that moment (nothing to wait for when it is a still), draw(g, x, y, w, h), dispose() } */
export async function openBackdrop(file) {
  if (PICTURE.test(file.type)) {
    if (file.size > 100e6) throw new Error("That picture is over 100 MB. Use a smaller one."); const url = URL.createObjectURL(file), img = new Image(); img.src = url; try { await img.decode(); } catch { throw new Error("That picture can't be read."); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
    const w = img.naturalWidth || 1080, h = img.naturalHeight || 1920; return { kind: "picture", w, h, still: true, before: () => null, draw: (g, ...at) => g.drawImage(img, ...at), dispose() {} };
  }
  if (!VIDEO.test(file.type)) throw new Error("Use a PNG, JPG, WebP or SVG picture, or an MP4, MOV or WebM video.");
  const MB = await import("/renderer/vendor/mediabunny/mediabunny.min.mjs"), input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS }); let track = null, ok = false; try { track = await input.getPrimaryVideoTrack(); ok = !!track && (await track.canDecode()); } catch { /* said below */ } if (!ok) { input.dispose?.(); throw new Error("That video can't be read. Save it as an MP4 (H.264) and try again."); }
  const big = Math.max(track.displayWidth, track.displayHeight), k = Math.min(1, 1920 / big), w = Math.round((track.displayWidth * k) / 2) * 2, h = Math.round((track.displayHeight * k) / 2) * 2, sink = new MB.CanvasSink(track, { width: w, height: h, fit: "fill", poolSize: 3 }), first = await track.getFirstTimestamp(), end = await track.computeDuration(), length = Math.max(0.04, end - first);
  let run = null, now = null, next = null, last = -1, queue = Promise.resolve(), gone = false;
  /** Frames are read in order, which is quick; a jump back or far ahead starts again from there. */
  const to = async (t) => {
    if (gone) return; const at = first + (t % length); if (!run || at < last - 1e-3 || at > last + 1.5) { await run?.return?.(); run = sink.canvases(at); now = (await run.next()).value || now; next = (await run.next()).value || null; } last = at;
    while (next && next.timestamp <= at + 1e-3) { now = next; next = (await run.next()).value || null; }
  };
  const o = { kind: "video", w, h, length, before: (t) => (queue = queue.then(() => to(t))), draw: (g, ...at) => { if (now) g.drawImage(now.canvas, ...at); }, dispose() { gone = true; queue.finally(() => { run?.return?.(); input.dispose?.(); }); } };
  await o.before(0); if (!now) throw new Error("That video has no pictures in it."); return o;
}
