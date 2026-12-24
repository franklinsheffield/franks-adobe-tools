# SPDX-License-Identifier: GPL-3.0-or-later
"""Print Plates: one plate per ink from a render, for Riso and screen printing.

By material: every material prints in the ink you give it, shaded by the scene's light.
By colour: the finished picture is split into the inks that rebuild it when they overprint.
"""
import os
import re
import tempfile
from datetime import date

import bpy
import numpy as np
from bpy.props import BoolProperty, CollectionProperty, EnumProperty, FloatProperty, IntProperty, PointerProperty, StringProperty

from . import engine, exr
from .inks import INKS, PAPERS, SETS

MOST = 6
PROOF = "Print Plates proof"
SHEETS = {"A3": (11.693, 16.535), "A4": (8.268, 11.693), "A5": (5.827, 8.268), "LETTER": (8.5, 11), "TABLOID": (11, 17)}
_ink_items = [(n, n, h) for n, h in INKS.items()]
_slot_items = [("AUTO", "Auto", "Pick the nearest ink, or two overprinted, from the material's rendered colour"), ("NONE", "No ink", "Leave bare paper")] + [
    (str(i), f"Ink {i + 1}", f"Print in ink {i + 1}") for i in range(MOST)]


def _show_ink(self, _context):
    self.colour = engine.to_lin(engine.rgb(INKS[self.ink]))


class LabPlatesInk(bpy.types.PropertyGroup):
    ink: EnumProperty(name="Ink", items=_ink_items, default="Blue", update=_show_ink)
    colour: bpy.props.FloatVectorProperty(name="Colour", subtype="COLOR", size=3, min=0, max=1)
    own_angle: BoolProperty(name="Own angle", description="Set this ink's dot angle yourself")
    angle: FloatProperty(name="Angle", default=45, min=0, max=180, description="Dot angle in degrees")
    density: FloatProperty(name="Strength", default=1, min=0.1, max=2, subtype="FACTOR", description="More or less of this ink everywhere")


class LabPlatesMaterial(bpy.types.PropertyGroup):
    ink: EnumProperty(name="Ink", items=_slot_items, default="AUTO", description="The ink this material prints in")
    over: EnumProperty(name="Second ink", items=[("NONE", "-", "One ink only")] + _slot_items[2:], default="NONE", description="A second ink printed on top, to mix a new colour")


class LabPlatesSettings(bpy.types.PropertyGroup):
    mode: EnumProperty(name="Split", default="MATERIAL", items=[
        ("MATERIAL", "By material", "Each material prints in its own ink, shaded by the scene's light"),
        ("COLOUR", "By colour", "Split the finished picture into the inks that rebuild its colours")])
    inks: CollectionProperty(type=LabPlatesInk)
    paper: EnumProperty(name="Paper", items=[(n, n, h) for n, h in PAPERS.items()], default="Natural")
    shadow: EnumProperty(name="Shadow ink", default="NONE", items=[("NONE", "None", "")] + _slot_items[2:], description="An ink that also prints wherever the picture is dark, like a key plate")
    shadow_at: FloatProperty(name="Shadows below", default=0.3, min=0.02, max=0.95, subtype="FACTOR", description="How dark the picture has to be before the shadow ink prints")
    backdrop: EnumProperty(name="Background", default="NONE", items=[("NONE", "Bare paper", "")] + _slot_items[2:], description="What prints where there is no object")
    lightest: FloatProperty(name="Highlights", default=0.3, min=0, max=1, subtype="FACTOR", description="Ink left in the brightest part of each material")
    kind: EnumProperty(name="Screen", default="ROUND", items=[
        ("ROUND", "Round dots", ""), ("ELLIPSE", "Oval dots", ""), ("DIAMOND", "Diamonds", ""), ("LINE", "Lines", ""),
        ("GRAIN", "Grain", "Fine random grain, like Riso grain touch"),
        ("GREY", "None (greys)", "Plain grey plates, for a printer that makes its own dots")])
    lpi: FloatProperty(name="Dots per inch", default=45, min=8, max=150, precision=0)
    trap: FloatProperty(name="Overlap", default=0.15, min=0, max=1, precision=2, description="Lighter inks spread this far (mm) under darker neighbours, to hide gaps when the paper slips")
    sheet: EnumProperty(name="Sheet", default="A3", items=[("A3", "A3", ""), ("A4", "A4", ""), ("A5", "A5", ""), ("LETTER", "Letter", ""), ("TABLOID", "Tabloid", "")])
    margin: FloatProperty(name="Margin", default=0.5, min=0, max=3, precision=2, description="Smallest margin, in inches. Riso machines can't print to the edge")
    dpi: EnumProperty(name="Plates", default="600", items=[("300", "300 DPI", ""), ("600", "600 DPI", "What most Riso machines print at"), ("1200", "1200 DPI", "Large files")])
    detail: IntProperty(name="Render detail", default=150, min=50, max=600, description="Pixels rendered per printed inch. 150 is enough under most dots")
    wobble: FloatProperty(name="Proof slip", default=0.0, min=0, max=2, precision=2, description="Shift the inks a little in the proof (mm), like a real print. The plates stay exact")
    folder: StringProperty(name="Folder", default="//plates/", subtype="DIR_PATH")
    made: StringProperty()


