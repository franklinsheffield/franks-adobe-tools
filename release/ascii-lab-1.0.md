# ASCII Lab 1.0 (2026-12-04)

New Photoshop plugin, AL-11. Every ASCII mode in the suite now lives here (Frank, 2026-12-04: "all ASCII should be its own plugin now").

## What's new
- **Characters:** Photo or Phrase source, 20 ASCII algorithms plus Poem, size 4-96 px, spacing, character sets, contrast, density, headroom, edge glyphs, invert.
- **Any font:** built-in pixel fonts or any installed font (Mono only switch, search). Photoshop draws the font once and the plugin caches it.
- **Phrase as image:** Poem mode and big-type Phrase mode.
- **Colour map:** one colour per character by Tone, Depth, Centre, Across, Photo, Random, Order or Palette (nearest gradient stop), a second driver mixed in, Steps with optional Overlap bands.
- 14 looks, hover help on every control.

## Moved out of other tools
- **Dithers Lab:** the ASCII engine and its 7 ASCII looks are removed (45 looks remain). Saved Dithers looks that used ASCII open as Halftone with a note pointing to ASCII Lab.
- **Lab Studio:** ASCII Lab added as its own tool.
- **OBS Lab Console:** new live ASCII Lab filter (11 looks); ASCII removed from the Dithers filter.
- After Effects and Premiere keep their 3.0 Dithers ASCII for now.

## Tested
- `npm test` passes.
- Mac, Photoshop 2027: the panel, preview, look browser, installed fonts (Menlo Bold) and Apply to document all work. Two bugs found in that test are fixed: blank installed-font sheets and duplicate font names in the list.
