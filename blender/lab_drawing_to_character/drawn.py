# SPDX-License-Identifier: GPL-3.0-or-later
"""The drawn look: flat tones, ink outline, halftone dots. Works the same in EEVEE and Cycles, because it works out its own light."""
import bpy
from mathutils import Vector

GROUP, INK = "Lab drawn look", "Lab ink outline"


def group():
    g = bpy.data.node_groups.get(GROUP)
    if g:
        return g
    g = bpy.data.node_groups.new(GROUP, "ShaderNodeTree")
    I = g.interface
    I.new_socket("Colour", in_out="INPUT", socket_type="NodeSocketColor")
    I.new_socket("Was", in_out="INPUT", socket_type="NodeSocketShader")
    I.new_socket("Drawn", in_out="OUTPUT", socket_type="NodeSocketShader")
    N, L = g.nodes, g.links
    x = [0]

    def new(kind, name=None, **props):
        n = N.new(kind)
        n.location = (x[0] * 170, -(x[0] % 4) * 160)
        x[0] += 1
        if name:
            n.name = n.label = name
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def put(n, i, v):
        if isinstance(v, bpy.types.NodeSocket):
            L.new(v, n.inputs[i])
        else:
            n.inputs[i].default_value = v

    def math(op, *a, clamp=False):
        n = new("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate(a):
            put(n, i, v)
        return n.outputs[0]

    def value(name, v):
        n = new("ShaderNodeValue", name)
        n.outputs[0].default_value = v
        return n.outputs[0]

    def step(v, at, soft):
        n = new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        put(n, 0, v)
        put(n, 1, math("SUBTRACT", at, soft))
        put(n, 2, math("ADD", at, soft))
        return n.outputs[0]

    def mix(f, a, b, kind="MIX"):
        n = new("ShaderNodeMix", data_type="RGBA", blend_type=kind)
        put(n, 0, f)
        put(n, 6, a)
        put(n, 7, b)
        return n.outputs[2]

    gi, go = new("NodeGroupInput"), new("NodeGroupOutput")
    geo = new("ShaderNodeNewGeometry")
    sun = new("ShaderNodeCombineXYZ", "sun")
    dot = new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    L.new(geo.outputs["Normal"], dot.inputs[0])
    L.new(sun.outputs[0], dot.inputs[1])
    light = math("ADD", math("MULTIPLY", dot.outputs["Value"], 0.5), 0.5)
    soft = math("ADD", value("soft", 0.02), 0.001)
    edge = value("edge", 0.5)
    lit = step(light, edge, soft)
    deep = step(light, math("MULTIPLY", edge, 0.72), soft)
    # halftone dots, at 45 degrees across the picture, biggest where it is darkest
    cam = new("ShaderNodeTexCoord")
    sep = new("ShaderNodeSeparateXYZ")
    L.new(cam.outputs["Window"], sep.inputs[0])
    size = value("dots per width", 160)
    u, v = math("MULTIPLY", sep.outputs[0], size), math("MULTIPLY", sep.outputs[1], math("DIVIDE", size, value("aspect", 1.78)))
    a, b = math("FRACT", math("MULTIPLY", math("ADD", u, v), 0.7071)), math("FRACT", math("MULTIPLY", math("SUBTRACT", u, v), 0.7071))
    far = math("SQRT", math("ADD", math("POWER", math("SUBTRACT", a, 0.5), 2), math("POWER", math("SUBTRACT", b, 0.5), 2)))
    dark = new("ShaderNodeMapRange")
    put(dark, 0, light)
    put(dark, 1, math("MULTIPLY", edge, 0.35))
    put(dark, 2, math("ADD", edge, 0.12))
    put(dark, 3, 0.62)
    put(dark, 4, 0.0)
    dots = step(far, dark.outputs[0], 0.05)
    lit = mix(value("dots", 0), lit, dots)
    shade = new("ShaderNodeRGB", "shade")
    shade.outputs[0].default_value = (0.30, 0.27, 0.52, 1)
    mid = mix(1.0, gi.outputs[0], shade.outputs[0], "MULTIPLY")
    low = mix(1.0, mid, shade.outputs[0], "MULTIPLY")
    three = value("three", 1)
    under = mix(math("MULTIPLY", math("SUBTRACT", 1, deep), three), mid, low)
    col = mix(lit, under, gi.outputs[0])
    # a thin bright edge on the lit side
    face = new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    L.new(geo.outputs["Normal"], face.inputs[0])
    L.new(geo.outputs["Incoming"], face.inputs[1])
    rim = math("MULTIPLY", step(math("SUBTRACT", 1, face.outputs["Value"]), 0.72, soft), math("MULTIPLY", step(light, 0.42, 0.05), value("rim", 0.6)))
    rimc = new("ShaderNodeRGB", "rim colour")
    rimc.outputs[0].default_value = (1, 0.95, 0.85, 1)
    col = mix(rim, col, rimc.outputs[0])
    glow = new("ShaderNodeEmission")
    L.new(col, glow.inputs[0])
    put(glow, 1, value("bright", 1.0))
    # only the camera sees the drawing; the rest of the scene gets the real material, so bounce light and shadows stay right
    ray = new("ShaderNodeLightPath")
    pick = new("ShaderNodeMixShader")
    L.new(ray.outputs["Is Camera Ray"], pick.inputs[0])
    L.new(gi.outputs[1], pick.inputs[1])
    L.new(glow.outputs[0], pick.inputs[2])
    L.new(pick.outputs[0], go.inputs[0])
    return g


def ink():
    m = bpy.data.materials.get(INK)
    if m:
        return m
    m = bpy.data.materials.new(INK)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.clear()
    geo, ray, gone, glow, mx, out = (N.new("ShaderNode" + k) for k in ("NewGeometry", "LightPath", "BsdfTransparent", "Emission", "MixShader", "OutputMaterial"))
    glow.name = "ink"
    glow.inputs[0].default_value = (0.008, 0.006, 0.014, 1)
    # the shell is inside out: only its far side is drawn, so it peeks out around the figure
    a, b = N.new("ShaderNodeMath"), N.new("ShaderNodeMath")
    a.operation, b.operation = "SUBTRACT", "MULTIPLY"
    a.inputs[0].default_value = 1
    L.new(geo.outputs["Backfacing"], a.inputs[1])
    L.new(a.outputs[0], b.inputs[0])
    L.new(ray.outputs["Is Camera Ray"], b.inputs[1])
    L.new(b.outputs[0], mx.inputs[0])
    L.new(gone.outputs[0], mx.inputs[1])
    L.new(glow.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], out.inputs[0])
    m.use_backface_culling = True
    return m


