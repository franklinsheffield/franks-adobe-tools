#!/usr/bin/env node
// The character motion library lives in apps/figure-lab/src/motion (ES modules). Pixel Scape's engine is CommonJS and must
// load it with one require, so this writes the same code as a single file: plugins/worlds-brew/js/charmotion.js
//   node tools/sync-motion.mjs          write it
//   node tools/sync-motion.mjs --check  fail if it is out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SRC = path.join(ROOT, "apps/figure-lab/src");
export const OUT = path.join(ROOT, "plugins/worlds-brew/js/charmotion.js");
const FILES = ["geom.js", "motion/canon.js", "motion/moves.js", "motion/library.js", "motion/retarget.js", "motion/character.js", "motion/capture.js", "motion/recorded.js"].filter((f) => fs.existsSync(path.join(SRC, f)));
const API = ["loadCharacter", "allMoves", "getMove", "GROUPS"];

export function bundle() {
  const out = ['"use strict";', "// MADE BY tools/sync-motion.mjs from apps/figure-lab/src/motion. Don't edit: change it there and run the tool.",
    "// Rigged characters (.glb from Figure Lab, VRM, Mixamo or Unreal bone names) and the ready-made moves they can play.",
    "//   const c = loadCharacter(glbBytes)            c.humanoid, c.count (vertices), c.clips (names of clips saved in the file)",
    "//   c.poseAt(strips, seconds)                    { positions, normals, travel: { x, z, turn } }; same vertex order as models.js, arrays reused",
    "//   c.bonesAt(strips, seconds)                   { bones: [{ node, m, parent }], travel }: the same as bone matrices, for animation files",
    "//   allMoves()                                   [{ id, name, group, length, loop, speed, source, licence }]",
    "// A strip's clip is a move id (\"walk\", \"wave:mirrored\") or \"file:Take 1\" for a clip saved in the character's own file."];
  for (const f of FILES) {
    const code = fs.readFileSync(path.join(SRC, f), "utf8").replace(/^import [^;]*;[ \t]*\n/gm, "").replace(/^export (?=(const|function|class|async) )/gm, "");
    // each file keeps its own scope; only what it exports is shared
    const names = [...fs.readFileSync(path.join(SRC, f), "utf8").matchAll(/^export (?:const|function|class) (\w+)/gm)].map((m) => m[1]);
    out.push(`// ---- ${f}`, `const { ${names.join(", ")} } = (() => {`, code.trimEnd(), `return { ${names.join(", ")} };`, "})();");
  }
  out.push(`module.exports = { ${API.join(", ")} };`, "");
  return out.join("\n");
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const now = bundle(), same = fs.existsSync(OUT) && fs.readFileSync(OUT, "utf8") === now;
  if (process.argv.includes("--check")) { if (!same) { console.error("charmotion.js is out of date: run node tools/sync-motion.mjs"); process.exit(1); } console.log("charmotion.js is up to date"); }
  else { fs.writeFileSync(OUT, now); console.log((same ? "unchanged " : "wrote ") + path.relative(ROOT, OUT)); }
}
