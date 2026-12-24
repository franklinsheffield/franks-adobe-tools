# SPDX-License-Identifier: GPL-3.0-or-later
"""The sky as Blender objects.

Everything hangs on one empty that follows the camera: a dome of stars, lines and names that turns as one piece, the Moon,
the planets and a moonlight lamp. The things that change with time are listed once in Rig.apply(), so a live change and an
animation use the same code."""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

from . import ephemeris as E

TAG = "lab_real_sky"
NAME = "Real Sky"
NIGHT = ((0.012, 0.019, 0.038), (0.004, 0.008, 0.021))  # the glow of a dark sky, low down and high up
CON = {"line": (0.35, 0.6, 1.0), "text": (0.55, 0.75, 1.0)}
PLANET = {"Mercury": (1, 0.88, 0.75), "Venus": (1, 0.97, 0.88), "Mars": (1, 0.45, 0.22), "Jupiter": (1, 0.9, 0.76), "Saturn": (1, 0.86, 0.6)}
# Blender's sky is as dark at night as the real one. This opens the exposure as the sun goes down: (sun height, brightness)
GAIN = ((-90, 10), (-9, 10), (-6, 7), (-4, 3.6), (-2, 1.3), (0, 0.62), (2, 0.34), (5, 0.19), (10, 0.115), (30, 0.08), (90, 0.07))


def gain(alt):
    xs, ys = zip(*GAIN)
    return float(np.exp(np.interp(alt, xs, np.log(ys))))


def smooth(x, a, b):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ scene bits

def tagged(coll):
    return [d for d in coll if d.get(TAG)]


def clear(scene):
    """Take our sky out and put the old world back"""
    root = find(scene)
    for o in ([root] + list(root.children_recursive)) if root else []:
        data = o.data
        bpy.data.objects.remove(o)
        if data and not data.users:
            {"MESH": bpy.data.meshes, "SUN": bpy.data.lights}[getattr(data, "type", "MESH")].remove(data)
    for c in tagged(bpy.data.collections):
        if not c.objects:
            bpy.data.collections.remove(c)
    if scene.world and scene.world.get(TAG):
        scene.world = scene.lab_sky.world_before
    for pool in (bpy.data.worlds, bpy.data.materials, bpy.data.node_groups, bpy.data.actions):
        for d in tagged(pool):
            if d.users == (1 if d.use_fake_user else 0):
                pool.remove(d)


def find(scene):
    return next((o for o in scene.objects if o.get(TAG) == "root"), None)


def obj(coll, parent, name, data, kind):
    o = bpy.data.objects.new(name, data)
    o[TAG] = kind
    coll.objects.link(o)
    o.parent = parent
    o.hide_select = kind != "root"
    if kind != "root":
        # seen by the camera, in mirrors and in water, but never lights or shades the scene
        o.visible_diffuse = o.visible_shadow = o.visible_volume_scatter = False
    return o


def mesh(name, verts, faces, points=None, uv=None, mat=None):
    """faces: (n, 4) corner numbers. points: name -> (type, per-corner values)"""
    m = bpy.data.meshes.new(name)
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    n, k = faces.shape
    m.vertices.add(len(verts))
    m.vertices.foreach_set("co", verts.ravel())
    m.loops.add(n * k)
    m.loops.foreach_set("vertex_index", faces.ravel())
    m.polygons.add(n)
    m.polygons.foreach_set("loop_start", np.arange(0, n * k, k, np.int32))
    m.update(calc_edges=True)
    m.shade_smooth()
    for key, (kind, v) in (points or {}).items():
        a = m.attributes.new(key, kind, "POINT")
        a.data.foreach_set("vector" if kind == "FLOAT_VECTOR" else "value", np.asarray(v, np.float32).ravel())
    if uv is not None:
        m.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(uv, np.float32)[faces.ravel()].ravel())
    if mat:
        m.materials.append(mat)
    m[TAG] = "mesh"
    return m


def frame_at(d, up):
    """Right and up directions for something seen at d by a viewer in the middle"""
    right = np.cross(d, up)
    size = np.linalg.norm(right, axis=-1, keepdims=True)
    right = np.where(size < 1e-6, np.array([1.0, 0, 0]), right / np.maximum(size, 1e-9))
    return right, np.cross(right, d)


