#!/usr/bin/env node
"use strict";
// Runs the self-tests of the Electron Lab apps, from source or on a built copy, with no window:
//   node tests/built-apps.js material|mosh|figure [folder for pictures and exports]     on Linux put xvfb-run -a in front
//   APP="/path/to/Mosh Lab.app/Contents/MacOS/Mosh Lab"   tests a built copy (do this after every packaging change: files can go missing from it)
//   AI=1      also downloads and runs the AI depth (Material Lab, 50 MB) or song splitting (Mosh Lab) model
//   ONLY=word runs only the checks with that word in their name
//   CLIP=file another video for Mosh Lab, with sound and 72 frames or more
const fs = require("fs"), os = require("os"), path = require("path"), { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), which = process.argv[2], OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "built-apps-")));
const DIR = path.join(ROOT, "apps", which + "-lab"), at = (...p) => path.join(OUT, ...p), AI = !!process.env.AI;
if (!fs.existsSync(DIR)) { console.error("material, mosh or figure"); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

function photo() {
  const { bricks } = require(path.join(ROOT, "apps/material-lab/tests/art.js")), w = bricks(640, 480), f = at("bricks.png");
  fs.writeFileSync(f, require(path.join(ROOT, "apps/material-lab/src/png.js")).encode(w.data, w.w, w.h, 4, 8)); return f;
}
const clip = () => path.resolve(process.env.CLIP || path.join(DIR, "tests/clip.mp4"));   // test pattern, tone and pulsing noise
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).filter((f) => fs.statSync(path.join(d, f)).size) : []);
const good = (s) => /^ui (\S+ )*ok\b/.test(s) || "said: " + s;
const wrote = (d, n) => files(at(d)).length >= n || "only " + files(at(d)).length + " file(s) in " + d;
const mosh = (more) => (s) => { try { const r = JSON.parse(s.slice(3)); return r.frames < 72 ? "too few frames" : more ? more(r) : true; } catch (e) { return "said: " + s; } };
const KEY = which === "figure" ? "FL_" : "ML_";
const CHECKS = {
  material: () => { const image = photo(); return [
    ["every control and export target", { ML_IMAGE: image, ML_MAX: at("max") }, (s) => (good(s) === true ? wrote("max", 6) : good(s))],
    ["undo and saved looks", { ML_IMAGE: image, ML_STATE: "1" }, good],
    ["the ball view", { ML_IMAGE: image, ML_VIEW: "sphere" }, good]
  ].concat(AI ? [["AI depth", { ML_IMAGE: image, ML_MODELS: at("models"), ML_SET: '{"height":{"from":"AI depth"}}', ML_VIEW: "height" }, (s, log) => (good(s) === true ? (/depth.*(fail|error)|could not/i.test(log) ? log.slice(0, 400) : wrote("models", 1)) : good(s))]] : []); },
  mosh: () => { const video = clip(); return [
    ["every effect, control and export format", { ML_VIDEO: video, ML_MAX: at("max") }, mosh(() => wrote("max", 3))],
    ["project saved and opened again", { ML_VIDEO: video, ML_PROJECT: at("piece.moshlab") }, mosh((r) => !!r.state && fs.existsSync(at("piece.moshlab")) || "no project")],
    ["MP4 export", { ML_VIDEO: video, ML_LOOK: "datastorm", ML_EXPORT: at("out.mp4"), ML_FORMAT: "mp4" }, mosh(() => fs.existsSync(at("out.mp4")) && fs.statSync(at("out.mp4")).size > 5000 || "no MP4")]
  ].concat(AI ? [["song splitting", { ML_VIDEO: video, ML_STEMS: "drums" }, mosh((r) => Array.isArray(r.parts.drums) || JSON.stringify(r.parts))]] : []); },
  figure: () => [
    ["drawing to a rigged 3D figure that walks", { FL_TAB: "motion", FL_LOOK: "glow", FL_CLIP: "walk", FL_TIME: "0.3" }, (s) => /^ui ok [1-9]\d* tris, [1-9]\d* bones/.test(s) || "said: " + s],
    ["GLB and VRM export", { FL_TAB: "build", FL_LOOK: "solid", FL_EXPORT: at("glb") }, (s) => (good(s) === true ? wrote("glb", 2) : good(s))],
    ["clean up, hands and face", { FL_TAB: "build", FL_CLEAN: "1", FL_CLEANSYM: "both", FL_HANDS: "5", FL_FACE: "1" }, good],
    ["posing by hand", { FL_TAB: "motion", FL_PUPPET: "1" }, good]
  ]
};

function run(name, env, i) {
  const pic = at(which + "-" + (i + 1) + ".png"), bin = process.env.APP || require(path.join(DIR, "node_modules/electron"));
  const args = (process.env.APP ? [] : [DIR]).concat("--user-data-dir=" + at("user" + i), process.platform === "linux" ? ["--no-sandbox"] : []);
  return new Promise((res) => {
    const p = spawn(bin, args, { stdio: "ignore", env: { ...process.env, LAB_HIDDEN: "1", LAB_DOCS: at("docs"), ML_USERDATA: at("user" + i), [KEY + "SELFTEST"]: pic, ...env } });
    const late = setTimeout(() => p.kill(), 280000);
    p.on("exit", () => { clearTimeout(late); const t = fs.existsSync(pic + ".txt") ? fs.readFileSync(pic + ".txt", "utf8") : ""; res([t.split("\n")[0] || "nothing (the app stopped or took too long)", t]); });
  });
}
(async () => {
  let failed = 0; const list = CHECKS[which]().filter((c) => c[0].includes(process.env.ONLY || ""));
  for (let i = 0; i < list.length; i++) {
    const [name, env, check] = list[i], [said, log] = await run(name, env, i), bad = log.split("\n").filter((l) => /^(error|3) /.test(l) && !/net::ERR|favicon/.test(l)), r = check(said, log);
    if (r === true && !bad.length) console.log("ok   " + name); else { failed++; console.log("FAIL " + name + "\n     " + (r === true ? "" : String(r).slice(0, 600)) + (bad.length ? "\n     " + bad.slice(0, 4).join("\n     ").slice(0, 900) : "")); }
  }
  console.log((failed ? failed + " failed" : "all passed") + ", pictures in " + OUT); process.exit(failed ? 1 : 0);
})();
