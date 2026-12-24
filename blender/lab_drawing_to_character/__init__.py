# SPDX-License-Identifier: GPL-3.0-or-later
"""Drawing to Character: drawings to a rigged figure, with handles for posing, 100 ready moves and a drawn look."""
import math
import os
import shutil
import time

import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, FloatVectorProperty, IntProperty, PointerProperty, StringProperty
from mathutils import Matrix, Quaternion, Vector

from . import controls, drawn, job
from . import moves as M

_job = None
_items = {}


# ------------------------------------------------------------------ helpers

def meshes_of(arm):
    if not arm:
        return []
    return [o for o in bpy.data.objects if o.type == "MESH" and o.vertex_groups and (o.parent == arm or any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers))]


def is_figure(_self, o):
    return o.type == "ARMATURE"


def figure(context):
    S = context.scene.lab_character
    o = context.object
    if o and o.type == "ARMATURE":
        return o
    if o and o.type == "MESH" and o.find_armature():
        return o.find_armature()
    return S.figure if S.figure and S.figure.name in context.scene.objects else None


def ready(op, context):
    arm = figure(context)
    if not arm:
        op.report({"ERROR"}, "Click a figure first")
        return None
    lost = M.missing(arm)
    if lost:
        op.report({"ERROR"}, "This skeleton isn't one this tool can read. Not found: " + ", ".join(lost[:4]))
        return None
    return arm


def bring_in(context, path):
    """Open a rigged .glb and return its armature"""
    before = set(bpy.data.objects)
    if context.object and context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    ext = os.path.splitext(path)[1].lower()
    if ext == ".fbx":
        bpy.ops.wm.fbx_import(filepath=path)
    else:
        known = bpy.ops.import_scene.gltf.get_rna_type().properties.keys()
        bpy.ops.import_scene.gltf(filepath=path, **({"disable_bone_shape": True} if "disable_bone_shape" in known else {}))
    new = [o for o in bpy.data.objects if o not in before]
    arms = [o for o in new if o.type == "ARMATURE"]
    if not arms:
        return None
    arm = max(arms, key=lambda a: len(a.data.bones))
    top = arm
    while top.parent:
        top = top.parent
    top.location += context.scene.cursor.location
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    context.scene.lab_character.figure = arm
    for o in context.selected_objects:
        o.select_set(False)
    arm.select_set(True)
    context.view_layer.objects.active = arm
    return arm


def set_up(op, context, arm, blender_names=True):
    lost = M.missing(arm)
    if lost:
        op.report({"WARNING"}, "The figure is here, but it has no " + ", ".join(lost[:4]) + ", so handles and moves won't work on it")
        return
    if blender_names:
        controls.rename(arm, True)
    warn = controls.add(arm)
    if warn:
        op.report({"WARNING"}, warn)


# ------------------------------------------------------------------ settings

def move_items(self, _context):
    g = self.group
    if g not in _items:
        _items[g] = [(m["id"], m["name"], f"{m['length']:.1f} seconds, " + ("repeats" if m["loop"] else "plays once")) for m in M.library()["moves"] if m["group"] == g]
    return _items[g]


def retune(self, context):
    drawn.tune([o for o in bpy.data.objects if o.type == "MESH" and drawn.INK in o.modifiers], self)


