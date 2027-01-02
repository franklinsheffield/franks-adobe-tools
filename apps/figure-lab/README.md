# Figure Lab (FL-12)

Hand-drawn 2D characters to rigged 3D figures, with wireframe motion. Standalone Electron + three.js app in the Lab family.

## Better-looking characters

- **Examples** (top bar): six finished, rigged characters (Quaternius Spacewalker, Pilot, Ranger, Runner, Rae, Bolt;
  all CC0, free for commercial use, credits in `examples/CREDITS.md`). One click opens it in Rig + Motion walking; every
  move in the library, puppet posing, keyframes and GLB / VRM export work on it. `src/example.js` turns any humanoid
  `.glb` (Quaternius, Mixamo, VRM, Unreal, Rigify bone names) into a Figure Lab figure.
- **Studio light** in the 3D view: soft environment light, a shadow-casting key light, a stage floor, neutral tone mapping.
- **Nova the spacewalker** replaces Pip as the drawing the app opens with: A-pose, helmet and visor, separate gloves
  and boots (each gets its own bone).
- Check: `FL_SELFTEST=out.png FL_EXAMPLE=spacesuit [FL_CLIP=wave FL_TIME=0.4] [FL_EXPORT=dir]`, `FL_CAST=1` shows the picker.

## Version 0.2: the full drawing-to-3D pipeline

Four steps, all free, all in the app: **Draw for 3D -> Build 3D -> Clean -> Rig + Motion**.

**Draw for 3D (new).** Front, side **and back** views. Guide lines (top of head, chin, shoulders, waist, crotch, knees, feet) for chibi, stylised or realistic proportions, plus an A-pose ghost to trace. The back view shows the front mirrored to trace over. *Import sheet* splits one turnaround image (front, side, back side by side) into the views at one shared scale, and finds the parts by flat colour. *Check views* lists views that don't line up, differ in size or use different colours. *By colour* finds parts in any flat-colour drawing.

**Clean (new tab).** *Clean up* turns a dense, messy mesh (AI, carved or inflated) into one closed shell: weld, remove floating bits, fill holes, voxel remesh, optional mirror symmetry, Taubin smoothing, then quadric reduction to 5k / 12k / 30k triangles. Each step is also its own button, with Undo. Colours are re-painted from your drawings (front, back, side, top), so they stay crisp. Plain JS, no native code.

**Export.** Optional **Mixamo bone names** (`mixamorig:Hips` ...) so Mixamo, Unity, Unreal and Blender retarget animations.

**Local AI (new).** AI Sculpt can run free models on your own Mac: Hunyuan3D-2mv (front + side + back, tested on an M1 Max: ~19 min at Best, 50 steps, 11 GB peak) and TRELLIS.2 (one image). No quota, drawings stay on the computer. With no views added, Sculpt sends the Draw tab's front, side and back. One-time setup: `local-ai/install.sh` (no sudo, ~12 GB in ~/FigureLab-LocalAI). Hunyuan3D-2 is under the Tencent Hunyuan 3D community licence (not the EU, UK or South Korea); TRELLIS.2 is MIT. The models are never bundled with the app.

**Hands and face (new, Clean tab).** *Fix hands* cuts away each blobby hand at the wrist and fuses on a clean one (Mitten, Cartoon 4-finger or Natural 5-finger), coloured from your drawn hand, with two bones per finger (Mixamo `LeftHandIndex1`..., VRM `leftIndexProximal`...). *Fix face* smooths the head (most on the face) and mirrors it left/right, leaving the body untouched.

Known limit: after Clean up, arms that touch the body in the drawing fuse at the armpit, and raising the arm stretches a strip of the torso. Draw a gap under the arms in the A-pose.

## Version 0.1 (phases 1 + 2)

**1 Draw.** Draw each body part on its own layer (head, body, arms, legs, extras), or import a photo or scan and press *Find parts*. Views: front, side, top.

**2 Build 3D.** Three engines, all free:
- **Inflate**: puffs each drawn part into a soft 3D shape (local, instant).
- **Turnaround**: carves a solid from front + side (+ optional top) drawings (local).
- **AI Sculpt**: sends up to 4 views to free Hugging Face Spaces. TRELLIS (MIT, any views) or Hunyuan3D-2mv (front/back/left/right, Tencent Hunyuan 3D community licence: commercial use allowed under 1M monthly users, not licensed in the EU, UK or South Korea). An optional free HF token gives more GPU time. *Open GLB* loads any model instead.

Every model gets Figure Lab's own auto rig (16 bones for a full figure).

**3 Rig + Motion.**
- Looks: Solid, Glow wire, Bones, Hidden line.
- Motion library: 100 ready-made moves in six groups (Walk, Run, Stand, Gesture, Action, Dance), plus Wiggle for creatures and props. *Mirror* swaps left and right. A move lands as an ordinary clip you can scrub, edit and export.
  - Moves fit the character: arms drawn raised still hang, planted feet don't slide, hands stay outside round bodies and big heads.
  - 56 were written for this app. 44 are recorded clips from Quaternius' Universal Animation Library 1 and 2 (CC0, public domain). All can ship in a paid product. `node ../../tools/import-motion.mjs` picks the recorded ones.
  - Code: `src/motion/`; `node ../../tools/sync-motion.mjs` rewrites Pixel Scape's one-file copy (`plugins/worlds-brew/js/charmotion.js`) after a change.
- Puppet mode: drag joints (arms and legs use 2-bone IK, Shift twists), auto-keys on the timeline.
- Record take, onion-skin ghosts, keyframe easing.

**Send to Pixel Scape.** The character with its bones and clips goes into the open scene. Change the drawing, send again, and it updates in place (`shared/lab-link/README.md`).

**Export.** GLB (skinned, textured, with clips, validated by the Khronos glTF validator) and VRM 1.0 (humanoid map, T-pose).

## Run and build

Use Node 22 (`nvm use`, see `.nvmrc`). Electron itself downloads on first use, or with `npx install-electron`.

```
npm ci            # also copies three.js addons into renderer/vendor
npm start
npm test
npm run dist:mac  # on the Mac; Windows zip comes from the Figure Lab GitHub workflow
```

Runs on Electron 45. It needs macOS 13 or later, or 64-bit Windows 10 or later.

Check the real app, from source or as a built copy, with no window: `node tests/built-apps.js figure` from the repository root
(put `xvfb-run -a` in front on Linux; `APP=<path to the built program>` tests a built copy. Do that after every packaging change).

Headless screenshot: `FL_SELFTEST=out.png FL_TAB=motion FL_LOOK=glow xvfb-run -a npx electron . --no-sandbox` (keys: TAB, ENGINE, LOOK, CLIP, TIME, EXPORT, IMAGE, VIEW, PUPPET, AIGLB, SHEET, CHECK, CLEAN, CLEANSYM; TAB can be clean).

## Next

Phase 3: virtual cameras (lens maths, moves, multi-cam, After Effects camera export).
