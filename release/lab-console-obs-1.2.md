# Lab Console for OBS 1.2 (update notes)

Speed update, after a Dithers Lab test froze OBS on a 4K camera.

- **1080p work size**: on sources taller than 1080 (4K cameras) the dock wraps the Lab filters between two OBS Scaling filters ("Lab · 1080p" first, "Lab · full size" last). Effects run on 4x fewer pixels; the source keeps its size. Pixel-style effects (Dithers, Decompressor, Scanline) scale back with sharp pixels, the rest smoothly. Toggle: *Run effects at 1080p on bigger sources* (on by default). Removing the last Lab filter removes the two scaling filters.
- **Quality** on Dithers, Chroma, Depth and Decompressor: Fast / Balanced (default) / High.
  - Dithers: Smooth looks blend 4 cells (Balanced) or 9 (High); Fast skips smoothing. Line-art blur off in Fast.
  - Chroma: 5-tap blur in Fast instead of 13.
  - Depth: Auto range samples a 3x3 / 4x4 / 6x6 grid; Fast uses the light blur.
  - Decompressor: JPEG keeps the lowest 4x4 / 6x6 / 8x8 frequencies; pixel sort marches 16 / 32 / 48 steps.
