# face-track

Webcam or microphone to a small set of pose numbers. Used by Puppet Lab; written so Figure Lab can use it for webcam motion.

- `mapping.mjs`: MediaPipe result to pose, resting face, smoothing. No browser code.
- `camera.mjs`: `createFaceTracker({ vision, wasm, model, mirror, gain })`, then `read(video)` gives `{ raw, pose }`, and `points(picture)` finds the face in a still picture. `openCamera(deviceId)`.
- `voice.mjs`: loudness and tone to mouth shapes. No browser code.
- `mic.mjs`: `createMicTracker(await openMic())`, then `read()` gives `{ jaw, wide, round, level }`.

The app supplies `@mediapipe/tasks-vision`, its wasm folder and `face_landmarker.task` as local files (see `apps/puppet-lab/scripts/vendor.mjs`). Set a page policy of `connect-src 'self'`: MediaPipe 1.5.0 contains a usage log that calls Google.

It tracks the face and head only, not the body.
