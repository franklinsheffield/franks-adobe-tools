// Copies what the pages load into the app folder: the shared face tracker and MediaPipe's own files. Nothing comes from the internet at run time.
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";
const at = (p) => new URL(p, import.meta.url);
rmSync(at("../src/face/"), { recursive: true, force: true });
cpSync(at("../../../shared/face-track/"), at("../src/face/"), { recursive: true });
const mp = at("../node_modules/@mediapipe/tasks-vision/"), dst = at("../renderer/vendor/mediapipe/");
if (existsSync(mp)) {
  rmSync(dst, { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
  cpSync(new URL("vision_bundle.mjs", mp), new URL("vision_bundle.mjs", dst)); cpSync(new URL("wasm/", mp), new URL("wasm/", dst), { recursive: true, filter: (f) => !f.includes("mask_tracker") }); // the face tracker never loads that 37 MB
}
console.log("vendored face-track" + (existsSync(mp) ? " and MediaPipe" : ""));