def quads(d, half, up=(0, 0, 1.0)):
    """Little squares facing the middle. d: (n, 3) directions, half: (n,) half widths in radians"""
    r, u = frame_at(d, np.broadcast_to(np.asarray(up, float), d.shape))
    half = np.tan(np.asarray(half))[:, None]
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    v = np.stack([d + (r * x + u * y) * half for x, y in corners], 1).reshape(-1, 3)
    spot = np.tile(np.array([(x, y, 0) for x, y in corners], np.float32), (len(d), 1))
    return v, np.arange(len(v)).reshape(-1, 4), spot


def ribbon(paths, half):
    """Flat strips along lines of directions. Returns verts, faces, across (-1..1), along (0..1), and which path each point is on"""
    V, F, X, T, P, at = [], [], [], [], [], 0
    for i, p in enumerate(paths):
        n = len(p)
        step = np.gradient(p, axis=0)
        side = np.cross(p, step)
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
        w = (half[i] if np.ndim(half) else half)
        V.append(np.stack([p - side * w, p + side * w], 1).reshape(-1, 3))
        k = at + 2 * np.arange(n - 1)
        F.append(np.stack([k, k + 1, k + 3, k + 2], 1))
        X.append(np.tile([-1.0, 1.0], n))
        T.append(np.repeat(np.linspace(0, 1, n), 2))
        P.append(np.full(2 * n, i))
        at += 2 * n
    return tuple(np.concatenate(a) for a in (V, F, X, T, P))


_glyphs = {}


def text_mesh(text):
    """(verts, triangles) of a word, centred, one unit high"""
    if text not in _glyphs:
        c = bpy.data.curves.new("tmp", "FONT")
        c.body, c.align_x, c.align_y, c.space_character, c.resolution_u = text, "CENTER", "CENTER", 1.15, 3
        o = bpy.data.objects.new("tmp", c)
        m = bpy.data.meshes.new_from_object(o)
        v = np.empty(len(m.vertices) * 3, np.float32)
        m.vertices.foreach_get("co", v)
        m.calc_loop_triangles()
        t = np.empty(len(m.loop_triangles) * 3, np.int32)
        m.loop_triangles.foreach_get("vertices", t)
        bpy.data.meshes.remove(m)
        bpy.data.objects.remove(o)
        bpy.data.curves.remove(c)
        _glyphs[text] = v.reshape(-1, 3)[:, :2], t.reshape(-1, 3)
    return _glyphs[text]


def labels(items, up):
    """items: (text, direction, size in radians, drop below the spot in radians)"""
    V, F, at = [], [], 0
    for text, d, size, drop in items:
        v, t = text_mesh(text)
        r, u = frame_at(np.asarray(d, float), np.asarray(up, float))
        V.append(d + r * v[:, :1] * size + u * (v[:, 1:] * size - drop))
        F.append(t + at)
        at += len(v)
    return np.concatenate(V), np.concatenate(F)


def star_tint(bv, amount):
    """Colour of a star from its B-V number (temperature by Ballesteros 2012, black-body colour by a short fit)"""
    bv = np.clip(bv, -0.35, 1.9)
    T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 100
    r = np.where(T <= 66, 1, 1.2929 * np.maximum(T - 60, 1e-3) ** -0.1332)
    g = np.where(T <= 66, 0.39008 * np.log(T) - 0.63184, 1.1299 * np.maximum(T - 60, 1e-3) ** -0.0755)
    b = np.where(T >= 66, 1, 0.5432 * np.log(np.maximum(T - 10, 1e-3)) - 1.1963)
    c = np.clip(np.stack([r, g, b], 1), 0, 1) ** 2.2
    c = c / c.max(1, keepdims=True)
    grey = c.mean(1, keepdims=True)
    return np.clip(grey + (c - grey) * amount, 0, None)


# ------------------------------------------------------------------ nodes

