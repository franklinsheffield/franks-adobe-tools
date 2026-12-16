#!/usr/bin/env python3
"""Figure Lab Local AI: run free 3D models on this computer (Apple silicon MPS, NVIDIA CUDA or CPU).

  python sculpt.py --model hunyuan2mv --front f.png [--left s.png] [--back b.png] [--right r.png] --out model.glb
  python sculpt.py --model trellis2 --front f.png --out model.glb --trellis-dir ~/FigureLab-LocalAI/trellis-mac

Prints one JSON line per step on stdout: {"status": "..."} and finally {"ok": true, "glb": path, ...} or {"ok": false, "error": "..."}.
Installed by Figure Lab's Local AI setup into ~/FigureLab-LocalAI. Model licences: Hunyuan3D-2 = Tencent Hunyuan 3D
community licence (not the EU, UK or South Korea; separate licence over 1M monthly users). TRELLIS.2 = MIT.
"""
import argparse, json, os, subprocess, sys, time


def say(**kw):
    print(json.dumps(kw), flush=True)


def device():
    import torch
    if torch.backends.mps.is_available():
        return "mps"
    if torch.cuda.is_available():
        return "cuda"
    return "cpu"


def hunyuan(a):
    from PIL import Image
    from hy3dgen.rembg import BackgroundRemover
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline, FloaterRemover, DegenerateFaceRemover, FaceReducer
    views = {k: getattr(a, k) for k in ("front", "left", "back", "right") if getattr(a, k)}
    if "front" not in views:
        raise SystemExit("Hunyuan3D-2mv needs a front view")
    rm = BackgroundRemover()
    imgs = {}
    for k, p in views.items():
        im = Image.open(p)
        imgs[k] = im if im.mode == "RGBA" else rm(im.convert("RGB"))
    dev = device()
    say(status=f"Loading Hunyuan3D-2mv on {dev} (first run downloads ~9 GB)")
    sub = "hunyuan3d-dit-v2-mv-turbo" if a.turbo else "hunyuan3d-dit-v2-mv"
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained("tencent/Hunyuan3D-2mv", subfolder=sub, device=dev)
    if a.turbo:
        try:
            pipe.enable_flashvdm()
        except Exception:
            pass
    say(status=f"Sculpting ({a.steps} steps)")
    mesh = pipe(image=imgs, num_inference_steps=a.steps, octree_resolution=a.octree, num_chunks=20000, output_type="trimesh")[0]
    say(status="Tidying the mesh")
    mesh = FloaterRemover()(mesh)
    mesh = DegenerateFaceRemover()(mesh)
    mesh = FaceReducer()(mesh, max_facenum=a.faces)
    mesh.export(a.out)


def trellis2(a):
    d = os.path.expanduser(a.trellis_dir)
    if not os.path.isdir(d):
        raise SystemExit("TRELLIS.2 is not installed (" + d + ")")
    py = os.path.join(d, ".venv", "bin", "python")
    script = os.path.join(d, "generate.py")
    cmd = [py if os.path.exists(py) else sys.executable, script, a.front, "--output", a.out, "--pipeline", "512"]
    if not a.texture:
        cmd.append("--no-texture")
    say(status="Sculpting with TRELLIS.2 (about 5 minutes)")
    r = subprocess.run(cmd, cwd=d, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(a.out):
        tail = (r.stderr or r.stdout).strip().splitlines()[-3:]
        raise SystemExit("TRELLIS.2 failed: " + " | ".join(tail))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", choices=["hunyuan2mv", "trellis2"], default="hunyuan2mv")
    for v in ("front", "left", "back", "right"):
        p.add_argument("--" + v)
    p.add_argument("--out", required=True)
    p.add_argument("--steps", type=int, default=50)
    p.add_argument("--octree", type=int, default=380)
    p.add_argument("--faces", type=int, default=40000)
    p.add_argument("--turbo", action="store_true")
    p.add_argument("--texture", action="store_true")
    p.add_argument("--trellis-dir", default="~/FigureLab-LocalAI/trellis-mac")
    a = p.parse_args()
    t0 = time.time()
    try:
        (hunyuan if a.model == "hunyuan2mv" else trellis2)(a)
        say(ok=True, glb=a.out, seconds=round(time.time() - t0, 1))
    except SystemExit as e:
        say(ok=False, error=str(e))
    except Exception as e:  # keep the app's error message short and readable
        say(ok=False, error=type(e).__name__ + ": " + str(e)[:300])


if __name__ == "__main__":
    main()
