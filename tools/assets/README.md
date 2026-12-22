# Asset recipes

3D props written as short recipes on top of Pixel Scape's modelling core (`plugins/worlds-brew/js/polymesh.js`, `modifiers.js`).
Everything here is our own work: no downloaded models, logos or brand names.

The first set covers the industries and vibes with the fewest models in the web library (counted 2026-12-22 in
`web-pipeline-kit` `public/library/models.json`):

| Industry (id) | Models before | New props |
|---|---:|---|
| `mortgage` | 1 | house key and fob, yard sign, house on coins, loan clipboard |
| `cleaning-restoration` | 2 | spray bottle, mop bucket, air mover, folding floor sign |
| `medical` | 7 | stethoscope, prescription bottle, exam table, microscope |
| `accounting` | 8 | desk calculator, filing cabinet, receipt printer, ledgers |
| `medspa` | 17 | serum dropper, cream jar, treatment bed, magnifier lamp |
| `dental` | 22 | molar, dental chair, toothbrush cup, instrument tray |

Each prop comes in its everyday colours and in the six thinnest vibes: Y2K (11), maximalist (21), ethereal (40), vaporwave (46), art deco (48), Swiss (65).

## Use

```
npm ci                                                      # once: brings in manifold-3d (Apache 2.0)
node tools/assets/build.js out                              # 168 .glb files and catalog.json, in about ten seconds
node tools/assets/build.js out only=tooth looks=natural     # one asset, one look
xvfb-run -a node tools/assets/render.js heroes out/renders app=/path/to/apps/worlds-brew-app      # group pictures, in the real app
xvfb-run -a node tools/assets/render.js sheet out/renders only=tooth part=1/3                     # single pictures; part splits the work
```

The build stops with a list if a part is not a closed solid or an asset is over 60,000 triangles. `render.js` needs Pixel Scape 0.18 or
newer with `npm ci && npm run sync` done in the app folder. It uses the app's GPU Final render. Software graphics (a cloud container) can lose a picture; it restarts the app and tries again, and names what it could not render. The Cinema render comes out black there.

## Files

| File | What |
|---|---|
| `kit.js` | shapes (rounded boxes, turned shapes, plates, tubes, cushions), booleans, and `Kit`, which collects parts by material slot |
| `recipes/*.js` | one file for each industry; ids match the web library |
| `looks.js` | what every material slot looks like in each vibe, from the library's palettes |
| `glb.js` | writes one `.glb` (glTF 2.0, metres, y up, one piece for each material) |
| `build.js`, `render.js`, `shots.js` | checks and export, photographs, and what is photographed |

To add an asset, add a recipe that puts parts in the slots `body alt accent metal dark glass fill paper pad glow`. All looks then work on it.
