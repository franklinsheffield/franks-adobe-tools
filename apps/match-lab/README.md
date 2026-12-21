# Match Lab (engine test stage)

Matches a set of video clips to one hero clip: colour first, then colour drift inside a clip. Brief:
https://claude.ai/artifact/Uz6zYKysubCxhwaL69FWpr. There is no app yet. The brief asks for a side-by-side test against
DaVinci Resolve's free Shot Match before the interface is built.

- `src/match.js`: pure JS engine. `findDrift` follows matched blocks through a shot and solves one correction per key
  frame. `matchPalette` fits one grade between two clips' colours and ignores colours that only one clip has. Both lean
  towards changing nothing.
- `npm test`: quick checks on made-up frames.
- `node tests/bench.js <folder of photos>`: known-answer benchmark (needs ffmpeg). Real photos become panning clips, known
  errors are added, and every method is scored against the original with CIEDE2000. V=1 lists every clip.
- `node tests/rival-clips.js make <photos> <out>` writes the same clips as MP4 for another app;
  `node tests/rival-clips.js score <out> <renders>` scores that app's renders.

Checked by eye on real AI clips (same prompt from six models). Limits so far: blacks can still pick up a tint against a
neon-heavy clip. Cuts inside a clip are not detected yet. A grade is one 3x4 colour matrix, so heavy contrast curves are
only partly undone. When two clips share few colours the match is a guess. Sharpness, grain, skin protection and LUT
export are not built.
