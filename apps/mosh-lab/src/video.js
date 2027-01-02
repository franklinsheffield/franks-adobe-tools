"use strict";
// Mosh Lab video in/out (renderer only: uses WebCodecs through Mediabunny, canvases and gifenc).
//   probe(bytes)                      -> { w, h, fps, frames, duration, hasAudio, codec }
//   proxy(bytes, max, cap, onFrame)   -> decoded frames at preview size (RGBA), every frame up to `cap`
//   exportVideo(bytes, opts)          -> MP4 / WebM bytes with the mosh applied (audio carried over when it can be)
//   exportFrames(bytes, opts)         -> GIF bytes or PNG blobs
const path = require("path");
const MB = require(path.join(__dirname, "..", "node_modules", "mediabunny", "dist", "bundles", "mediabunny.cjs"));
const GIF = require(path.join(__dirname, "..", "node_modules", "gifenc", "dist", "gifenc.js"));
const Mosh = require(path.join(__dirname, "mosh.js"));
const Frames = require(path.join(__dirname, "frames.js"));

function open(bytes) { return new MB.Input({ source: new MB.BufferSource(bytes), formats: MB.ALL_FORMATS }); }

async function probe(bytes) {
  const input = open(bytes), vt = await input.getPrimaryVideoTrack();
  if (!vt) throw new Error("no video track in this file");
  if (!(await vt.canDecode())) throw new Error("this computer can't decode " + (vt.codec || "this video") + " video");
  const stats = await vt.computePacketStats(240), duration = await input.computeDuration(), at = await input.getPrimaryAudioTrack();
  const fps = Math.min(120, Math.max(1, Math.round((stats.averagePacketRate || 30) * 1000) / 1000));
  return { w: vt.displayWidth, h: vt.displayHeight, fps, duration, frames: Math.max(1, Math.round(duration * fps)), hasAudio: !!at, codec: vt.codec, start: await vt.getFirstTimestamp() };
}

function fitSize(w, h, max) { const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(2, Math.round(w * k / 2) * 2), h: Math.max(2, Math.round(h * k / 2) * 2) }; }

// decode every frame (up to cap) at preview size. Frame i = the frame shown at time start + i / fps.
async function proxy(bytes, info, max, cap, onFrame) {
  const input = open(bytes), vt = await input.getPrimaryVideoTrack(), sz = fitSize(info.w, info.h, max);
  const n = Math.min(cap, info.frames), times = [];
  for (let i = 0; i < n; i++) times.push(info.start + (i + 0.5) / info.fps);
  const frames = []; let last = null;
  for await (const data of Frames.pictures(MB, vt, times, sz.w, sz.h)) {
    const f = data ? { w: sz.w, h: sz.h, data } : (last ? Mosh.copy(last) : Mosh.blank(sz.w, sz.h));
    frames.push(f); last = f;
    if (onFrame && onFrame(frames.length, n) === false) break;
  }
  return { frames, w: sz.w, h: sz.h, scale: sz.w / info.w };
}

// second clip for Vector swap: its analysed frames (motion only), looped to the main clip's length
async function swapSource(bytes, frames) {
  const info = await probe(bytes), px = await proxy(bytes, info, 320, frames);
  return px.frames.map(Mosh.analyse);
}

// 2.0 follow the beat: loudness per video frame (RMS of the first audio channel, 0..1 after normalising).
async function audioLevels(bytes, info) {
  const input = open(bytes), at = await input.getPrimaryAudioTrack();
  if (!at) throw new Error("this clip has no sound");
  if (!(await at.canDecode())) throw new Error("this computer can't decode the clip's sound");
  const sink = new MB.AudioSampleSink(at), sum = new Float64Array(info.frames), cnt = new Float64Array(info.frames);
  for await (const smp of sink.samples()) {
    const n = smp.numberOfFrames, buf = new Float32Array(n);
    smp.copyTo(buf, { planeIndex: 0, format: "f32-planar" });
    const t0 = smp.timestamp - info.start, rate = smp.sampleRate;
    for (let k = 0; k < n; k += 4) { const f = Math.floor((t0 + k / rate) * info.fps); if (f >= 0 && f < sum.length) { sum[f] += buf[k] * buf[k]; cnt[f]++; } }
    smp.close();
  }
  const lv = new Float32Array(info.frames); let mx = 1e-9;
  for (let i = 0; i < lv.length; i++) { lv[i] = cnt[i] ? Math.sqrt(sum[i] / cnt[i]) : 0; if (lv[i] > mx) mx = lv[i]; }
  for (let i = 0; i < lv.length; i++) lv[i] /= mx;
  return lv;
}