def scene_materials(scene):
    found = {}
    for ob in scene.objects:
        if not ob.hide_render:
            for s in ob.material_slots:
                if s.material:
                    found[s.material.name] = s.material
    return [found[k] for k in sorted(found)]


def sheet_plan(S, res):
    """(sheet width, sheet height, art width, art height) in inches, turned to suit the picture."""
    w, h = SHEETS[S.sheet]
    ratio = res[0] / res[1]
    if ratio > 1:
        w, h = h, w
    aw, ah = max(1, w - 2 * S.margin), max(1, h - 2 * S.margin)
    return w, h, min(aw, ah * ratio), min(ah, aw / ratio)


def render(context, S, detail, folder):
    """Render once. Returns (picture as shown 0..1, alpha, {material: matte} or None, total matte)."""
    scene, layer = context.scene, context.view_layer
    R, I = scene.render, scene.render.image_settings
    keep = [(R, k, getattr(R, k)) for k in ("resolution_x", "resolution_y", "resolution_percentage", "film_transparent", "filepath", "use_border", "use_file_extension")]
    keep += [(layer, k, getattr(layer, k)) for k in ("use_pass_cryptomatte_material", "pass_cryptomatte_depth")]
    # the file type decides which other settings exist, so it goes back first
    looks = [(k, getattr(I, k)) for k in ("media_type", "file_format", "color_mode", "color_depth", "exr_codec", "use_exr_interleave", "compression")]
    by_material = S.mode == "MATERIAL"
    w, h = R.resolution_x * R.pixel_aspect_x, R.resolution_y * R.pixel_aspect_y
    _sw, _sh, aw, _ah = sheet_plan(S, (w, h))
    scale = max(16, aw * detail) / w
    try:
        R.resolution_x, R.resolution_y, R.resolution_percentage = round(R.resolution_x * scale), round(R.resolution_y * scale), 100
        R.use_border, R.use_file_extension = False, False
        if S.backdrop == "NONE":
            R.film_transparent = True
        layer.use_pass_cryptomatte_material, layer.pass_cryptomatte_depth = by_material, 6
        bpy.ops.render.render(scene=scene.name)
        done = bpy.data.images["Render Result"]
        I.media_type, I.file_format, I.color_mode, I.color_depth = "IMAGE", "PNG", "RGBA", "16"
        shown = os.path.join(folder, "shown.png")
        done.save_render(shown, scene=scene)
        mats = total = None
        if by_material:
            I.media_type = "MULTI_LAYER_IMAGE"
            I.file_format, I.color_depth, I.exr_codec, I.use_exr_interleave = "OPEN_EXR_MULTILAYER", "32", "NONE", True
            layers = os.path.join(folder, "layers.exr")
            done.save_render(layers, scene=scene)
            prefix = layer.name + ".CryptoMaterial"
            chans, _size = exr.read(layers, lambda n: n.startswith(prefix))
            mats, total = exr.mattes(chans, [m.name for m in scene_materials(scene)])
    finally:
        for k, v in looks:
            try:
                setattr(I, k, v)
            except TypeError:  # not offered for this file type
                pass
        for o, k, v in keep:
            setattr(o, k, v)
    img = bpy.data.images.load(shown)
    try:
        img.colorspace_settings.name = "Non-Color"
        img.alpha_mode = "CHANNEL_PACKED"
        w, h = img.size
        a = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(a)
    finally:
        bpy.data.images.remove(img)
    a = a.reshape(h, w, 4)[::-1]
    return a[..., :3].copy(), a[..., 3].copy(), mats, total


