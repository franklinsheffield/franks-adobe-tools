# Puppet Lab (PU-17)

Perform a layered 2D drawing live, by webcam or by voice, and show it in OBS or Cast Spells through a transparent browser source.

One Science is Magic host so far: the Oracle, blinking, talking and turning her head. **0.2** adds the shared sci-fi look and lets Cast Spells 0.7.0 work it from its own Host dock. Importing your own drawings comes next.

## Use it

```
npm ci        # Node 22; also copies MediaPipe and the shared face tracker into the app
npm start
```

1. Press **Camera** (webcam moves head, eye, brow and mouth), **Voice** (microphone moves the mouth, the rest idles) or **Video**.
2. Look at the camera with a relaxed face for a second. **Set neutral** repeats that step at any time.
3. In Cast Spells 0.7.0: open **Docks > Host** and press **Add host**. That is all. In OBS: add a **Browser** source, paste `http://127.0.0.1:4817/output`, size 1080 x 1010. The background is already transparent.

Keys 1 to 4 switch expressions: Happy, Wow, Sly, Sleepy. If port 4817 is taken, the app uses the next free one and shows the right address.

No camera to hand? `npm run play-take` plays recorded face numbers to the same address.

## Privacy

The camera picture and sound are read on this computer and dropped. Only about 14 pose numbers per frame go to the output page, over a server that listens on 127.0.0.1 and answers only to that name. MediaPipe 1.5.0 contains a usage log that calls Google; the app blocks every request that isn't its own, twice (page security policy and Electron's request filter).

## Worked from Cast Spells

`GET /status` says what the app is doing. `POST /command` presses its buttons: `{"do":"source","value":"camera"|"voice"|"stop"}`, `{"do":"expression","value":"happy"|null}`, `{"do":"neutral"}`, `{"do":"show"}`. A command needs the header `X-Puppet-Lab: 1` and is refused when it carries an `Origin`, so a web page can't switch your camera on.

## How it works

| Part | File |
|---|---|
| Webcam to pose, microphone to mouth (shared, for Figure Lab too) | `shared/face-track/` |
| Head turn: each layer has a depth and a bulge, so near parts slide further | `src/warp.js` |
| Blinks, mouth, idle life, springs, expressions | `src/animator.js` |
| WebGL2 drawing, clipping | `src/engine.js` |
| Local server and output page | `src/server.js`, `src/output.js` |
| The Oracle's layers, made from the Houses' own art | `scripts/make-oracle.mjs`, `puppets/oracle/` |

A puppet is a folder: `puppet.json` plus one PNG per layer, listed back to front. Each layer has a box, `depth`, `bulge`, `follow` (0 = ignores the head), and optionally `clip`, `spring` and `moves` (iris, lidTop, lidBottom, brow, mouth, mouthLine, float, spin, pulse).

Talking is read from the measured gap between the lips, not MediaPipe's `jawOpen`: in our test clip `jawOpen` stayed at or under 0.1 in normal speech and fell to 0 on a three-quarter view.

## Tests

`npm test` (13 tests, no camera or window). In a container, with a real window:

```
PL_SELFTEST=out.png PL_VIDEO=face.webm PL_SECONDS=10 xvfb-run -a npx electron . --no-sandbox
```

`PL_SOURCE=camera` or `voice` uses a live source instead; `PL_PORT` changes the port. Writes a screenshot and `out.png.json`.

## Credits

MediaPipe Tasks Vision and the Face Landmarker model, Google, Apache 2.0. `tests/fixtures/take.json` holds face numbers only, tracked from a public-domain NASA interview ("Astronaut Moments: Loral O'Hara").

## Not yet

Importing a PSD or PNG folder, placing points, the other four hosts. Not yet run on a Mac or inside OBS. The Host dock was tested against this app on Linux with real libobs and a stand-in browser source, not in the finished Cast Spells.