class Nodes:
    """Short-hand for building a node tree in code"""

    def __init__(self, tree):
        self.t = tree
        self.x = 0

    def new(self, kind, inputs=(), out=0, **props):
        n = self.t.nodes.new(kind)
        n.location = (self.x, 0)
        self.x += 40
        for k, v in props.items():
            setattr(n, k, v)
        for i, v in (inputs.items() if isinstance(inputs, dict) else enumerate(inputs)):
            if v is None:
                continue
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n.outputs[out] if out is not None else n

    def math(self, op, *a, clamp=False):
        return self.new("ShaderNodeMath", a, operation=op, use_clamp=clamp)

    def ramp(self, x, a, b, lo=0.0, hi=1.0):
        return self.new("ShaderNodeMapRange", [x, a, b, lo, hi], interpolation_type="SMOOTHSTEP")

    def tint(self, colour, by):
        """colour times a number"""
        return self.new("ShaderNodeVectorMath", {0: colour, "Scale": by}, operation="SCALE")

    def attr(self, name, out="Fac", kind="GEOMETRY"):
        return self.new("ShaderNodeAttribute", out=out, attribute_name=name, attribute_type=kind)


STATE = ("limit", "sun_x", "sun_y", "sun_z", "elapsed", "marks", "night", "edge", "corona", "moon")


def state_group():
    """The numbers that change through the night, in one place for every material"""
    g = bpy.data.node_groups.new(NAME + " state", "ShaderNodeTree")
    g[TAG] = "state"
    out = g.nodes.new("NodeGroupOutput")
    for i, k in enumerate(STATE):
        g.interface.new_socket(k, in_out="OUTPUT", socket_type="NodeSocketFloat")
        v = g.nodes.new("ShaderNodeValue")
        v.name = v.label = k
        v.location = (-200, -100 * i)
        g.links.new(v.outputs[0], out.inputs[i])
    return g


def material(name, state, recipe):
    m = bpy.data.materials.new(f"{NAME} {name}")
    m[TAG] = name
    m.use_nodes = True
    m.node_tree.nodes.clear()
    n = Nodes(m.node_tree)
    s = n.new("ShaderNodeGroup", out=None, node_tree=state)
    colour, solid = recipe(n, {k: s.outputs[k] for k in STATE})
    clear_ = n.new("ShaderNodeBsdfTransparent", [n.new("ShaderNodeCombineColor", [solid] * 3) if solid is not None else (1, 1, 1, 1)])
    glow = n.new("ShaderNodeEmission", [colour, 1.0])
    n.new("ShaderNodeOutputMaterial", [n.new("ShaderNodeAddShader", [clear_, glow])], out=None)
    m.surface_render_method = "BLENDED"
    m.use_backface_culling = False
    return m


def horizon(n):
    """1 high in the sky, 0 below the horizon"""
    look = n.new("ShaderNodeSeparateXYZ", [n.new("ShaderNodeNewGeometry", out="Incoming")], out=2)
    return n.ramp(n.math("MULTIPLY", look, -1), -0.002, 0.16)


def fade(n, S, value):
    if S.below:
        return value
    return n.math("MULTIPLY", value, horizon(n))


