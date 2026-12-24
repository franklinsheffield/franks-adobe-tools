# Match Lab (MA-19, 0.1 draft)

Makes a set of video clips look like one film. Pick one hero frame; every other clip is matched to it in colour, steadied
where colour drifts during a shot, and brought to the same sharpness and grain. Brief:
https://claude.ai/artifact/Uz6zYKysubCxhwaL69FWpr

**Open step:** the brief asks for a side-by-side test against DaVinci Resolve's free Shot Match. It has not been run, so
make no claim about how the two compare.

## Use
`npm ci && npm start`. Drop clips in shot order, choose the hero frame, adjust any clip, check the wipe or the contact
sheet, then export. Out come MP4 files with the original sound, one `.cube` LUT per clip and the contact sheet. The LUT holds
the colour match only: drift, sharpness and grain change over time or space, so a LUT can't carry them. A clip that needs
nothing is copied as it is.

## Code
- `src/match.js` colour match and drift: `findDrift` follows matched blocks through a shot, `matchPalette` fits one grade
  between two clips' colours and ignores colours only one clip has. Both lean towards changing nothing.
- `src/finish.js` cuts, skin protection, sharpness, grain, LUT, and `finish()`, which the preview and the export both use.
- `src/set.js` dials, hero, set files (`.matchlab`). `src/video.js` reading and writing (WebCodecs through Mediabunny).
- `src/state`, `src/licence`, `renderer/skin` are synced copies; edit them in `/shared`. The licence check is switched off.
  Before it is sold, the store needs a product with the key `match`.

## Tests
- `npm test`: made-up frames, no video needed.
- `node tests/bench.js <folder of photos>`: known-answer benchmark (needs ffmpeg). V=1 lists every clip.
- `node tests/rival-clips.js make <photos> <out>` writes test clips as MP4, `... score <out> <renders>` scores any app's
  renders of them, Match Lab's own exports included.
- Whole app without a screen: `MA_SELFTEST=<out folder> MA_JOB='{"files":[...],"exportTo":"..."}' xvfb-run -a npx electron . --no-sandbox`

Result of the app's own exports on 10 held-out scenes (CIEDE2000 distance to the right answer): 4.39 before, 2.98 after, 37 of
40 altered clips closer. Of 10 clips that already matched, 8 were left untouched.

## Limits
- Colour is one 3x4 matrix per clip, so a heavy contrast curve is only partly undone.
- When two clips share few colours the match is a guess; a strong tint is held back on purpose.
- A colour change above 10% during a shot is treated as story (a sunset) and only partly steadied.
- Skin protection goes by colour, so sand and wood count as skin too.
- 8-bit H.264 output, SDR only. Preview stops at 1,800 frames per clip; longer clips export in full, but cuts and drift are only measured up to there.
- Run on Linux only so far, not on a Mac or Windows.
