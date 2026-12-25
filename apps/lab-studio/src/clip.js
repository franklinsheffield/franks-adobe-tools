"use strict";
// Videos and GIFs in and out of the effect stack (renderer only: WebCodecs through Mediabunny, canvases, gifenc).
//   open(bytes, file)  -> clip { w, h, fps, frames, duration, hasAudio, frame(i), each(from, to, max) }
//   save(o)            -> writes an animation: MP4, WebM, GIF, numbered PNGs or a sprite sheet
const path = require("path"), NM = path.join(__dirname, "..", "node_modules");
const MB = require(path.join(NM, "mediabunny", "dist", "bundles", "mediabunny.cjs")), GIF = require(path.join(NM, "gifenc", "dist", "gifenc.js"));
const Print = require("./print.js"), Frames = require("./frames.js");
const MOVING = [["mp4", "MP4 video"], ["webm", "WebM video"], ["gif", "GIF"], ["pngs", "Numbered PNGs"], ["sheet", "Sprite sheet + JSON"]];

function size(w, h, max, even) { const k = Math.min(1, (max || 1e9) / Math.max(w, h)), f = (v) => (even ? Math.max(2, Math.round(v * k / 2) * 2) : Math.max(1, Math.round(v * k))); return { w: f(w), h: f(h) }; }
function grab(img, w, h) { const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); return { w, h, c: 4, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) }; }

async function openGif(bytes) {
  const dec = new ImageDecoder({ data: bytes, type: "image/gif" }); await dec.tracks.ready; await dec.completed;
  const n = dec.tracks.selectedTrack.frameCount, starts = []; let t = 0, shortest = Infinity, w = 0, h = 0;
  for (let i = 0; i < n; i++) { const { image } = await dec.decode({ frameIndex: i }), d = image.duration || 100000; w = image.displayWidth; h = image.displayHeight; starts.push(t); t += d; shortest = Math.min(shortest, d); image.close(); }
  // GIF frames can last different times: play them on an even clock that is fast enough for the shortest one
  const fps = Math.max(1, Math.min(50, Math.round(1e6 / shortest))), frames = Math.max(1, Math.round(t / 1e6 * fps));
  const nth = (i) => { const at = (i + 0.5) / fps * 1e6; let k = 0; while (k + 1 < n && starts[k + 1] <= at) k++; return k; };
  const get = async (i, max) => { const { image } = await dec.decode({ frameIndex: nth(i) }), s = size(w, h, max), r = grab(image, s.w, s.h); image.close(); return r; };
  return { kind: "gif", w, h, fps, frames, duration: frames / fps, hasAudio: false, frame: get, async *each(from, to, max) { for (let i = from; i < to; i++) yield get(i, max); }, close: () => dec.close() };
}
async function openVideo(bytes) {
  const input = new MB.Input({ source: new MB.BufferSource(bytes), formats: MB.ALL_FORMATS }), vt = await input.getPrimaryVideoTrack();
  if (!vt) throw new Error("no video track in this file");
  if (!(await vt.canDecode())) throw new Error("this computer can't decode " + (vt.codec || "this") + " video");
  const stats = await vt.computePacketStats(240), first = await vt.getFirstTimestamp(), end = await vt.computeDuration(), w = vt.displayWidth, h = vt.displayHeight;
  const fps = Math.min(120, Math.max(1, Math.round((stats.averagePacketRate || 30) * 1000) / 1000)), duration = end - first, frames = Math.max(1, Math.round(duration * fps));
  const time = (i) => first + (i + 0.5) / fps;
  async function* read(ts, max, even) { const s = size(w, h, max, even); for await (const data of Frames.pictures(MB, vt, ts, s.w, s.h)) yield data && { w: s.w, h: s.h, c: 4, data }; }
  return {
    kind: "video", bytes, w, h, fps, frames, duration, first, hasAudio: !!(await input.getPrimaryAudioTrack()),
    async frame(i, max) { for await (const f of read([time(i)], max)) if (f) return f; throw new Error("no picture at frame " + (i + 1)); },
    async *each(from, to, max, even) { const ts = []; for (let i = from; i < to; i++) ts.push(time(i)); let last = null; for await (const f of read(ts, max, even)) { if (f) last = f; if (last) yield last; } },
    close() { input.dispose(); }
  };
}
const open = (bytes, file) => (/\.gif$/i.test(file) ? openGif(bytes) : openVideo(bytes));

async function codecFor(format) {
  const ok = await MB.getEncodableVideoCodecs(format === "webm" ? ["vp9", "av1", "vp8"] : ["avc", "hevc", "vp9", "av1"]);
  if (!ok.length) throw new Error("this computer can't make " + format.toUpperCase() + " video");
  return ok[0];
}
const container = (format) => (format === "webm" ? new MB.WebMOutputFormat() : new MB.Mp4OutputFormat({ fastStart: "in-memory" }));

