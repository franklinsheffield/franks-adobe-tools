# Illusion Lab 1.0 (2026-12-21)

New tool, IL-18: optical illusions made from a photo. In Lab Studio (Effects) and as a Photoshop panel.

- **8 illusions, 23 looks:** Swell, Bulge, Turn, Float, Fill in, Afterimage, Magic 3D, Endless.
- Pattern sizes are counts, so a small preview and a full-size print show the same design.
- Lab Studio hides settings the chosen illusion does not use.

## Tested
- Engine tests check each illusion's working part, for example the hidden 3D shape is matched back out of the picture.
- Lab Studio run headless on Linux. The Photoshop panel is tested with the simulated host only, not in real Photoshop.

## Not in this version
- Lab Studio has no depth map, so Swell, Bulge, Float and Magic 3D treat bright areas as near. Material Lab's AI depth could feed them later.
- After Effects, Premiere and OBS versions, moving output, and impossible shapes.
