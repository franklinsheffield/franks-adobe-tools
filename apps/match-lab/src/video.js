"use strict";
// Match Lab video in/out (renderer only: WebCodecs through Mediabunny, and canvases).
//   probe(bytes)                     -> { w, h, fps, frames, duration, hasAudio, codec, start }
//   proxy(bytes, info, onFrame)      -> every frame at preview size (RGBA)
//   stills(bytes, info, list, max)   -> chosen frames at up to `max` on the long side
//   exportClip(bytes, opts)          -> MP4 bytes with `opts.each(frame, i)` run on every frame, sound carried over
const path = require("path");
const MB = require(path.join(__dirname, "..", "node_modules", "mediabunny", "dist", "bundles", "mediabunny.cjs"));

const open = (bytes) => new MB.Input({ source: new MB.BufferSource(bytes), formats: MB.ALL_FORMATS });

async function probe(bytes) {
  const input = open(bytes), vt = await input.getPrimaryVideoTrack();
  if (!vt) throw new Error("no video track in this file");
  if (!(await vt.canDecode())) throw new Error("this computer can't decode " + (vt.codec || "this video") + " video");
  const stats = await vt.computePacketStats(240), at = await input.getPrimaryAudioTrack(), start = await vt.getFirstTimestamp(), length = (await vt.computeDuration()) - start;
  const fps = Math.min(120, Math.max(1, Math.round((stats.averagePacketRate || 30) * 1000) / 1000));
  return { w: vt.displayWidth, h: vt.displayHeight, fps, duration: length, frames: Math.max(1, Math.round(length * fps)), hasAudio: !!at, codec: vt.codec, start, bitrate: stats.averageBitrate || 0 };
}
function fitSize(w, h, max) { const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(2, Math.round(w * k / 2) * 2), h: Math.max(2, Math.round(h * k / 2) * 2) }; }
function toFrame(canvas, w, h) { const d = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h); return { w, h, data: new Uint8Array(d.data.buffer) }; }
const copy = (f) => ({ w: f.w, h: f.h, data: f.data.slice() });

// frames by number: frame i is what is on screen in the middle of its time slot; a gap in the file repeats the frame before it
async function* numbered(bytes, info, size, list) {
  const vt = await open(bytes).getPrimaryVideoTrack(), sink = new MB.CanvasSink(vt, { width: size.w, height: size.h, fit: "fill", poolSize: 2 });
  let k = 0, last = null;
  for await (const wc of sink.canvasesAtTimestamps(list.map((i) => info.start + (i + 0.5) / info.fps))) {
    last = wc ? toFrame(wc.canvas, size.w, size.h) : last ? copy(last) : { w: size.w, h: size.h, data: new Uint8Array(size.w * size.h * 4).fill(255).map((v, i) => (i % 4 === 3 ? 255 : 0)) };
    yield { i: list[k++], f: last };
  }
}
const upTo = (n) => Array.from({ length: n }, (_, i) => i);
const PREVIEW = 640, LONG = 600, CAP = 1800;
async function proxy(bytes, info, onFrame) {
  const n = Math.min(CAP, info.frames), size = fitSize(info.w, info.h, n > LONG ? 400 : PREVIEW), frames = [];
  for await (const { f } of numbered(bytes, info, size, upTo(n))) { frames.push(f); if (onFrame && onFrame(frames.length, n) === false) break; }
  return { frames, w: size.w, h: size.h, bytes: frames.length * size.w * size.h * 4 };
}
async function stills(bytes, info, list, max) { const out = []; for await (const { f } of numbered(bytes, info, fitSize(info.w, info.h, max || 100000), list)) out.push(f); return out; }

// An RGB canvas would be written with the older BT.601 colour matrix, which some players and editors read as a colour shift.
// So the picture goes out as BT.709 video levels, made here.
function yuv709(px, w, h) {
  const out = new Uint8Array(w * h * 3 / 2), U = w * h, V = U + U / 4;
  for (let y = 0, p = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, p += 4) out[k++] = 16.5 + (0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2]) * 219 / 255;
  for (let y = 0, k = 0; y < h; y += 2) for (let x = 0; x < w; x += 2, k++) {
    const a = (y * w + x) * 4, b = a + w * 4, r = (px[a] + px[a + 4] + px[b] + px[b + 4]) / 4, g = (px[a + 1] + px[a + 5] + px[b + 1] + px[b + 5]) / 4, l = (px[a + 2] + px[a + 6] + px[b + 2] + px[b + 6]) / 4, Y = 0.2126 * r + 0.7152 * g + 0.0722 * l;
    out[U + k] = 128.5 + (l - Y) / 1.8556 * 224 / 255; out[V + k] = 128.5 + (r - Y) / 1.5748 * 224 / 255;
  }
  return out;
}
const BT709 = { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false };
// Bits per second: never far under the source, so matching a clip doesn't cost detail. Medium is for sharing.
function bitrateFor(info, size, quality) {
  const px = size.w * size.h, src = (info.bitrate || 0) * Math.min(1, px / (info.w * info.h)), k = { medium: 0.5, best: 2 }[quality] || 1;
  return Math.round(Math.max(1e6, Math.min(150e6, k * Math.max(src * 1.4, px * info.fps * 0.2))));
}

// o: { info, max, quality, audio, each(frame, i) -> frame, onFrame(i, n), signal, mark(px, w, h) }
async function exportClip(bytes, o) {
  const info = o.info, size = fitSize(info.w, info.h, o.max || 100000), ok = await MB.getEncodableVideoCodecs(["avc", "hevc", "vp9", "av1"]);
  if (!ok.length) throw new Error("this computer can't encode MP4 video");
  const codec = ok[0], target = new MB.BufferTarget();
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target }), source = numbered(bytes, info, size, upTo(info.frames));
  let i = 0, next = await source.next();
  // Pictures are fetched by number, exactly as the preview does; Mediabunny's own timing only says when the next one is due.
  const conv = await MB.Conversion.init({
    input: open(bytes), output,
    video: {
      width: size.w, height: size.h, fit: "fill", frameRate: info.fps, codec, bitrate: bitrateFor(info, size, o.quality), forceTranscode: true,
      process: async (sample) => {
        if (next.done) return null;
        const px = o.each(next.value.f, i).data; if (o.mark) o.mark(px, size.w, size.h);
        i++; next = await source.next();
        if (o.onFrame) o.onFrame(i, info.frames);
        return new MB.VideoSample(yuv709(px, size.w, size.h), { format: "I420", codedWidth: size.w, codedHeight: size.h, timestamp: sample.timestamp, duration: sample.duration, colorSpace: BT709 });
      }
    },
    audio: o.audio === false ? { discard: true } : {}
  });
  if (!conv.isValid) throw new Error("can't convert: " + conv.discardedTracks.map((t) => t.reason).join(", "));
  if (o.signal) { o.signal.cancel = () => conv.cancel(); if (o.signal.stop) throw new Error("stopped"); }
  await conv.execute();
  return { bytes: new Uint8Array(target.buffer), codec, frames: i, w: size.w, h: size.h, audio: conv.utilizedTracks.some((t) => t.type === "audio") };
}
module.exports = { probe, proxy, stills, exportClip, fitSize, bitrateFor, yuv709, MB };
