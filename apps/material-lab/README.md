# Material Lab 2.2 (ML-14)

One photo of a surface in, a full tileable PBR material out: albedo, normal, height, roughness, metallic and ambient
occlusion, plus curvature (2.0). Mac + Windows desktop app. Spec (gate 1, approved 2026-12-16): https://claude.ai/artifact/JMWQATZrELa8B5ivC97VEb

## Use

1. **Open photo** (or drop one): a surface shot straight on in even light. PNG, JPEG or WebP.
2. Pick a **Material look** (Stone, Brick, Concrete, Plaster, Wood, Bark, Soil, Sand, Fabric, Leather, Metal plate, Tiles).
3. Tune the cards: **Photo clean-up** (crop to square, make tileable, break up repeats, remove lighting, remove shine, even out colour, colour), **Height**, **Normal**,
   **Roughness**, **Metallic**, **Ambient occlusion**, **Curvature**. **Height from** Brightness is a quick guess (if gaps look raised, turn on Invert); **AI depth** works out the real shapes, see below.
4. Check it: **Maps** grid, each map full size, **Tile 3x3** (seams and repeats; the status bar shows a seam score, 1.0 = invisible), **Sphere** and **Lit tile** (drag to move the light).
5. **Export maps** for an app, at source size, 512, 1K, 2K or 4K. Height is always a 16-bit PNG. A `material.json` with
   the settings goes alongside.

| Target | Files | Normal |
| --- | --- | --- |
| Pixel Scape | albedo, normal, height, roughness, metallic, ao in `Documents/Pixel Scape/Library/Shaders/<name>/` (the **Send to Pixel Scape** button) | OpenGL |
| Blender / glTF | BaseColor, Normal, Height, Roughness, Metallic, AO, Curvature, glTF_MetallicRoughness (G rough, B metal) | OpenGL |
| Unity (URP) | Albedo, Normal, MetallicSmoothness (A = 1 - roughness), Height, Occlusion, Curvature |
| Unity HDRP | BaseMap, Normal, MaskMap (R metal, G AO, B detail mask, A smoothness), Height, Curvature | OpenGL |
| Unreal | BaseColor, Normal, ORM (R AO, G rough, B metal), Height, Curvature | DirectX |
| Godot 4 | albedo, normal, orm, height, curvature | OpenGL |

**Batch folder** makes a material for every photo in a folder with the current settings, into `<folder>/Material Lab/`.

## New in 2.2

- **Straighten and frame**: drag four corners in the **Photo** view onto a flat square, or use turn, rotate, lean, zoom,
  move and mirror. It belongs to the photo: looks keep it, a batch uses the dials but not the corners.
- **Age and weather**: cracks, scratches, worn edges (or bare metal), rust, dirt, moss, snow and water. Each one changes
  colour, height, roughness and metal together, and still tiles. For dirt, moss and snow, Amount is the share covered.
- **Colour** (hue, warmth, contrast, tint, patchy tone, shaded cracks), **levels** for height, **output limits** for
  roughness, fine grain and red flip for normals.
- **Glow**, **cut-out** and **wear mask** maps. Engine targets write them only when the material uses them.
- **Surprise me** and **9 variations**, with a wildness dial. Click the one you like; undo works.
- Every dial has a box for an exact value; double-click its name to reset it.
- **3D view**: sphere, cube, cylinder, floor; turn it, repeat, light strength and real depth.
- **Six more targets**: Roblox, Minecraft (LabPBR), specular / gloss, every map, one 3D model (.glb), and **custom packing**
  (up to 12 files, any map in any channel, 8 or 16-bit). Export sizes from 16 to 4096.
- Fixed: the "Break up repeats" pattern came out different in the export than in the preview.

## New in 2.1

- **Undo / Redo**: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z (or Ctrl+Y), or the two buttons at the top. One drag is one step, 200 steps.
- **My looks**: save the settings of every card under a name, and export or import them as a JSON file.

## New in 2.0

- **Remove shine**: pulls glare and flash hotspots down to their surroundings, so shine comes from the roughness map.
- **Even out colour**: removes big colour blotches (damp patches, tint drift) that make tiling obvious.
- **Break up repeats** + **Repeat pattern**: mixes in a shifted copy through a soft random mask; still tiles. Best on
  stone, soil, sand, bark; it can break the lines of bricks and tiles.
- **Tile 3x3** view and a seam score in the status bar.
- **Curvature** map (edges light, cavities dark) for wear and dirt masks; in every engine export.
- **Unity HDRP** target with a packed MaskMap.

## AI depth

