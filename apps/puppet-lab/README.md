# Puppet Lab (PU-17)

Make your own puppet, creature or cute character, then use it two ways: perform it live by webcam or voice in OBS and Cast Spells, or drop in a voice recording and save a vertical video.

**0.7** puts clips in six moving scenes made in **Pixel Scape**: pine ridge, birch lake, storm coast, palm lagoon, winter lanterns and oak meadow. 0.6 draws every character in **3D or 2D** (an inked cartoon, moved 12 times a second like drawn animation), gives them proper hands and lizard-like scales, and has six built places or in front of your own picture or video. There are three sections: **Puppets** (fur, felt, feathers and scales), **Creatures** (bizarre, with realistic living skin) and **Cute** (smooth toy, plush or ink cartoon). 17 are ready to use or copy. The 11 drawn puppets of 0.3 are still here, and so is turning your own drawing into one. Cast Spells 0.7.0 works the app from its own Host dock.

## Use it

```
npm ci        # Node 22; also copies MediaPipe and the shared face tracker into the app
npm start
```

1. Press **Camera** (webcam moves head, eye, brow and mouth), **Voice** (microphone moves the mouth, the rest idles) or **Video**.
2. Look at the camera with a relaxed face for a second. **Set neutral** repeats that step at any time.
3. In Cast Spells 0.7.0: open **Docks > Host** and press **Add host**. That is all. In OBS: add a **Browser** source, paste `http://127.0.0.1:4817/output`, size 1080 x 1010. The background is already transparent.

Keys 1 to 4 switch expressions: Happy, Wow, Sly, Sleepy. If port 4817 is taken, the app uses the next free one and shows the right address.

## Make a puppet

Press **Make a puppet**. The preview talks and turns while you work; drag it to turn the head.

- **Surprise me** gives a new puppet every press. **Undo** and **Redo** cover every change.
- **From a picture** takes a logo or a photo: the puppet gets its colours, wears it on a shirt, and a very wide or tall picture also picks the head. A plain background is ignored.
- **Puppets, Creatures, Cute** at the top pick the section. Each has its own coats, parts and Surprise me, and remembers what you were making in it.
- **Drawn in 3D or 2D** switches any design between the two looks. Nothing else about it changes, so you can go back and forth.
- **Puppets**: 6 heads, 8 coats (felt, short nap, soft fur, teddy, shaggy, wool, feathers, scales), 5 noses with a beak, 6 kinds of hair with a feather crest, a shirt with your picture on it, 9 extras.
- **Creatures**: bare skin, scales, feathers or fur; one, two, three or eight eyes; round, slit, goat or flower pupils; small, fanged, needle or human teeth; horns, spines, claws, tentacles, gills, antennae, a light lure and bat ears. Sliders for snout, wrinkles, wet and spots.
- **Cute**: toy, plush or cartoon with an ink line; 9 kinds of ears; shining, starry, dot or happy eyes; 3 mouths; bow, crown, halo, wings, scarf, whiskers, sprout.

**Copy** starts from a ready-made one. Saving, **Edit**, **Share** and **Remove** work as for drawn puppets, and the new puppet follows the camera, the voice, the expressions and the output page in the same way.

## Make a clip

Pick a fur and felt puppet and press **Make a clip**. Choose an MP3, M4A or WAV, or record one (3 minutes at most). The app finds the phrases, moves the mouth on the syllables, adds gestures, blinks and camera cuts, and shows it with the sound. Type the words for captions: one line for each phrase fits exactly, anything else is spread over the talking. **Another take** changes the gestures and cuts. **Save video** writes an MP4, 1080 x 1920, 30 frames a second. Frames are worked out one by one, so a slow computer takes longer but gives the same video.

**Place** is what is behind the puppet: Podcast desk, Puppet theatre, Crystal cave, Night swamp, Mad laboratory, Toy room, Cloud land, six **Pixel Scape scenes** (Pine ridge, Birch lake, Storm coast, Palm lagoon, Winter lanterns, Oak meadow), a plain colour, or **My picture or video**. The places made for the puppet's own section come first. A place brings its two colours along until you pick your own. Your own picture (PNG, JPG, WebP, SVG) or video (MP4, MOV, WebM) is cut to fill the frame; a video runs in step with the clip, starts over when it is shorter, and its sound is not used. **Soft focus** blurs it. For a scene of your own, save an upright video in Pixel Scape and choose it here.

## Add a drawing

Press **Add a drawing**, or drop the files on the window.

| You have | What happens |
|---|---|
| A Photoshop file with layers (best) | Layers get their job from their names: `head`, `body`, `eye white`, `iris`, `eyes closed`, `brow`, `nose`, `mouth open`, `mouth closed`, `back hair`, `fringe`, `hat`. Folder names count too. Hidden layers are left out, except the closed eye and the open mouth. |
| Several PNG layers | The same, by file name. Export each one at the full size of the drawing. Names that start with numbers set the order, back to front. |
| One PNG, WebP or JPG | The whole picture turns and tilts. A plain background is removed. The app draws the eyelids and the open mouth. |
| A `.puppet` file | A finished puppet from somebody else. |

The app looks for the face and places rings on the head, eyes and mouth. Drag them if they are off, change what a layer is, watch the live preview, then **Save puppet**. **Edit** opens it again, **Share** writes one `.puppet` file, **Remove** moves it to the Trash. Your puppets are kept in the app's data folder (`PL_PUPPETS` picks another one). Nothing is uploaded.

