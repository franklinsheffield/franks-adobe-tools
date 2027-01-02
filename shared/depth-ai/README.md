# Depth AI

One picture in, how near every point is out, on the user's own computer. Edit here, then `node tools/sync-depth-ai.js` (copies in Lab Studio, Material Lab
and Pixel Scape; `tests/depth-ai.js` fails on a stale copy).

- `depth-ai.js`: everything that is not Electron. `read` (coarse + fine reading, joined), `range`, `fit` (0 far .. 1 near, sharp edges), `Steady` (clips), model download.
- `depth-host.js`: runs the model in its own process. `onnxruntime-node` where there is a build, else `onnxruntime-web` with one reading (Intel Macs).
- `depth-main.js`: `register()` adds `depth:has`, `depth:run` and `depth:progress` to an app. All apps share one model file in `<app data>/Lab/models`.

**In the effects:** an engine that can use depth exports `needsDepth(P)`. The host puts a ready field on the picture as `src.depth` (Float32Array, same size,
0 far .. 1 near) and `shared/depth.js` uses it for every source except Brightness. Photoshop, After Effects, Premiere Pro and OBS cannot run the model: they take
a depth map exported from Lab Studio.

## Licence

Depth Anything V2 **Small**: code and weights Apache-2.0, fine in a paid app. **Never swap in** V2 Base / Large / Giant (non-commercial), Depth Pro (research only)
or MoGe-2 (its weights are non-commercial). ONNX Runtime is MIT. Checked January 2027.

## How it was scored

21 laser-scanned rooms and streets (DIODE, MIT licence) and 20 frames of the film Sintel, which has exact depth. Scale and offset are matched first, as depth
from one picture has neither. *Error* = mean relative error, lower is better. *Order* = of two points, how often the nearer one is right. *Edges* = F1 of depth
steps, higher is better.

| | DIODE error | DIODE order | Sintel error | Sintel order | Sintel edges | Time* |
|---|---|---|---|---|---|---|
| Brightness (what the effects used) | 16.7 | 56.0 | 49.0 | 48.1 | 4.4 | 0 |
| V2 Small, one reading (the apps before) | 4.37 | 96.7 | 20.2 | 91.1 | 34.0 | 1 s |
| **This engine, fast (clips)** | 4.39 | | 19.7 | | 39.8 | 1.1 s |
| **This engine, fine (stills)** | **4.23** | **97.1** | 19.9 | **91.3** | **42.3** | 4.7 s |
| Depth Anything 3 Small | 7.92 | | 29.7 | | | |
| Depth Anything 3 Base | 4.87 | | 27.4 | | | |
| Depth Anything 3 Mono Large | 4.58 | 97.5 | 19.6 | 91.3 | 25.4 | 7x slower |

*4 cores, no graphics card. Surfaces (8 CC0 scans, match with true height): 0.27 before, 0.40 now. Clips (3 Sintel scenes, change per frame where nothing moves):
1.27, 0.89 and 1.68 before steadying, 0.30, 0.38 and 0.49 after, with the error about the same.

## Traps

- Size readings by area, not by the short side: a wide picture at 1036 points high runs out of memory.
- Keep the memory arena off in `depth-host.js`: with it a fine reading asks for over 2 GB in one piece, and Electron kills the process (plain Node does not).
- The web runtime must stay at 1 thread: with more it sometimes deadlocks at start-up inside Electron.
- Never pick every n-th point with an n that divides the width: only a few columns are seen.
- Not good at: leather, rust, flat art and very thin wires.
