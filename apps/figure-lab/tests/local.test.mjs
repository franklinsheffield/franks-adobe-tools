// Figure Lab Local AI bridge (src/local.js) with a fake Python process
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { argsFor, sculptLocal, status, findPython } from "../src/local.js";

test("argsFor maps the side view to Hunyuan's 'left' and passes quality options", () => {
  const a = argsFor("hunyuan2mv", { front: "/f.png", side: "/s.png", back: "/b.png" }, "/o.glb", { turbo: true, steps: 10 });
  assert.deepEqual(a.slice(0, 4), ["--model", "hunyuan2mv", "--out", "/o.glb"]);
  assert.ok(a.join(" ").includes("--left /s.png") && a.includes("--turbo") && a.join(" ").includes("--steps 10"));
});

test("status reports not installed for an empty folder", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fl-")); assert.equal(findPython(d), null); assert.equal(status(d).installed, false);
});

function fakeSpawn(lines, writeGlb = true) {
  return (py, args) => {
    const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
    const out = args[args.indexOf("--out") + 1];
    setImmediate(() => {
      if (writeGlb) fs.writeFileSync(out, Buffer.from("glTF"));
      for (const l of lines(out)) p.stdout.emit("data", l + "\n");
      p.emit("close", 0);
    });
    return p;
  };
}

test("sculptLocal streams status lines and returns the GLB bytes", async () => {
  const seen = [];
  const r = await sculptLocal({ python: "py", script: "s.py", images: [{ view: "front", bytes: new Uint8Array([1]) }, { view: "side", bytes: new Uint8Array([2]) }], onStatus: (s) => seen.push(s),
    spawnImpl: fakeSpawn((out) => ['{"status": "Loading"}', "some library log", '{"status": "Sculpting"}', JSON.stringify({ ok: true, glb: out, seconds: 12 })]) });
  assert.deepEqual(seen, ["Loading", "Sculpting"]); assert.equal(new TextDecoder().decode(r.glb), "glTF"); assert.equal(r.seconds, 12);
});

test("sculptLocal surfaces the model's error; needs a front view", async () => {
  await assert.rejects(sculptLocal({ python: "py", script: "s.py", images: [{ view: "front", bytes: new Uint8Array([1]) }], spawnImpl: fakeSpawn(() => ['{"ok": false, "error": "out of memory"}'], false) }), /out of memory/);
  await assert.rejects(sculptLocal({ python: "py", script: "s.py", images: [{ view: "back", bytes: new Uint8Array([1]) }], spawnImpl: fakeSpawn(() => []) }), /front view/);
});