class LabCharacter(bpy.types.PropertyGroup):
    front: StringProperty(name="Front", description="A drawing of the character from the front, arms away from the body", subtype="FILE_PATH")
    side: StringProperty(name="Side", description="The same character, the same height, seen from its right side", subtype="FILE_PATH")
    back: StringProperty(name="Back", description="The same character from the back. Optional", subtype="FILE_PATH")
    sheet: StringProperty(name="Sheet", description="Or one picture with front, side and back next to each other, in that order", subtype="FILE_PATH")
    engine: EnumProperty(name="How", items=[
        ("local", "Sculpt with AI on this computer", "Best shape. Figure Lab's Local AI, free and private. About 5 to 20 minutes on a Mac with Apple silicon"),
        ("turnaround", "Carve from the outlines", "Seconds, no AI. A rough stand-in for blocking out a scene, not a finished character"),
    ])
    quality: EnumProperty(name="Quality", items=[("fast", "Fast", "About 5 minutes"), ("best", "Best", "About 20 minutes, sharper detail")])
    clean: BoolProperty(name="Clean up the mesh", description="Close holes and make the mesh lighter and even", default=True)
    figure: PointerProperty(name="Figure", type=bpy.types.Object, poll=is_figure)

    group: EnumProperty(name="Kind", items=[(g, g, "") for g in ("Walk", "Run", "Stand", "Gesture", "Action", "Dance")])
    move: EnumProperty(name="Move", items=move_items)
    repeat: IntProperty(name="Times", description="How often a repeating move plays", default=4, min=1, max=100)
    mirrored: BoolProperty(name="Mirrored", description="Swap left and right", default=False)
    travel: BoolProperty(name="Move forward", description="Walks and runs cover ground. Off walks on the spot", default=True)
    blend: FloatProperty(name="Blend", description="Seconds to ease in from the pose before", default=0.3, min=0, max=3)

    style: EnumProperty(name="Shading", update=retune, items=[("TWO", "Two tones", "Light and shade"), ("THREE", "Three tones", "Light, shade and deep shade"), ("DOTS", "Halftone dots", "Shade printed as dots")], default="THREE")
    light: PointerProperty(name="Light", description="The lamp the drawing follows. Empty: from the upper left", type=bpy.types.Object, poll=lambda _s, o: o.type == "LIGHT", update=retune)
    edge: FloatProperty(name="Shade", description="How much of the figure is in shade", default=0.5, min=0.05, max=0.95, update=retune)
    soft: FloatProperty(name="Softness", default=0.06, min=0, max=1, update=retune)
    shade: FloatVectorProperty(name="Shade colour", subtype="COLOR", size=3, default=(0.30, 0.27, 0.52), min=0, max=1, update=retune)
    dots: FloatProperty(name="Dots across", description="Halftone dots across the width of the picture", default=160, min=20, max=800, update=retune)
    rim: FloatProperty(name="Edge light", default=0.6, min=0, max=2, update=retune)
    bright: FloatProperty(name="Brightness", default=1, min=0, soft_max=4, update=retune)
    line: FloatProperty(name="Ink line", description="Outline thickness, in thousandths of the figure's height. 0 is none", default=5, min=0, soft_max=20, update=retune)
    ink: FloatVectorProperty(name="Ink", subtype="COLOR", size=3, default=(0.008, 0.006, 0.014), min=0, max=1, update=retune)


class LabCharacterPreferences(bpy.types.AddonPreferences):
    bl_idname = __package__
    app: StringProperty(name="Figure Lab", description="Where Figure Lab is, if it isn't in Applications", subtype="FILE_PATH")

    def draw(self, _context):
        self.layout.prop(self, "app")
        self.layout.label(text="Found" if job.find_app(self.app) else "Not found. Handles, moves and the drawn look work without it")


def app_command(context):
    a = context.preferences.addons.get(__package__)
    return job.find_app(a.preferences.app if a and a.preferences else "")


# ------------------------------------------------------------------ operators