def star_recipe(S, mag, tint, trail=False):
    def go(n, st):
        kind = "OBJECT" if mag == "OBJECT" else "GEOMETRY"
        m = n.attr("sky_mag", kind=kind)
        # stars come out one by one as the light goes: the faintest star you could see is `limit`
        seen = n.ramp(n.math("SUBTRACT", st["limit"], m), -0.1, 1.4)
        if trail:
            across = n.math("ABSOLUTE", n.attr("sky_across"))
            shape = n.ramp(across, 1, 0.25)
            shape = n.math("MULTIPLY", shape, n.math("LESS_THAN", n.attr("sky_age"), st["elapsed"]))
        else:
            r = n.new("ShaderNodeVectorMath", [n.attr("sky_spot", "Vector")], out="Value", operation="LENGTH")
            core = n.math("EXPONENT", n.math("MULTIPLY", n.math("POWER", n.math("MULTIPLY", r, 4.0), 2), -1))
            halo = n.math("MULTIPLY", n.math("POWER", n.math("SUBTRACT", 1, r, clamp=True), 3), 0.07)
            shape = n.math("ADD", core, halo)
            if S.twinkle > 0:
                f = n.new("ShaderNodeValue", out=None)
                f.name = "frame"
                d = f.outputs[0].driver_add("default_value").driver
                d.expression = "frame*0.35"
                seed = n.attr("sky_seed", kind=kind)
                wave = n.new("ShaderNodeTexNoise", {"W": n.math("ADD", f.outputs[0], n.math("MULTIPLY", seed, 977)), "Scale": 1.0, "Detail": 1.0}, noise_dimensions="1D")
                shape = n.math("MULTIPLY", shape, n.math("ADD", 1, n.math("MULTIPLY", n.math("SUBTRACT", wave, 0.5), 2.6 * S.twinkle), clamp=False))
        # brighter stars are brighter, but squeezed: real stars differ 1,000-fold and a picture can't show that
        power = n.math("POWER", 10, n.math("MULTIPLY", n.math("SUBTRACT", m, 3.2), -0.24))
        v = n.math("MULTIPLY", n.math("MULTIPLY", shape, power), n.math("MULTIPLY", seen, 1.9 * S.star_light))
        colour = n.attr("sky_tint", "Vector", kind=kind) if tint else (1, 1, 1)
        return n.tint(colour, fade(n, S, v)), None
    return go


def mark_recipe(S, colour, strength, lines=False):
    def go(n, st):
        v = n.math("MULTIPLY", st["marks"], strength)
        if lines:
            v = n.math("MULTIPLY", v, n.ramp(n.math("ABSOLUTE", n.attr("sky_across")), 1, 0.3))
        return n.tint(colour, fade(n, S, v)), None
    return go


def milky_recipe(S, img):
    def go(n, st):
        pic = n.new("ShaderNodeTexImage", [n.new("ShaderNodeUVMap")], image=img, extension="EXTEND")
        empty = n.ramp(n.new("ShaderNodeRGBToBW", [pic]), 0.013, 0.05)  # the map's grain must not show in empty sky
        v = n.math("MULTIPLY", empty, n.math("MULTIPLY", n.ramp(st["limit"], 4.2, 6.6), 0.75 * S.milky))
        return n.tint(pic, fade(n, S, v)), None
    return go


def moon_recipe(S, img):
    def go(n, st):
        pic = n.new("ShaderNodeTexImage", [n.new("ShaderNodeUVMap")], image=img, interpolation="Cubic")
        sun = n.new("ShaderNodeCombineXYZ", [st["sun_x"], st["sun_y"], st["sun_z"]])
        face = n.new("ShaderNodeVectorMath", [n.new("ShaderNodeNewGeometry", out="Normal"), sun], out="Value", operation="DOT_PRODUCT")
        # the Moon's dust throws light back, so a full moon looks flat and even, not like a ball
        lit = n.math("POWER", n.ramp(face, -0.01, 0.35), 0.7)
        v = n.math("ADD", n.math("MULTIPLY", lit, st["moon"]), n.math("MULTIPLY", st["night"], 0.006 * S.moon_light))
        rock = n.tint(n.new("ShaderNodeGamma", [pic, 1.7]), v)
        # at night the dark side hides the stars behind it but not the air in front of it. By day it shows only where it covers the sun
        air = n.tint(NIGHT[1], st["night"])
        look = n.new("ShaderNodeNewGeometry", out="Incoming")
        off = n.new("ShaderNodeVectorMath", [n.new("ShaderNodeVectorMath", [look, sun], operation="CROSS_PRODUCT")], out="Value", operation="LENGTH")
        solid = n.math("MAXIMUM", n.math("MINIMUM", st["night"], 1), n.math("LESS_THAN", off, st["edge"]))
        return n.tint(n.new("ShaderNodeVectorMath", [rock, air], operation="ADD"), fade(n, S, 1.0)), n.math("SUBTRACT", 1, solid)
    return go


