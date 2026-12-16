# Lab digital products: draft store listings (Gumroad)

Status: **drafts, not published.** Nothing goes on sale until Frank OKs it.
Files: `/mnt/project-files/product-packs/zips/` (upload these) and `/mnt/project-files/product-packs/store-images/`
(`*-cover.jpg` 1280x720 cover, `*-thumb.jpg` 600x600 thumbnail, contact sheets as extra gallery images).
Rebuild everything: `tools/products/build-all.sh <work dir> <release dir>` (about 3 minutes).

Rules followed (selling plan, Frank 2026-11-24): own-made only (Lab engines, our own 3D code, our own
ray-traced preview scene), brand-free, public Lab names, no Doron Supply product names, one licence
(`products/packs/LICENSE.txt`: commercial use OK, no resale or sharing of the files, no AI training).

## Proposed prices (need Frank's OK)

| Product | Zip | Price | Why |
|---|---|---|---|
| Lab Texture Kit Vol. 1 (70 files) | Lab-Texture-Kit-Vol1.zip | $15 | Texture + LUT packs of this size sell $12-25 |
| Lab Low-Poly 3D Kit Vol. 1 (10 models) | Lab-LowPoly-3D-Kit-Vol1.zip | $9 | Small kit; grows with Vol. 2 |
| Dithers Lab: Print Shop (24 looks) | Lab-Looks-Dithers-Print-Shop.zip | $7 | Add-on for plugin owners |
| Glow: Night Lights (20 looks) | Lab-Looks-Glow-Night-Lights.zip | $5 | Add-on |
| ASCII Lab: Terminal Colours (20 looks) | Lab-Looks-ASCII-Terminal-Colours.zip | $5 | Add-on |
| Chroma Lab: Metal Shop (20 looks) | Lab-Looks-Chroma-Metal-Shop.zip | $5 | Add-on |
| Lab Look Packs Bundle (84 looks) | Lab-Looks-Bundle.zip | $15 | 4 packs, save $7 |
| Lab Stream Pack (OBS) | Lab-Stream-Pack.zip | $19 | Live effects dock + screens + frames |
| Everything bundle (all of the above) | all zips | $45 | Gumroad bundle product |

Look packs need the matching plugin; say so in the first line (done below). Gumroad: set "Pay what you want"
off, licence keys off (packs are files, not software).

---

## 1. Lab Texture Kit Vol. 1
**Tagline:** Halftones, CRT overlays, film grain and 32 LUTs, rendered by the Lab effect engines.

70 print and screen textures made with the same engines as our Photoshop Lab plugins. Drop them on any artwork in any app.

- **24 halftone textures** (2048 px, transparent): round, line, diamond, hex, ellipse, cross-hatch, rings and wave screens, each as a gradient, radial and cloud field. Recolour in one click.
- **8 CRT overlays** (1920x1080): arcade, Trinitron, consumer TV, VHS, broadcast monitor, clean scanlines, green phosphor, amber terminal. Overlay or Soft Light blend.
- **6 seamless grain tiles** (1024 px): fine, medium and coarse, in mono and colour.
- **32 .cube LUTs**: 20 chrome and metal gradient maps (gold, rose gold, gunmetal, oil slick, holo foil...) and 12 riso-style duotones and tri-tones. Works in Premiere, Resolve, Photoshop, Affinity, OBS and CapCut desktop.

No plugin needed. Commercial licence included. Tags: halftone, texture, CRT, scanlines, grain, LUT, riso, retro, overlay.

## 2. Lab Low-Poly 3D Kit Vol. 1
**Tagline:** 10 original low-poly models, ready for Blender, game engines and the web.

Boulder, rock cluster, crystal cluster, pine tree, round tree, stone arch, unbranded CRT TV, sci-fi crate, terrain tile and floating island. Built from scratch in code: no scans, no third-party parts, nothing to credit.

- .glb (glTF 2.0) and .obj, with vertex colours: no textures to go missing.
- 84 to 18,050 triangles, 1 unit = 1 metre.
- Works in Blender, Godot, Unity, Unreal 5, three.js, Babylon, Spline.

Commercial licence, including inside your games. Tags: low poly, 3D, glb, gltf, game assets, stylised, nature, sci-fi.

## 3. Dithers Lab: Print Shop (look pack)
**Needs Dithers Lab 3.0 for Photoshop.**
**Tagline:** 24 print looks: riso, gig posters, newsprint, engraving and pixel art.

Riso duotones and three-drum prints with misregistration, screen-print posters, tabloid and fanzine photocopy, steel and copper engraving, cyanotype, sepia and four pixel palettes. Import once (Library > Import) and every look sits in your Mine list.

## 4. Glow: Night Lights (look pack)
**Needs Glow 4.0 for Photoshop.**
**Tagline:** 20 light looks: golden bloom, neon signs, star flares, VHS glitch and coloured haze.

Golden hour, silver screen, peach mist, cyber pink, arcade cyan, motel sign, stage star, blue flare streak, cathedral rays, VHS afterglow, data bloom, broken broadcast, rainbow leak, blood moon, ultraviolet and more.

## 5. ASCII Lab: Terminal Colours (look pack)
**Needs ASCII Lab 1.0 for Photoshop.**
**Tagline:** 20 colour looks for character art: terminals, gradients, photo mosaics and depth.

Cobalt console, rose terminal, white phosphor, binary ice, block graphics, toxic sweep, aurora, lava lamp, heat map, photo mosaics, sepia typewriter, navy blueprint and three depth looks.

## 6. Chroma Lab: Metal Shop (look pack)
**Needs Chroma Lab 3.0 for Photoshop.**
**Tagline:** 20 metal looks: steel, rose gold, bronze, oil slick, hologram and photo chrome.

12 gradient metals (brushed steel, rose gold, bronze idol, titanium blue, oil slick, anodised red, mercury, pewter, synth chrome, ice laser, acid foil, hologram sticker) and 8 Photo chrome looks that work on any photo, no shapes needed.

## 7. Lab Look Packs Bundle
All four look packs (84 looks) at a lower price. Needs the matching Lab plugins.

## 8. Lab Stream Pack (OBS)
**Tagline:** Live Lab effects for OBS, plus screens, webcam frames and overlays to match.

- **Lab Console dock 1.3**: 7 live effects (Dithers, Chroma, Depth, Glow, Decompressor, Scanline, ASCII), 120 looks, Motion controls (drift, pulse, reveal, morph), saved looks. Needs OBS 30+ and the free obs-shaderfilter plugin.
- **12 stream screens** (1920x1080): Starting Soon, Be Right Back, Thanks For Watching, Just Chatting, each in CRT, dither and glow styles.
- **5 neon webcam frames** with a transparent 16:9 hole.
- **8 CRT overlays**.

Use on any stream or video, monetised or not. Tags: OBS, stream overlay, Twitch, YouTube, CRT, retro, neon, shader.

---

## Known limits (say these if asked)
- Look previews are rendered on our own 3D test scene; results on photos differ.
- LUTs are gradient maps (they remap brightness to colour), so they replace colour rather than grade it gently. Lower opacity for subtle use.
- CRT overlays are 1080p; scale for 4K.
- The OBS dock needs the free third-party obs-shaderfilter plugin; we do not bundle it.
- Look-pack import was checked against the plugins' Library import format in code, not yet clicked through in Photoshop.