**Height > Height from > AI depth** gets the shapes from a depth model on this computer and adds the fine detail from
brightness. It also works out whether light parts are high or low, so light mortar no longer comes out raised. Photos are
never uploaded. The first use downloads the model once (50 MB, checked against a pinned checksum); after that it works offline.
Each photo is read once (a few seconds), then every dial and export reuses it. If it can't run, the app says why and goes
back to Brightness.

- Model: Depth Anything V2 **Small**, code and weights Apache-2.0, so it can ship in a paid app. Base, Large and Giant are
  non-commercial: never swap them in. Notices: `THIRD-PARTY.md`.
- Checked on 14 ambientCG scans kept out of the tuning, relit from one side like a photo: match with the true height map
  0.35, against 0.25 for brightness (1.0 = perfect), better on 10 of 14. On the flat, shadow-free scan colours: 0.25 against
  0.21, better on 8 of 14. Best on brick, stone, roof tiles and wicker. Little or no gain on fine flat surfaces (bark, gravel,
  concrete, wood floors, smooth leather), so Brightness stays the default.
- 2027-01: the shared depth engine (`shared/depth-ai/README.md`) reads each photo twice, coarse and fine. Match with the true height
  on 8 scans, lit from one side: 0.40, was 0.27 with the single reading. Hexagon paving no longer comes out upside down.
- `src/depth.js` (crop and clean-up), `src/depth-ai/` (copy of `shared/depth-ai/`: reading, download, its own process), `depthHeight` in `src/material.js` (removes the model's false bowl shape, then blends).
- Headless: `ML_MODELS=dir` sets the model folder, `ML_SET='{"height":{"from":"AI depth"}}'` turns it on.

- With **Straighten and frame**, the model reads the framed photo, so shapes and colours stay lined up.

Not in the app: multi-light capture. Pixel Scape's folder is unchanged.

**Send to Pixel Scape** also writes a linked item (`shared/lab-link/README.md`): change the material, send again, and every object that
wears it updates. **Reopen sent** opens a material you sent before with its photo and settings.

## How it works

`src/material.js` (pure JS, no DOM): centre-square crop and resample; remove lighting (divide out a wide blur of the
brightness); make tileable (edges blended with the half-offset copy); height from three detail bands of brightness,
stretched 1-99 %; Sobel normals from height (OpenGL, green up); roughness from brightness and height; metallic off / flat /
masked; AO from how far each point sits below its neighbourhood. Blurs wrap around when tiling is on, so every map tiles.
`src/sphere.js` lights the preview (GGX + Lambert). `src/targets.js` packs and names files. `src/png.js` writes 8 / 16-bit PNG.

Checked against ambientCG (CC0) scans: normals built from their height maps match their OpenGL normal maps (r 0.9+ on
bricks, fabric, ground). Height from a colour photo is a guess, as in every single-photo tool.

## Develop

```
cd apps/material-lab
npm install
npm start
npm test        # AI depth, 2.2 layers, framing, packing, GLB, shapes, and: looks, height, normals (GL / DX), tiling, de-lighting, dials, PNG 8/16, targets, Pixel Scape names, sphere, help text
```

Runs on Electron 45. It needs macOS 13 or later, or 64-bit Windows 10 or later.

Check the real app, from source or as a built copy, with no window: `node tests/built-apps.js material` from the repository root
(put `xvfb-run -a` in front on Linux; `APP=<path to the built program>` tests a built copy. Do that after every packaging change).

Headless check: `ML_SELFTEST=out.png ML_IMAGE=photo.png [ML_LOOK=Brick] [ML_VIEW=maps|sphere|flat|tile|albedo|normal|height|rough|metal|ao]
[ML_EXPORT=dir ML_TARGET=unreal] [ML_DOCS=dir] [ML_BATCH=dir] xvfb-run -a npx electron . --no-sandbox` saves a screenshot and quits.

`ML_STATE=1` also checks undo and My looks; set `ML_USERDATA=dir` with it so your own saved looks are not touched.
`ML_MAX=dir` checks the 2.2 controls and writes every export target into `dir`.
Undo and My looks come from `shared/lab-state/`; edit there and run `node tools/sync-lab-state.js` (repo root).

## Build

- Windows: GitHub Actions workflow "Material Lab" uploads `material-lab-windows` (zip).
- Mac: on a Mac, `npm ci && npm run dist:mac` makes arm64 + x64 zips in `dist/` (unsigned: right-click > Open the first time).

## 0.2 list

Multi-photo (light direction) capture, a Material mode in Lab Studio, licence check.
