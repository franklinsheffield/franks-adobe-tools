# Mosh Lab (ML-12)

Datamosh and glitch video as a standalone Mac + Windows app. No After Effects, no command line.
Spec (gate 1): https://claude.ai/artifact/MaeLs6ustynM3RTe7fUCyJ

## How it works

Real datamoshing deletes keyframes so the codec keeps pushing old pixels with new motion. Mosh Lab does the same in its
own engine (`src/mosh.js`, pure JS): it measures block motion between real frames (like codec macroblocks), then pushes
the previous *output* frame by that motion, plus a share of the codec-style residual ("Ghost"). Renders are seeded, so the
same settings give the same video on every machine. No ffmpeg is bundled.

Effects: Melt (keyframe drop), Bloom (P-frame repeat), Drift, Vector swap (motion from a second clip), Block rot,
Tear, Pixel sort. 16 looks; cut looks melt after every detected cut.

## Use

1. Open or drop a video (MP4, MOV, WebM, MKV, GIF). Cuts are found automatically (red ticks on the timeline).
2. Pick a look, or add layers. Drag a layer bar to move it, drag its ends to trim it.
3. Export: MP4 (H.264, else HEVC/VP9), WebM (VP9), GIF, or PNG frames. Audio is copied (or re-encoded for WebM).

Preview uses a 480 px proxy of the first 1800 frames; export runs on the full clip at full size.

## Develop

```
cd apps/mosh-lab
npm install
npm start
npm test        # engine tests (writes tests/out/engine-sheet.png) + app checks
```

Headless check (container): `ML_SELFTEST=out.png ML_VIDEO=clip.mp4 [ML_LOOK=datastorm] [ML_SWAP=other.mp4]
[ML_EXPORT=out.mp4 ML_FORMAT=mp4|webm|gif|png] [ML_FRAME=n] xvfb-run -a npx electron . --no-sandbox` opens the clip,
renders, optionally exports, saves a screenshot and quits (log in `out.png.txt`).

## Build

- Windows: GitHub Actions workflow "Mosh Lab" uploads `mosh-lab-windows` (zip).
- Mac: on a Mac, `npm ci && npm run dist:mac` makes arm64 + x64 zips in `dist/` (unsigned: right-click > Open the first time).

## Third-party

Mediabunny (MPL-2.0, unmodified, video demux/decode/encode/mux through WebCodecs) and gifenc (MIT).

## Not in 1.0

AE / Premiere / OBS versions, true bitstream moshing of the file, audio glitching, licence check.
