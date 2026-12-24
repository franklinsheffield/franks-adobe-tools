"use strict";
// Reads video frames so that the same file always gives the same pixels (renderer only). Same file in Mosh Lab and Lab Studio.
//   pictures(MB, videoTrack, times, w, h) -> for each time in seconds: a Uint8Array of RGBA, or null where the video has no picture yet
// Mediabunny's CanvasSink is not used: it draws on a graphics card canvas, and since Electron 45 Chromium moves such a canvas to
// memory after enough reads, which changes the colour edges part way through a clip.

// Since Electron 45 a Mac decodes small videos in software, which reads files without colour tags as HD and shifts their colours.
// Ask for the Mac's own decoder, as before, whenever it can really decode this file.
async function decoder(MB, vt) {
  if (process.platform !== "darwin") return {};
  const mac = { hardwareAcceleration: "prefer-hardware" };
  try {
    if (!(await VideoDecoder.isConfigSupported({ ...(await vt.getDecoderConfig()), ...mac })).supported) return {};
    const s = await new MB.VideoSampleSink(vt, mac).getSample(await vt.getFirstTimestamp()); if (!s) return {};
    s.close(); return mac;
  } catch (e) { return {}; }
}

async function* pictures(MB, vt, times, w, h) {
  // a strong reduction is done in halves, so that fine detail does not shimmer
  const steps = Math.max(0, Math.floor(Math.log2(Math.min(vt.displayWidth / w, vt.displayHeight / h)))), W = w * 2 ** steps, H = h * 2 ** steps;
  const cv = new OffscreenCanvas(W, H), g = cv.getContext("2d", { willReadFrequently: true, alpha: false }); g.imageSmoothingQuality = "high";
  for await (const s of new MB.VideoSampleSink(vt, await decoder(MB, vt)).samplesAtTimestamps(times)) {
    if (!s) { yield null; continue; }
    try { s.drawWithFit(g, { fit: "fill" }); } finally { s.close(); }
    for (let i = steps, x = W, y = H; i > 0; i--, x /= 2, y /= 2) g.drawImage(cv, 0, 0, x, y, 0, 0, x / 2, y / 2);
    yield new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
  }
}
module.exports = { pictures };
