# SPDX-License-Identifier: GPL-3.0-or-later
"""Print Plates, run inside Blender's Python: python tests/test_print_plates.py (needs `pip install bpy numpy`)."""
import os
import struct
import sys
import tempfile
import zlib

import bpy
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import lab_print_plates as add  # noqa: E402
from lab_print_plates import engine, exr  # noqa: E402

# published Cryptomatte test values for MurmurHash3 x86 32
assert exr.murmur3("") == 0 and exr.murmur3("hello") == 0x248BFA47 and exr.murmur3("hello, world") == 0x149BBB7F

# every screen prints the tone it is asked for
for kind in (*engine.SCREENS, "GRAIN"):
    for want in (0.05, 0.3, 0.5, 0.8, 1.0):
        got = engine.screen(np.full((900, 900), want, np.float32), kind, 45, 15, 600).mean()
        assert abs(got - want) < 0.02, (kind, want, got)
    assert not engine.screen(np.zeros((90, 90), np.float32), kind, 45, 15, 600).any()

# two overprinted inks are found again from the colour they make, for every pair in the starter set
pal = [add.INKS[i] for i in ("Yellow", "Fluorescent Pink", "Blue")]
A, P = engine.absorb(pal, "#FFFFFF"), np.ones(3)
for amount in ((1, 0, 0), (0, 1, 0), (0, 0, 1), (0.5, 0.5, 0), (0, 0.75, 0.5), (0, 0, 0)):
    made = P * np.prod([1 - k * a for k, a in zip(amount, A)], 0)
    back = engine.solve(engine.to_srgb(made)[None], pal, "#FFFFFF")[0]
    again = P * np.prod([1 - k * a for k, a in zip(back, A)], 0)
    assert np.abs(engine.to_srgb(again) - engine.to_srgb(made)).max() < 0.02, (amount, back)
assert engine.nearest_inks((0.1, 0.7, 0.3), pal, "#FFFFFF") == (0, 2), "green is yellow + blue"

a = np.zeros((41, 41), bool)
a[20, 20] = True
assert engine.grow(a, 5).any(0).sum() == 11

add.register()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 8, False
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 600, 400, 50
scene.view_settings.view_transform = "Standard"
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
cam.data.type, cam.data.ortho_scale, cam.location = "ORTHO", 6, (0, 0, 5)
scene.collection.objects.link(cam)
scene.camera = cam


def square(name, x, colour):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x - 1, -1, 0), (x + 1, -1, 0), (x + 1, 1, 0), (x - 1, 1, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    e, o = m.node_tree.nodes.new("ShaderNodeEmission"), m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value = (*engine.to_lin(np.array(colour)), 1)
    m.node_tree.links.new(e.outputs[0], o.inputs[0])
    me.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new(name, me))
    return m


pink, blue = square("Pink é", -1, (1, 0.28, 0.69)), square("Blue", 1, (0, 0.47, 0.75))
S = scene.lab_plates
bpy.ops.lab_plates.ink_set(name="Pink + Blue")
S.kind, S.trap, S.sheet = "GREY", 0, "A5"
tmp = tempfile.mkdtemp()
before = (scene.render.resolution_x, scene.render.film_transparent, scene.render.image_settings.file_format, scene.render.resolution_percentage)
job = add.make_plates(bpy.context, S, 60, 300, tmp)
assert before == (scene.render.resolution_x, scene.render.film_transparent, scene.render.image_settings.file_format, scene.render.resolution_percentage), "settings put back"
assert job["picks"] == {"Pink é": [0], "Blue": [1]}, job["picks"]
p, b = job["plates"]
H, W = p.shape
assert p[H // 2, W // 3] > 0.95 and p[H // 2, W * 2 // 3] == 0 and b[H // 2, W * 2 // 3] > 0.95 and b[H // 2, W // 3] == 0
assert p[5, 5] == b[5, 5] == 0, "bare paper outside"
assert not ((p > 0) & (b > 0)).any(), "no overlap asked for"
gap = np.argmax(b[H // 2] > 0) - (W - np.argmax(p[H // 2][::-1] > 0))
assert abs(gap) <= 1, f"plates meet, gap {gap}"

# overlap: the lighter pink runs 1 mm under the blue, the blue stays put
S.trap = 1
job = add.make_plates(bpy.context, S, 60, 300, tmp)
q, b2 = job["plates"]
over = ((q > 0) & (b2 > 0))[H // 2].sum()
assert abs(over - 300 / 25.4) <= 2, over
assert abs(int((b2 > 0).sum()) - int((b > 0).sum())) <= H, "blue unchanged"

# a second ink overprints, and removing an ink keeps the others pointed at the right one
blue.lab_plates.ink, blue.lab_plates.over = "1", "0"
job = add.make_plates(bpy.context, S, 60, 300, tmp)
assert job["picks"]["Blue"] == [1, 0]
bpy.ops.lab_plates.ink(remove=0)
assert blue.lab_plates.ink == "0" and blue.lab_plates.over == "NONE"

# by colour, all files
bpy.ops.lab_plates.ink_set(name="Pink + Blue")
blue.lab_plates.ink = "AUTO"
S.mode, S.kind, S.folder, S.dpi, S.detail, S.paper = "COLOUR", "ROUND", tmp, "300", 60, "White"
assert bpy.ops.lab_plates.make() == {"FINISHED"}
files = sorted(f for f in os.listdir(tmp) if f.startswith("Scene"))
assert files == ["Scene-1-Fluorescent-Pink.png", "Scene-2-Blue.png", "Scene-notes.txt", "Scene-plates.pdf", "Scene-proof.png"], files
raw = open(os.path.join(tmp, files[1]), "rb").read()
w, h = struct.unpack(">II", raw[16:24])
assert (w, h) == (round(8.268 * 300), round(5.827 * 300)) and struct.unpack(">I", raw[raw.index(b"pHYs") + 4:][:4])[0] == round(300 / 0.0254), (w, h)
n = raw.index(b"IDAT")
page = np.frombuffer(zlib.decompress(raw[n + 4:n + 4 + struct.unpack(">I", raw[n - 4:n])[0]]), np.uint8).reshape(h, w + 1)[:, 1:]
assert page[h // 2, w // 2 + 200] == 0 and page[h // 2, w // 2 - 200] == 255
assert bpy.data.images[add.PROOF].size[0] > 500
c = np.empty(4 * bpy.data.images[add.PROOF].size[0] * bpy.data.images[add.PROOF].size[1], np.float32)
bpy.data.images[add.PROOF].pixels.foreach_get(c)
pw, ph = bpy.data.images[add.PROOF].size
c = c.reshape(ph, pw, 4)
assert np.abs(c[ph // 2, pw // 3, :3] - (1, 0.28, 0.69)).max() < 0.05 and np.abs(c[ph // 2, pw * 2 // 3, :3] - (0, 0.47, 0.75)).max() < 0.06
add.unregister()
print("Print Plates: all checks passed in Blender", bpy.app.version_string)
