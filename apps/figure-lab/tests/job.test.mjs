// A character asked for by another program, without a window (figure-lab --job=...)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFile, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), linux = process.platform === "linux";
let electron = null; try { electron = createRequire(import.meta.url)("electron"); } catch {}
const skip = !electron || !fs.existsSync(electron) ? "Electron isn't installed" : linux && !process.env.DISPLAY && spawnSync("which", ["xvfb-run"]).status ? "no display" : false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fl-job-"));

function png(file, w, h, boxes) {
  const raw = Buffer.alloc((w * 3 + 1) * h, 255);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  for (const [x0, y0, x1, y1, rgb] of boxes) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
  return file;
}
const run = (job) => new Promise((done) => {
  const spec = path.join(dir, "job.json"); fs.writeFileSync(spec, JSON.stringify(job));
  const args = ["--no-sandbox", APP, "--job=" + spec], x = linux && !process.env.DISPLAY;
  execFile(x ? "xvfb-run" : electron, x ? ["-a", electron, ...args] : args, { timeout: 120000 }, (e, out) => {
    const lines = out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
    done({ code: e ? e.code : 0, lines, last: lines.at(-1) });
  });
});

test("a job turns two drawings into a rigged .glb", { skip }, async () => {
  const skin = [240, 190, 150], red = [200, 40, 40], blue = [40, 60, 190], out = path.join(dir, "made.glb");
  const front = png(path.join(dir, "front.png"), 400, 600, [[160, 40, 240, 140, skin], [150, 145, 250, 330, red], [60, 150, 145, 185, skin], [255, 150, 340, 185, skin], [155, 335, 195, 560, blue], [205, 335, 245, 560, blue]]);
  const side = png(path.join(dir, "side.png"), 300, 600, [[105, 40, 195, 140, skin], [110, 145, 190, 330, red], [115, 335, 185, 560, blue]]);
  const r = await run({ front, side, engine: "turnaround", clean: false, name: "Test", out });
  assert.equal(r.last.ok, true, JSON.stringify(r.last)); assert.equal(r.code, 0);
  assert.ok(r.lines.length > 1 && r.lines[0].status, "says what it is doing");
  assert.ok(r.last.bones >= 16 && r.last.triangles > 500);
  assert.equal(fs.readFileSync(out).toString("latin1", 0, 4), "glTF");
});

test("a job that can't be done says why", { skip }, async () => {
  const r = await run({ side: "nothing.png", engine: "turnaround", out: path.join(dir, "no.glb") });
  assert.equal(r.code, 1); assert.equal(r.last.ok, false); assert.match(r.last.error, /front drawing/);
});
