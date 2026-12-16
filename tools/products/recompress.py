#!/usr/bin/env python3
"""Re-save PNGs with zlib level 9 (shared/png.js writes them uncompressed). Pixels are unchanged.
  python3 tools/products/recompress.py <dir>"""
import sys, os
from PIL import Image
for root, _, files in os.walk(sys.argv[1]):
    for f in files:
        if f.lower().endswith(".png"):
            p = os.path.join(root, f); im = Image.open(p); im.load(); im.save(p, optimize=True)