def assign(scene, S, picture, mats):
    """{material name: list of ink numbers}. Auto picks from each material's own mid-tones."""
    hexes, picks = [INKS[i.ink] for i in S.inks], {}
    lum = engine.luma(picture)
    for m in scene_materials(scene):
        P, n = m.lab_plates, len(hexes)
        if m.name not in mats or P.ink == "NONE":
            continue
        if P.ink == "AUTO":
            inside = mats[m.name] > 0.9
            if not inside.any():
                inside = mats[m.name] > 0
            c, l = picture[inside], lum[inside]
            c = c[l >= np.percentile(l, 50)]  # the lit half shows a material's colour best
            use = list(engine.nearest_inks(c.mean(0), hexes, PAPERS[S.paper]))
        else:
            use = [int(P.ink)]
        if P.over != "NONE" and int(P.over) not in use:
            use.append(int(P.over))
        picks[m.name] = [i for i in use if i < n]
    return picks


def make_plates(context, S, detail, dpi, folder, report=lambda t: None):
    """The whole job. Returns a dict with the plates (0..1 or True/False) and what was used to make them."""
    scene = context.scene
    names, hexes = [i.ink for i in S.inks], [INKS[i.ink] for i in S.inks]
    n, paper = len(hexes), PAPERS[S.paper]
    picture, alpha, mats, total = render(context, S, detail, folder)
    h, w = alpha.shape
    R = scene.render
    sw, sh, aw, ah = sheet_plan(S, (R.resolution_x * R.pixel_aspect_x, R.resolution_y * R.pixel_aspect_y))
    W, H = round(aw * dpi), round(ah * dpi)
    trap = S.trap / 25.4 * dpi
    order = sorted(range(n), key=lambda i: -engine.lightness(hexes[i]))
    fixed = [round(i.angle % 180, 1) if i.own_angle else None for i in S.inks]
    angles = [f if f is not None else a for f, a in zip(fixed, engine.ANGLES[n])]
    picks = {}
    planes = [None] * n
    if S.mode == "COLOUR":
        for i, p in enumerate(engine.split_colours(picture, alpha, hexes, paper)):
            planes[i] = engine.enlarge(p, W, H)
    else:
        lum = engine.luma(picture)
        picks = assign(scene, S, picture, mats)
        matte, tone = [np.zeros((h, w), np.float32) for _ in range(n)], [np.zeros((h, w), np.float32) for _ in range(n)]
        jobs = [(m, engine.shade(lum, m, S.lightest), picks[k]) for k, m in mats.items() if k in picks]
        if S.backdrop != "NONE" and int(S.backdrop) < n:
            back = 1 - total
            jobs.append((back, engine.shade(lum, back, S.lightest), [int(S.backdrop)]))
        for m, t, use in jobs:
            for i in use:
                tone[i] += m * t
                matte[i] += m
        edges = []
        for i in range(n):
            t = np.where(matte[i] > 1e-3, tone[i] / np.maximum(matte[i], 1e-3), 0)
            reach = 3 + int(np.ceil(trap * w / W))
            planes[i] = engine.enlarge(engine.bleed(t, matte[i], reach), W, H)
            edges.append(engine.enlarge(np.clip(matte[i], 0, 1), W, H) > 0.5)
        if trap >= 0.5:
            wide = {i: engine.grow(edges[i], trap) for i in order[:-1]}
            for at, i in enumerate(order[:-1]):
                darker = np.zeros((H, W), bool)
                for j in order[at + 1:]:
                    darker |= edges[j]
                edges[i] = edges[i] | (wide[i] & darker)
        for i in range(n):
            planes[i] *= edges[i]
        if S.shadow != "NONE" and int(S.shadow) < n:
            dark = np.clip((S.shadow_at - lum) / S.shadow_at, 0, 1) ** 0.7
            seen = np.ones_like(lum) if S.backdrop != "NONE" else total
            key = engine.enlarge(engine.bleed(dark, seen), W, H) * (engine.enlarge(seen, W, H) > 0.5)
            planes[int(S.shadow)] = np.maximum(planes[int(S.shadow)], key)
    plates = []
    for i in range(n):
        report(f"Screening {names[i]}")
        p = np.clip(planes[i] * S.inks[i].density, 0, 1)
        plates.append(p if S.kind == "GREY" else engine.screen(p, S.kind, S.lpi, angles[i], dpi))
        planes[i] = None
    warn = engine.checks(names, angles, S.kind, S.lpi, dpi)
    for i, p in enumerate(plates):
        if not p.any():
            warn.append(f"{names[i]} has nothing to print.")
    look = engine.proof(plates, hexes, paper, wobble=S.wobble / 25.4 * dpi)
    return {"plates": plates, "proof": look, "names": names, "hexes": hexes, "angles": angles, "order": order, "warnings": warn, "picks": picks,
            "sheet": (round(sw * dpi), round(sh * dpi)), "art": (aw, ah), "dpi": dpi}


