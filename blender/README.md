# Lab add-ons for Blender

Three free add-ons for Blender 5.1 and newer. GPL-3.0-or-later. They work offline and send nothing anywhere.

| Add-on | What it does | Sidebar tab |
|---|---|---|
| **Print Plates** | Turns a render into Riso or screen-print plates, one black plate per ink, with a proof and registration marks | Print Plates |
| **Real Sky** | The true sky for a city, date and time: sun, Moon, planets, stars, Milky Way, eclipses, star trails and time-lapses | Real Sky |
| **Drawing to Character** | Drawings to a rigged figure, handles for posing, 100 moves that fit any human skeleton, and a comic look | Character |

## Install

1. Get the zips: `python blender/tools/pack.py` writes them to `blender/dist`, or take `blender-add-ons` from the *Blender add-ons* workflow.
2. In Blender: Edit > Preferences > Get Extensions > arrow at the top right > Install from Disk. Pick a zip. Don't unzip it.
3. In the 3D view press N. Each add-on has its own tab.

## Use

**Print Plates.** Choose an ink set and a paper size. *By material* lets you say how much of each ink every material gets. *By colour* splits the colours of the render for you. *Preview* shows the inks on paper, *Make plates* writes the files.

**Real Sky.** Type a city, set the date and time, press *Make the sky*. *Jump to* finds sunrise, golden hour, the next full moon or the next eclipse. *Animate* keys a time-lapse. The compass: +Y is north unless you turn it.

**Drawing to Character.**
1. *Drawings*: a front picture, better with a side and back at the same height, or one sheet. *Sculpt with AI on this computer* gives the best shape. It needs Figure Lab 0.3 with its Local AI set up. *Carve from the outlines* takes seconds and gives a rough stand-in. No Figure Lab? *Open a rigged model* takes any `.glb`, `.vrm` or `.fbx` with a human skeleton (Figure Lab, Mixamo, VRoid, Unreal, 3ds Max and Blender bone names).
2. *Pose*: drag the handles at the hands, feet, elbows and knees. *Hold* keeps a hand or foot in place while a move plays, *Let go* gives it back. The switch never makes the figure jump.
3. *Move*: pick a move and press *Add move*. It starts at the playhead and blends in from the pose before, so press again for the next one.
4. *Drawn look*: flat tones or halftone dots with an ink line. Your materials stay underneath.

## Known limits

- Tested without a window: Blender 5.1.2, 5.2.6 and 5.3.1 on Linux (Cycles), and 5.1.2 on an Apple silicon Mac (EEVEE, and Local AI from drawings). The panels have not been clicked through in Blender's own window yet, and nothing has been tried on Windows.
- Figures from drawings can have colour flaws where the drawings don't show the body: under the arms, the sides, the hands.
- Print Plates has not been checked on a real press. Do a test print first.
- The drawn look has its own light and doesn't show cast shadows.
- Each skeleton needs hips, spine, head and full arms and legs. Animals won't work.

## For developers

```
pip install bpy==5.1.2 blender/lab_real_sky/wheels/*.whl     # Python 3.13
python blender/tests/test_print_plates.py                    # and test_real_sky.py, test_drawing_to_character.py
python blender/tools/pack.py                                 # zips into blender/dist
```

- `tools/pack_moves.mjs` rebuilds the moves after a change in `apps/figure-lab/src/motion`.
- `tools/make_sky_data.py` rebuilds the sky data from its sources. See `CREDITS.md` in each add-on.
- Drawing to Character never contains Figure Lab code. It starts Figure Lab as a separate program and they swap files.
