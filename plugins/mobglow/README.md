# Glow 4.0 (was Mobglow / Halo Lab)

Glow, neon, shine, glitch and chromatic light over the untouched original. (UXP panel, Photoshop 24.4+.)
Plugin id `com.franks.mobglow` is unchanged, so installs and saved settings carry over.

Install: double-click `dist/mobglow-4.0.0.ccx`, then open Plugins > Glow.

1. Pick a look: 26 looks in 6 styles.
   - **Glow:** Glow, Dreamy, Soft Portrait, Blue Hour, Rose Haze, Film Halation, Spotlight
   - **Neon:** Neon Bloom, Neon Tubes, Neon Edges, Acid Green, Violet Night
   - **Shine:** Six Point, Anamorphic, Light Rays, Warm Streak, Clean Sparkle
   - **Glitch:** Glitch Glow, RGB Tear, Pixel Burst
   - **Chromatic:** Prism, Spectrum Leak
   - **Haze:** Ember, Moonlit, Pro Mist, Warm Haze
2. **Glow card:** Radius, Strength (0-1000), Threshold (absolute, 0 = everything glows, 1 = only white), Threshold falloff (Soft / Medium / Hard), Cutoff (highlight cutoff), Hi Fade (highlight fade), Saturation, Color. Advanced: Hot Core, Gamma, Spread.
   - Image key: glow from the flattened image or the active layer.
   - Eyedropper key: click it, then click the preview to take the glow colour.
   - Brush key: after a Render, adds a mask to the Glow layer and picks the Brush tool.
3. **Light Key:** Brightness or Light colour; Key colour limits the glow to one hue.
4. **Shine:** Star (4/6/8 points), Streak (anamorphic) or Rays (from a centre point). Lights sets how many lights shine.
5. **Chromatic:** colour fringes on the glow: R-B, R-G, G-B or Spectrum, along a line or out from the centre.
6. **Glitch:** shifted bands, RGB split, pixel blocks, flare bars, scan lines; Seed gives a new layout.
7. **Mist** and **Spotlight:** fog by distance, and a lit pool with a beam. Both use the Depth source card (Select Subject or a depth layer). Keep Darks (Glow, advanced) holds the glow out of shadows.
8. **Finish:** Grain, Darken background, and Glow layer: Over image (Screen) or Glow alone (transparent, Linear Dodge).
9. Render. A new group "<layer> - Glow - <look>" holds Glitch (if on), Background darken (if used) and Glow. One Cmd+Z undoes it.

Notes
- 3.0 looks you saved still load, but 3.0 Threshold was relative to the brightest lights, so they look different. Set Threshold again.
- After Effects, Premiere, OBS and Lab Studio still run the 3.0 glow (frozen in `ports/halo-3/`) until the 4.0 port.
