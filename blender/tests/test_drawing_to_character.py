# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks for Drawing to Character. Run with a Python that has Blender in it:
    pip install bpy==5.1.2
    python blender/tests/test_drawing_to_character.py
FIGURE=<rigged .glb> also runs the figure checks on that file. Figure Lab itself is stood in for by a small script."""
import json
import math
import os
import shutil
import sys
import tempfile
import textwrap

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import lab_drawing_to_character as C

M, controls, drawn, job = C.M, C.controls, C.drawn, C.job
failed = []


def check(name, ok, got=""):
    print(("ok    " if ok else "FAIL  ") + name, got if not ok else "")
    if not ok:
        failed.append(name)


def refused(fn):
    try:
        fn()
    except RuntimeError as e:
        return str(e)
    return ""


# --- a figure in Mixamo's names: boxes on bones, one box per bone
JOINTS = {  # name: (parent, x, y, z)
    "Hips": (None, 0, 0, .95), "Spine": ("Hips", 0, 0, 1.08), "Spine1": ("Spine", 0, 0, 1.2), "Spine2": ("Spine1", 0, 0, 1.32), "Neck": ("Spine2", 0, 0, 1.47),
    "Head": ("Neck", 0, 0, 1.56), "LeftShoulder": ("Spine2", .05, 0, 1.42), "LeftArm": ("LeftShoulder", .18, 0, 1.42), "LeftForeArm": ("LeftArm", .30, .01, 1.18),
    "LeftHand": ("LeftForeArm", .40, -.02, .95), "LeftUpLeg": ("Hips", .1, 0, .9), "LeftLeg": ("LeftUpLeg", .1, -.01, .48), "LeftFoot": ("LeftLeg", .1, .02, .08), "LeftToeBase": ("LeftFoot", .1, -.13, .02),
}
ENDS = {"Head": (0, 0, 1.78), "LeftHand": (.44, -.03, .85), "LeftToeBase": (.1, -.2, .02), "Hips": (0, 0, 1.08), "Spine2": (0, 0, 1.47), "LeftShoulder": (.18, 0, 1.42), "LeftFoot": (.1, -.13, .02)}
for n in [n for n in JOINTS if n.startswith("Left")]:
    p, x, y, z = JOINTS[n]
    JOINTS[n.replace("Left", "Right")] = (p.replace("Left", "Right"), -x, y, z)
    if n in ENDS:
        ENDS[n.replace("Left", "Right")] = (-ENDS[n][0], *ENDS[n][1:])


def build():
    arm = bpy.data.objects.new("Figure", bpy.data.armatures.new("Figure"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    tail = {}
    for n, (p, *at) in JOINTS.items():
        tail[n] = ENDS.get(n) or next(tuple(v[1:]) for v in JOINTS.values() if v[0] == n)
        b = arm.data.edit_bones.new("mixamorig:" + n)
        b.head, b.tail = at, tail[n]
        if p:
            b.parent = arm.data.edit_bones["mixamorig:" + p]
    bpy.ops.object.mode_set(mode="OBJECT")
    V, F, G = [], [], {}
    for n, (_, *at) in JOINTS.items():
        a, b, r = Vector(at), Vector(tail[n]), .05
        G[n] = list(range(len(V), len(V) + 8))
        side = (b - a).normalized().orthogonal() * r
        up = (b - a).normalized().cross(side)
        V += [tuple(p + s * side + t * up) for p in (a, b) for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
        k = G[n][0]
        F += [(k, k + 1, k + 2, k + 3), (k + 7, k + 6, k + 5, k + 4)] + [(k + i, k + 4 + i, k + 4 + (i + 1) % 4, k + (i + 1) % 4) for i in range(4)]
    me = bpy.data.meshes.new("Body")
    me.from_pydata(V, [], F)
    o = bpy.data.objects.new("Body", me)
    bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.new("Suit")
    m.use_nodes = True
    o.data.materials.append(m)
    for n, vs in G.items():
        o.vertex_groups.new(name="mixamorig:" + n).add(vs, 1, "REPLACE")
    o.parent = arm
    o.modifiers.new("Armature", "ARMATURE").object = arm
    return arm


def shape_now(arm):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in C.meshes_of(arm):
        e = o.evaluated_get(dg)
        vs = list(e.data.vertices)
        out += [e.matrix_world @ v.co for v in vs[:: max(1, len(vs) // 400)]]
    return out


def far(a, b):
    return max((p - q).length for p, q in zip(a, b))


def head(arm, name):
    return arm.matrix_world @ arm.pose.bones[name].head


def figure_checks(arm, who):
    say = lambda text, ok, got="": check(who + ": " + text, ok, got)
    s = bpy.context.scene
    S = s.lab_character
    s.render.fps, s.frame_start = 24, 1
    s.frame_set(1)
    arm.data.pose_position = "POSE"
    names = [b.name for b in arm.data.bones]
    rest = shape_now(arm)
    tall = max(p.z for p in rest) - min(p.z for p in rest)
    bpy.context.view_layer.objects.active = arm
    controls.rename(arm, True)
    say("bones get Blender names", {"hips", "hand.L", "hand.R", "shin.L"} <= {b.name for b in arm.data.bones}, [b.name for b in arm.data.bones])
    say("adding handles", bpy.ops.lab_character.controls() == {"FINISHED"} and controls.has(arm))
    say("handles leave the figure as it was", far(rest, shape_now(arm)) < 1e-3, far(rest, shape_now(arm)))
    for n, by in (("hand.L", (-.1, -.25, .3)), ("hand.R", (.1, -.2, .1)), ("foot.L", (0, -.2, .25)), ("foot.R", (0, .15, .2))):
        pb = arm.pose.bones["control." + n]
        m = pb.matrix.copy()
        m.translation += Vector(by) * tall / 1.8
        pb.matrix = m
        bpy.context.view_layer.update()
        gap = (head(arm, n) - head(arm, "control." + n)).length
        say(f"{n} follows its handle", gap < .004 * tall, gap)
    for a, b, c, sign in (("thigh.L", "shin.L", "foot.L", -1), ("upper_arm.L", "forearm.L", "hand.L", 1)):
        a, b, c = (head(arm, n) for n in (a, b, c))
        k = (b - (a + c) / 2).y * sign
        say("the " + ("knee bends forward" if sign < 0 else "elbow bends back"), k > 0, k)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)

    # moves
    walk = M.library()["by_id"]["walk"]
    scale = M.Skeleton(arm, C.meshes_of(arm)).scale
    start = head(arm, "hips").copy()
    n = C.add_move(s, arm, "walk", times=3)
    say("the playhead waits at the end of the move", s.frame_current == 1 + n and s.frame_end >= 1 + n)
    gone = start.y - head(arm, "hips").y
    want = walk["speed"] * scale * walk["length"] * 3
    say("a walk covers the right ground", abs(gone - want) < .03 * want + .02, (gone, want))
    low = []
    for f in range(1, 1 + n, 3):
        s.frame_set(f)
        low.append(min(p.z for p in shape_now(arm)))
    say("the feet stay on the floor", max(abs(z - min(p.z for p in rest)) for z in low) < .05 * tall, (min(low), max(low)))
    s.frame_set(12)
    a = shape_now(arm)
    for limb in ("Hand", "Foot"):
        bpy.ops.lab_character.hold(limb=limb, on=True)
        say(f"holding: {limb} doesn't jump", far(a, shape_now(arm)) < .002 * tall, far(a, shape_now(arm)))
    s.frame_set(13)
    say("a held foot stays where it is", (head(arm, "foot.L") - head(arm, "control.foot.L")).length < .06 * tall)
    controls.follow(arm, 0)

    # the next move joins on
    s.frame_set(1 + n)
    before, end = shape_now(arm), head(arm, "hips").copy()
    m = C.add_move(s, arm, "wave", blend=.3)
    s.frame_set(1 + n)
    say("the next move starts from the last pose", far(before, shape_now(arm)) < .01 * tall, far(before, shape_now(arm)))
    s.frame_set(1 + n + m)
    say("and stays where the walk ended", abs(head(arm, "hips").y - end.y) < .15 * tall, head(arm, "hips").y - end.y)
    big, last = 0, None
    for f in range(1 + n - 4, 1 + n + 14):
        s.frame_set(f)
        now = shape_now(arm)
        big, last = max(big, far(now, last) if last else 0), now
    say("without a jump", big < .2 * tall, big)

    # a turn of the figure itself: the walk goes where it faces
    bpy.ops.lab_character.clear()
    say("clearing the moves stands it back up", far(rest, shape_now(arm)) < 1e-3, far(rest, shape_now(arm)))
    s.frame_set(1)
    kept = arm.matrix_world.copy()
    arm.matrix_world = Matrix.Translation((3, 2, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ kept
    bpy.context.view_layer.update()
    a = head(arm, "hips").copy()
    C.add_move(s, arm, "walk", times=2)
    d = head(arm, "hips") - a
    say("a turned figure walks the way it faces", d.x > .8 * abs(want) * 2 / 3 and abs(d.y) < .1 * d.x, d)
    bpy.ops.lab_character.clear()
    arm.matrix_world = kept
    s.frame_set(1)

    # mirrored
    one = M.pose_at(M.library()["by_id"]["wave"], 1.0)
    sk = M.Skeleton(arm, C.meshes_of(arm))
    _, P = sk.solve(one)
    _, Q = sk.solve(M.pose_at(M.library()["by_id"]["wave"], 1.0, True))
    ix = {b.name: i for i, b in enumerate(sk.bones)}
    say("mirrored swaps the hands", abs(P[ix["hand.R"]].y - Q[ix["hand.L"]].y) < .05 * tall and abs(P[ix["hand.R"]].y - P[ix["hand.L"]].y) > .1 * tall)

    # drawn look
    mesh = C.meshes_of(arm)
    mats = {sl.material.name: drawn.output_of(sl.material.node_tree).inputs[0].links[0].from_node.name for o in mesh for sl in o.material_slots}
    slots = [len(o.material_slots) for o in mesh]
    say("the drawn look goes on", bpy.ops.lab_character.drawn() == {"FINISHED"} and drawn.on(mesh))
    bpy.ops.lab_character.drawn()
    say("twice is the same as once", all(sum(m.type == "SOLIDIFY" for m in o.modifiers) == 1 for o in mesh) and [len(o.material_slots) for o in mesh] == [k + 1 for k in slots])
    S.line = 0
    say("no line means no line", not any(o.modifiers[drawn.INK].show_render for o in mesh))
    S.line = 5
    S.style = "DOTS"
    say("a setting changes the picture at once", bpy.data.node_groups[drawn.GROUP].nodes["dots"].outputs[0].default_value == 1)
    S.style = "THREE"
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    s.collection.objects.link(sun)
    S.light = sun
    sun.rotation_euler = (.8, .1, -1)
    bpy.context.view_layer.update()
    got = Vector([i.default_value for i in bpy.data.node_groups[drawn.GROUP].evaluated_get(bpy.context.evaluated_depsgraph_get()).nodes["sun"].inputs])
    say("the drawn light follows the lamp", (got - sun.matrix_world.to_3x3().col[2]).length < 1e-4, got)
    S.light = None
    bpy.data.objects.remove(sun)
    paint = next((sl.material for o in mesh for sl in o.material_slots if sl.material and sl.material.name == "Suit" and not sl.material.node_tree.nodes[drawn.GROUP].inputs[0].links), None)
    if paint:
        paint.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.1, .2, .3, 1)
        bpy.ops.lab_character.drawn()
        say("refreshing takes over a new colour", abs(paint.node_tree.nodes[drawn.GROUP].inputs[0].default_value[2] - .3) < 1e-6)
    bpy.ops.lab_character.drawn(remove=True)
    now = {sl.material.name: drawn.output_of(sl.material.node_tree).inputs[0].links[0].from_node.name for o in mesh for sl in o.material_slots}
    say("and comes off without a trace", now == mats and not drawn.on(mesh) and [len(o.material_slots) for o in mesh] == slots, now)

    # and out again
    bpy.ops.lab_character.controls(remove=True)
    controls.rename(arm, False)
    say("removing the handles gives the file's skeleton back", [b.name for b in arm.data.bones] == names and not any(p.constraints for p in arm.pose.bones), [b.name for b in arm.data.bones])
    say("in the pose it had", far(rest, shape_now(arm)) < 1e-3)


# --- the library
L = M.library()
check("100 moves", len(L["moves"]) == 100 and all(m["length"] > 0 for m in L["moves"]))
for n, r in (("mixamorig:LeftForeArm", "leftLowerArm"), ("LeftUpLeg", "leftUpperLeg"), ("J_Bip_R_Hand", "rightHand"), ("shin.L", "leftLowerLeg"), ("Bip01 L Thigh", "leftUpperLeg"),
             ("J_Bip_C_UpperChest", "upperChest"), ("J_Bip_L_Little3", "leftLittleDistal"), ("Bip001_Pelvis", "hips"), ("J_Sec_Hair1_01", None), ("control.hand.L", None)):
    check(f"reads the bone name {n}", M.role_of(n) == r, M.role_of(n))

bpy.ops.wm.read_factory_settings(use_empty=True)
C.register()
scene = bpy.context.scene
S = scene.lab_character
check("every move can be picked", all(C.move_items(type("s", (), {"group": g})(), None) for g in ("Walk", "Run", "Stand", "Gesture", "Action", "Dance"))
      and sum(len(C.move_items(type("s", (), {"group": g})(), None)) for g in ("Walk", "Run", "Stand", "Gesture", "Action", "Dance")) == 100)
check("asks for a figure when there is none", "Click a figure" in refused(bpy.ops.lab_character.move))

fig = build()
check("reads Mixamo's skeleton", not M.missing(fig), M.missing(fig))
figure_checks(fig, "boxes")

# --- Figure Lab, played by a script that answers like the real one
tmp = tempfile.mkdtemp()
glb = os.path.join(tmp, "made.glb")
vrm = os.path.join(tmp, "made.vrm")
for o in scene.objects:
    o.select_set(o in (fig, *C.meshes_of(fig)))
bpy.ops.export_scene.gltf(filepath=glb, use_selection=True)
shutil.copy(glb, vrm)
check("opens a .vrm", bpy.ops.lab_character.open(filepath=vrm) == {"FINISHED"} and controls.has(S.figure) and S.figure != fig)
fake = os.path.join(tmp, "fake.py")
with open(fake, "w") as f:
    f.write(textwrap.dedent(f"""
        import json, shutil, sys, time
        spec = json.load(open(sys.argv[-1].split("=", 1)[1]))
        json.dump(spec, open({os.path.join(tmp, "asked.json")!r}, "w"))
        mode = sys.argv[1]
        if mode == "old": sys.exit(0)
        print("noise from the app", flush=True)
        print(json.dumps({{"status": "Sculpting"}}), flush=True)
        if mode == "slow": time.sleep(60)
        if mode == "crash": sys.exit(3)
        if mode == "sorry": print(json.dumps({{"ok": False, "error": "No figure found in the picture"}})); sys.exit(1)
        shutil.copy({glb!r}, spec["out"])
        print(json.dumps({{"ok": True, "out": spec["out"], "bones": 22, "triangles": 264}}))
    """))
mode = "good"
C.app_command = lambda _c: [sys.executable, "-I", fake, mode]
check("asks for a drawing first", "front drawing" in refused(lambda: bpy.ops.lab_character.build(wait=True)))
S.front = os.path.join(tmp, "nothing.png")
check("says which drawing is missing", "nothing.png" in refused(lambda: bpy.ops.lab_character.build(wait=True)))
for k in ("front", "side"):
    p = os.path.join(tmp, k + ".png")
    open(p, "wb").close()
    setattr(S, k, p)
old = set(bpy.data.objects)
S.quality = "best"
check("builds a character", bpy.ops.lab_character.build(wait=True) == {"FINISHED"})
asked = json.load(open(os.path.join(tmp, "asked.json")))
check("sends the drawings and the choices", asked["front"].endswith("front.png") and asked["engine"] == "local" and asked["quality"] == "best" and asked["clean"] is True and "back" not in asked, asked)
check("brings it in with handles", S.figure not in old and controls.has(S.figure) and len(C.meshes_of(S.figure)) == 1)
check("cleans up after itself", not os.path.exists(os.path.dirname(asked["out"])))
for mode, words in (("sorry", "No figure found"), ("crash", "closed before it finished"), ("old", "0.3 or newer")):
    got = refused(lambda: bpy.ops.lab_character.build(wait=True))
    check(f"explains itself: {mode}", words in got, got)
j = job.Job([sys.executable, "-I", fake, "slow"], {})
j.stop()
j.p.wait(10)
check("stops when asked", j.poll()["ok"] is False and j.p.returncode is not None)
C.unregister()
C.register()

if os.environ.get("FIGURE"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm = C.bring_in(bpy.context, os.environ["FIGURE"])
    figure_checks(arm, "file")
C.unregister()

print("\n" + ("all passed" if not failed else f"{len(failed)} FAILED: " + ", ".join(failed)))
sys.exit(1 if failed else 0)