def colour_of(tree):
    """The socket or plain colour a material is painted with"""
    for n in tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            s = n.inputs["Base Color"]
            return s.links[0].from_socket if s.links else tuple(s.default_value)
    return next((n.outputs[0] for n in tree.nodes if n.type == "TEX_IMAGE"), (0.8, 0.8, 0.8, 1))


def output_of(tree):
    outs = [n for n in tree.nodes if n.type == "OUTPUT_MATERIAL"]
    return next((n for n in outs if n.is_active_output), outs[0] if outs else None)


def put_on(objects, S):
    g = group()
    for o in objects:
        if not o.material_slots:
            o.data.materials.append(bpy.data.materials.new("Paint"))
        for slot in o.material_slots:
            m = slot.material
            if not m or m.name == INK:
                continue
            old = m.node_tree and m.node_tree.nodes.get(GROUP)
            if old:  # already drawn: only take over a colour that was changed since
                c = colour_of(m.node_tree)
                if isinstance(c, tuple):
                    old.inputs[0].default_value = c
                continue
            m.use_nodes = True
            t = m.node_tree
            out = output_of(t)
            if not out or not out.inputs[0].links:
                continue
            was = out.inputs[0].links[0].from_socket
            n = t.nodes.new("ShaderNodeGroup")
            n.node_tree, n.name, n.label = g, GROUP, GROUP
            n.location = (out.location.x, out.location.y + 220)
            c = colour_of(t)
            if isinstance(c, tuple):
                n.inputs[0].default_value = c
            else:
                t.links.new(c, n.inputs[0])
            t.links.new(was, n.inputs[1])
            t.links.new(n.outputs[0], out.inputs[0])
        if INK not in o.modifiers:
            mat = ink()
            if mat.name not in o.data.materials:
                o.data.materials.append(mat)
            s = o.modifiers.new(INK, "SOLIDIFY")
            s.use_flip_normals, s.use_rim, s.offset, s.use_even_offset = True, False, 1.0, False
            s.material_offset = len(o.data.materials)
    tune(objects, S)


def take_off(objects):
    for o in objects:
        if INK in o.modifiers:
            o.modifiers.remove(o.modifiers[INK])
        i = o.data.materials.find(INK)
        if i >= 0:
            o.data.materials.pop(index=i)
        for slot in o.material_slots:
            t = slot.material and slot.material.node_tree
            n = t and t.nodes.get(GROUP)
            if n:
                was = n.inputs[1].links[0].from_socket
                t.links.new(was, output_of(t).inputs[0])
                t.nodes.remove(n)


def on(objects):
    return any(INK in o.modifiers for o in objects)


def aim(tree, light):
    """Point the drawn light where a lamp points, and keep following it"""
    n = tree.nodes["sun"]
    for i in range(3):
        n.inputs[i].driver_remove("default_value")
        if light:
            d = n.inputs[i].driver_add("default_value").driver
            v = d.variables.new()
            v.targets[0].id = light
            v.targets[0].data_path = f"matrix_world[2][{i}]"  # drivers count columns first
            d.expression = v.name
        else:
            n.inputs[i].default_value = Vector((-0.45, -0.6, 0.66)).normalized()[i]


def tune(objects, S):
    g = bpy.data.node_groups.get(GROUP)
    if not g:
        return
    N = g.nodes
    R = S.id_data.render
    for k, v in (("soft", S.soft * 0.25), ("edge", S.edge), ("dots", 1.0 if S.style == "DOTS" else 0.0), ("three", 1.0 if S.style == "THREE" else 0.0),
                 ("dots per width", S.dots), ("aspect", R.resolution_x / max(1, R.resolution_y)), ("rim", S.rim), ("bright", S.bright)):
        N[k].outputs[0].default_value = v
    N["shade"].outputs[0].default_value = (*S.shade, 1)
    aim(g, S.light)
    m = bpy.data.materials.get(INK)
    if m:
        m.node_tree.nodes["ink"].inputs[0].default_value = (*S.ink, 1)
    for o in objects:
        if INK in o.modifiers:
            tall = max(o.dimensions) or 1
            scale = sum(abs(s) for s in o.matrix_world.to_scale()) / 3 or 1
            o.modifiers[INK].thickness = tall * S.line * 0.001 / scale
            o.modifiers[INK].show_viewport = o.modifiers[INK].show_render = S.line > 0