def corona_recipe(S):
    def go(n, st):
        # 1 at the sun's edge, 7 at the edge of the square
        at = n.new("ShaderNodeVectorMath", {0: n.attr("sky_spot", "Vector"), "Scale": 7.0}, operation="SCALE")
        r = n.new("ShaderNodeVectorMath", [at], out="Value", operation="LENGTH")
        ray = n.new("ShaderNodeVectorMath", [at], operation="NORMALIZE")
        broad = n.new("ShaderNodeTexNoise", {"Vector": ray, "Scale": 1.5, "Detail": 1.0})
        fine = n.new("ShaderNodeTexNoise", {"Vector": ray, "Scale": 11.0, "Detail": 4.0})
        reach = n.math("ADD", n.math("MULTIPLY", broad, -3.0), 4.4)  # long streamers one way, short plumes the other
        v = n.math("POWER", n.math("MAXIMUM", r, 0.9), n.math("MULTIPLY", reach, -1))
        v = n.math("MULTIPLY", v, n.ramp(fine, 0.2, 0.8, 0.45, 1.5))
        v = n.math("MULTIPLY", n.math("MULTIPLY", v, n.ramp(r, 7, 3)), n.math("MULTIPLY", st["corona"], 2.6))
        rim = n.math("MULTIPLY", n.ramp(r, 1.1, 1.02), n.math("MULTIPLY", st["corona"], n.ramp(fine, 0.62, 0.72, 0, 5)))
        return n.new("ShaderNodeVectorMath", [n.tint((0.86, 0.92, 1.0), v), n.tint((1, 0.12, 0.2), rim)], operation="ADD"), None
    return go


def picture(name):
    img = bpy.data.images.load(os.path.join(E.HERE, name), check_existing=True)
    if not img.packed_file:
        img.pack()  # so the scene still works on a computer without the add-on
    return img


def make_world(S, state):
    w = bpy.data.worlds.new(NAME)
    w[TAG] = "world"
    if w.node_tree is None:
        w.use_nodes = True
    w.node_tree.nodes.clear()
    n = Nodes(w.node_tree)
    air = n.new("ShaderNodeTexSky", out=None, sky_type="MULTIPLE_SCATTERING")
    air.name = "air"
    air.aerosol_density = S.haze
    day = n.new("ShaderNodeBackground", [air.outputs[0], 1.0], out=None)
    day.name = "day"
    st = n.new("ShaderNodeGroup", out=None, node_tree=state)
    up = n.new("ShaderNodeSeparateXYZ", [n.new("ShaderNodeTexCoord", out="Generated")], out=2)
    mix = n.new("ShaderNodeMix", {"Factor": n.ramp(up, 0.0, 0.7)}, out=None, data_type="RGBA")
    mix.inputs[6].default_value, mix.inputs[7].default_value = (*NIGHT[0], 1), (*NIGHT[1], 1)
    night = n.new("ShaderNodeBackground", [mix.outputs[2], n.math("MULTIPLY", st.outputs["night"], n.ramp(up, -0.05, 0.0, 0.12, 1.0))])
    n.new("ShaderNodeOutputWorld", [n.new("ShaderNodeAddShader", [day.outputs[0], night])], out=None)
    return w


# ------------------------------------------------------------------ the whole sky

def pixel(scene):
    """Angle one pixel of the picture covers, in radians"""
    cam, R = scene.camera, scene.render
    wide = R.resolution_x * R.resolution_percentage / 100
    if not cam or cam.type != "CAMERA" or cam.data.type != "PERSP":
        return math.radians(50) / wide
    return 2 * math.tan(cam.data.angle_x / 2) / wide if R.resolution_x >= R.resolution_y else 2 * math.tan(cam.data.angle_y / 2) / (wide * R.resolution_y / R.resolution_x)


def turned(S):
    return np.array(Matrix.Rotation(-S.north, 3, "Z"))