class LABCHAR_OT_build(bpy.types.Operator):
    bl_idname = "lab_character.build"
    bl_label = "Build character"
    bl_description = "Send the drawings to Figure Lab on this computer and bring the rigged figure back. You can keep working meanwhile"
    wait: BoolProperty(default=False, options={"HIDDEN", "SKIP_SAVE"})

    def execute(self, context):
        global _job
        S = context.scene.lab_character
        if _job and not _job.result:
            self.report({"WARNING"}, "A character is already being built")
            return {"CANCELLED"}
        path = lambda p: os.path.realpath(bpy.path.abspath(p)) if p else ""
        files = {"sheet": path(S.sheet)} if S.sheet else {k: path(getattr(S, k)) for k in ("front", "side", "back") if getattr(S, k)}
        if not files or not S.sheet and "front" not in files:
            self.report({"ERROR"}, "Choose a front drawing, or a sheet")
            return {"CANCELLED"}
        gone = [p for p in files.values() if not os.path.isfile(p)]
        if gone:
            self.report({"ERROR"}, "Can't find " + os.path.basename(gone[0]))
            return {"CANCELLED"}
        if S.engine == "turnaround" and not S.sheet and "side" not in files:
            self.report({"ERROR"}, "Carving needs a side drawing too")
            return {"CANCELLED"}
        cmd = app_command(context)
        if not cmd:
            self.report({"ERROR"}, "Figure Lab wasn't found. Choose it in this add-on's preferences, or open a rigged model instead")
            return {"CANCELLED"}
        _job = job.Job(cmd, {**files, "engine": S.engine, "quality": S.quality, "clean": S.clean, "name": os.path.splitext(os.path.basename(next(iter(files.values()))))[0]})
        if self.wait:
            while not _job.poll():
                time.sleep(0.1)
            return self.finish(context)
        self.timer = context.window_manager.event_timer_add(0.5, window=context.window)
        context.window_manager.modal_handler_add(self)
        return {"RUNNING_MODAL"}

    def modal(self, context, event):
        if event.type != "TIMER":
            return {"PASS_THROUGH"}
        done = _job.poll()
        for area in context.screen.areas if context.screen else []:
            if area.type == "VIEW_3D":
                area.tag_redraw()
        if not done:
            return {"PASS_THROUGH"}
        context.window_manager.event_timer_remove(self.timer)
        return self.finish(context)

    def finish(self, context):
        global _job
        done, _job = _job, None
        try:
            r = done.result
            if not r["ok"]:
                self.report({"ERROR"}, r.get("error") or "Figure Lab couldn't build it")
                return {"CANCELLED"}
            arm = bring_in(context, r["out"])
            for im in bpy.data.images:  # the file it came from is about to go
                if im.source == "FILE" and not im.packed_file and im.has_data:
                    im.pack()
            set_up(self, context, arm)
            self.report({"INFO"}, f"Character ready: {r.get('triangles', 0):,.0f} triangles, {r.get('bones', 0)} bones")
            return {"FINISHED"}
        finally:
            shutil.rmtree(done.dir, ignore_errors=True)


class LABCHAR_OT_stop(bpy.types.Operator):
    bl_idname = "lab_character.stop"
    bl_label = "Stop"
    bl_description = "Stop building this character"

    def execute(self, _context):
        if _job:
            _job.stop()
        return {"FINISHED"}


class LABCHAR_OT_open(bpy.types.Operator):
    bl_idname = "lab_character.open"
    bl_label = "Open a rigged model"
    bl_description = "Bring in a rigged .glb, .vrm or .fbx from Figure Lab, Mixamo, VRoid or anywhere else"
    bl_options = {"REGISTER", "UNDO"}
    filepath: StringProperty(subtype="FILE_PATH")
    filter_glob: StringProperty(default="*.glb;*.gltf;*.vrm;*.fbx", options={"HIDDEN"})

    def invoke(self, context, _event):
        context.window_manager.fileselect_add(self)
        return {"RUNNING_MODAL"}

    def execute(self, context):
        try:
            arm = bring_in(context, self.filepath)
        except RuntimeError as e:
            self.report({"ERROR"}, str(e).strip().split("\n")[-1])
            return {"CANCELLED"}
        if not arm:
            self.report({"ERROR"}, "This file has no skeleton. Rig it in Figure Lab first")
            return {"CANCELLED"}
        set_up(self, context, arm)
        return {"FINISHED"}


