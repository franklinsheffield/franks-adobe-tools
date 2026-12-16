# Material Lab (ML-12)

One photo of a surface in, a full tileable PBR material out: albedo, normal, height, roughness, metallic and ambient
occlusion. Mac + Windows desktop app. Spec (gate 1, approved 2026-12-16): https://claude.ai/artifact/JMWQATZrELa8B5ivC97VEb

## Use

1. **Open photo** (or drop one): a surface shot straight on in even light. PNG, JPEG or WebP.
2. Pick a **Material look** (Stone, Brick, Concrete, Plaster, Wood, Bark, Soil, Sand, Fabric, Leather, Metal plate, Tiles).
3. Tune the cards: **Photo clean-up** (crop to square, make tileable, remove lighting, colour), **Height**, **Normal**,
   **Roughness**, **Metallic**, **Ambient occlusion**. Height is guessed from brightness: if gaps look raised, turn on Invert.
4. Check it: **Maps** grid, each map full size, **Tile 2x2** (seams), **Sphere** and **Lit tile** (drag to move the light).
5. **Export maps** for an app, at source size, 512, 1K, 2K or 4K. Height is always a 16-bit PNG. A `material.json` with
   the settings goes alongside.

| Target | Files | Normal |
| --- | --- | --- |
| Pixel Scape | albedo, normal, height, roughness, metallic, ao in `Documents/Pixel Scape/Library/Shaders/<name>/` (the **Send to Pixel Scape** button) | OpenGL |
| Blender / glTF | BaseColor, Normal, Height, Roughness, Metallic, AO, glTF_MetallicRoughness (G rough, B metal) | OpenGL |
| Unity | Albedo, Normal, MetallicSmoothness (A = 1 - roughness), Height, Occlusion | OpenGL |
| Unreal | BaseColor, Normal, ORM (R AO, G rough, B metal), Height | DirectX |
| Godot 4 | albedo, normal, orm, height | OpenGL |

**Batch folder** makes a material for every photo in a folder with the current settings, into `<folder>/Material Lab/`.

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
npm test        # 12 tests: looks, height, normals (GL / DX), tiling, de-lighting, dials, PNG 8/16, targets, Pixel Scape names, sphere, help text
```

Headless check: `ML_SELFTEST=out.png ML_IMAGE=photo.png [ML_LOOK=Brick] [ML_VIEW=maps|sphere|flat|tile|albedo|normal|height|rough|metal|ao]
[ML_EXPORT=dir ML_TARGET=unreal] [ML_DOCS=dir] [ML_BATCH=dir] xvfb-run -a npx electron . --no-sandbox` saves a screenshot and quits.

## Build

- Windows: GitHub Actions workflow "Material Lab" uploads `material-lab-windows` (zip).
- Mac: on a Mac, `npm ci && npm run dist:mac` makes arm64 + x64 zips in `dist/` (unsigned: right-click > Open the first time).

## 0.2 list

AI depth from a single photo, multi-photo (light direction) capture, a Material mode in Lab Studio, licence check.