def build(scene, now, lat, lon):
    S = scene.lab_sky
    clear(scene)
    if not (scene.world and scene.world.get(TAG)):
        S.world_before = scene.world
    coll = bpy.data.collections.new(NAME)
    coll[TAG] = "coll"
    scene.collection.children.link(coll)
    cam = scene.camera
    far = S.radius or (cam.data.clip_end * 0.97 if cam and cam.type == "CAMERA" else 1000)
    px = pixel(scene)
    state = state_group()
    root = obj(coll, None, NAME, None, "root")
    root.empty_display_size = 0.5
    if cam:
        c = root.constraints.new("COPY_LOCATION")
        c.target = cam
    sky = E.sky(now, lat, lon)
    T = turned(S)
    up = (T @ sky["stars"]).T @ np.array([0, 0, 1.0])  # straight up, as the stars see it

    dome = obj(coll, root, NAME + " stars", pivot_mesh(), "dome")
    dome.rotation_mode = "QUATERNION"

    def on_dome(name, data):
        o = obj(coll, dome, f"{NAME} {name}", data, name)
        return o

    ra, dec, mag, bv, hip = E.stars()
    d = E.unit(ra, dec)
    if S.milky > 0:
        w, h = 96, 48
        u, v = np.meshgrid(np.linspace(0, 1, w + 1), np.linspace(0, 1, h + 1))
        i = (np.arange(h)[:, None] * (w + 1) + np.arange(w)).ravel()
        on_dome("milky way", mesh("milky way", E.unit(u.ravel() * 360, v.ravel() * 180 - 90) * far, np.stack([i, i + 1, i + w + 2, i + w + 1], 1),
                                  uv=np.stack([u.ravel(), v.ravel()], 1), mat=material("milky way", state, milky_recipe(S, picture("milky_way.jpg")))))
    tints = star_tint(bv, S.star_colour)
    seeds = np.random.default_rng(7).random(len(mag))
    size = px * S.star_size * np.clip(1.0 + (3.5 - mag) * 0.2, 0.62, 2.1)
    if S.trails > 0:
        # the pictures star photographers take: the shutter stays open while the sky turns around the pole
        use = mag < min(S.limit, 5.6)
        axis = E.pole_of(now)
        n = max(8, int(S.trails * 15 / 1.5))
        a = np.linspace(0, math.radians(S.trails * 15.041), n + 1)
        p = d[use]
        along = (p @ axis)[:, None] * axis
        side = p - along
        cross = np.cross(axis, side)
        paths = along[:, None] + side[:, None] * np.cos(a)[None, :, None] + cross[:, None] * np.sin(a)[None, :, None]
        V, F, X, A_, P = ribbon(list(paths), size[use] * 0.9)
        on_dome("trails", mesh("trails", V * far * 0.995, F, {"sky_across": ("FLOAT", X), "sky_age": ("FLOAT", A_), "sky_mag": ("FLOAT", mag[use][P]), "sky_tint": ("FLOAT_VECTOR", tints[use][P])},
                               mat=material("trails", state, star_recipe(S, "POINT", True, trail=True))))
    else:
        use = mag <= S.limit + 0.1
        V, F, spot = quads(d[use], size[use] * 4)
        k = lambda x: np.repeat(x[use], 4, 0)
        on_dome("points", mesh("points", V * far * 0.995, F, {"sky_spot": ("FLOAT_VECTOR", spot), "sky_mag": ("FLOAT", k(mag)), "sky_tint": ("FLOAT_VECTOR", k(tints)), "sky_seed": ("FLOAT", k(seeds))},
                               mat=material("points", state, star_recipe(S, "POINT", True))))
    fig = E.figures()
    unit_text = px * scene.render.resolution_y * scene.render.resolution_percentage / 100 / 46 * S.text_size
    if S.lines:
        paths = []
        for c in fig["constellations"].values():
            for line in c["lines"]:
                p = E.unit(*np.array(line).T)
                for a, b in zip(p[:-1], p[1:]):
                    # leave a small gap at each star, and bend long lines along the dome
                    ang = math.acos(min(1, float(a @ b)))
                    gap = min(0.3, 7 * px * S.star_size / max(ang, 1e-6))
                    f = np.linspace(gap, 1 - gap, 2 + int(ang / 0.05))[:, None]
                    q = a * (1 - f) + b * f
                    paths.append(q / np.linalg.norm(q, axis=1, keepdims=True))
        V, F, X, _, _ = ribbon(paths, px * 1.1)
        on_dome("lines", mesh("lines", V * far * 0.992, F, {"sky_across": ("FLOAT", X)}, mat=material("lines", state, mark_recipe(S, CON["line"], 0.35, True))))
    items = []
    if S.names:
        items += [(c["name"].upper(), E.unit(*c["at"]), unit_text, 0) for c in fig["constellations"].values()]
    if S.star_names:
        where = {int(h): i for i, h in enumerate(hip)}
        items += [(name, d[where[int(h)]], unit_text * 0.8, unit_text * 1.2) for h, name in fig["stars"].items() if int(h) in where]
    if items:
        V, F = labels(items, up)
        on_dome("names", mesh("names", V * far * 0.99, F, mat=material("names", state, mark_recipe(S, CON["text"], 0.5))))

    if S.planets:
        look = material("planets", state, star_recipe(S, "OBJECT", True))
        words = material("planet names", state, mark_recipe(S, (1, 0.85, 0.6), 0.6)) if S.star_names else None
        for i, (name, p) in enumerate(sky["planets"].items()):
            half = px * S.star_size * min(max(1.0 + (3.5 - p["mag"]) * 0.2, 0.8), 2.4) * 4
            V, F, spot = quads(np.array([[0, 1.0, 0]]), [half])
            o = obj(coll, root, f"{NAME} {name}", mesh(name, V * far * 0.985, F, {"sky_spot": ("FLOAT_VECTOR", spot)}, mat=look), "planet")
            o["sky_mag"], o["sky_seed"], o["sky_tint"] = float(p["mag"]), i * 0.37, PLANET[name]
            o["planet"] = name
            o.rotation_mode = "QUATERNION"
            if words:
                V, F = labels([(name, np.array([0, 1.0, 0]), unit_text * 0.9, unit_text * 1.4)], (0, 0, 1))
                obj(coll, o, f"{NAME} {name} name", mesh(name + " name", V * far * 0.985, F, mat=words), "planet name")
    w, h = 64, 32
    u, v = np.meshgrid(np.linspace(0, 1, w + 1), np.linspace(0, 1, h + 1))
    i = (np.arange(h)[:, None] * (w + 1) + np.arange(w)).ravel()
    ball = mesh("moon", E.unit(u.ravel() * 360 - 180, v.ravel() * 180 - 90), np.stack([i, i + 1, i + w + 2, i + w + 1], 1), uv=np.stack([u.ravel(), v.ravel()], 1),
                mat=material("moon", state, moon_recipe(S, picture("moon.jpg"))))
    moon = obj(coll, root, NAME + " moon", ball, "moon")
    moon.rotation_mode = "QUATERNION"
    V, F, spot = quads(np.array([[0, 1.0, 0]]), [math.atan(7 * sky["sun"]["radius"])])
    corona = obj(coll, root, NAME + " corona", mesh("corona", V * far * 0.97, F, {"sky_spot": ("FLOAT_VECTOR", spot)}, mat=material("corona", state, corona_recipe(S))), "corona")
    corona.rotation_mode = "QUATERNION"
    light = bpy.data.lights.new(NAME + " moonlight", "SUN")
    light.color, light.angle = (0.62, 0.77, 1.0), math.radians(0.53)
    lamp = obj(coll, root, NAME + " moonlight", light, "lamp")
    lamp.visible_diffuse = lamp.visible_shadow = lamp.visible_volume_scatter = True
    lamp.rotation_mode = "QUATERNION"
    scene.world = make_world(S, state)
    if cam and cam.type == "CAMERA" and cam.data.clip_end < far * 1.01:
        cam.data.clip_end = far * 1.03
    root["far"] = float(far)
    rig = Rig(scene)
    rig.apply(sky)
    return rig


