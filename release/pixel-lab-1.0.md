# Pixel Lab 1.0 (2026-12-16)

New Lab Studio mode, PX-12 (neon #ff5c8a): photos, artwork and 3D models to pixel art. Third tab in Lab Studio, next to
Effects and Print Lab. Spec: https://claude.ai/artifact/4sTsPL3NPjJFFqG1jeJTwD

## What's new
- **17 looks:** Game Boy, Game Boy Pocket, NES, PICO-8 sprite and scene, Commodore 64, ZX Spectrum, CGA (2), MSX, 1-bit
  Atkinson, Sweetie 16 portrait, Endesga 32 sprite, Auto 16 / 32 / 64, Icon 32.
- **Palettes:** 14 built in (hardware + Sweetie 16 and Endesga 32, credited), Auto palette (2-64 colours, k-means in
  OKLab), or load a .gpl / .hex / .pal / PNG strip (any Lospec palette). Match by colour (OKLab) or tone only.
- **Pixelate:** width 8-512 px, Dominant colour / Average / Nearest downscale, auto tone, brightness, contrast, saturation.
- **Dither:** ordered 2x2 / 4x4 / 8x8, Floyd-Steinberg, Atkinson, with Amount.
- **Clean up:** background removal, alpha cut-off, lone pixels, pixel-perfect lines, outer or inner 1 px outline in the
  darkest colour, a darker shade of each edge (sel-out) or a picked colour.
- **3D models (GLB / glTF):** turntable of 1, 4, 8 or 16 directions; side, three-quarter, isometric 2:1 or top-down
  camera; light angle; toon steps; animation clips with frames per direction; one shared palette for the whole sheet.
- **Export:** PNG at x1-x16; sprite sheet + TexturePacker "hash" JSON (Phaser and others); Export pack (x1 + scaled
  art, palette .gpl / .hex / .pal / swatch, every frame). Batch folder and Watch folder work in Pixel Lab.

## Tested
- `cd apps/lab-studio && npm test` passes (10 new Pixel Lab tests); GitHub Actions test + Windows build pass.
- Headless Electron runs in the cloud: photo looks, 8-direction still model, 4 x 6 animated model with export pack,
  batch folder, Effects mode unchanged.
- Mac test: pending (Mac queue).

## Not in 1.0
GIF / video export, drawing canvas, AI upscaling, tile-map export.