class LABCHAR_OT_controls(bpy.types.Operator):
    bl_idname = "lab_character.controls"
    bl_label = "Add handles"
    bl_description = "Add handles for the hands, feet, elbows and knees to the figure you clicked"
    bl_options = {"REGISTER", "UNDO"}
    remove: BoolProperty(default=False, options={"HIDDEN"})

    def execute(self, context):
        arm = ready(self, context)
        if not arm:
            return {"CANCELLED"}
        if self.remove:
            controls.remove(arm)
        else:
            context.scene.lab_character.figure = arm
            warn = controls.add(arm)
            if warn:
                self.report({"WARNING"}, warn)
        return {"FINISHED"}


class LABCHAR_OT_hold(bpy.types.Operator):
    bl_idname = "lab_character.hold"
    bl_label = "Hold"
    bl_description = "Hold: the limbs follow their handles. Let go: they follow the move. Nothing jumps when you switch"
    bl_options = {"REGISTER", "UNDO"}
    limb: EnumProperty(items=[("Hand", "Hands", ""), ("Foot", "Feet", "")])
    on: BoolProperty(default=True)

    def execute(self, context):
        arm = ready(self, context)
        if not arm or not controls.has(arm):
            return {"CANCELLED"}
        if self.on:
            controls.snap(arm, self.limb)
        controls.follow(arm, 1.0 if self.on else 0.0, self.limb)
        return {"FINISHED"}


class LABCHAR_OT_names(bpy.types.Operator):
    bl_idname = "lab_character.names"
    bl_label = "Bone names"
    bl_description = "Blender names (hand.L) let you mirror and paste poses. File names (such as Mixamo's) let other programs read the skeleton"
    bl_options = {"REGISTER", "UNDO"}
    blender: BoolProperty(default=True)

    def execute(self, context):
        arm = ready(self, context)
        if not arm:
            return {"CANCELLED"}
        controls.rename(arm, self.blender)
        return {"FINISHED"}


class LABCHAR_OT_move(bpy.types.Operator):
    bl_idname = "lab_character.move"
    bl_label = "Add move"
    bl_description = "Add this move at the current frame, blended in from the pose before. Press again for the next one: the playhead waits at its end"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        arm = ready(self, context)
        if not arm:
            return {"CANCELLED"}
        S = context.scene.lab_character
        n = add_move(context.scene, arm, S.move, times=S.repeat, mirrored=S.mirrored, travel=S.travel, blend=S.blend)
        self.report({"INFO"}, f"{M.library()['by_id'][S.move]['name']}: {n} frames")
        return {"FINISHED"}


