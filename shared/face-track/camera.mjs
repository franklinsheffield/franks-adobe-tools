// Browser side: a <video> (webcam or file) through MediaPipe Face Landmarker. Pictures are read on this computer and dropped;
// only the pose numbers leave this file. The caller passes the MediaPipe module and local file paths, so nothing is fetched
// from the internet.
import { rawOf, PoseTracker } from "./mapping.mjs";

/** opts: { vision (the @mediapipe/tasks-vision module), wasm (folder URL), model (.task URL), mirror, gain } */
export async function createFaceTracker({ vision, wasm, model, ...pose }) {
  const files = await vision.FilesetResolver.forVisionTasks(wasm);
  const make = (delegate) => vision.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: model, delegate }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
  let mark, delegate = "GPU"; try { mark = await make("GPU"); } catch { delegate = "CPU"; mark = await make("CPU"); }
  const tracker = new PoseTracker(pose); let lastT = -1;
  return {
    delegate, tracker,
    /** Track one video frame. t = milliseconds, always rising. Returns { raw, pose }, both null without a face. */
    read(video, t = performance.now()) {
      if (t <= lastT) t = lastT + 1; lastT = t;
      const raw = rawOf(mark.detectForVideo(video, t), (video.videoWidth || 4) / (video.videoHeight || 3));
      return { raw, pose: tracker.next(raw, t) };
    },
    /** The face in a still picture: 478 points as 0..1 of its width and height, or null. Does not touch the live pose. */
    points(picture) { lastT = Math.max(lastT + 1, performance.now()); return mark.detectForVideo(picture, lastT).faceLandmarks?.[0] || null; },
    close() { mark.close(); },
  };
}
export async function openCamera(deviceId, { width = 640, height = 480, fps = 30 } = {}) {
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps } } });
}
