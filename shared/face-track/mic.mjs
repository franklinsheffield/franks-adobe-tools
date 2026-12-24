// Browser side: microphone (or any media stream) -> VoiceMouth. Sound is measured, never recorded or sent.
import { blockOf, VoiceMouth } from "./voice.mjs";
export async function openMic(deviceId) {
  return navigator.mediaDevices.getUserMedia({ video: false, audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: false } });
}
export function createMicTracker(stream, opts) {
  const ctx = new AudioContext(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 1024; an.smoothingTimeConstant = 0.3; src.connect(an); ctx.resume();
  const time = new Float32Array(an.fftSize), freq = new Float32Array(an.frequencyBinCount), mouth = new VoiceMouth(opts); let last = performance.now();
  return {
    mouth,
    read(t = performance.now()) { an.getFloatTimeDomainData(time); an.getFloatFrequencyData(freq); const dt = Math.max(0.001, (t - last) / 1000); last = t; return mouth.next(blockOf(time, freq, ctx.sampleRate), dt); },
    close() { stream.getTracks().forEach((x) => x.stop()); ctx.close(); },
  };
}
