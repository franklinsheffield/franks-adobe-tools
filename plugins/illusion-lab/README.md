# Illusion Lab 1.0 (IL-18)

Optical illusions made from a photo. Photoshop panel (24.4+) and a tool in Lab Studio, from one engine (`js/engine.js`).

| Style | What you see | How it works |
|---|---|---|
| Swell | The subject rises out of flat stripes or rings | Stripe position pushed by depth |
| Bulge | A grid of discs swells over the subject | The grid is enlarged where depth is near, without folding |
| Turn | Still wheels seem to rotate | Peripheral drift: dark, shade, light, tint in that order |
| Float | The subject slides over its background | Ouchi illusion: crossed check patterns |
| Fill in | A grey photo looks coloured | Only thin lines or dots carry (boosted) colour |
| After | A grey photo flashes into colour | Colour afterimage: stare at the negative, then switch |
| Magic 3D | A hidden 3D shape | Autostereogram, for relaxed (parallel) eyes |
| Endless | The picture inside itself | Droste effect, straight or spiral |

23 looks. Pattern sizes are counts across the short side, so preview and full-size output match.

**Depth.** Swell, Bulge, Float and Magic 3D need depth. In Photoshop: Smart (Select Subject), a depth layer, or Brightness.
Lab Studio has no depth map yet, so there bright areas come forward: photos with a bright subject on a dark background work best.

**Care.** High-contrast stripes and wheels can cause discomfort or trigger migraine or photosensitive seizures in some
people. Avoid filling a large screen with them or animating them, and warn viewers where it matters.

Preview zoom: Bulge, Turn, Float, Fill in, Magic 3D and Endless are laid out from the picture's centre. Zoomed in on part of a picture,
the preview shows the pattern at the right size but not the exact position. Fit view and Apply match.
