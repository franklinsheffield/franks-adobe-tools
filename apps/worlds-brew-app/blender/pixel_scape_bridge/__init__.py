# SPDX-License-Identifier: GPL-3.0-or-later
"""Pixel Scape Bridge: get the scene from the Pixel Scape app, and send models back to it.

The two programs only swap files, in Documents/Pixel Scape/Blender:
  Scene/scene.json    written last by Pixel Scape: what to load, size, speed, exposure, and which object is which
  Scene/scene.usda    the scene, with its pictures next to it
  Models/models.json  written last by this add-on: the models to pick up, and where they stand
"""
import json
import os
import re
import time

import bpy
from bpy.app.handlers import persistent
from mathutils import Matrix, Vector

FORMAT = 1
COLLECTION = "Pixel Scape"
TAG = "pixel_scape_id"  # on every object that came from Pixel Scape: its number there
SENT = "pixel_scape_sent"  # and which Send to Blender it came with
Y_UP = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))  # Blender's axes (Z up) to Pixel Scape's (Y up)
_seen = {"stamp": None}


def folder():
    addon = bpy.context.preferences.addons.get(__package__)
    own = addon.preferences.folder if addon and addon.preferences else ""
    return bpy.path.abspath(own) if own else os.path.join(os.path.expanduser("~"), "Documents", "Pixel Scape", "Blender")


def read_scene(root):
    """The note Pixel Scape wrote with its last scene, or None."""
    try:
        with open(os.path.join(root, "Scene", "scene.json"), encoding="utf-8") as f:
            note = json.load(f)
    except (OSError, ValueError):
        return None
    return note if note.get("format") == FORMAT else None


def collection(scene):
    found = bpy.data.collections.get(COLLECTION) or bpy.data.collections.new(COLLECTION)
    if found.name not in scene.collection.children:
        scene.collection.children.link(found)
    return found


def clear(col):
    """Remove what an earlier Get scene brought in, and the data only it used."""
    data = set()
    for ob in list(col.all_objects):
        if TAG in ob:
            if ob.data:
                data.add(ob.data)
            bpy.data.objects.remove(ob, do_unlink=True)
    for block in data:
        if block.users == 0:
            bpy.data.batch_remove([block])
    old = [b for group in (bpy.data.materials, bpy.data.images, bpy.data.worlds) for b in group if b.get("pixel_scape") and b.users == 0]
    if old:
        bpy.data.batch_remove(old)


def plain(name):
    """A name as a USD file writes it: "Meadow field" arrives as "Meadow_field"."""
    return re.sub(r"[^A-Za-z0-9_]", "_", name)


def get_scene(context, root):
    note = read_scene(root)
    if not note:
        raise RuntimeError("Nothing here yet. Press Send to Blender in Pixel Scape first.")
    scene = context.scene
    col = collection(scene)
    if context.object and context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    world_was = scene.world
    clear(col)
    kinds = ("objects", "materials", "images", "worlds")
    before = {k: set(getattr(bpy.data, k)) for k in kinds}
    path = os.path.join(root, "Scene", note["file"])
    bpy.ops.wm.usd_import(filepath=path, import_guide=False, import_proxy=False, set_frame_range=False, relative_path=False, apply_unit_conversion_scale=True)
    new = {k: [b for b in getattr(bpy.data, k) if b not in before[k]] for k in kinds}
    ids = {plain(name): number for name, number in note.get("objects", {}).items()}
    for ob in new["objects"]:
        ob[TAG] = ids.get(plain(ob.name), ids.get(plain(re.sub(r"\.\d{3,}$", "", ob.name)), 0))
        ob[SENT] = str(note["stamp"])
        for c in list(ob.users_collection):
            c.objects.unlink(ob)
        col.objects.link(ob)
        if ob.type == "CAMERA":
            scene.camera = ob
    for ob in [o for o in new["objects"] if o.type == "EMPTY" and not o.children]:
        new["objects"].remove(ob)
        bpy.data.objects.remove(ob)
    for k in kinds[1:]:
        for b in new[k]:
            b["pixel_scape"] = True
    worlds = new["worlds"]
    if worlds:
        scene.world = worlds[-1]
    elif scene.world is None:
        scene.world = world_was
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = int(note["width"]), int(note["height"]), 100
    r.engine = "CYCLES"
    if note.get("frames", 1) > 1:
        r.fps, r.fps_base = int(note["fps"]), 1.0
        # a file starts at frame 0 in Pixel Scape
        scene.frame_start, scene.frame_end = 0, int(note["frames"]) - 1
        scene.frame_set(0)
    for name in note.get("looks", []):
        try:
            scene.view_settings.view_transform = name
            break
        except TypeError:
            continue
    scene.view_settings.exposure = float(note.get("exposure", 0))
    _seen["stamp"] = note["stamp"]
    return note, len(new["objects"])


def models_of(context):
    return [ob for ob in context.selected_objects if ob.type in {"MESH", "CURVE", "SURFACE", "META", "FONT"}]


def measure(me):
    """Middle and half size of a mesh, in Pixel Scape's axes."""
    pts = [Y_UP @ v.co for v in me.vertices]
    lo = Vector(min(p[i] for p in pts) for i in range(3))
    hi = Vector(max(p[i] for p in pts) for i in range(3))
    return (lo + hi) / 2, max(hi - lo) / 2


