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
| Lab Texture Kit Vol. 1 (140 files) | Lab-Texture-Kit-Vol1.zip | $19 | Texture + LUT packs of this size sell $15-30 |
| Lab Low-Poly 3D Kit Vol. 1 (30 models) | Lab-LowPoly-3D-Kit-Vol1.zip | $15 | Stylised low-poly kits of 20-40 models sell $10-25 |
| Lab Look Packs Bundle (84 looks, 4 packs) | Lab-Looks-Bundle.zip | $15 | Sold as one product; singles dropped (too small alone) |
| Lab Stream Pack (OBS) | Lab-Stream-Pack.zip | $19 | Live effects dock + screens + frames |
| Everything bundle (all of the above) | all zips | $45 | Gumroad bundle product |

Look packs need the matching plugin; say so in the first line (done below). They are also a good free extra for plugin buyers. Gumroad: set "Pay what you want"
off, licence keys off (packs are files, not software).

---

## 1. Lab Texture Kit Vol. 1
**Tagline:** 140 textures, overlays and LUTs: halftones, paper, light leaks, dust, CRT, grain and film looks.

140 print and screen assets made with the same engines as our Photoshop Lab plugins and our own generators. Drop them on any artwork in any app.

- **40 halftone textures** (2048 px, transparent): round, line, diamond, hex, ellipse, cross-hatch, rings and wave screens, each as gradient, radial, cloud, marble and vignette fields. Recolour in one click.
- **14 seamless paper tiles** (2048 px): newsprint, kraft, cotton rag, cold-press watercolour, riso cream, rice paper, cardboard, old ledger, charcoal black, blueprint, pink and mint sugar paper, grey board, photocopy.
- **12 light leaks** (1920x1080): amber, magenta, cyan, sunset, violet, red streak, gold dust, prism, teal-orange, pink mist, green fog, blue hour. Screen blend.
- **8 dust and scratch overlays** (1920x1080, transparent): light and heavy dust, hairs, vertical scratches, old film, specks, scuffs.
- **8 CRT overlays** (1920x1080): arcade, Trinitron, consumer TV, VHS, broadcast monitor, clean scanlines, green phosphor, amber terminal.
- **8 dither pattern tiles** (1024 px): Bayer 2/4/8, blue noise, lines, crosshatch, dot screen. Use as patterns or threshold maps.
- **6 seamless grain tiles** (1024 px): fine, medium and coarse, mono and colour.
- **44 .cube LUTs**: 12 film looks (teal-orange, bleach bypass, cross-process, faded film, warm print, cool night, sepia film, cyan print, infrared pink, matte pastel, hard mono, golden hour), 20 chrome and metal gradient maps, 12 riso-style duotones and tri-tones. Premiere, Resolve, Photoshop, Affinity, OBS, CapCut desktop.

No plugin needed. Commercial licence included. Tags: halftone, paper texture, light leak, dust, CRT, grain, LUT, film, riso, retro, overlay.

## 2. Lab Low-Poly 3D Kit Vol. 1
**Tagline:** 30 original low-poly models, ready for Blender, game engines and the web.

Nature (boulder, rock cluster, rock pillar, crystal cluster, pine, round tree, palm, bush, cactus, mushroom, mountain, cloud, terrain tile, floating island), props (barrel, wooden crate, sci-fi crate, fence, bench, street lamp, signpost, lantern, treasure chest, campfire, tent, stone well, stone arch) and sci-fi (unbranded CRT TV, satellite dish, ringed planet). Built from scratch in code: no scans, no third-party parts, nothing to credit.

- .glb (glTF 2.0) and .obj, with vertex colours: no textures to go missing.
- 9 to 18,050 triangles, 1 unit = about 1 metre.
- Works in Blender, Godot, Unity, Unreal 5, three.js, Babylon, Spline.

Commercial licence, including inside your games. Tags: low poly, 3D, glb, gltf, game assets, stylised, nature, props, sci-fi.

## Look packs (sold as one bundle)
### Dithers Lab: Print Shop
**Needs Dithers Lab 3.0 for Photoshop.**
**Tagline:** 24 print looks: riso, gig posters, newsprint, engraving and pixel art.

Riso duotones and three-drum prints with misregistration, screen-print posters, tabloid and fanzine photocopy, steel and copper engraving, cyanotype, sepia and four pixel palettes. Import once (Library > Import) and every look sits in your Mine list.

### Glow: Night Lights
**Needs Glow 4.0 for Photoshop.**
**Tagline:** 20 light looks: golden bloom, neon signs, star flares, VHS glitch and coloured haze.

Golden hour, silver screen, peach mist, cyber pink, arcade cyan, motel sign, stage star, blue flare streak, cathedral rays, VHS afterglow, data bloom, broken broadcast, rainbow leak, blood moon, ultraviolet and more.

### ASCII Lab: Terminal Colours
**Needs ASCII Lab 1.0 for Photoshop.**
**Tagline:** 20 colour looks for character art: terminals, gradients, photo mosaics and depth.

Cobalt console, rose terminal, white phosphor, binary ice, block graphics, toxic sweep, aurora, lava lamp, heat map, photo mosaics, sepia typewriter, navy blueprint and three depth looks.

### Chroma Lab: Metal Shop
**Needs Chroma Lab 3.0 for Photoshop.**
**Tagline:** 20 metal looks: steel, rose gold, bronze, oil slick, hologram and photo chrome.

12 gradient metals (brushed steel, rose gold, bronze idol, titanium blue, oil slick, anodised red, mercury, pewter, synth chrome, ice laser, acid foil, hologram sticker) and 8 Photo chrome looks that work on any photo, no shapes needed.

### Bundle listing
**Lab Look Packs Bundle.** All four look packs (84 looks) in one download. Each pack needs its matching Lab plugin.

## 3. Lab Stream Pack (OBS)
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
- Look-pack import tested in real Photoshop 2027 (Dithers Lab, 2026-12-16): 24 looks imported and applied.
- Paper, leak and dust textures are procedural (made from noise), not scanned.
