# Lab Console for OBS 1.0 (update notes)

New: the Lab suite in OBS Studio.

- **Lab Console dock**: one HTML page added as an OBS Custom Browser Dock. Connects to OBS's built-in WebSocket (v5, with password), follows the source you click in OBS, adds/turns on/off/removes the Lab filters on any source or a whole scene, one-click looks, every control live, saved "My looks". Hardware Console style (black, thin white strokes, light-blue press glow, equal button rows, scrolling).
- **Scanline Lab shader** (obs-shaderfilter): port of the Scanline Lab classic tube. 8 looks from Photoshop (Arcade Cabinet ... Clean Scanlines) plus live band speed and flicker.
- **Halo Lab shader** (obs-shaderfilter): one-pass port of Halo Lab bloom. All 13 Photoshop looks, Quality (48/96/192 taps), live Pulse.
- Looks are generated from the Photoshop presets (plugins/crt-phaser, plugins/mobglow), so names and numbers match.
- Share: `node tools/build-obs.js` writes `obs/lab-console.html`, `obs/shaders/*.shader` and `dist/lab-console-obs-1.0.0.zip` (dock + shaders + INSTALL.md). Install guide: `obs/README.md`.

Not yet: Scanline Phase looks (multi-pass), Chroma / Depth / Dithers / Decompressor shaders, look thumbnails.
Tested: shaders compiled and rendered for all 21 looks on a WebGL bench; dock driven end to end against a mock obs-websocket server (auth, wrong password, looks, sliders, on/off, follow selection). Real OBS test pending on Frank's Mac.