// o: { clip or still (one image), from, to, fps, max, format, sound, render(img, i, n) -> RGBA of the same size, file, write(file, bytes), onFrame(i, n), stopped() }
async function save(o) {
  const { clip, still, format, from, to, fps } = o, n = to - from, video = format === "mp4" || format === "webm", src = clip || still, s = size(src.w, src.h, o.max, video);
  const cv = new OffscreenCanvas(s.w, s.h), g = cv.getContext("2d", { willReadFrequently: true });
  const paint = async (img, i) => { if (o.stopped && o.stopped()) throw new Error("stopped"); const px = await o.render(img, i, n); g.putImageData(new ImageData(px, s.w, s.h), 0, 0); if (o.onFrame) await o.onFrame(i + 1, n); return px; };
  const fixed = still && (still.w === s.w && still.h === s.h ? still : grab(await createImageBitmap(new ImageData(new Uint8ClampedArray(still.data), still.w, still.h)), s.w, s.h));
  async function* frames() { if (still) for (let i = 0; i < n; i++) yield fixed; else for await (const f of clip.each(from, to, o.max, video)) yield f.w === s.w && f.h === s.h ? f : grab(await createImageBitmap(new ImageData(new Uint8ClampedArray(f.data), f.w, f.h)), s.w, s.h); }
  const info = { w: s.w, h: s.h, frames: n, fps, sound: false };

  if (video) {
    const target = new MB.BufferTarget(), output = new MB.Output({ format: container(format), target }), codec = await codecFor(format); let i = 0;
    if (clip && clip.kind === "video") {   // keeps the clip's own sound
      const source = frames();   // the same frames as the preview, by number; the conversion only says when the next one is due
      const conv = await MB.Conversion.init({
        input: new MB.Input({ source: new MB.BufferSource(clip.bytes), formats: MB.ALL_FORMATS }), output, trim: { start: clip.first + from / fps, end: clip.first + to / fps },
        video: { width: s.w, height: s.h, fit: "fill", frameRate: fps, codec, bitrate: MB.QUALITY_HIGH, forceTranscode: true,
          process: async () => { const f = await source.next(); if (f.done) return null; await paint(f.value, i++); return cv; } },
        audio: o.sound === false ? { discard: true } : {}
      });
      if (!conv.isValid) throw new Error("can't convert: " + conv.discardedTracks.map((t) => t.reason).join(", "));
      await conv.execute(); info.sound = conv.utilizedTracks.some((t) => t.type === "audio"); info.frames = i;
    } else {
      const vs = new MB.CanvasSource(cv, { codec, bitrate: MB.QUALITY_HIGH }); output.addVideoTrack(vs, { frameRate: fps }); await output.start();
      for await (const f of frames()) { await paint(f, i); await vs.add(i / fps, 1 / fps); i++; }
      await output.finalize();
    }
    await o.write(o.file, new Uint8Array(target.buffer)); return info;
  }
  let i = 0;
  if (format === "gif") {
    const gif = GIF.GIFEncoder(), rate = Math.min(fps, 50), every = fps / rate; let next = 0, clock = 0;
    for await (const f of frames()) {
      if (i + 1e-6 >= next) { const px = await paint(f, i), pal = GIF.quantize(px, 256), cs = Math.round((clock + 1) * 100 / rate) - Math.round(clock * 100 / rate); gif.writeFrame(GIF.applyPalette(px, pal), s.w, s.h, { palette: pal, delay: cs * 10 }); clock++; next += every; }
      i++;
    }
    gif.finish(); await o.write(o.file, gif.bytes()); return info;
  }
  if (format === "pngs") {
    const stem = o.file.replace(/\.png$/i, "");
    for await (const f of frames()) { const px = await paint(f, i++); await o.write(stem + "-" + String(i).padStart(4, "0") + ".png", Print.png(px, s.w, s.h, 4)); }
    return info;
  }
  const cols = Math.ceil(Math.sqrt(n * s.h / s.w)) || 1, rows = Math.ceil(n / cols), W = cols * s.w, H = rows * s.h;
  if (Math.max(W, H) > 16384) throw new Error("the sheet would be " + W + " x " + H + " pixels; choose a smaller size, fewer frames or a shorter part (limit 16384)");
  const sheet = new Uint8Array(W * H * 4);
  for await (const f of frames()) { const px = await paint(f, i), x = (i % cols) * s.w, y = Math.floor(i / cols) * s.h; for (let r = 0; r < s.h; r++) sheet.set(px.subarray(r * s.w * 4, (r + 1) * s.w * 4), ((y + r) * W + x) * 4); i++; }
  await o.write(o.file, Print.png(sheet, W, H, 4));
  await o.write(o.file.replace(/\.png$/i, ".json"), JSON.stringify({ image: path.basename(o.file), frameWidth: s.w, frameHeight: s.h, columns: cols, rows, frames: n, fps }, null, 2));
  return info;
}
module.exports = { MOVING, open, save, size };
