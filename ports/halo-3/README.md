# Halo Lab 3.0 engine + looks (frozen)

Photoshop moved to Glow Lab 4.0 (plugins/mobglow, 2026-12-04). The After Effects,
Premiere, OBS and Lab Studio ports still run the 3.0 glow, so their looks are
generated from this frozen copy until the 4.0 port gate:

- obs/src/params.js buildLooks reads ports/halo-3/state.js
- ae/tools/gen-presets.js reads ports/halo-3/state.js for mobglow
- ae parity (ae/tests/parity.js mobglow) compares against ports/halo-3/engine.js

2027-01: the output stage (hue-true light with a ceiling, fractional blur) was carried over from
plugins/mobglow 4.1 to this copy, the C++ engine and the OBS shader. Looks and controls are still 3.0.

Delete this folder when the ports move to 4.0.