def add_move(scene, arm, name, times=1, mirrored=False, travel=True, blend=0.3):
    """Key a move from the current frame on, and leave the playhead at its end. Returns how many frames it takes"""
    move = M.library()["by_id"][name]
    if arm.mode != "OBJECT" and bpy.context.object == arm:
        bpy.ops.object.mode_set(mode="OBJECT")
    sk = M.Skeleton(arm, meshes_of(arm))
    fps = scene.render.fps / scene.render.fps_base
    seconds = move["length"] * (times if move["loop"] else 1)
    n = max(1, round(seconds * fps))
    start = scene.frame_current
    act = arm.animation_data.action if arm.animation_data else None
    if controls.has(arm):
        controls.follow(arm, 0.0)
    bpy.context.view_layer.update()

    hips = arm.pose.bones[sk.bones[sk.root].name]
    rest = hips.bone.matrix_local.to_3x3()
    before = {b.name: (arm.pose.bones[b.name].matrix_basis.to_quaternion(), arm.pose.bones[b.name].location.copy()) for b in sk.bones if sk.roles[sk.index[b.name]]}
    here = sk.C @ (rest @ hips.location) if act else Vector()
    fade = round(blend * fps) if act else 0
    first = M.pose_at(move, 0, mirrored).hips * sk.scale
    base = Vector((here.x - first.x, 0, here.z - first.z)) if act else Vector()
    keys, last = {}, {}
    for f in range(n + 1):
        t = min(f / fps, seconds)
        # the end of a repeating move is its beginning again
        D, P = sk.solve(M.pose_at(move, t if t < seconds or not move["loop"] else 0, mirrored))
        ahead = Vector((0, 0, move["speed"] * sk.scale * t)) if travel else Vector()
        P[sk.root] = P[sk.root] + base + ahead
        k = 1 if f >= fade else (lambda x: x * x * (3 - 2 * x))(f / fade)
        for bone, (q, loc) in sk.basis(D, P).items():
            if k < 1:
                q = before[bone][0].slerp(q, k)
                loc = before[bone][1].lerp(loc, k) if loc else None
            if bone in last:
                q.make_compatible(last[bone])
            last[bone] = q
            keys.setdefault((bone, "rotation_quaternion"), []).append(tuple(q))
            if loc:
                keys.setdefault((bone, "location"), []).append(tuple(loc))
    if not act:
        act = bpy.data.actions.new(arm.name + " moves")
        arm.animation_data_create().action = act
    for bone in {b for b, _ in keys}:
        arm.pose.bones[bone].rotation_mode = "QUATERNION"
    frames = [start + f for f in range(n + 1)]
    for (bone, path), rows in keys.items():
        for i in range(len(rows[0])):
            fc = act.fcurve_ensure_for_datablock(arm, f'pose.bones["{bone}"].{path}', index=i, group_name=bone)
            keep = [tuple(k.co) for k in fc.keyframe_points if k.co.x < start - 0.01]
            all_ = keep + [(fr, r[i]) for fr, r in zip(frames, rows)]
            fc.keyframe_points.clear()
            fc.keyframe_points.add(len(all_))
            fc.keyframe_points.foreach_set("co", [v for k in all_ for v in k])
            fc.keyframe_points.foreach_set("interpolation", [1] * len(all_))  # straight lines: there is a key on every frame
            fc.update()
    scene.frame_end = max(scene.frame_end, start + n)
    scene.frame_set(start + n)
    return n


class LABCHAR_OT_clear(bpy.types.Operator):
    bl_idname = "lab_character.clear"
    bl_label = "Clear moves"
    bl_description = "Take all movement off this figure and stand it back in its first pose"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        arm = ready(self, context)
        if not arm:
            return {"CANCELLED"}
        if arm.animation_data:
            arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
        controls.follow(arm, 1.0)
        return {"FINISHED"}


class LABCHAR_OT_drawn(bpy.types.Operator):
    bl_idname = "lab_character.drawn"
    bl_label = "Drawn look"
    bl_description = "Flat tones and an ink line, on the figure or on whatever meshes are selected. Your materials are kept underneath"
    bl_options = {"REGISTER", "UNDO"}
    remove: BoolProperty(default=False, options={"HIDDEN"})

    def execute(self, context):
        S = context.scene.lab_character
        obs = {o for o in context.selected_objects if o.type == "MESH"}
        obs |= set(meshes_of(figure(context)))
        if not obs:
            self.report({"ERROR"}, "Click a figure or a mesh first")
            return {"CANCELLED"}
        if self.remove:
            drawn.take_off(obs)
        else:
            if not S.light:
                S.light = next((o for o in context.scene.objects if o.type == "LIGHT" and o.data.type == "SUN" and not o.get("lab_real_sky")), None)
            drawn.put_on(obs, S)
        return {"FINISHED"}


# ------------------------------------------------------------------ panels

class Panel:
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Character"


class LABCHAR_PT_draw(Panel, bpy.types.Panel):
    bl_label = "1  Drawings"

    def draw(self, context):
        S, L = context.scene.lab_character, self.layout
        col = L.column(align=True)
        for k in ("front", "side", "back"):
            row = col.row()
            row.enabled = not S.sheet
            row.prop(S, k)
        L.prop(S, "sheet")
        L.prop(S, "engine")
        if S.engine == "local":
            L.row().prop(S, "quality", expand=True)
            if not job.has_local_ai():
                L.label(text="Local AI isn't set up yet: see Figure Lab", icon="INFO")
        L.prop(S, "clean")
        if _job and not _job.result:
            box = L.box()
            box.label(text=_job.status, icon="SORTTIME")
            box.operator("lab_character.stop", icon="X")
        else:
            row = L.row()
            row.scale_y = 1.4
            row.operator("lab_character.build", icon="OUTLINER_OB_ARMATURE")
        L.operator("lab_character.open", icon="FILE_FOLDER")


