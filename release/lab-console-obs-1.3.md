# Lab Console for OBS 1.3 (update notes)

Motion update: the After Effects Lab Motion group, live in OBS (Board Room playtest, 03/12/2026).

- **Motion card** under the controls of every effect (Dithers, Chroma, Depth, Halo, Decompressor, Scanline): Animate, Speed, Loop (frames), Seed, Boil, Drift X/Y, Spin, Pulse + rate, Flicker + rate, Jitter + rate, Reveal + mode + wipe angle. Same names, ranges, defaults and maths as the AE effects (ae/core/motion.h).
- **Reveal in / out** over N seconds, usable as a transition. **Look B + Morph**, with MORPH TO B over N seconds.
- **Six motion presets**: Still, Gentle drift, VHS shake, Heartbeat, Strobe, Slow reveal.
- Saved looks keep their motion. Built-in looks keep the current motion.
- **Animate off = 1.2 exactly** (checked pixel for pixel on all 116 looks). Motion adds no extra passes.
- Filters made by an older dock are swapped for the 1.3 shader the next time you pick a look, as before.
- Shared code for Lab Live: obs/src/motion.js (controls, presets, morph) and obs/src/motion.hlsl (shader part).