def show_proof(context, look):
    h, w, _ = look.shape
    img = bpy.data.images.get(PROOF)
    if img and tuple(img.size) != (w, h):
        img.scale(w, h)
    if not img:
        img = bpy.data.images.new(PROOF, w, h, alpha=False)
    a = np.ones((h, w, 4), np.float32)
    a[..., :3] = look[::-1] / 255
    img.pixels.foreach_set(a.ravel())
    img.update()
    img.pack()
    for win in context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == "IMAGE_EDITOR":
                area.spaces.active.image = img
                return img
    return img


def notes(S, job):
    aw, ah = job["art"]
    L = ["Print Plates", "Made " + date.today().strftime("%d/%m/%Y"), "",
         f"Sheet: {S.bl_rna.properties['sheet'].enum_items[S.sheet].name}, picture {aw * 25.4:.0f} x {ah * 25.4:.0f} mm ({aw:.2f} x {ah:.2f} in), {job['dpi']} DPI",
         f"Paper: {S.paper} {PAPERS[S.paper]}",
         f"Screen: {S.bl_rna.properties['kind'].enum_items[S.kind].name}" + (f", {S.lpi:.0f} per inch" if S.kind in engine.SCREENS else ""), "",
         "Print in this order, lightest first:"]
    for at, i in enumerate(job["order"]):
        p = job["plates"][i]
        L.append(f"  {at + 1}. {job['names'][i]} {job['hexes'][i]}, angle {job['angles'][i]:g}, covers {100 * float(p.mean()):.0f}% of the picture: {job['files'][i]}")
    if job["picks"]:
        L += ["", "Materials:"] + [f"  {k}: " + (" + ".join(job["names"][i] for i in v) or "no ink") for k, v in sorted(job["picks"].items())]
    if job["warnings"]:
        L += ["", "Check:"] + ["  " + w for w in job["warnings"]]
    return "\n".join(L + ["", "Print at 100%, not fit to page. Ink colours are approximate: check a printed swatch.", ""])


def _ready(op, context):
    if not context.scene.lab_plates.inks:
        op.report({"ERROR"}, "Add an ink first")
        return False
    if not context.scene.camera:
        op.report({"ERROR"}, "The scene needs a camera")
        return False
    return True


