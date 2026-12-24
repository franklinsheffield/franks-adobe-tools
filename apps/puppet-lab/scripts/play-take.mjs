// Plays the recorded face numbers in tests/fixtures/take.json to the browser source, over and over. A quick way to check OBS or
// Cast Spells without a camera: npm run play-take, then add http://127.0.0.1:4817/output as a Browser source.
import { readFileSync } from "node:fs";
import { startServer } from "../src/server.js";
import { PoseTracker } from "../src/face/mapping.mjs";
export function readTake(file = new URL("../tests/fixtures/take.json", import.meta.url)) {
  const t = JSON.parse(readFileSync(file)); return { fps: t.fps, raws: t.rows.map((r) => r && Object.fromEntries(t.keys.map((k, i) => [k, r[i]]))) };
}
if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].split(/[\\/]/).pop())) {
  const s = await startServer(), { fps, raws } = readTake(); let tracker = new PoseTracker({ mirror: false }), i = 0;
  console.log(s.url + "/output  (Ctrl+C to stop)");
  setInterval(() => { if (i === raws.length) { i = 0; tracker = new PoseTracker({ mirror: false }); } s.send({ p: tracker.next(raws[i], (i * 1000) / fps), m: "face", e: null }); i++; }, 1000 / fps);
}
