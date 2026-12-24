// Packs Figure Lab's motion library for the Drawing to Character add-on: node blender/tools/pack_moves.mjs
// 30 poses a second, as whole numbers. The add-on (moves.py) unpacks them and fits them to any skeleton.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { allMoves, poseOf } from "../../apps/figure-lab/src/motion/library.js";
import { ROLES, BONES, LEG_LENGTH, HIP_Y } from "../../apps/figure-lab/src/motion/canon.js";
import "../../apps/figure-lab/src/motion/recorded.js";

const FPS = 30, out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../lab_drawing_to_character/data/moves.bin");
const WIDTH = ROLES.length * 4 + 8; // rotations, hips x y z, lowest foot, left and right fist, left and right pointing finger
const head = [], rows = [];
for (const m of allMoves()) {
  const n = Math.max(2, Math.round(m.length * FPS));
  head.push({ id: m.id, name: m.name, group: m.group, length: m.length, loop: !!m.loop, speed: m.speed || 0, frames: n + 1 });
  let last = null;
  for (let i = 0; i <= n; i++) {
    const p = poseOf(m.id, m.loop && i === n ? 0 : (i / n) * m.length), row = [];
    ROLES.forEach((r, k) => { let q = p.q[r] || [0, 0, 0, 1]; if (last && q[0] * last[k * 4] + q[1] * last[k * 4 + 1] + q[2] * last[k * 4 + 2] + q[3] * last[k * 4 + 3] < 0) q = q.map((x) => -x); row.push(...q.map((x) => Math.round(x * 30000))); });
    row.push(...[...p.hips, p.low].map((x) => Math.round(x * 8000)), ...[p.curl.left, p.curl.right, p.point.left, p.point.right].map((x) => Math.round(x * 30000)));
    if (row.some((x) => !(Math.abs(x) <= 32767))) throw new Error("out of range in " + m.id);
    rows.push(row); last = row;
  }
}
// column by column, as steps from the pose before: that packs three times smaller
const data = new Int16Array(rows.length * WIDTH);
for (let c = 0; c < WIDTH; c++) for (let r = 0; r < rows.length; r++) data[c * rows.length + r] = rows[r][c] - (r ? rows[r - 1][c] : 0);
const top = Buffer.from(JSON.stringify({ fps: FPS, roles: ROLES, bones: BONES, legLength: LEG_LENGTH, hipHeight: HIP_Y, moves: head }));
const size = Buffer.alloc(4); size.writeUInt32LE(top.length);
fs.writeFileSync(out, zlib.deflateSync(Buffer.concat([size, top, Buffer.from(data.buffer)]), { level: 9 }));
console.log(head.length + " moves, " + rows.length + " poses, " + fs.statSync(out).size + " bytes");
