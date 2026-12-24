# SPDX-License-Identifier: GPL-3.0-or-later
"""Makes the files in lab_real_sky/data from their sources. Only needed to change them. Run with a Python that has bpy, numpy and Pillow:
    python blender/tools/make_sky_data.py <celestial> <geonames> <moon.jpg> <milkyway.exr>

celestial      the data folder of the npm package d3-celestial (BSD 3-Clause)
geonames       the data folder of the Python package geonamescache (GeoNames, CC BY 4.0)
moon.jpg       NASA CGI Moon Kit colour map, https://svs.gsfc.nasa.gov/4720
milkyway.exr   NASA Deep Star Maps 2020, milkyway_2020_4k.exr in celestial coordinates, https://svs.gsfc.nasa.gov/4851"""
import json
import os
import sys
import zlib

import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lab_real_sky", "data")


def read(*path):
    with open(os.path.join(*path), encoding="utf-8") as f:
        return json.load(f)


def write(name, data):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def stars(src):
    """Every star to magnitude 7.5, brightest first, as whole numbers: 0.0001 degrees, 0.01 magnitudes"""
    found = [f for f in read(src, "stars.8.json")["features"] if f["properties"]["mag"] <= 7.5]
    rows = sorted(((f["geometry"]["coordinates"][0] % 360, f["geometry"]["coordinates"][1], f["properties"]["mag"], float(f["properties"].get("bv") or 0.6), f["id"]) for f in found), key=lambda r: r[2])
    a = np.array(rows, np.float64)
    q = np.stack([np.round(a[:, 0] * 1e4), np.round(a[:, 1] * 1e4), np.round(a[:, 2] * 100), np.round(a[:, 3] * 100), a[:, 4]], 1).astype("<i4")
    with open(os.path.join(OUT, "stars.bin"), "wb") as f:
        f.write(zlib.compress(q.T.tobytes(), 9))
    return found


def figures(src, found):
    """Constellation lines and names, and the names of the brightest stars"""
    lines = {f["id"]: [[[round(x % 360, 4), round(y, 4)] for x, y in line] for line in f["geometry"]["coordinates"]] for f in read(src, "constellations.lines.json")["features"]}
    cons = {}
    for f in read(src, "constellations.json")["features"]:
        x, y = f["geometry"]["coordinates"]
        cons.setdefault(f["id"], {"name": f["properties"]["name"], "at": [round(x % 360, 3), round(y, 3)], "lines": lines.get(f["id"], [])})
    known = read(src, "starnames.json")
    names = {str(f["id"]): known[str(f["id"])]["name"] for f in found if f["properties"]["mag"] < 2.6 and known.get(str(f["id"]), {}).get("name")}
    write("figures.json", {"constellations": cons, "stars": names})


def cities(src):
    """Cities of 100,000 people or more, biggest first"""
    countries = read(src, "countries.json")
    rows = sorted((c for c in read(src, "cities15000.json").values() if c["population"] >= 100000 and c["timezone"]), key=lambda c: -c["population"])
    zones = sorted({c["timezone"] for c in rows})
    out = {}
    for c in rows:
        name = c["name"] + (", " + c["admin1code"] if c["countrycode"] == "US" else "")
        country = countries[c["countrycode"]]["name"]
        out.setdefault((name, country), [name, country, round(c["latitude"], 2), round(c["longitude"], 2), zones.index(c["timezone"])])
    write("cities.json", {"zones": zones, "cities": list(out.values())})


def moon(src):
    from PIL import Image
    Image.open(src).convert("RGB").resize((1024, 512), Image.LANCZOS).save(os.path.join(OUT, "moon.jpg"), quality=88)


def blur(img, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2)
    k /= k.sum()
    across, both = np.zeros_like(img), np.zeros_like(img)
    for i, v in zip(range(-3 * r, 3 * r + 1), k):
        across += np.roll(img, i, 1) * v
    for i, v in zip(range(-3 * r, 3 * r + 1), k):
        both += across[np.clip(np.arange(len(img)) + i, 0, len(img) - 1)] * v
    return both


def milky_way(src):
    import bpy
    from PIL import Image
    im = bpy.data.images.load(os.path.abspath(src))
    w, h = im.size
    a = np.empty(w * h * 4, "f")
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[::-1, :, :3]
    a = np.roll(a[:, ::-1], w // 2, 1)  # right ascension 0 to 360 from left to right
    g = np.clip(a / 0.79, 0, 1) ** (1 / 2.2)
    fine, soft = blur(g.astype("f"), 2), blur(g.astype("f"), 7)
    # keep the detail of the bright band, smooth the grain of the faint sky
    t = np.clip((soft.mean(-1) - 0.13) / (0.22 - 0.13), 0, 1)
    k = (t * t * (3 - 2 * t))[..., None]
    out = soft * (1 - k) + (fine * 0.6 + g * 0.4) * k
    Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, "milky_way.jpg"), quality=88)


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    celestial, geonames, moon_file, milky_file = sys.argv[1:]
    figures(celestial, stars(celestial))
    cities(geonames)
    moon(moon_file)
    milky_way(milky_file)