class LABPLATES_OT_preview(bpy.types.Operator):
    bl_idname = "lab_plates.preview"
    bl_label = "Preview"
    bl_description = "A quick small proof. It opens in the Image Editor as '" + PROOF + "'"

    def execute(self, context):
        S = context.scene.lab_plates
        if not _ready(self, context):
            return {"CANCELLED"}
        with tempfile.TemporaryDirectory() as tmp:
            # enough plate pixels for the dots to look right, at a third of the detail
            dpi = 300 if SHEETS[S.sheet][1] < 12 else 200
            job = make_plates(context, S, max(50, S.detail // 3), dpi, tmp)
        show_proof(context, job["proof"])
        S.made = ""
        for w in job["warnings"]:
            self.report({"WARNING"}, w)
        self.report({"INFO"}, f"Proof ready: open '{PROOF}' in an Image Editor")
        return {"FINISHED"}


class LABPLATES_OT_make(bpy.types.Operator):
    bl_idname = "lab_plates.make"
    bl_label = "Make plates"
    bl_description = "Render and write one plate per ink, a proof, a PDF and print notes"

    def execute(self, context):
        S = context.scene.lab_plates
        if not _ready(self, context):
            return {"CANCELLED"}
        if S.folder.startswith("//") and not bpy.data.filepath:
            self.report({"ERROR"}, "Save the Blender file first, or choose another folder")
            return {"CANCELLED"}
        root = bpy.path.abspath(S.folder)
        try:
            os.makedirs(root, exist_ok=True)
            with tempfile.TemporaryDirectory() as tmp:
                job = make_plates(context, S, S.detail, int(S.dpi), tmp)
            stem = re.sub(r"[^\w-]+", "-", context.scene.name).strip("-") or "Scene"
            job["files"], pages = {}, []
            for at, i in enumerate(job["order"]):
                a = f"  {job['angles'][i]:g} DEG" if S.kind in engine.SCREENS else ""
                page = engine.sheet(job["plates"][i], job["sheet"], job["dpi"], f"{at + 1}  {job['names'][i]}{a}  {stem}")
                job["files"][i] = f"{stem}-{at + 1}-{job['names'][i].replace(' ', '-')}.png"
                with open(os.path.join(root, job["files"][i]), "wb") as f:
                    f.write(engine.png(page, job["dpi"]))
                pages.append(page)
            with open(os.path.join(root, stem + "-plates.pdf"), "wb") as f:
                f.write(engine.pdf(pages, job["dpi"]))
            with open(os.path.join(root, stem + "-proof.png"), "wb") as f:
                f.write(engine.png(job["proof"], job["proof"].shape[1] / job["art"][0]))
            with open(os.path.join(root, stem + "-notes.txt"), "w", encoding="utf-8") as f:
                f.write(notes(S, job))
        except OSError as e:
            self.report({"ERROR"}, f"Couldn't write the plates: {e}")
            return {"CANCELLED"}
        show_proof(context, job["proof"])
        S.made = root
        for w in job["warnings"]:
            self.report({"WARNING"}, w)
        self.report({"INFO"}, f"{len(pages)} plates written to {root}")
        return {"FINISHED"}


class LABPLATES_OT_ink(bpy.types.Operator):
    bl_idname = "lab_plates.ink"
    bl_label = "Add or remove an ink"
    bl_options = {"UNDO", "INTERNAL"}
    remove: IntProperty(default=-1)

    @classmethod
    def description(cls, _context, p):
        return "Add another ink" if p.remove < 0 else "Remove this ink"

    def execute(self, context):
        S = context.scene.lab_plates
        if self.remove >= 0:
            S.inks.remove(self.remove)
            gone = self.remove
            # materials point at inks by number, so close the gap
            for o, k, empty in [(S, "shadow", "NONE"), (S, "backdrop", "NONE")] + [(m.lab_plates, k, e) for m in bpy.data.materials if m.library is None for k, e in (("ink", "AUTO"), ("over", "NONE"))]:
                v = getattr(o, k)
                if v.isdigit() and int(v) >= gone:
                    setattr(o, k, empty if int(v) == gone else str(int(v) - 1))
        elif len(S.inks) < MOST:
            used = {i.ink for i in S.inks}
            S.inks.add().ink = next((i for i in ("Fluorescent Pink", "Blue", "Yellow", "Black", "Teal", "Orange") if i not in used), "Red")
        return {"FINISHED"}


class LABPLATES_OT_set(bpy.types.Operator):
    bl_idname = "lab_plates.ink_set"
    bl_label = "Ink set"
    bl_description = "Start from a classic set of inks"
    bl_options = {"UNDO"}
    name: EnumProperty(items=[(k, k, "") for k in SETS])

    def execute(self, context):
        S = context.scene.lab_plates
        S.inks.clear()
        for n in SETS[self.name]:
            S.inks.add().ink = n
        return {"FINISHED"}


class LABPLATES_OT_open(bpy.types.Operator):
    bl_idname = "lab_plates.open"
    bl_label = "Open folder"
    bl_description = "Show the finished plates"

    def execute(self, context):
        bpy.ops.wm.path_open(filepath=context.scene.lab_plates.made)
        return {"FINISHED"}


class Panel:
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Print Plates"


class LABPLATES_PT_main(Panel, bpy.types.Panel):
    bl_label = "Print Plates"

    def draw(self, context):
        S, L = context.scene.lab_plates, self.layout
        L.row().prop(S, "mode", expand=True)
        L.operator_menu_enum("lab_plates.ink_set", "name", text="Ink set")
        for i, k in enumerate(S.inks):
            box = L.box()
            row = box.row(align=True)
            sw = row.row(align=True)
            sw.scale_x, sw.enabled = 0.35, False
            sw.prop(k, "colour", text="")
            row.label(text=str(i + 1))
            row.prop(k, "ink", text="")
            row.operator("lab_plates.ink", text="", icon="X").remove = i
            row = box.row(align=True)
            row.prop(k, "density")
            row.prop(k, "own_angle", text="", icon="DRIVER_ROTATIONAL_DIFFERENCE")
            if k.own_angle:
                row.prop(k, "angle")
        if len(S.inks) < MOST:
            L.operator("lab_plates.ink", text="Add ink", icon="ADD").remove = -1
        L.prop(S, "paper")
        row = L.row(align=True)
        row.scale_y = 1.4
        row.operator("lab_plates.preview", icon="HIDE_OFF")
        row.operator("lab_plates.make", icon="RENDER_STILL")
        if S.made:
            L.operator("lab_plates.open", icon="FILE_FOLDER")


class LABPLATES_PT_materials(Panel, bpy.types.Panel):
    bl_label = "Materials"
    bl_parent_id = "LABPLATES_PT_main"

    @classmethod
    def poll(cls, context):
        return context.scene.lab_plates.mode == "MATERIAL"

    def draw(self, context):
        S, L = context.scene.lab_plates, self.layout
        for m in scene_materials(context.scene):
            row = L.row(align=True)
            row.label(text=m.name, icon_value=m.preview.icon_id if m.preview else 0)
            row.prop(m.lab_plates, "ink", text="")
            row.prop(m.lab_plates, "over", text="")
        C = L.column()
        C.use_property_split, C.use_property_decorate = True, False
        C.prop(S, "lightest")
        C.prop(S, "backdrop")
        C.prop(S, "shadow")
        if S.shadow != "NONE":
            C.prop(S, "shadow_at")
        C.prop(S, "trap", text="Overlap (mm)")


class LABPLATES_PT_print(Panel, bpy.types.Panel):
    bl_label = "Screen and sheet"
    bl_parent_id = "LABPLATES_PT_main"

    def draw(self, context):
        S, L = context.scene.lab_plates, self.layout
        L.use_property_split, L.use_property_decorate = True, False
        L.prop(S, "kind")
        if S.kind in engine.SCREENS:
            L.prop(S, "lpi")
        for k in ("sheet", "margin", "dpi", "detail"):
            L.prop(S, k, text="Margin (in)" if k == "margin" else None)
        L.prop(S, "wobble", text="Proof slip (mm)")
        L.prop(S, "folder")


CLASSES = (LabPlatesInk, LabPlatesMaterial, LabPlatesSettings, LABPLATES_OT_preview, LABPLATES_OT_make, LABPLATES_OT_ink, LABPLATES_OT_set, LABPLATES_OT_open,
           LABPLATES_PT_main, LABPLATES_PT_materials, LABPLATES_PT_print)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.lab_plates = PointerProperty(type=LabPlatesSettings)
    bpy.types.Material.lab_plates = PointerProperty(type=LabPlatesMaterial)


def unregister():
    del bpy.types.Material.lab_plates, bpy.types.Scene.lab_plates
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