def pivot_mesh():
    m = bpy.data.meshes.new(NAME + " pivot")
    m[TAG] = "mesh"
    return m


def quat(m, last=None):
    q = Matrix(m.tolist()).to_quaternion()
    if last is not None:
        q.make_compatible(last)
    return q


class Rig:
    """The parts of a built sky that move"""

    def __init__(self, scene):
        self.scene, self.S = scene, scene.lab_sky
        self.root = find(scene)
        kids = {o[TAG]: o for o in self.root.children if o.get(TAG)}
        self.dome, self.moon, self.lamp, self.corona = (kids[k] for k in ("dome", "moon", "lamp", "corona"))
        self.planets = [o for o in self.root.children if o.get(TAG) == "planet"]
        tree = scene.world.node_tree
        self.air, self.day = tree.nodes["air"], tree.nodes["day"]
        self.state = next(n for n in tree.nodes if n.type == "GROUP").node_tree
        self.last = {}

    def apply(self, sky):
        """Set everything for one moment, and return what was set, for keyframes"""
        S, T, far, last, done = self.S, turned(self.S), self.root["far"], self.last, []

        def put(owner, path, value, slot=None):
            if path == "rotation_quaternion":
                last[(owner.name, path)] = value.copy()
            setattr(owner, path, value)
            done.append((owner, path))

        def spin(o, m):
            put(o, "rotation_quaternion", quat(m, last.get((o.name, "rotation_quaternion"))))

        def value(node, x):
            node.outputs[0].default_value = x
            done.append((node.outputs[0], "default_value"))

        sun, moon = sky["sun"], sky["moon"]
        clear_sun = 1 - sky["eclipse"]
        dim = max(clear_sun, 1e-3)
        spin(self.dome, T @ sky["stars"])

        # a big moon is for show; near the sun it must keep its true size, or eclipses would be wrong
        grow = 1 + (S.moon_size - 1) * smooth(math.degrees(sky["apart"]), 2, 12)
        md = T @ moon["dir"]
        dist = far * 0.95
        put(self.moon, "location", Vector(md * dist))
        put(self.moon, "scale", Vector([dist * math.sin(moon["radius"]) * grow] * 3))
        spin(self.moon, T @ moon["axes"])
        covering = sky["eclipse"] > 0
        ml = T @ (sun["dir"] if covering else moon["light"])
        for o in self.planets + [self.corona]:
            p = T @ (sun["dir"] if o == self.corona else sky["planets"][o["planet"]]["dir"])
            r, u = frame_at(p, np.array([0, 0, 1.0]))
            spin(o, np.stack([r, p, u], 1))

        night = 1 - smooth(sun["alt"], -14, -4)
        shine = moon["lit"] ** 2 * smooth(moon["alt"], -1, 12) * S.moon_light
        r, u = frame_at(-md, np.array([0, 0, 1.0]))
        spin(self.lamp, np.stack([r, u, md], 1))
        put(self.lamp.data, "energy", 0.32 * shine * night)

        az = math.radians(sun["az"]) + S.north
        if "az" in last:  # keep turning the same way past north
            az += round((last["az"] - az) / math.tau) * math.tau
        last["az"] = az
        put(self.air, "sun_elevation", math.radians(sun["alt"]))
        put(self.air, "sun_rotation", az)
        self.air.sun_size = 2 * sun["radius"]
        put(self.air, "sun_intensity", dim)
        self.day.inputs[1].default_value = S.brightness * (gain(sun["alt"]) if S.exposure else 0.1) * max(dim, 0.012) ** 0.9
        done.append((self.day.inputs[1], "default_value"))

        N = self.state.nodes
        dark = sun["alt"]
        limit = float(np.interp(dark, (-18, -12, -8, -6, -3, 0, 6), (7.6, 6.4, 4.2, 2.4, -0.5, -3, -5)))
        if clear_sun < 0.02:
            limit = max(limit, 1.6)  # planets and the brightest stars show at totality
        value(N["limit"], limit - 1.3 * S.moon_wash * shine / max(S.moon_light, 1e-6) if S.moon_light else limit)
        for axis, x in zip("xyz", ml):
            value(N["sun_" + axis], float(x))
        value(N["elapsed"], 1.0)
        value(N["marks"], smooth(-dark, 3, 10))
        value(N["night"], night * S.night_glow * (1 + 1.3 * shine))
        total = smooth(sky["eclipse"], 0.985, 1)
        value(N["edge"], 0.0 if not covering else 2.0 if total > 0.98 else math.sin(sun["radius"]))
        value(N["corona"], total)
        value(N["moon"], 0.0 if covering else S.moon_light * (0.35 + 1.05 * smooth(-dark, -2, 9)))
        return done
