# Lab Console for OBS 1.1.1

Halo Lab fix: much less grain at the outer edge of the glow on big bright areas.

- Taps are now spread evenly over the radius and weighted to the Falloff curve, and each tap reads two points across its patch. Measured grain at the glow edge drops by about 40% (Dreamy look: 6.3 -> 3.7 on the bench).
- Dark pixels now skip the bright-pass maths, which pays back part of the extra reads. Halo costs about a third more GPU than 1.1.0; on a slow computer pick Quality: Fast.
- Looks, knobs and the dock are unchanged. Scanline Lab is unchanged.

Update: replace the dock files with the 1.1.1 zip and reload the dock. Clicking any Halo look swaps the new shader into an existing Halo filter (same place, knobs kept). Without the dock, load `shaders/halo-lab.shader` again in the filter settings.
