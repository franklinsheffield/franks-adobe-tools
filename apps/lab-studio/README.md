# Lab Studio 2.4 (LS-11)

The Lab effects as a standalone desktop app (Mac + Windows), for artists who work in Affinity, Procreate, Krita or
Clip Studio and can't run Photoshop plugins. Spec: https://claude.ai/artifact/BXxogwPBuyKRk1oi5tvNHW

**AI depth:** Depth, ASCII's depth colours, Illusion and Scanline's Lidar read near and far from the picture itself (**Depth > Source > AI depth**) instead of
from brightness. The model (50 MB) downloads once, then works offline; pictures are never uploaded. Without it those effects use brightness and the status
line says so. Clips keep one near and far from start to end and are steadied from frame to frame. **Show the depth map** turns the effect into the map itself,
so Export saves it as a picture or video: in Photoshop use it as the *Depth layer*; in After Effects, Premiere Pro and OBS put Depth or Scanline on the
exported map, where bright is near. Engine, scores and licences: `shared/depth-ai/README.md`. Check: `tests/depth-ui.js`.

## Modes

**Effects:** Dithers, Chroma, Depth, Glow, Decompressor, Scanline, Paint, ASCII and Illusion Lab (225 built-in looks). Open or drop an image,
pick a tool and look, tweak the auto-built Settings panel, set Blend and Mix, then:

- **Export**: the format picked under Export settings.
- **Export layers**: each effect layer as its own PNG.
- **Batch folder**: every image in a folder, saved to `<folder>/Lab Studio/`.
- **Watch folder**: point it at the folder your drawing app exports to. Every new export renders straight into `Lab Studio/`.

New in 2.4:

- **Opens more files**: TIFF, SVG, BMP and AVIF as well; on a Mac also HEIC and PSD (the flattened picture). A file that does not
  open says why.
- **Transparent artwork stays transparent** in PNG, WebP and TIFF (also batch, watch, sprite sheets and numbered PNGs). Switch
  Transparent off under Export settings to put it on white. JPEG and video have no transparency.
- **Continue**: the last picture, its effects and settings are kept while you work; the button on the empty screen brings them back.
  **Try a sample** opens a picture to play with.
- **Full-size work runs in the background**: the window keeps responding, and the Export button turns into **Stop export**. Closing the app
  during an export or a batch asks first.
- **Batch folder** has a Stop button, keeps `photo.png` and `photo.jpg` apart, and names the files it could not save.
- Stop during a preview keeps the frame that was on screen, so exporting a picture gives that frame.
- 3D models open in the built app again (earlier built copies were missing the loader).
- Runs on Electron 45. It needs macOS 13 or later, or 64-bit Windows 10 or later.
- An app menu with shortcuts (Open, Open Recent, Export, Undo, the four tabs), and one window instead of a second copy of the app.

New in 2.3:

- **Print Lab prints on shirts**: a white underbase with choke and trap for screen print, and DTF film files. See Print Lab below.
  **Not yet tested on real film or fabric.** Print a test piece first.
- Transparent artwork keeps its edge colours when it is resized (hidden black no longer darkens them).
- **Films and pictures from Pixel Scape** open here, and update in place with the effects kept when they are sent again.
  **Send to Mosh Lab** passes the film on with its effects. See `shared/lab-link/README.md`.

New in 2.2:

- **Mask on every effect**: bright, dark, middle, colour, strong colours, detailed or smooth areas, oval, box, gradient, stripes,
  a mask picture, or paint one by hand. Masks read the original picture. Show mask tints what is left alone.
- **Tone and colour**: 18 dials and Invert, once before the effects (Prepare) and once after them (Finish).
- **Stacks up to 16 effects.** Every dial takes a typed value; double-click its name to reset it.
- **Surprise me / 9 variations**: new settings, looks or whole stacks, drawn from the values the built-in looks use.
- **Moving dials**: `~` beside a dial makes it travel to a second value and back (7 movements, repeats, offset). Works on every number and
  colour of an effect, its Mix and its mask. Not on the tone cards. Loop length 0.5 to 20 s, 8 to 60 frames per second.
