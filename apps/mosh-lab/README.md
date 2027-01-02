# Mosh Lab (MO-15)

Datamosh and glitch video as a standalone Mac + Windows app. No After Effects, no command line.
Spec (gate 1): https://claude.ai/artifact/MaeLs6ustynM3RTe7fUCyJ

## How it works

Real datamoshing deletes keyframes so the codec keeps pushing old pixels with new motion. Mosh Lab does the same in its
own engine (`src/mosh.js`, pure JS): it measures block motion between real frames (like codec macroblocks), then pushes
the previous *output* frame by that motion, plus a share of the codec-style residual ("Ghost"). Renders are seeded, so the
same settings give the same video on every machine. No ffmpeg is bundled.

Effects: Melt (keyframe drop), Bloom (P-frame repeat), Drift, Vector swap (motion from a second clip), Block rot,
Tear, Pixel sort, and the 11 effects of 2.3 below. 28 looks; cut looks melt after every detected cut.

## Use

1. Open or drop a video (MP4, MOV, WebM, MKV, GIF), or send one from Pixel Scape or Lab Studio. Sent again, it updates here and your layers stay (`shared/lab-link/README.md`). Cuts are found automatically (red ticks on the timeline).
2. Pick a look, or add layers. Drag a layer bar to move it, drag its ends to trim it.
3. Export: MP4 (H.264, else HEVC/VP9), WebM (VP9), GIF, MOV, or PNG frames. Audio is copied (or re-encoded for WebM).

Preview uses a 480 px proxy of the first 1800 frames; export runs on the full clip at full size.

## Develop

```
cd apps/mosh-lab
npm install
npm start
npm test        # engine tests (writes tests/out/engine-sheet.png) + app checks
```

Runs on Electron 45. It needs macOS 13 or later, or 64-bit Windows 10 or later.

Check the real app, from source or as a built copy, with no window: `node tests/built-apps.js mosh` from the repository root
(put `xvfb-run -a` in front on Linux; `APP=<path to the built program>` tests a built copy. Do that after every packaging change).

Headless check (container): `ML_SELFTEST=out.png ML_VIDEO=clip.mp4 [ML_LOOK=datastorm] [ML_SWAP=other.mp4]
[ML_EXPORT=out.mp4 ML_FORMAT=mp4|webm|gif|png] [ML_FRAME=n] xvfb-run -a npx electron . --no-sandbox` opens the clip,
renders, optionally exports, saves a screenshot and quits (log in `out.png.txt`).

## Build

- Windows: GitHub Actions workflow "Mosh Lab" uploads `mosh-lab-windows` (zip).
- Mac: on a Mac, `npm ci && npm run dist:mac` makes arm64 + x64 zips in `dist/` (unsigned: right-click > Open the first time).

Undo and My looks come from `shared/lab-state/`; edit there and run `node tools/sync-lab-state.js` (repo root).

## Third-party

Mediabunny (MPL-2.0, unmodified, video demux/decode/encode/mux through WebCodecs) and gifenc (MIT).
Song splitter: ONNX Runtime Web (MIT, shipped) and HT-Demucs v4 by Meta (MIT) as an ONNX file by StemSplitio (MIT, downloaded on
first use from huggingface.co/StemSplitio/htdemucs-onnx).

## New in 2.4: motion

- **Slow flow moves smoothly.** Push and the clip's own motion used to be rounded to whole pixels on every frame, so slow movement stood still or
  jumped. The rounding point now changes per frame, so 0.3 pixels a frame really is 9 pixels after 30 frames, with no blur. Motion is also measured
  to a quarter of an analysis pixel. Old projects render a little differently (better) where motion was slow.
- **Pull** (out of or into the middle) and **Twist** (around the middle) on Melt, Bloom, Drift and Vector swap, with keys like every dial.
- Between keys: **Ease in** and **Ease out** join Straight, Smooth and Jump.
- **Seamless loop** in Export: the end melts into the start, always running forward (`src/loop.js`). The film gets shorter by the melt, at most a
  third. The sound is cut to the same length, not melted.

## New in 2.3

- **11 effects**: Echo, Stutter, Tunnel, Smear, Slit scan, Mirror (up to a kaleidoscope), Scan bend, RGB split, Crush, Acid, TV static.
  They lie on top of the mosh; **Feed into the mosh** lets Melt, Bloom, Drift and Vector swap drag them along. 12 new looks.
