# Lab Console for OBS 1.1 (update notes)

New: four more Lab effects in OBS, so the dock now has all six (Dithers, Chroma, Depth, Halo, Decompressor, Scanline).

- **Dithers Lab shader**: halftone screens (11 shapes), Bayer, cluster, blue-noise and line-art dithers, ASCII (6 glyph sets, picture or ramp colour, text halftone), Modulation and Pattern tiles, mono / tonal / CMYK / RGB / palette colour, dot gain, misregistration, distress, live boil and crawl. 50 looks from Photoshop.
- **Chroma Lab shader**: classic liquid chrome and photo chrome, metal / sky / ground gradients, relief, bands, bloom, grain, live shimmer and wave drift. 11 looks.
- **Depth Lab shader**: 7 styles (contours, terraces, relief, ridges, heat, anaglyph, haze), Auto range, live ridge scroll. 22 looks.
- **Decompressor Lab shader**: real 8x8 DCT JPEG with chroma subsampling, generations, deep fry, datamosh, pixel sort, fax, bit crush, live glitch speed. 12 looks.
- **Dock**: six effect tiles (3 per row, Lab order and icons), long option lists as dropdowns, gradient positions set by looks only.
- Looks are generated from the Photoshop presets, so names and numbers match.

Approximations (live video has no Photoshop tools): Depth from brightness or floor + brightness, not Select Subject; error-diffusion dithers use Diffuse (live) blue noise; DTF dither looks and Chroma Shape/Subject looks stay in Photoshop; Decompressor generations, datamosh and pixel sort are approximated.

Tested: all 95 new looks rendered on a WebGL bench and compared side by side with the Photoshop engine; dock checked in a headless browser; `npm test` OBS checks pass.