const { leadFor, looper } = require("./loop.js");
function plan(layers, seed, scale) { return Mosh.createMosher({ layers, seed, scale }); }
function swapExtra(swap, i) { if (!swap || !swap.length) return null; const k = i % swap.length; return { swapA: swap[k], swapPrevA: swap[(k - 1 + swap.length) % swap.length] }; }

async function pickCodec(container) {
  const want = container === "webm" ? ["vp9", "av1", "vp8"] : ["avc", "hevc", "vp9", "av1"];
  const ok = await MB.getEncodableVideoCodecs(want);
  if (!ok.length) throw new Error("this computer can't encode " + container.toUpperCase() + " video");
  return ok[0];
}

const inRange = (o) => (o.range ? [Math.max(0, o.range[0]), Math.min(o.info.frames, o.range[1])] : [0, o.info.frames]);
// where the mosh has to start so that frame `a` looks the same as in the whole clip
function warmFrom(o, a) { const run = Mosh.audible(o.layers).filter((l) => l.in < a && l.out > a - 1); return run.length ? Math.max(0, Math.min(...run.map((l) => l.in)) - 1) : Math.max(0, a - 1); }
// a layer that started earlier may itself have grown out of one before it, so the chain is followed back
function startOf(o, a) { let s = a; for (;;) { const n = warmFrom(o, s); if (n >= s || (n === s - 1 && !Mosh.audible(o.layers).some((l) => l.in <= n && l.out > n))) return n; s = n; } }
// frames s0..b-1 by number; a gap in the file repeats the frame before it
async function* numbered(vt, info, size, s0, b) {
  const times = []; for (let k = s0; k < b; k++) times.push(info.start + (k + 0.5) / info.fps);
  let k = s0, last = null; for await (const data of Frames.pictures(MB, vt, times, size.w, size.h)) { last = data ? { w: size.w, h: size.h, data } : last ? Mosh.copy(last) : Mosh.blank(size.w, size.h); yield { i: k++, f: last }; }
}
// MP4 / MOV / WebM through Mediabunny's Conversion: decode, mosh each frame in order, encode; audio copied or re-encoded
async function exportVideo(bytes, o) {
  const info = o.info, size = fitSize(info.w, info.h, o.max || 100000), container = o.container;
  const codec = await pickCodec(container), mosher = plan(o.layers, o.seed, size.w / info.w);
  const cv = new OffscreenCanvas(size.w, size.h), g = cv.getContext("2d", { willReadFrequently: true });
  const target = new MB.BufferTarget();
  const output = new MB.Output({ format: container === "webm" ? new MB.WebMOutputFormat() : container === "mov" ? new MB.MovOutputFormat({ fastStart: "in-memory" }) : new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  // Frames are fetched by number, exactly as the preview does. Mediabunny's own frame timing rounds down, which skips or doubles
  // frames of clips with whole-millisecond times (WebM); here it only says when the next picture is due.
  const [a, b] = inRange(o), source = numbered(await open(bytes).getPrimaryVideoTrack(), info, size, a > 0 ? startOf(o, a) : 0, b);
  const round = looper(b - a, leadFor(o.loop, info.fps, b - a, size.w, size.h)), from = a + round.lead;   // seamless loop: the first frames are kept back (loop.js)
  let i = from, next = await source.next();
  while (!next.done && next.value.i < from) { const k = next.value.i, f = mosher.step(next.value.f, k, swapExtra(o.swap, k)); if (k >= a) round.push(f, k - a); next = await source.next(); }   // work the mosh out up to the first exported frame
  const conv = await MB.Conversion.init({
    input: open(bytes), output, ...(o.range || round.lead ? { trim: { start: info.start + from / info.fps, end: info.start + (b + 0.3) / info.fps } } : {}),
    video: {
      width: size.w, height: size.h, fit: "fill", frameRate: info.fps, codec, bitrate: { medium: MB.QUALITY_MEDIUM, best: MB.QUALITY_VERY_HIGH }[o.quality] || MB.QUALITY_HIGH, forceTranscode: true,
      process: async () => {
        if (next.done) return null;
        const out = round.push(mosher.step(next.value.f, i, swapExtra(o.swap, i)), i - a), px = o.mark ? new Uint8ClampedArray(out.data) : new Uint8ClampedArray(out.data.buffer);
        if (o.mark) o.mark(px, size.w, size.h);   // trial mark (licence) on a copy: the mosher keeps the clean frame as its reference
        g.putImageData(new ImageData(px, size.w, size.h), 0, 0);
        i++; next = await source.next();
        if (o.onFrame) o.onFrame(i - from, b - from);
        return cv;
      }
    },
    audio: o.audio === false ? { discard: true } : {}
  });
  if (!conv.isValid) throw new Error("can't convert: " + conv.discardedTracks.map((t) => t.reason).join(", "));
  if (o.signal) o.signal.cancel = () => conv.cancel();
  await conv.execute();
  return { bytes: new Uint8Array(target.buffer), codec, frames: i - from, loop: round.lead, w: size.w, h: size.h, audio: conv.utilizedTracks.some((t) => t.type === "audio") };
}

// GIF or PNG sequence: frames decoded at the output fps, moshed in order
async function exportFrames(bytes, o) {
  const info = o.info, size = fitSize(info.w, info.h, o.max || (o.kind === "gif" ? 480 : 100000));
  const fps = o.kind === "gif" ? Math.min(info.fps, o.fps || 15) : info.fps, step = info.fps / fps;
  const vt = await open(bytes).getPrimaryVideoTrack();
  const mosher = plan(o.layers, o.seed, size.w / info.w);
  // mosh runs on every source frame so the motion matches the video export; only every `step`th frame is kept
  const [a, b] = inRange(o), s0 = a > 0 ? startOf(o, a) : 0;
  const gif = o.kind === "gif" ? GIF.GIFEncoder() : null, pngs = [];
  const round = looper(b - a, leadFor(o.loop, info.fps, b - a, size.w, size.h)), from = a + round.lead;
  let i = s0, next = from, palette = null;
  for await (const { f } of numbered(vt, info, size, s0, b)) {
    if (o.signal && o.signal.stop) break;
    const made = mosher.step(f, i, swapExtra(o.swap, i)), out = i >= a ? round.push(made, i - a) : null;
    if (out && i >= next - 1e-6) {
      next += step;
      if (gif) {
        const rgba = o.mark ? o.mark(new Uint8ClampedArray(out.data), size.w, size.h) : new Uint8ClampedArray(out.data.buffer);
        if (!palette || o.palette !== "global") palette = GIF.quantize(rgba, 256);
        gif.writeFrame(GIF.applyPalette(rgba, palette), size.w, size.h, { palette, delay: Math.round(1000 / fps) });
      } else {
        const px = new Uint8ClampedArray(out.data); if (o.mark) o.mark(px, size.w, size.h);
        const c = new OffscreenCanvas(size.w, size.h); c.getContext("2d").putImageData(new ImageData(px, size.w, size.h), 0, 0);
        pngs.push(new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
      }
    }
    i++;
    if (o.onFrame) o.onFrame(i - s0, b - s0);
  }
  if (gif) { gif.finish(); return { bytes: gif.bytes(), frames: i - from, w: size.w, h: size.h, fps }; }
  return { pngs, frames: i - from, w: size.w, h: size.h, fps };
}

// The clip's sound as raw stereo at `rate`, left/right interleaved, starting at the first video frame (for the song splitter).
async function stereoMix(bytes, info, rate) {
  const at = await open(bytes).getPrimaryAudioTrack();
  if (!at) throw new Error("this clip has no sound");
  if (!(await at.canDecode())) throw new Error("this computer can't decode the clip's sound");
  let L = null, R = null, from = 0;
  for await (const smp of new MB.AudioSampleSink(at).samples()) {
    const n = smp.numberOfFrames, ch = smp.numberOfChannels, plane = (i) => { const b = new Float32Array(n); smp.copyTo(b, { planeIndex: i, format: "f32-planar" }); return b; };
    if (!L) { from = smp.sampleRate; const len = Math.ceil(info.frames / info.fps * from); L = new Float32Array(len); R = new Float32Array(len); }
    const p0 = Math.round((smp.timestamp - info.start) * from), a = plane(0), b = ch > 1 ? plane(1) : a, c = ch > 4 ? plane(2) : null;   // surround: voices sit in the centre channel
    for (let i = Math.max(0, -p0); i < n && p0 + i < L.length; i++) { const m = c ? c[i] * 0.7 : 0; L[p0 + i] = a[i] + m; R[p0 + i] = b[i] + m; }
    smp.close();
  }
  if (!L) throw new Error("this clip has no sound");
  if (from !== rate) {
    const ctx = new OfflineAudioContext(2, Math.ceil(L.length * rate / from), rate), buf = ctx.createBuffer(2, L.length, from), src = ctx.createBufferSource();
    buf.copyToChannel(L, 0); buf.copyToChannel(R, 1); src.buffer = buf; src.connect(ctx.destination); src.start();
    const o = await ctx.startRendering(); L = o.getChannelData(0); R = o.getChannelData(1);
  }
  const mix = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { mix[2 * i] = L[i]; mix[2 * i + 1] = R[i]; }
  return mix;
}
module.exports = { probe, proxy, swapSource, audioLevels, stereoMix, exportVideo, exportFrames, fitSize, MB };
