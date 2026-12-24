# SPDX-License-Identifier: GPL-3.0-or-later
"""Handles for posing: grab a hand or a foot and the limb follows. Works on any humanoid skeleton, in the same armature."""
import math

import bpy
from mathutils import Matrix, Vector

from . import moves as M

SHAPES = "Lab control shapes"
LIMBS = {  # name: (upper, lower, end, which way the joint bends: + forward, - back)
    "Hand": ("UpperArm", "LowerArm", "Hand", -1),
    "Foot": ("UpperLeg", "LowerLeg", "Foot", 1),
}
LETTER = {"left": "L", "right": "R"}


def names(limb, side):
    joint = {"Hand": "elbow", "Foot": "knee"}[limb]
    return f"control.{limb.lower()}.{LETTER[side]}", f"control.{joint}.{LETTER[side]}"


def each():
    for limb in LIMBS:
        for side in M.SIDES:
            yield limb, side


def wire(name, points, edges):
    me = bpy.data.meshes.get(name) or bpy.data.meshes.new(name)
    if not me.vertices:
        me.from_pydata(points, edges, [])
    o = bpy.data.objects.get(name) or bpy.data.objects.new(name, me)
    o.use_fake_user = True
    return o


def ring(n=32, r=1.0, z=0.0):
    return [(r * math.cos(i / n * math.tau), z, r * math.sin(i / n * math.tau)) for i in range(n)], [(i, (i + 1) % n) for i in range(n)]


def shape(kind):
    if kind == "ring":
        return wire(SHAPES + " ring", *ring())
    if kind == "box":
        p = [(x, y, z) for x in (-0.5, 0.5) for y in (0, 1) for z in (-0.5, 0.5)]
        return wire(SHAPES + " box", p, [(a, b) for a in range(8) for b in range(a + 1, 8) if sum(abs(u - v) > 0.1 for u, v in zip(p[a], p[b])) == 1])
    p = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    return wire(SHAPES + " gem", p, [(a, b) for a in range(6) for b in range(a + 1, 6) if b != a + 1 or a % 2])


def has(arm):
    return any(b.get("lab_control") for b in arm.data.bones)


def pole_angle(upper, lower, pole):
    """The turn that keeps the limb exactly where it rests"""
    along = upper.tail_local - upper.head_local
    normal = (lower.tail_local - upper.head_local).cross(pole - upper.head_local)
    axis = normal.cross(along)
    x = upper.matrix_local.to_3x3().col[0]
    a = x.angle(axis)
    return a if x.cross(axis).angle(along) > math.pi / 2 else -a


def edit(arm):
    bpy.context.view_layer.objects.active = arm
    if bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for o in bpy.context.selected_objects:
        o.select_set(False)
    arm.hide_set(False)
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    return arm.data.edit_bones


