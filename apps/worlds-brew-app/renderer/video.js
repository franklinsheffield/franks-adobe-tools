// Pixel Scape app: renders the film (0.17), frame by frame, to an MP4 or a folder of PNG frames.
// Every frame is drawn from the scene at its own time, never recorded from the screen, so a slow computer gives the same film.
// The MP4 is made by the H.264 encoder built into the app (the graphics card's when it has one) and packed by Mediabunny (MPL 2.0).
import { openGPU } from "./gpurender.js";

const req = window.require;
const MO = req("../engine/motion.js"), PNG = req("../engine/kit/png.js");
const fsp = () => req("fs").promises, path = () => req("path");
const breathe = () => new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res(); }; ch.port2.postMessage(0); });

// bits per second for a clean picture: 3D films have hard edges and fine texture, so more than a phone clip gets
export const bitrate = (W, H, fps) => Math.round(Math.min(160e6, Math.max(4e6, W * H * fps * 0.3)));
export const evenSize = (v) => Math.max(16, Math.round(v / 2) * 2);   // H.264 needs even sides
export const blurSteps = (quality) => (quality === "final" ? 16 : 6);

/* o = { scene, file, W, H, format: "mp4" | "png", engine: "gpu" | "cinema", quality, samples, blur (motion blur, GPU), before(scene, t), audio (an AudioBuffer: the film's music) }
   hooks = { frame(canvas, done, total, secondsLeft), stop() -> true to cancel, status(text) }
   returns { file, frames, bytes, codec, sound, ms }, or null when cancelled (nothing is left behind) */
export async function renderVideo(o, hooks) {
  hooks = hooks || {}; const t0 = performance.now(), m = MO.clean(o.scene.motion), n = MO.frames(m), fps = m.fps, mp4 = o.format !== "png", cine = o.engine === "cinema", stop = () => !!(hooks.stop && hooks.stop());
  const W = mp4 ? evenSize(o.W) : o.W, H = mp4 ? evenSize(o.H) : o.H;
  // a copy that is posed again for every frame, so the open scene is left alone and models, mountains and pictures are kept
  const work = MO.sceneAt(o.scene, 0), base = Object.assign({}, o.scene.cam);
  const at = (t) => { work.cam = Object.assign({}, base); MO.pose(work, t); work.cam = MO.cameraAt(work, t); if (o.before) o.before(work, t); return { data: work, cam: work.cam, t }; };
  const sink = mp4 ? await movie(o.file, W, H, fps, n, o.audio) : await stills(o.file, n, o.audio);
  let gpu = null, done = false;
  try {
    const CIN = cine ? await import("./cinema.js") : null, page = document.createElement("canvas"), pg = page.getContext("2d"); page.width = W; page.height = H;
    if (!cine) { hooks.status && hooks.status("Preparing the scene..."); await breathe(); gpu = openGPU(W, H, { quality: o.quality }); }
    for (let i = 0; i < n; i++) {
      if (stop()) return null; const t = i / fps; let pic = page;
      if (cine) { const q = at(t), r = await CIN.renderCinema(q.data, q.cam, W, H, { quality: o.quality, samples: o.samples || 0, t }, { stop: () => (stop() ? "cancel" : ""), status: (s) => hooks.status && hooks.status("frame " + (i + 1) + " of " + n + ": " + s) }); if (!r) return null; pg.putImageData(new ImageData(new Uint8ClampedArray(r.rgba.buffer), W, H), 0, 0); }
      else if (o.blur) { const k = blurSteps(o.quality); pic = gpu.blurred(k, (j) => at(Math.min(m.dur, t + j / k * 0.5 / fps))); }   // a 180 degree shutter: open for half of each frame
      else { const q = at(t); pic = gpu.frame(q.data, q.cam, q.t); }
      await sink.add(pic, i); const spent = performance.now() - t0; if (hooks.frame) hooks.frame(pic, i + 1, n, spent / (i + 1) * (n - i - 1) / 1000);
      await breathe();
    }
    const r = await sink.end(); done = true; return Object.assign(r, { frames: n, w: W, h: H, ms: performance.now() - t0 });
  } finally { if (gpu) gpu.close(); if (!done) await sink.drop(); }
}

