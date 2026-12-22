#!/usr/bin/env node
// Writes "Pip the courier", Figure Lab's own example character, as the ready-made character Pixel Scape ships with.
//   node scripts/export-pip.mjs      -> apps/worlds-brew-app/characters/pip.glb
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pip, png } from "../tests/helpers.mjs";
import { samplePip, PAGE } from "../src/sample.js";
import { writeGLB } from "../src/glb.js";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../worlds-brew-app/characters/pip.glb"), p = pip();
// the picture: front on the left, back on the right. Lower parts first, so the shirt covers the tops of the legs; then the face, belt and strap
const { texW: W, texH: H } = p.mesh.frame, rgba = new Uint8Array(W * H * 4), rgb = (c) => c.match(/\w\w/g).map((x) => parseInt(x, 16)), dot = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) rgba.set([...c, 255], (y * W + x) * 4); };
for (const q of p.parts.slice().sort((a, b) => a.layer - b.layer)) { const c = rgb(q.color); q.mask.data.forEach((on, i) => { if (on) { const x = i % PAGE.w, y = Math.floor(i / PAGE.w); dot(x, y, c); dot(2 * PAGE.w - 1 - x, y, c); } }); }
for (const d of samplePip().details) for (let k = 0; k + 1 < d.pts.length; k++) { const [a, b] = [d.pts[k], d.pts[k + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2), r = d.width / 2, c = rgb(d.color);
  for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r) dot(Math.round(x + u), Math.round(y + v), c); } }
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, writeGLB(p.mesh, p.rig, p.skin, { name: "Pip", texture: png(rgba, W, H) }));
console.log(path.basename(OUT) + ": " + (fs.statSync(OUT).size / 1024).toFixed(0) + " KB, " + p.mesh.pos.length / 3 + " points");
