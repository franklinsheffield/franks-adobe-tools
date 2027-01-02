# Illusion Lab 1.1 (IL-18)

Optical illusions made from a photo. Photoshop panel (24.4+) and a tool in Lab Studio, from one engine (`js/engine.js`).

| Style | What you see | How it works |
|---|---|---|
| Flow | A still photo streams, or turns like a wheel | Fraser-Wilcox steps: black, deep colour, white, pale colour, always in that order. The subject can run against its background |
| Lean in | Rings turn when you move your head closer | Pinna-Brelstaff: tilted boxes with two white and two black edges |
| Hole | Darkness seems to grow behind the subject, or white seems to shine | Expanding hole (Laeng, Nabil and Kitaoka 2022), Asahi glow |
| Sparks | Black spots flash where you are not looking | Scintillating grid: white discs, grey lanes, dark photo |
| Swell | The subject rises out of flat stripes or rings | Stripe position pushed by depth |
| Bulge | A grid of discs swells over the subject | The grid is enlarged where depth is near, without folding |
| Float | The subject slides over its background | Ouchi illusion: crossed check patterns |
| Fill in | A grey photo looks coloured | Only thin lines or dots carry (boosted) colour |
| After | A grey photo flashes into colour | Colour afterimage: stare at the negative, then switch |
| Magic 3D | A hidden 3D shape | Autostereogram, for relaxed (parallel) eyes |

26 looks. Pattern sizes are counts across the short side, so preview and full-size output match.

**Why the photo survives.** The illusion lives in the hard edges, the photo in the local average. Pure black and white stay in
every piece at any Photo mix; the photo is drawn by how wide each step is and by the colour of the two middle steps. Version 1.0
dimmed the pattern instead, which weakened the illusion. "Keep the subject a plain photo" leaves the subject untouched.

**Look at it large.** Flow and Sparks work best full screen, with the eyes moving around. They fade when the picture is small or
when you stare at one spot. People differ: in the hole study about 1 in 7 saw little or no growth.

**Subject.** Flow (other way), Lean in and Hole (behind, centred) use Select Subject or a depth layer. Lab Studio has neither yet: there
the whole picture gets the pattern, and the hole and rings sit at Centre X and Y.

**Depth.** Swell, Bulge, Float and Magic 3D need depth. In Photoshop: Smart (Select Subject), a depth layer, or Brightness.
Lab Studio has no depth map yet, so there bright areas come forward: photos with a bright subject on a dark background work best.

**Care.** High-contrast stripes and wheels can cause discomfort or trigger migraine or photosensitive seizures in some
people. Avoid filling a large screen with them or animating them, and warn viewers where it matters.

Preview zoom: all patterns except straight Swell lines are laid out from the picture's centre. Zoomed in on part of a picture,
the preview shows the pattern at the right size but not the exact position. Fit view and Apply match.