def add(arm):
    """Returns a warning, or None"""
    if has(arm):
        remove(arm)
    role = M.roles_of(arm)
    sk = M.Skeleton(arm)
    fwd = sk.Ci @ Vector((0, 0, 1))
    animated = bool(arm.animation_data and (arm.animation_data.action or arm.animation_data.nla_tracks))
    size = (role["head"].head_local - role["leftFoot"].head_local).length
    role = {r: b.name for r, b in role.items()}
    eb = edit(arm)
    warn = None
    try:
        for limb, side in each():
            up, low, end, _ = (LIMBS[limb][i] for i in range(4))
            u, l, e = (eb[role[side + k]] for k in (up, low, end))
            for a, b in ((u, l), (l, e)):
                # the solver moves the end of a bone, so each bone has to end where the next one starts
                if (a.tail - b.head).length > 0.02 * (a.tail - a.head).length:
                    if animated:
                        warn = "Some bones don't end at the next joint. The movement on this figure may look twisted: remove the controls if it does"
                    a.tail = b.head
        for limb, side in each():
            up, low, end, bend = LIMBS[limb]
            u, l, e = (eb[role[side + k]] for k in (up, low, end))
            hand, pole = names(limb, side)
            c = eb.new(hand)
            c.head, c.tail, c.roll = e.head, e.tail, e.roll
            c.use_deform = False
            p = eb.new(pole)
            # the side the joint already bends to; a straight limb bends the natural way
            line = (e.head - u.head).normalized()
            out = l.head - u.head
            out -= line * out.dot(line)
            straight = out.length < 0.03 * (e.head - u.head).length
            nat = fwd * bend
            nat = (nat - line * nat.dot(line)).normalized()
            out = nat if straight or out.normalized().dot(nat) < 0 else out.normalized()
            p.head = l.head + out * size * 0.28
            p.tail = p.head + fwd * size * 0.06
            p.use_deform = False
    finally:
        bpy.ops.object.mode_set(mode="POSE")
    B = arm.data.bones
    groups = {n: arm.data.collections.get(n) or arm.data.collections.new(n) for n in ("Controls", "Bones")}
    for b in B:
        if b.name.startswith("control."):
            b["lab_control"] = 1
            groups["Controls"].assign(b)
        else:
            groups["Bones"].assign(b)
    for limb, side in each():
        up, low, end, _ = LIMBS[limb]
        hand, pole = names(limb, side)
        ik = arm.pose.bones[role[side + low]].constraints.new("IK")
        ik.name = "Lab control"
        ik.target = ik.pole_target = arm
        ik.subtarget, ik.pole_subtarget, ik.chain_count = hand, pole, 2
        ik.pole_angle = pole_angle(B[role[side + up]], B[role[side + low]], B[pole].head_local)
        turn = arm.pose.bones[role[side + end]].constraints.new("COPY_ROTATION")
        turn.name = "Lab control"
        turn.target, turn.subtarget = arm, hand
        # one slider does both
        d = turn.driver_add("influence").driver
        v = d.variables.new()
        v.targets[0].id = arm
        v.targets[0].data_path = f'pose.bones["{role[side + low]}"].constraints["Lab control"].influence'
        d.expression = v.name
        theme = {"left": "THEME01", "right": "THEME04"}[side]
        for n, kind, k in ((hand, "box", 1.15), (pole, "gem", 0.35)):
            pb = arm.pose.bones[n]
            pb.custom_shape, pb.color.palette = shape(kind), theme
            pb.custom_shape_scale_xyz = (k, k, k)
            pb.rotation_mode = "QUATERNION"
    for r, k in (("hips", 1.0), ("spine", 0.75), ("chest", 0.85), ("head", 0.6)):
        if r in role:
            pb = arm.pose.bones[role[r]]
            pb.custom_shape, pb.color.palette, pb.use_custom_shape_bone_size = shape("ring"), "THEME09", False
            pb.custom_shape_scale_xyz = [size * 0.17 * k] * 3
            # lie flat across the body whatever way the bone's own axes turn
            pb.custom_shape_rotation_euler = (pb.bone.matrix_local.to_3x3().inverted() @ (sk.Ci @ Vector((0, 1, 0)))).to_track_quat("Y", "Z").to_euler()
            groups["Controls"].assign(pb.bone)
    arm.show_in_front = True
    arm.data.display_type = "WIRE"
    if animated:
        follow(arm, 0.0)
        snap(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    return warn


def constraint(arm, limb, side):
    b = M.roles_of(arm).get(side + LIMBS[limb][1])
    return arm.pose.bones[b.name].constraints.get("Lab control") if b else None


def follow(arm, amount, limb=None):
    for l, s in each():
        c = constraint(arm, l, s)
        if c and limb in (None, l):
            c.influence = amount


def snap(arm, limb=None):
    """Put the handles where the hands and feet are now, so taking hold of them doesn't move anything"""
    bpy.context.view_layer.update()
    role = M.roles_of(arm)
    want, goal = {}, {}
    for l, s in each():
        if limb not in (None, l):
            continue
        up, low, end, _ = LIMBS[l]
        u, k, e = (arm.pose.bones[role[s + n].name] for n in (up, low, end))
        goal[l, s] = a, b, c = u.head.copy(), k.head.copy(), e.head.copy()
        hand, pole = names(l, s)
        line = (c - a).normalized()
        out = b - a
        out -= line * out.dot(line)
        far = (arm.data.bones[pole].head_local - arm.data.bones[role[s + low].name].head_local).length
        if out.length < 1e-3 * (c - a).length:
            out = k.matrix.to_3x3() @ arm.data.bones[k.name].matrix_local.to_3x3().inverted() @ (arm.data.bones[pole].head_local - arm.data.bones[k.name].head_local)
        want[hand] = e.matrix.copy()
        m = arm.data.bones[pole].matrix_local.copy()
        m.translation = b + out.normalized() * far
        want[pole] = m
    for n, m in want.items():
        arm.pose.bones[n].matrix = m
    # The solver starts from the pose underneath, so the joint can come out turned around the limb. Measure that and swing the handle back
    held = {k: constraint(arm, *k).influence for k in goal}
    for k in goal:
        constraint(arm, *k).influence = 1
    for _ in range(3):
        bpy.context.view_layer.update()
        for (l, s), (a, b, c) in goal.items():
            joint = arm.pose.bones[role[s + LIMBS[l][1]].name].head
            line = (c - a).normalized()
            is_, want_ = ((p - a) - line * (p - a).dot(line) for p in (joint, b))
            if min(is_.length, want_.length) < 1e-4 * (c - a).length:
                continue
            turn = math.atan2(is_.cross(want_).dot(line), is_.dot(want_))
            pole = arm.pose.bones[names(l, s)[1]]
            m = pole.matrix.copy()
            m.translation = a + Matrix.Rotation(turn, 3, line) @ (m.translation - a)
            pole.matrix = m
    for k, v in held.items():
        constraint(arm, *k).influence = v
    bpy.context.view_layer.update()


def remove(arm):
    snap_pose = {}
    bpy.context.view_layer.update()
    for limb, side in each():
        for k in LIMBS[limb][:3]:
            pb = arm.pose.bones[M.roles_of(arm)[side + k].name]
            snap_pose[pb.name] = pb.matrix.copy()
    for pb in arm.pose.bones:
        for c in [c for c in pb.constraints if c.name == "Lab control"]:
            c.driver_remove("influence")
            pb.constraints.remove(c)
        if pb.custom_shape and pb.custom_shape.name.startswith(SHAPES):
            pb.custom_shape = None
    eb = edit(arm)
    for b in [b for b in eb if b.name.startswith("control.")]:
        eb.remove(b)
    bpy.ops.object.mode_set(mode="OBJECT")
    for n in ("Controls", "Bones"):
        c = arm.data.collections.get(n)
        if c:
            arm.data.collections.remove(c)
    for b in arm.data.bones:  # upper bones first: each one is placed from the one above
        if b.name in snap_pose:
            arm.pose.bones[b.name].matrix = snap_pose[b.name]
            bpy.context.view_layer.update()


# ------------------------------------------------------------------ names

def rename(arm, to_blender):
    """Blender names (hand.L) let you mirror poses; the names from the file let other programs recognise the skeleton"""
    if to_blender:
        for role, b in list(M.roles_of(arm).items()):
            if "lab_file_name" not in b:
                b["lab_file_name"] = b.name
            b["lab_role"] = role
            if role not in ("midChest",):
                b.name = M.blender_name(role)
    else:
        for b in arm.data.bones:
            if "lab_file_name" in b:
                b.name = b["lab_file_name"]
                del b["lab_file_name"]