class LABCHAR_PT_pose(Panel, bpy.types.Panel):
    bl_label = "2  Pose"

    def draw(self, context):
        L, arm = self.layout, figure(context)
        if not arm:
            L.label(text="Click a figure")
            return
        L.label(text=arm.name, icon="ARMATURE_DATA")
        if not controls.has(arm):
            L.operator("lab_character.controls", icon="CON_KINEMATIC").remove = False
            return
        for limb, name in (("Hand", "Hands"), ("Foot", "Feet")):
            row = L.row(align=True)
            row.label(text=name)
            for on, text in ((True, "Hold"), (False, "Let go")):
                op = row.operator("lab_character.hold", text=text)
                op.limb, op.on = limb, on
            row = L.row(align=True)
            for side in M.SIDES:
                c = controls.constraint(arm, limb, side)
                if c:
                    row.prop(c, "influence", text=side.capitalize(), slider=True)
        row = L.row(align=True)
        row.operator("lab_character.names", text="Blender names").blender = True
        row.operator("lab_character.names", text="File names").blender = False
        L.operator("lab_character.controls", text="Remove handles", icon="X").remove = True


class LABCHAR_PT_move(Panel, bpy.types.Panel):
    bl_label = "3  Move"

    def draw(self, context):
        S, L = context.scene.lab_character, self.layout
        L.prop(S, "group")
        L.prop(S, "move")
        m = M.library()["by_id"].get(S.move)
        if m:
            L.label(text=f"{m['length']:.1f} seconds, " + ("repeats" if m["loop"] else "plays once"))
            if m["loop"]:
                L.prop(S, "repeat")
            if m["speed"]:
                L.prop(S, "travel")
        row = L.row()
        row.prop(S, "mirrored")
        row.prop(S, "blend")
        row = L.row(align=True)
        row.scale_y = 1.4
        row.operator("lab_character.move", icon="PLAY")
        row.operator("lab_character.clear", text="", icon="X")


class LABCHAR_PT_drawn(Panel, bpy.types.Panel):
    bl_label = "4  Drawn look"

    def draw(self, context):
        S, L = context.scene.lab_character, self.layout
        obs = set(meshes_of(figure(context))) | {o for o in context.selected_objects if o.type == "MESH"}
        on = drawn.on(obs)
        row = L.row(align=True)
        row.scale_y = 1.4
        row.operator("lab_character.drawn", text="Refresh" if on else "Draw it", icon="GREASEPENCIL").remove = False
        if not on:
            return
        row.operator("lab_character.drawn", text="", icon="X").remove = True
        L.use_property_split = True
        L.use_property_decorate = False
        for k in ("style", "light", "edge", "soft", "shade", *(("dots",) if S.style == "DOTS" else ()), "rim", "bright", "line", "ink"):
            L.prop(S, k)


CLASSES = (LabCharacter, LABCHAR_OT_build, LABCHAR_OT_stop, LABCHAR_OT_open, LABCHAR_OT_controls, LABCHAR_OT_hold, LABCHAR_OT_names, LABCHAR_OT_move, LABCHAR_OT_clear,
           LABCHAR_OT_drawn, LABCHAR_PT_draw, LABCHAR_PT_pose, LABCHAR_PT_move, LABCHAR_PT_drawn)


def register():
    for c in CLASSES + (LabCharacterPreferences,):
        bpy.utils.register_class(c)
    bpy.types.Scene.lab_character = PointerProperty(type=LabCharacter)


def unregister():
    if _job:
        _job.stop()
    del bpy.types.Scene.lab_character
    for c in reversed(CLASSES + (LabCharacterPreferences,)):
        bpy.utils.unregister_class(c)