- **Video and GIF clips** (MP4, MOV, WebM, GIF) go through the whole stack. In Effects mode they open here; in Pixel Lab mode, there.
- **Export**: PNG, JPEG, WebP, TIFF at 25 to 400%; MP4, WebM, GIF, numbered PNGs or a sprite sheet with JSON for clips and moving
  dials, with first and last frame. MP4 and WebM keep the clip's sound. Batch folder uses the picture format (PNG when an animation is picked).
- **View**: Fit, 100, 200, 400%, a before / after split to drag, and four preview sizes. 100% is one preview pixel per screen
  pixel; pick a sharper Preview to see more detail.

New in 2.1:

- **Effect stack**: several effects on one picture, each working on the result of the one above. Add, copy, remove, reorder
  or switch off a step; every step has its own look, settings, Blend mode and Mix. Batch and Watch folder use the whole stack.
- **Undo / Redo**: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z (or Ctrl+Y), or the two buttons at the top. One drag is one step, 200 steps.
  Pixel Lab settings that read a clip or model again (frames, start) are not undo steps.
- **My looks**: save one effect, a whole stack, a Print Lab setup or a Pixel Lab look under a name; export and import them as a JSON file. Looks exported from the
  Photoshop panels can be imported too (the app works out which tool they belong to). Colour Deck and switched-off cards
  exist only in Photoshop, so those parts are left out and the app says so.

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
- **Not yet tested on real film or fabric.** The colours assume transparent inks on white; real plastisol is more opaque.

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

Files: `src/tone.js`, `src/mask.js`, `src/motion.js`, `src/vary.js`, `src/formats.js` (pure JS), `src/clip.js` (WebCodecs through
Mediabunny), `renderer/dials.js` (dial rows), `renderer/fxplus.js` (these panels),
`src/files.js` (which files open, names of saved files), `renderer/decode.js` (opening pictures), `renderer/render.js` + `render-worker.js` (full-size
renders in the background), `renderer/session.js` (Continue), `src/menu.js` (app menu).

The sample picture is the Cosmic Cliffs in the Carina Nebula. Credit: NASA, ESA, CSA, STScI. TIFF files are read with utif2 (MIT).

## Develop

```
cd apps/lab-studio
npm install
npm start          # syncs engines/ from plugins/*/js and opens the app
npm test           # every look of every tool, separations, checks, sheets, PNG, Pixel Lab
node tests/ui-tests.js   # the real app, hidden, used like a person would (needs Playwright; on Linux put xvfb-run -a in front)
```

Undo and My looks come from `shared/lab-state/`; edit there and run `node tools/sync-lab-state.js` (repo root).

`engines/` is generated by `tools/sync-engines.js` (same code as the Photoshop plugins); never edit it.

Headless check (container): `LS_SELFTEST=out.png [LS_IMAGE=file] [LS_MODE=effects|print|plates|pixel|proof] [LS_MODEL=model.glb] [LS_M3='{"directions":4,"frames":6}'] [LS_PRINT='{"on":"shirt","garment":"Navy"}'] [LS_TOOL=paint] [LS_LOOK=oil]
[LS_EXPORT=dir] [LS_BATCH=dir] [LS_WATCH=dir] xvfb-run -a npx electron . --no-sandbox` saves a screenshot and quits.
`LS_STATE=1` also checks undo, My looks and the stack; set `LS_USERDATA=dir` with it so your own saved looks are not touched.
`LS_MAX=dir [LS_CLIP=video or gif]` checks masks, tone, variations, motion, clips and every export format, and writes the files to `dir`.

## Build

- Windows: GitHub Actions workflow "Lab Studio" uploads `lab-studio-windows` (zip).
- Mac: on a Mac, `npm ci && npm run dist:mac` makes arm64 + x64 zips in `dist/` (ad-hoc, unsigned: right-click > Open the first time).

## Not yet

Pixel Lab: a drawing canvas, AI upscaling, tile-map export, lit sprites (normal maps), video file export (GIF and sheets only).

Print Lab: a second highlight white, mixing opaque inks. Video and GIF export, PSD export, licence check (the selling plan's licence module is on hold).