// RGB -> the HD video colour system (BT.709, 4:2:0). Done here because the browser's own conversion uses the old SD colours,
// which editors and phones then show slightly wrong
function toYUV(d, W, H, out) {
  const U = W * H, V = U + (U >> 2), S = W * 4;
  for (let i = 0, p = 0; i < U; i++, p += 4) out[i] = 16.5 + 0.182586 * d[p] + 0.614231 * d[p + 1] + 0.062007 * d[p + 2];
  for (let y = 0, q = 0; y < H; y += 2) for (let x = 0; x < W; x += 2, q++) {
    const p = (y * W + x) * 4, r = d[p] + d[p + 4] + d[p + S] + d[p + S + 4], g = d[p + 1] + d[p + 5] + d[p + S + 1] + d[p + S + 5], b = d[p + 2] + d[p + 6] + d[p + S + 2] + d[p + S + 6];
    out[U + q] = 128.5 + (-0.100644 * r - 0.338572 * g + 0.439216 * b) / 4; out[V + q] = 128.5 + (0.439216 * r - 0.398942 * g - 0.040274 * b) / 4;
  }
}
async function movie(file, W, H, fps, n, audio) {
  const MB = await import("./vendor/mediabunny.js"), rate = bitrate(W, H, fps), part = file + ".part";
  const ok = async (codec) => MB.canEncodeVideo(codec, { width: W, height: H, bitrate: rate }).catch(() => false);
  const codec = (await ok("avc")) ? "avc" : (await ok("hevc")) ? "hevc" : null; if (!codec) throw new Error("This computer can't make an MP4 at " + W + " x " + H + ". Try a smaller size, or PNG frames.");
  const f = await fsp().open(part, "w"); let bytes = 0;
  const target = new MB.StreamTarget(new WritableStream({ async write(c) { let at = 0; while (at < c.data.byteLength) at += (await f.write(c.data, at, c.data.byteLength - at, c.position + at)).bytesWritten; bytes = Math.max(bytes, c.position + c.data.byteLength); } }));
  const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: "reserve" }), target }), yuv = new Uint8Array(W * H * 3 / 2);
  const src = new MB.VideoSampleSource({ codec, bitrate: rate, keyFrameInterval: 1 }); out.addVideoTrack(src, { frameRate: fps, maximumPacketCount: n });
  let voice = null, sound = ""; if (audio) { const can = (c) => MB.canEncodeAudio(c, { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate, bitrate: 192e3 }).catch(() => false); sound = (await can("aac")) ? "aac" : (await can("opus")) ? "opus" : ""; if (sound) { voice = new MB.AudioBufferSource({ codec: sound, bitrate: 192e3 }); out.addAudioTrack(voice, { maximumPacketCount: Math.ceil(audio.duration * 110) + 50 }); } }
  await out.start(); const sung = voice ? voice.add(audio).then(() => voice.close()) : Promise.resolve(); sung.catch(() => {});   // not waited for here: the file takes sound and pictures side by side
  return {
    async add(pic, i) {
      toYUV(pic.getContext("2d").getImageData(0, 0, W, H).data, W, H, yuv);
      const s = new MB.VideoSample(yuv, { format: "I420", codedWidth: W, codedHeight: H, timestamp: i / fps, duration: 1 / fps, colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } });
      // every frame complete in itself: nothing of a fast object is left behind, and editors scrub it smoothly
      try { await src.add(s, { keyFrame: true }); } finally { s.close(); }   // waits when the encoder falls behind
    },
    async end() { await sung; await out.finalize(); await f.close(); await fsp().rename(part, file); return { file, bytes, codec, sound }; },
    async drop() { try { await out.cancel(); } catch (e) { /* already stopped */ } await f.close().catch(() => {}); await fsp().unlink(part).catch(() => {}); }
  };
}
// the music beside a folder of frames, as a plain 16-bit WAV
function wav(a) {
  const c = a.numberOfChannels, n = a.length * c * 2, b = new Uint8Array(44 + n), v = new DataView(b.buffer), s = (at, t) => { for (let i = 0; i < t.length; i++) b[at + i] = t.charCodeAt(i); }; s(0, "RIFF"); v.setUint32(4, 36 + n, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, a.sampleRate, true); v.setUint32(28, a.sampleRate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n, true);
  for (let k = 0; k < c; k++) { const d = a.getChannelData(k); for (let i = 0; i < d.length; i++) v.setInt16(44 + (i * c + k) * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true); } return b;
}
// name.png -> a folder "name" with name_0001.png, name_0002.png ... (After Effects, Premiere and Blender open these as one clip)
async function stills(file, n, audio) {
  const P = path(), stem = P.basename(file).replace(/\.png$/i, ""), dir = P.join(P.dirname(file), stem), pad = Math.max(4, String(n).length), made = []; await fsp().mkdir(dir, { recursive: true }); let bytes = 0;
  return {
    async add(pic, i) { const p = P.join(dir, stem + "_" + String(i + 1).padStart(pad, "0") + ".png"), d = pic.getContext("2d").getImageData(0, 0, pic.width, pic.height), png = PNG.encodePNG(new Uint8Array(d.data.buffer), pic.width, pic.height, 4); await fsp().writeFile(p, png); made.push(p); bytes += png.length; },
    async end() { if (audio) { const p = P.join(dir, stem + ".wav"), w = wav(audio); await fsp().writeFile(p, w); made.push(p); bytes += w.length; } return { file: dir, bytes, codec: "png", sound: audio ? "wav" : "" }; },
    async drop() { for (const p of made) await fsp().unlink(p).catch(() => {}); await fsp().rmdir(dir).catch(() => {}); }
  };
}
