# SPDX-License-Identifier: GPL-3.0-or-later
"""Makes the zips Blender installs, one per add-on:  python blender/tools/pack.py [output folder, else blender/dist]"""
import os
import sys
import tomllib
import zipfile

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "dist")
os.makedirs(out, exist_ok=True)
for name in sorted(os.listdir(HERE)):
    top = os.path.join(HERE, name)
    if not os.path.isfile(os.path.join(top, "blender_manifest.toml")):
        continue
    with open(os.path.join(top, "blender_manifest.toml"), "rb") as f:
        m = tomllib.load(f)
    for w in m.get("wheels", []):
        if not os.path.isfile(os.path.join(top, w)):
            sys.exit(f"{name}: {w} is missing")
    path = os.path.join(out, f"{m['id']}-{m['version']}.zip")
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for folder, dirs, files in os.walk(top):
            dirs[:] = sorted(d for d in dirs if d != "__pycache__")
            for f in sorted(files):
                if not f.startswith(".") and not f.endswith(".pyc"):
                    p = os.path.join(folder, f)
                    z.write(p, os.path.relpath(p, top))
    print(f"{path}  {os.path.getsize(path) / 1e6:.1f} MB")
