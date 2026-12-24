// Copies what the pages load into the app folder: the shared face tracker and MediaPipe's own files. Nothing comes from the internet at run time.
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const at = (p) => new URL(p, import.meta.url);
rmSync(at("../src/face/"), { recursive: true, force: true });
cpSync(at("../../../shared/face-track/"), at("../src/face/"), { recursive: true });
const mp = at("../node_modules/@mediapipe/tasks-vision/"), dst = at("../renderer/vendor/mediapipe/");
if (existsSync(mp)) {
  rmSync(dst, { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
  cpSync(new URL("vision_bundle.mjs", mp), new URL("vision_bundle.mjs", dst)); cpSync(new URL("wasm/", mp), new URL("wasm/", dst), { recursive: true, filter: (f) => !f.includes("mask_tracker") }); // the face tracker never loads that 37 MB
}
const psd = at("../node_modules/ag-psd/"); // reads Photoshop files for "Add your own" (MIT)
if (existsSync(psd)) { const to = at("../renderer/vendor/ag-psd/"); mkdirSync(to, { recursive: true }); cpSync(new URL("dist/bundle.js", psd), new URL("ag-psd.js", to)); cpSync(new URL("LICENSE", psd), new URL("LICENSE", to)); }
const three = at("../node_modules/three/"); // draws the soft puppets (MIT)
if (existsSync(three)) { const to = at("../renderer/vendor/three/"); mkdirSync(to, { recursive: true }); for (const f of ["build/three.module.min.js", "build/three.core.min.js", "LICENSE"]) cpSync(new URL(f, three), new URL(f.split("/").pop(), to)); }
const mb = at("../node_modules/mediabunny/"); // writes the MP4 of a clip (MPL 2.0, unmodified; source: github.com/Vanilagy/mediabunny)
if (existsSync(mb)) { const to = at("../renderer/vendor/mediabunny/"); mkdirSync(to, { recursive: true }); cpSync(new URL("dist/bundles/mediabunny.min.mjs", mb), new URL("mediabunny.min.mjs", to)); cpSync(new URL("LICENSE", mb), new URL("LICENSE", to)); }
// Pixel Scape's fur grower, as it is, wrapped so a page can import it
const js = (f) => readFileSync(at("../../../plugins/worlds-brew/js/" + f), "utf8"), wrap = (f, req = "() => ({})") => `((module, require) => {\n${js(f)}\nreturn module.exports; })({ exports: {} }, ${req})`;
writeFileSync(at("../src/soft/fur.js"), `// Made by scripts/vendor.mjs from plugins/worlds-brew/js/fur.js. Edit it there.\nconst brush = ${wrap("brush.js")};\nexport default ${wrap("fur.js", "() => brush")};\n`);
console.log("vendored face-track" + (existsSync(mp) ? " and MediaPipe" : ""));
