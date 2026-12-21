"use strict";
// Side-by-side test files for another app (DaVinci Resolve Shot Match).
//   make  <photos> <out>          out/clips/sNN_0-hero.mp4, sNN_1..5.mp4 (what the app gets) and out/truth/ (the answers)
//   score <out> <folder of the app's renders, same names>
const fs = require("fs"), path = require("path"), cp = require("child_process");
const [, , cmd, A, C] = process.argv;
if (cmd === "make") {
  process.env.SCALE = process.env.SCALE || "3";
  const B = require("./bench.js"), files = fs.readdirSync(A).sort(), only = process.env.PART ? process.env.PART.split("/").map(Number) : [0, 1];
  fs.mkdirSync(path.join(C, "clips"), { recursive: true }); fs.mkdirSync(path.join(C, "truth"), { recursive: true });
  const write = (frames, file) => { const r = cp.spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${B.W}x${B.H}`, "-r", "24", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-crf", "12", "-g", "12", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", file], { input: Buffer.concat(frames.map((f) => Buffer.from(f.data.buffer, f.data.byteOffset, f.data.length))), maxBuffer: 1 << 30 }); if (r.status) throw new Error(String(r.stderr)); };
  files.forEach((f, k) => {
    if (k % only[1] !== only[0]) return;
    const S = B.scene(path.join(A, f)), id = "s" + String(k + 1).padStart(2, "0"); write(S.hero, path.join(C, "clips", id + "_0-hero.mp4"));
    S.clips.forEach((c, i) => { write(c.bad, path.join(C, "clips", `${id}_${i + 1}.mp4`)); write(c.truth, path.join(C, "truth", `${id}_${i + 1}.mp4`)); });
  });
} else {
  const B = require("./bench.js"), M = require("../src/match.js");
  const read = (file) => { const r = cp.spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=320:180:in_color_matrix=bt709:flags=area,format=rgba", "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 }), n = 320 * 180 * 4, o = []; for (let i = 0; i + n <= r.stdout.length; i += n) o.push({ w: 320, h: 180, data: r.stdout.subarray(i, i + n) }); return o; };
  const kinds = ["same", "colour", "colour", "colour+drift", "drift"], test = [2, 13, 25, 36, 47], rows = [];
  for (const h of fs.readdirSync(path.join(A, "clips")).filter((f) => /_0-hero/.test(f)).sort()) {
    const id = h.slice(0, 3), hk = B.at.map((i) => M.small(read0(h)[i])), pal = M.palette(hk);
    for (let k = 1; k <= 5; k++) {
      const n = `${id}_${k}.mp4`, bad = read(path.join(A, "clips", n)), truth = read(path.join(A, "truth", n)), keys = B.at.map((i) => M.small(bad[i])), dg = M.findDrift(keys), g = M.matchPalette(M.palette(keys, dg), pal), full = dg.map((x) => M.chain(x, g));
      const sc = (f) => test.reduce((s, i) => s + B.err(f(i), truth[i]), 0) / test.length, row = { id: n, kind: kinds[k - 1], before: sc((i) => bad[i]), matchlab: sc((i) => M.gradeFrame(bad[i], M.gradeAt(B.at, full, i))) };
      if (C) { const f = fs.readdirSync(C).find((x) => x.startsWith(`${id}_${k}`)); if (f) { const r = read(path.join(C, f)); row.rival = sc((i) => r[Math.min(i, r.length - 1)]); } }
      rows.push(row);
    }
  }
  function read0(h) { return read0[h] || (read0[h] = read(path.join(A, "clips", h))); }
  for (const r of rows) console.log(r.id.padEnd(12), r.kind.padEnd(13), r.before.toFixed(2).padStart(6), r.matchlab.toFixed(2).padStart(6), r.rival == null ? "" : r.rival.toFixed(2).padStart(6));
  for (const k of ["same", "colour", "colour+drift", "drift", null]) { const q = rows.filter((r) => !k || r.kind === k), a = (c) => (q.reduce((s, r) => s + (r[c] || 0), 0) / q.length).toFixed(2); console.log((k || "all").padEnd(14), "before", a("before"), "matchlab", a("matchlab"), C ? "rival " + a("rival") + "  matchlab better on " + q.filter((r) => r.matchlab < r.rival).length + "/" + q.length : ""); }
}