- **Blend mode and opacity** on every layer (10 modes).
- **Keyframes on every dial**, opacity and mask dials included: press the diamond, move the playhead, change the dial. Straight, smooth or
  jump between keys. The time spread of Slit scan is the one dial without keys. Keys move with their layer.
- Dials take typed values; double-click a name to reset it. New dials on the mosh effects: Motion, Push, Push angle, Refresh every.
- **Follow the beat** can move any dial, not only the strength.
- Layers: mute, solo, copy, up, down. Only the picked layer is open. New masks: one colour, random patches, bars; the oval can be moved.
- **Surprise me**, **9 new** and **9 like this** (moving previews).
- **Part**: export and play only a part of the clip (keys I and O). Save one frame as PNG. MOV, 1440p and a quality setting.
- Fixed: exports of clips with whole-millisecond times (WebM) could skip or double single frames. Frames are now fetched by number.
- `src/glitch.js` (effects, blending), `src/controls.js` (every dial), `src/vary.js`. Project files are version 2; version 1 files still open.
- Headless check: `ML_MAX=dir` runs every effect, the panel controls and every export format on `ML_VIDEO` (a clip of 72 frames or more).

## New in 2.2: follow one part of the song

- Each layer has **Listen to**: Whole sound, Drums, Bass, Vocals or Other instruments. **Follow the beat** then writes the
  layer's keys from that part. Drums and Whole sound jump on hits (`Mosh.beatKeys`); the others follow loudness (`Mosh.levelKeys`).
- The first time, the app asks to download the song splitter (166 MB, once, SHA-256 checked). After that it works offline and
  the song never leaves the computer. It needs about 2 GB of free memory while it runs. Cancel split stops it at once.
- Splits are remembered per clip in the app's data folder (`song-splitter/clips`). The keys are saved in projects and looks.
- How: `src/stems.js` (pieces, loudness, download), `src/stem-worker.js` (own process), `src/stems-main.js` (IPC and the
  question), `Video.stereoMix`. Only the loudness of each part per frame is kept, not the separated sound.
- Headless check: `ML_STEMS=drums,bass,vocals,other` with `ML_VIDEO` makes one layer per part (downloads without asking).

## New in 2.1

- **Projects**: Save project (Cmd/Ctrl+S, Shift for Save as) writes a `.moshlab` file with the layers, keyframes, masks and
  export settings. The video is not copied: the project looks for it at its place relative to the project, at its old
  place, then beside the project file. Open or drop a `.moshlab` file to carry on.
- **Undo / Redo**: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z (or Ctrl+Y), or the two buttons at the top. One drag is one step, 200 steps.
  Opening another clip starts a new history.
- **My looks**: save the layers under a name. Times are kept as shares of the clip, so a look fits a clip of any length.
  Export and import looks as a JSON file.
- Dropping a video on the window works again (Electron 32 removed `File.path`).

## New in 2.0

Each layer card has two new parts:

- **Strength over time**: keyframes that multiply the layer's Amount (white line on the timeline). Key here (at the
  playhead, with Key value), Fade in / Fade out (one second), Clear keys, and **Follow the beat**: reads the clip's sound
  (Mediabunny AudioSampleSink), and the strength jumps on every hit and falls back between hits (`Mosh.beatKeys`).
- **Mask** (like Datamosh "Mosh Maps"): where the layer acts. Bright / dark areas (From, To), Centre or Edges oval (Size,
  Soft edge), Moving areas (Threshold), or a black-and-white **Mosh map picture** (white = mosh). Invert flips it.
  The mask is taken from the real frame, so a masked area stays clean through the whole mosh.

Vector swap (motion from a second clip) was already in 1.0 (Second clip button, Vector Dream look).
Headless 2.1 check: add `ML_PROJECT=out.moshlab ML_USERDATA=dir` (undo, looks, project save and open).
Headless 2.0 check: add `ML_V2=1` to the self-test (fade + centre mask, then follow the beat when the clip has sound).

## Not in 2.0

AE / Premiere / OBS versions, true bitstream moshing of the file, audio glitching, licence check.
