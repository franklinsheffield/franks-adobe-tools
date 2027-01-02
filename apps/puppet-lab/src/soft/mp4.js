// Pictures + sound -> an MP4, written piece by piece. H.264 comes from the app itself (the graphics card's encoder when it has one);
// Mediabunny (MPL 2.0) packs the file. The same way of working as Pixel Scape's films.
/** RGB -> the HD video colour system (BT.709, 4:2:0). The browser's own conversion uses the old SD colours, which phones then show slightly wrong. */
export function toYUV(d, W, H, out) {
  const U = W * H, V = U + (U >> 2), S = W * 4; for (let i = 0, p = 0; i < U; i++, p += 4) out[i] = 16.5 + 0.182586 * d[p] + 0.614231 * d[p + 1] + 0.062007 * d[p + 2];
  for (let y = 0, q = 0; y < H; y += 2) for (let x = 0; x < W; x += 2, q++) { const p = (y * W + x) * 4, r = d[p] + d[p + 4] + d[p + S] + d[p + S + 4], g = d[p + 1] + d[p + 5] + d[p + S + 1] + d[p + S + 5], b = d[p + 2] + d[p + 6] + d[p + S + 2] + d[p + S + 6]; out[U + q] = 128.5 + (-0.100644 * r - 0.338572 * g + 0.439216 * b) / 4; out[V + q] = 128.5 + (0.439216 * r - 0.398942 * g - 0.040274 * b) / 4; }
}
/** write(bytes, position) saves a piece. Returns { add(canvas, i), end() -> { codec, sound }, drop() }. */
export async function openMp4({ W, H, fps, frames, voice, write, rate = 16e6 }) {
  const MB = await import("/renderer/vendor/mediabunny/mediabunny.min.mjs"), can = (c) => MB.canEncodeVideo(c, { width: W, height: H, bitrate: rate }).catch(() => false), codec = (await can("avc")) ? "avc" : (await can("hevc")) ? "hevc" : null; if (!codec) throw new Error("This computer can't write an MP4 video.");
  const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: "reserve" }), target: new MB.StreamTarget(new WritableStream({ write: (c) => write(c.data, c.position) })) }), src = new MB.VideoSampleSource({ codec, bitrate: rate, keyFrameInterval: 1 }), yuv = new Uint8Array((W * H * 3) / 2); out.addVideoTrack(src, { frameRate: fps, maximumPacketCount: frames });
  const hears = (c) => MB.canEncodeAudio(c, { numberOfChannels: voice.numberOfChannels, sampleRate: voice.sampleRate, bitrate: 192e3 }).catch(() => false), sound = (await hears("aac")) ? "aac" : (await hears("opus")) ? "opus" : null; if (!sound) throw new Error("This computer can't write the sound of a video.");
  const track = new MB.AudioBufferSource({ codec: sound, bitrate: 192e3 }); out.addAudioTrack(track, { maximumPacketCount: Math.ceil(voice.duration * 110) + 50 }); await out.start(); const sung = track.add(voice).then(() => track.close()); sung.catch(() => {}); // not waited for: sound and pictures go into the file side by side
  return {
    async add(canvas, i) { toYUV(canvas.getContext("2d").getImageData(0, 0, W, H).data, W, H, yuv); const s = new MB.VideoSample(yuv, { format: "I420", codedWidth: W, codedHeight: H, timestamp: i / fps, duration: 1 / fps, colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } }); try { await src.add(s); } finally { s.close(); } },
    async end() { await sung; await out.finalize(); return { codec, sound }; }, async drop() { try { await out.cancel(); } catch { /* already stopped */ } },
  };
}
