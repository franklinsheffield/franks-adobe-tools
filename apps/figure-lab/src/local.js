// Figure Lab "Local AI": runs free 3D models on this computer instead of shared Hugging Face GPUs.
// Full settings, no daily quota, drawings never leave the machine. Runs local-ai/sculpt.py with the Python
// that local-ai/install.sh set up in ~/FigureLab-LocalAI. Node only (Electron main process).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export const LOCAL_ROOT = path.join(os.homedir(), "FigureLab-LocalAI");
export const LOCAL_MODELS = {
  hunyuan2mv: { label: "Hunyuan3D-2mv on this Mac (front/side/back, best for turnarounds)", views: ["front", "left", "back", "right"] },
  trellis2: { label: "TRELLIS.2 on this Mac (one image, most detail)", views: ["front"] }
};

export function findPython(root = LOCAL_ROOT) {
  if (process.env.FL_PYTHON && fs.existsSync(process.env.FL_PYTHON)) return process.env.FL_PYTHON;
  for (const d of [["Hunyuan3D-2", ".venv"], ["Hunyuan3D-2", "venv"], [".venv"], ["venv"], ["hunyuan-venv"]]) for (const b of [["bin", "python"], ["Scripts", "python.exe"]]) { const p = path.join(root, ...d, ...b); if (fs.existsSync(p)) return p; }
  return null;
}
export function status(root = LOCAL_ROOT) {
  const python = findPython(root);
  return { installed: !!python, python, root, trellis: fs.existsSync(path.join(root, "trellis-mac")) };
}

// images: [{ view: "front"|"side"|"left"|"back"|"right", bytes }]. Side view = the figure seen from its right,
// which Hunyuan3D-2mv calls "left" (tested on the Mac 2026-12-16).
export function argsFor(model, files, outPath, opts = {}) {
  const a = ["--model", model, "--out", outPath];
  for (const [view, file] of Object.entries(files)) a.push("--" + (view === "side" ? "left" : view), file);
  if (opts.turbo) a.push("--turbo");
  if (opts.steps) a.push("--steps", String(opts.steps));
  if (opts.octree) a.push("--octree", String(opts.octree));
  return a;
}

export async function sculptLocal({ model = "hunyuan2mv", images, script, python, opts = {}, onStatus = () => {}, spawnImpl = spawn }) {
  const py = python || findPython();
  if (!py) throw new Error("Local AI isn't installed yet. Run local-ai/install.sh once (about 15 minutes, no admin password).");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "figlab-")), files = {};
  for (const im of images) { if (model === "trellis2" && im.view !== "front") continue; const f = path.join(dir, im.view + ".png"); fs.writeFileSync(f, im.bytes); files[im.view] = f; }
  if (!files.front) throw new Error("Local AI needs a front view");
  const out = path.join(dir, "model.glb");
  return await new Promise((resolve, reject) => {
    const p = spawnImpl(py, [script, ...argsFor(model, files, out, opts)], { env: { ...process.env, PYTORCH_ENABLE_MPS_FALLBACK: "1" } });
    let buf = "", last = null, err = "";
    p.stdout.on("data", (d) => {
      buf += d; let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        try { const j = JSON.parse(line); if (j.status) onStatus(j.status); if ("ok" in j) last = j; } catch { /* library output */ }
      }
    });
    p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    p.on("error", reject);
    p.on("close", () => {
      if (last && last.ok && fs.existsSync(last.glb)) resolve({ glb: new Uint8Array(fs.readFileSync(last.glb)), seconds: last.seconds, provider: "local-" + model });
      else reject(new Error(last ? last.error : "Local AI stopped: " + err.trim().split("\n").slice(-1)[0]));
      fs.rmSync(dir, { recursive: true, force: true });
    });
  });
}
