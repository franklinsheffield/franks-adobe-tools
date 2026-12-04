# Glow 4.0 (was Halo Lab / Mobglow)

Rework from Frank's reference images (Board Room playtest, 03/12/2026). Photoshop plugin; plugin id `com.franks.mobglow` unchanged, so it installs over Halo Lab and keeps your settings.

## Why
3.0 measured Threshold against the picture's brightest lights, so dark pictures barely glowed and mid-tones could never glow.

## New
- **Threshold is absolute (0 to 1)**, with Threshold falloff Soft / Medium / Hard. Low values light up the whole subject (Haze looks).
- **Cutoff** (highlight cutoff), **Hi Fade** (highlight fade), **Hot Core** (white neon cores), Strength up to 1000.
- **Shine card:** Star glints (4/6/8 points, Lights sets how many), anamorphic Streak, or light Rays from a centre point.
- **Chromatic card:** colour fringes on the glow: R-B, R-G, G-B or Spectrum, along a line or out from the centre, with blur.
- **Glitch card:** shifted bands, RGB split, pixel blocks, flare bars, scan lines; Seed gives a new layout. Adds a Glitch layer under the Glow.
- **Glow alone** output: only the glow, on a transparent layer in Linear Dodge (Add).
- **25 looks in 6 styles:** Glow, Neon, Shine, Glitch, Chromatic, Haze.

## Notes
- Saved 3.0 looks still load, but their Threshold meant something else; set it again.
- Lab Studio gets Glow 4.0 (all 25 looks). After Effects, Premiere and OBS keep the 3.0 glow (frozen in `ports/halo-3/`) until the 4.0 port.

Install: double-click `dist/mobglow-4.0.0.ccx`, then Plugins > Glow.