No camera to hand? `npm run play-take` plays recorded face numbers to the same address.

## Privacy

The camera picture and sound are read on this computer and dropped. **Record** in Make a clip keeps the recording in memory until the app closes; only the video you save is written. Only about 14 pose numbers per frame go to the output page, over a server that listens on 127.0.0.1 and answers only to that name. MediaPipe 1.5.0 contains a usage log that calls Google; the app blocks every request that isn't its own, twice (page security policy and Electron's request filter).

## Worked from Cast Spells

`GET /status` says what the app is doing. `POST /command` presses its buttons: `{"do":"source","value":"camera"|"voice"|"stop"}`, `{"do":"expression","value":"happy"|null}`, `{"do":"neutral"}`, `{"do":"show"}`, `{"do":"puppet","value":"neon"}`. `/status` lists the puppets. The output page follows the puppet picked in the app; `/output?puppet=neon` always shows that one. A command needs the header `X-Puppet-Lab: 1` and is refused when it carries an `Origin`, so a web page can't switch your camera on.

## How it works

| Part | File |
|---|---|
| Webcam to pose, microphone to mouth (shared, for Figure Lab too) | `shared/face-track/` |
| Head turn: each layer has a depth and a bulge, so near parts slide further | `src/warp.js` |
| Blinks, mouth, idle life, springs, expressions | `src/animator.js` |
| WebGL2 drawing, clipping | `src/engine.js` |
| Local server and output page | `src/server.js`, `src/output.js` |
| The ready-made puppets' drawings | `scripts/make-*.mjs`, `puppets/` |
| The puppet format, its checks, and turning layers into a puppet | `src/puppetfile.js` |
| Saving, sharing and listing puppets | `src/puppets.js` |
| The Add a drawing window | `renderer/maker.js` |
| Shows a drawn or a soft puppet on one page | `src/viewer.js` |
| Soft puppets: the choices and their limits, picture colours, Surprise me | `src/soft/design.js` |
| Their shapes and bones, then felt, fur, eyes and extras | `src/soft/shape.js`, `src/soft/puppet.js` |
| Feathers and scales; living skin, eyes and teeth; the shapes of creatures | `src/soft/plates.js`, `src/soft/skin.js`, `src/soft/creature.js` |
| Cute characters: smooth bodies and a face drawn on the head | `src/soft/cute.js` |
| The fur itself: Pixel Scape's grower, copied in by `npm run vendor` | `plugins/worlds-brew/js/fur.js` |
| Recording to performance, then gestures, cuts and captions | `src/soft/act.js`, `src/soft/direct.js` |
| The 2D look: flat colour and ink lines | `src/soft/flat.js` |
| One clip and the MP4 | `src/soft/film.js`, `src/soft/mp4.js` |
| Places behind a puppet (add one with a `back`, a `front` and a line in `PLACES`), your own picture or video | `src/soft/places.js`, `src/soft/set.js`, `src/soft/backdrop.js` |
| The Pixel Scape scenes: 4 to 5 second loops, 540 x 960, drawn by the real app with `node scripts/make-scenes.mjs`; the ground in front is in `places.js` | `renderer/scenes/` |
| The two windows | `renderer/studio.js`, `renderer/clips.js` |

A soft puppet is a design of about 50 values (`puppet-soft/1`) in `puppet.json`, plus a shelf picture. After changing a ready-made one in `design.js`, run `node scripts/make-soft.mjs`. If frames come late, the coat gets thinner by itself, down to an eighth of the strands.

A drawn puppet is a folder: `puppet.json` plus one PNG per layer, listed back to front. Each layer has a box, `depth`, `bulge`, `follow` (0 = ignores the head), and optionally `clip`, `spring` and `moves` (iris, lidTop, lidBottom, brow, mouth, mouthLine, float, spin, pulse).

Talking is read from the measured gap between the lips, not MediaPipe's `jawOpen`: in our test clip `jawOpen` stayed at or under 0.1 in normal speech and fell to 0 on a three-quarter view.

## Tests

`npm test` (33 tests, no camera or window). In a container, with a real window:

```
PL_SELFTEST=out.png PL_VIDEO=face.webm PL_SECONDS=10 xvfb-run -a npx electron . --no-sandbox
```

`PL_HIDDEN=1 PL_BENCH=voice.wav PL_CLIP=out.mp4` with `PL_SELFTEST` measures drawing speed and saves one clip without opening a window. `PL_SOURCE=camera` or `voice` uses a live source instead; `PL_PORT` changes the port. Writes a screenshot and `out.png.json`.

## Credits

MediaPipe Tasks Vision and the Face Landmarker model, Google, Apache 2.0. Photoshop files are read with ag-psd, MIT. Soft puppets are drawn with three.js, MIT. MP4 files are packed by Mediabunny, MPL 2.0, unmodified (github.com/Vanilagy/mediabunny). `tests/fixtures/take.json` holds face numbers only, tracked from a public-domain NASA interview ("Astronaut Moments: Loral O'Hara").

## Not yet

Two puppets in one clip, several guests as characters at once, hand tracking. The fur puppets have only been drawn without a graphics card so far, so their live speed on a Mac is not measured. Not yet tried with a real camera on a Mac or inside OBS. The Host dock was tested against this app on Linux with real libobs and a stand-in browser source, not in the finished Cast Spells.
