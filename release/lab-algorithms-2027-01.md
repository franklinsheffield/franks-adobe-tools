# Lab engines, January 2027: better output

Same looks, same controls, better pictures. Saved looks load unchanged; they render differently because the engines improved.

## Glow
- Lit areas keep their colour and drawing instead of washing out to white. New **Keep Detail** slider (advanced, 60): 0 lets the glow cover everything, as before.
- A red light stays red at any strength. Clipped lamps now outshine white paper and cloth.
- Cleaner Hard edge, separate tapered stars, fine anamorphic streaks, smooth rays, no steps when Radius moves, no banding in dark skies.

## Paint
- Strokes stop at the edge of the shape they paint. New **Edge control** slider (advanced, 60).
- Big calm strokes on flat areas, small ones on detail, and strokes follow the nearest forms instead of random swirls.
- Impressionism uses warm beside cool dabs that mix back to the photo. Watercolour has a detail glaze and hard drying edges. Alcohol Ink has tide lines and drawn metal veins. Stencils are cut cleanly with no crumbs. Pastel tooth is finer.

## Chroma, Decompressor, Dithers
- Sky-and-ground Chroma looks on a full photo turn the photo into coloured metal (it came out grey).
- Datamosh slides patches of the picture together and keeps it readable.
- Concentric rings draws rings around the picture's centre. Angle slides the rings.

## Chroma: solid 3D objects
- A target becomes one round, solid piece of metal instead of a flat shape with a bevelled edge. New dials: **3D shape** and **Photo detail**. Subject Chrome now reflects a studio instead of a brown and blue horizon; Subject Gold and Subject Black Mirror are new.
- Lab Studio: **Target object** in the Mask card finds the main subject or the object you click, follows it through a video, and can remove the background. Works for every effect; for Chroma a depth map shapes the metal.
- Photoshop: **Use my selection** makes any selection the target, **Remove it** drops the background, and **Solid** builds the body from a cut-out layer.
- After Effects and Premiere: Build from > **Solid object (3D)** does the same for a layer with transparency (for example after Roto Brush). They have no depth map and no dials for 3D shape and Photo detail yet.

## Where
- Photoshop and Lab Studio: everything.
- After Effects and Premiere: everything except Glow's newer Photoshop controls. Their Glow stays on the 3.0 looks and controls and gets the new colour handling. Edge control has no slider there yet and stays at 60.
- OBS: Glow colour handling, Datamosh and rings. OBS has no Paint.
- After Effects and Premiere need new builds before the change shows.