def send_models(context, root):
    obs = models_of(context)
    if not obs:
        raise RuntimeError("Select one or more models first.")
    out = os.path.join(root, "Models")
    os.makedirs(out, exist_ok=True)
    stamp = int(time.time() * 1000)
    deps = context.evaluated_depsgraph_get()
    chosen, active, sent = list(context.selected_objects), context.view_layer.objects.active, []
    for i, ob in enumerate(obs):
        place, turn, size = ob.matrix_world.decompose()
        # the finished shape with its modifiers, at its own size, not moved or turned: those travel as numbers
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
        me.transform(Matrix.Diagonal(size.to_4d()))
        if size.x * size.y * size.z < 0:
            me.flip_normals()
        if not me.polygons:
            bpy.data.meshes.remove(me)
            continue
        mid, half = measure(me)
        copy = bpy.data.objects.new(ob.name, me)
        context.scene.collection.objects.link(copy)
        for o in context.selected_objects:
            o.select_set(False)
        copy.select_set(True)
        context.view_layer.objects.active = copy
        name = "%d-%d.glb" % (stamp, i)
        try:
            bpy.ops.export_scene.gltf(filepath=os.path.join(out, name), export_format="GLB", use_selection=True, export_yup=True, export_animations=False, export_apply=False)
        finally:
            bpy.data.objects.remove(copy, do_unlink=True)
            bpy.data.meshes.remove(me)
        q = (Y_UP @ turn.to_matrix() @ Y_UP.transposed()).to_quaternion()
        at = Y_UP @ place + q @ mid
        sent.append({"file": name, "name": ob.name, "id": int(ob.get(TAG, 0)), "sent": ob.get(SENT, ""), "at": list(at), "turn": [q.x, q.y, q.z, q.w], "half": half})
    for o in context.selected_objects:
        o.select_set(False)
    for o in chosen:
        o.select_set(True)
    context.view_layer.objects.active = active
    if not sent:
        raise RuntimeError("The selected objects have no surface to send.")
    note = os.path.join(out, "models.json")
    with open(note + ".part", "w", encoding="utf-8") as f:
        json.dump({"format": FORMAT, "stamp": stamp, "models": sent}, f)
    os.replace(note + ".part", note)
    return len(sent)


class PXS_OT_get(bpy.types.Operator):
    bl_idname = "pixel_scape.get"
    bl_label = "Get Scene"
    bl_description = "Load the scene Pixel Scape sent last. It replaces the objects an earlier Get Scene brought in; duplicate one to keep it"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        try:
            note, n = get_scene(context, folder())
        except RuntimeError as err:
            self.report({"ERROR"}, str(err))
            return {"CANCELLED"}
        self.report({"INFO"}, "%s: %d objects" % (note.get("name") or "Pixel Scape scene", n))
        return {"FINISHED"}


class PXS_OT_send(bpy.types.Operator):
    bl_idname = "pixel_scape.send"
    bl_label = "Send Selected"
    bl_description = "Send the selected models to Pixel Scape, with their modifiers. Models that came from there are updated in place, others are added"

    @classmethod
    def poll(cls, context):
        return context.mode == "OBJECT" and bool(models_of(context))

    def execute(self, context):
        try:
            n = send_models(context, folder())
        except (RuntimeError, OSError) as err:
            self.report({"ERROR"}, str(err))
            return {"CANCELLED"}
        self.report({"INFO"}, "Sent %d to Pixel Scape" % n)
        return {"FINISHED"}


class PXS_PT_panel(bpy.types.Panel):
    bl_label = "Pixel Scape"
    bl_idname = "PXS_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Pixel Scape"

    def draw(self, context):
        col = self.layout.column(align=False)
        col.operator("pixel_scape.get", icon="IMPORT")
        col.prop(context.window_manager, "pixel_scape_follow")
        col.separator()
        col.operator("pixel_scape.send", icon="EXPORT")


class PXS_preferences(bpy.types.AddonPreferences):
    bl_idname = __package__
    folder: bpy.props.StringProperty(name="Folder", subtype="DIR_PATH", description="Where the two programs swap files. Empty uses Documents/Pixel Scape/Blender")

    def draw(self, context):
        self.layout.prop(self, "folder")


def follow():
    """Once a second: load a newer scene while Follow is on."""
    wm = bpy.context.window_manager
    if not wm or not wm.pixel_scape_follow:
        return None
    note = read_scene(folder())
    if note and note["stamp"] != _seen["stamp"] and bpy.context.mode == "OBJECT":
        _seen["stamp"] = note["stamp"]  # once, also when it fails
        try:
            get_scene(bpy.context, folder())
        except RuntimeError as err:
            print("Pixel Scape Bridge:", err)
    return 1.0


def follow_changed(self, context):
    if self.pixel_scape_follow and not bpy.app.timers.is_registered(follow):
        bpy.app.timers.register(follow, first_interval=0.1)


@persistent
def opened(_):
    """A newly opened file starts with Follow off."""
    bpy.context.window_manager.pixel_scape_follow = False


CLASSES = (PXS_OT_get, PXS_OT_send, PXS_PT_panel, PXS_preferences)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.WindowManager.pixel_scape_follow = bpy.props.BoolProperty(
        name="Follow Pixel Scape", default=False, update=follow_changed, options={"SKIP_SAVE"},
        description="Load every new scene by itself when Send to Blender is pressed in Pixel Scape")
    bpy.app.handlers.load_post.append(opened)


def unregister():
    if bpy.app.timers.is_registered(follow):
        bpy.app.timers.unregister(follow)
    bpy.app.handlers.load_post.remove(opened)
    del bpy.types.WindowManager.pixel_scape_follow
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
