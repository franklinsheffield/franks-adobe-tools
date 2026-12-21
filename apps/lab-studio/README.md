# Lab Studio 2.0 (LS-11)

The Lab effects as a standalone desktop app (Mac + Windows), for artists who work in Affinity, Procreate, Krita or
Clip Studio and can't run Photoshop plugins. Spec: https://claude.ai/artifact/BXxogwPBuyKRk1oi5tvNHW

## Modes

**Effects:** Dithers, Chroma, Depth, Halo, Decompressor, Scanline and Paint Lab (183 built-in looks). Open or drop an image,
pick a tool and look, tweak the auto-built Settings panel, set Mix, then:

- **Export**: full-size PNG.
- **Export layers**: each effect layer as its own PNG.
- **Batch folder**: every image in a folder, saved to `<folder>/Lab Studio/`.
- **Watch folder**: point it at the folder your drawing app exports to. Every new export renders straight into `Lab Studio/`.

**Print Lab:** Riso and screen-print separations from colour artwork.

- Pick 1-4 inks from the Riso library (approximate screen colours) and a paper. The app finds how much of each ink
  rebuilds every colour when the inks overprint (multiply), then screens each ink with the Dithers engine (dots with
  per-ink angles, or a dither).
- **Overprint proof** and **Plates** views. Checks warn about moiré-prone angles, too-fine LPI for the DPI, and screens
  that tend to fill in on Riso drums.
- **Export plates**: one greyscale PNG per ink (black = ink), with margins, registration marks and the ink name,
  plus `proof.png` and `print-notes.txt`. PNGs carry the DPI.

**Print Lab on shirts** (Print on: Shirt / DTF film), engine `src/garment.js`:

- **Shirt colour** (11 presets or your own) shows in the proof. Artwork in the shirt colour is left bare; **Knock out** sets
  how close a dark has to be.
- **Shirt** makes a **white underbase** plate first, only where the shirt is too dark for the artwork, then one plate per ink
  separated against that base. Strength, Angle, **Choke** (pulls the white in from the edge, only under ink, so plain white
  lettering keeps its shape) and **Trap** (spreads the lighter ink under a darker neighbour), both in points. "White only" is
  an ink set too. Films come out like the paper plates, in print order, black = ink.
- **DTF film** exports `dtf-artwork.png` (full colour, every pixel fully solid or fully clear) and `dtf-white.png` (choked
  white plate). Solid by default; a halftone screen lets the shirt show through shading. Not mirrored.
- Checks cover moiré, fabric-friendly LPI, choke that is off, too small or eats thin lines, and DTF dots under 0.5 mm.
- The colours assume transparent inks on white. Real plastisol is more opaque: test on a shirt.

**Pixel Lab (PX-12):** photos, artwork and 3D models to pixel art. Spec: https://claude.ai/artifact/4sTsPL3NPjJFFqG1jeJTwD

- **Image:** pick one of 17 looks (Game Boy, NES, PICO-8, C64, ZX Spectrum, CGA, MSX, 1-bit, Sweetie 16, Endesga 32,
  Auto palettes), then tune Size (width 8-512 px; Dominant colour / Average / Nearest downscale), Palette (14 built-in,
  Auto 2-64 colours by k-means, or a loaded .gpl / .hex / .pal / PNG strip), Match by colour (OKLab) or tone only,
  Dither (ordered 2x2 / 4x4 / 8x8, Floyd-Steinberg, Atkinson), Prepare (auto tone, brightness, contrast, saturation,
  background removal, alpha cut-off) and Clean up (lone pixels, pixel-perfect lines, outer / inner outline in the
  darkest colour, a darker shade of each edge (sel-out), or a picked colour).
- **3D model:** open a GLB / glTF; turntable of 1, 4, 8 or 16 directions, camera side / three-quarter / isometric (2:1) /
  top-down, light angle, toon steps, and an animation clip with frames per direction. All frames share one palette.
- **Export:** PNG at x1-x16 (nearest neighbour); for 3D a sprite sheet + TexturePacker "hash" JSON (Phaser and others).
  **Export pack:** x1 + scaled art, palette .gpl / .hex / .pal / swatch PNG, and every 3D frame on its own.
  Batch folder and Watch folder work in Pixel Lab too.
- **Pixel Lab 2.0:**
  - **Clip** source: a video (MP4 / MOV / WebM, through the built-in video player) or an animated GIF (WebCodecs
    ImageDecoder) becomes a pixel animation: Frames / sec, Max frames (up to 96), Start. One shared palette for all frames.
  - **Steady colours** (Clean up, 0-100): a pixel whose source colour is still close to last frame's colour keeps it, so
    flat areas stop flickering between two palette colours (`Pixel.pixelateFrames`).
  - **All animations** for 3D models with more than one clip: every clip and direction becomes a tagged row of one sheet.
  - Animations export an **animated GIF** (own encoder, loops), and Export pack adds **Aseprite JSON** (frame tags, frame
    durations) and a **Godot 4 SpriteFrames .tres** (one animation per tag) next to the TexturePacker JSON.

Engine: `src/pixel.js` (pure JS, no DOM). 3D: `renderer/model3d.mjs` (three.js 0.180, loaded through the import map).

**Proof** (Proof Lab PF-13): a signed process record for work made in other apps. Choose the folder your drawing
app saves to and press Start; every save becomes a step (images also keep a small snapshot). Finish picks the posted
image, signs the record and saves a `.proof` file. **Save process card** makes a share image; **Verify a .proof** opens
the offline Verify page. Details: [plugins/proof-lab/README.md](../../plugins/proof-lab/README.md).

## Develop

```
cd apps/lab-studio
npm install
npm start          # syncs engines/ from plugins/*/js and opens the app
npm test           # every look of every tool, separations, checks, sheets, PNG, Pixel Lab
```

`engines/` is generated by `tools/sync-engines.js` (same code as the Photoshop plugins); never edit it.

Headless check (container): `LS_SELFTEST=out.png [LS_IMAGE=file] [LS_MODE=effects|print|plates|pixel|proof] [LS_MODEL=model.glb] [LS_M3='{"directions":4,"frames":6}'] [LS_PRINT='{"on":"shirt","garment":"Navy"}'] [LS_TOOL=paint] [LS_LOOK=oil]
[LS_EXPORT=dir] [LS_BATCH=dir] [LS_WATCH=dir] xvfb-run -a npx electron . --no-sandbox` saves a screenshot and quits.

## Build

- Windows: GitHub Actions workflow "Lab Studio" uploads `lab-studio-windows` (zip).
- Mac: on a Mac, `npm ci && npm run dist:mac` makes arm64 + x64 zips in `dist/` (ad-hoc, unsigned: right-click > Open the first time).

## Not yet

Pixel Lab: a drawing canvas, AI upscaling, tile-map export, lit sprites (normal maps), video file export (GIF and sheets only).

Print Lab: a second highlight white, mixing opaque inks. Video and GIF export, PSD export, licence check (the selling plan's licence module is on hold).
