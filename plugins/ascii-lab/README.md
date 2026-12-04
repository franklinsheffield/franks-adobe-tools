# ASCII Lab

Photo or typed phrase to coloured ASCII art in any font. (UXP panel, Photoshop 24.4+.) Code AL-11, neon lime #c8ff2e.

- **Characters:** Source Photo / Phrase, 20 ASCII 3.0 algorithms + Poem, built-in pixel fonts or any installed font, Size 4-96 px, Spacing, Character set, Contrast, Density, Headroom, Edge glyphs, Invert.
- **Installed fonts:** press Installed fonts (Mono only by default, search box). The first time a font is used Photoshop draws its characters once in a hidden document; the glyph sheet is cached in the plugin's data folder.
- **Phrase:** Poem writes your phrase across the picture in reading order (Repeat, Keep line breaks, letters by Size or Brightness). Source Phrase sets the phrase big as the picture (Big type font, Align, Soften, Photo behind).
- **Colour map:** every character one colour from a gradient, by Tone, Depth, Centre, Across, Photo, Palette (nearest gradient colour), Random or Order, plus a second driver mixed in. Steps 2-12 put each band on its own layer; Overlap bands lets neighbouring bands overlap (Lighten). Glow and Background characters finish the look. Paper: black, white, colour, none or the photo.

All ASCII lives here (2026-12-04): Dithers Lab no longer has an ASCII mode. Its Palette match and Gradient bands carried over as the Palette driver and Overlap bands. ASCII Lab is also its own tool in Lab Studio and its own filter in the OBS Lab Console.

Apply adds a group "ASCII Lab - <look>" with a Paper layer and the Glyphs layer(s). One Cmd+Z undoes it.
