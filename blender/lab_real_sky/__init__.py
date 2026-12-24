# SPDX-License-Identifier: GPL-3.0-or-later
"""Real Sky: pick a city, a date and a time, and get the sky that is really there."""
import math
from datetime import datetime, timedelta, timezone

import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, IntProperty, PointerProperty, StringProperty

from . import build as B
from . import ephemeris as E

COMPASS = ("north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west")
MONTHS = "January February March April May June July August September October November December".split()
_busy = False


def when(S):
    lat, lon, zone = E.cities()[S.city]
    return E.to_utc(S.year, int(S.month), S.day, S.hour, S.minute, zone), lat, lon, zone


def set_time(S, utc, minute_up=False):
    """Show a UTC moment on the city's clock"""
    global _busy
    from zoneinfo import ZoneInfo
    t = utc.astimezone(ZoneInfo(E.cities()[S.city][2]))
    if minute_up and t.second:
        t += timedelta(minutes=1)
    _busy = True
    try:
        S.year, S.month, S.day, S.hour, S.minute = t.year, str(t.month), t.day, t.hour, t.minute
    finally:
        _busy = False


def clock(t):
    return f"{t:%H:%M}" if t else "none today"


def describe(S, sky, now, lat, lon, zone):
    from zoneinfo import ZoneInfo
    local = now.astimezone(ZoneInfo(zone))
    m, s = sky["moon"], sky["sun"]
    way = lambda az: COMPASS[round(az / 45) % 8]
    day = E.moments(now, lat, lon, zone)
    S.told = "\n".join([
        f"{local.day:02d}/{local.month:02d}/{local.year} {local:%H:%M} {local.tzname()}",
        f"Sun: rises {clock(day['sunrise'])}, sets {clock(day['sunset'])}",
        f"Moon: {E.phase_name(m['age']).lower()}, {100 * m['lit']:.0f}% lit",
        f"  {m['alt']:.0f}° high in the {way(m['az'])}" if m["alt"] > 0 else f"  below the horizon, rises {clock(day['moonrise'])}",
        "Planets up: " + (", ".join(f"{n} ({way(p['az'])})" for n, p in sky["planets"].items() if p["alt"] > 3) or "none"),
    ] + ([f"Solar eclipse: {100 * sky['eclipse']:.0f}% covered"] if sky["eclipse"] > 0 and s["alt"] > 0 else []))


def refresh(S, context, rebuild):
    """Bring the scene up to date after a setting changed"""
    if _busy or not S.city:
        return
    scene = S.id_data
    if not B.find(scene):
        return
    now, lat, lon, zone = when(S)
    if rebuild:
        B.build(scene, now, lat, lon)
    if S.animated:
        animate(scene)
    elif not rebuild:
        B.Rig(scene).apply(E.sky(now, lat, lon))
    describe(S, E.sky(now, lat, lon), now, lat, lon, zone)


def live(self, context):
    refresh(self, context, False)


def remade(self, context):
    refresh(self, context, True)


def drop_keys(rig):
    for d in [rig.dome, rig.moon, rig.corona, rig.lamp, rig.lamp.data, *rig.planets, rig.scene.world.node_tree, rig.state]:
        if d.animation_data and d.animation_data.action:
            a = d.animation_data.action
            d.animation_data.action = None
            if not a.users:
                bpy.data.actions.remove(a)


def animate(scene):
    """Keyframe the sky over the scene's frames, starting at the chosen time"""
    S = scene.lab_sky
    now, lat, lon, _ = when(S)
    rig = B.Rig(scene)
    drop_keys(rig)
    a, b = scene.frame_start, max(scene.frame_end, scene.frame_start + 1)
    # the sun crosses the horizon in minutes: never let more than 6 of them pass between keys if frames allow
    n = min(b - a, max(24, math.ceil(S.hours * 10), 40))
    prefs = bpy.context.preferences.edit
    was = prefs.keyframe_new_interpolation_type
    prefs.keyframe_new_interpolation_type = "LINEAR"
    try:
        for i in range(n + 1):
            f = i / n
            sky = E.sky(now + timedelta(hours=S.hours * f), lat, lon)
            for owner, path in rig.apply(sky):
                owner.keyframe_insert(path, frame=a + f * (b - a))
            if S.trails > 0:
                e = rig.state.nodes["elapsed"].outputs[0]
                e.default_value = math.radians(15.041 * S.hours * f)
                e.keyframe_insert("default_value", frame=a + f * (b - a))
    finally:
        prefs.keyframe_new_interpolation_type = was
    for d in [rig.dome, rig.moon, rig.corona, rig.lamp, rig.lamp.data, *rig.planets, scene.world.node_tree, rig.state]:
        if d.animation_data and d.animation_data.action:
            d.animation_data.action[B.TAG] = "keys"
    scene.frame_set(scene.frame_current)


def city_search(self, _context, text):
    t = text.lower().strip()
    names = E.cities()
    first = [n for n in names if n.lower().startswith(t)]
    seen = set(first)
    return (first + [n for n in names if t in n.lower() and n not in seen])[:60]


def city_set(self, value):
    self["city"] = E.find_city(value) or self.get("city", "")


def city_get(self):
    return self.get("city", "Phoenix, AZ, United States")


MOODS = {
    "PHOTO": ("Photo", "Only what a camera sees", dict(lines=False, names=False, star_names=False, trails=0.0, star_size=1.0, star_light=1.0, moon_size=1.0)),
    "DREAM": ("Cinematic", "A bigger moon, brighter stars and a strong Milky Way", dict(lines=False, names=False, star_names=False, trails=0.0, star_size=1.35, star_light=1.6, milky=1.8, moon_size=4.0)),
    "CHART": ("Star chart", "Constellation lines and names", dict(lines=True, names=True, star_names=True, trails=0.0, star_size=1.35, star_light=1.4, moon_size=2.0)),
    "TRAILS": ("Star trails", "Three hours with the shutter open", dict(lines=False, names=False, star_names=False, trails=3.0, star_size=1.0, star_light=0.9, moon_size=1.0)),
}


class LabSky(bpy.types.PropertyGroup):
    city: StringProperty(name="City", description="The nearest city of 100,000 people or more. Type to search", get=city_get, set=city_set, search=city_search, update=live)
    day: IntProperty(name="Day", default=1, min=1, max=31, update=live)
    month: EnumProperty(name="Month", items=[(str(i + 1), m, "") for i, m in enumerate(MONTHS)], update=live)
    year: IntProperty(name="Year", default=2026, min=1000, max=3000, update=live)
    hour: IntProperty(name="Hour", default=21, min=0, max=23, update=live)
    minute: IntProperty(name="Minute", default=0, min=0, max=59, update=live)
    north: FloatProperty(name="North", description="Turn the whole sky. At 0, north is the scene's +Y", subtype="ANGLE", default=0, min=-math.tau, max=math.tau, update=live)

    brightness: FloatProperty(name="Sky light", description="How bright the sky and sun are", default=1, min=0, soft_max=4, update=live)
    exposure: BoolProperty(name="Open up at dusk", description="Brighten the sky as the sun goes down, as a camera or your eyes would. Off keeps Blender's true brightness, which is nearly black after sunset", default=True, update=live)
    haze: FloatProperty(name="Haze", description="Dust in the air: more gives a paler day and a redder sunset", default=1, min=0, max=10, update=remade)
    night_glow: FloatProperty(name="Night glow", description="The faint blue light of a dark sky", default=1, min=0, soft_max=5, update=live)

    limit: FloatProperty(name="Faintest star", description="Magnitude. 4 is a city, 6.5 is a very dark place", default=6.5, min=1, max=7.5, update=remade)
    star_size: FloatProperty(name="Star size", description="Follows the size of the final picture and the lens. Press Update after changing those", default=1, min=0.3, soft_max=4, update=remade)
    star_light: FloatProperty(name="Star light", default=1, min=0, soft_max=5, update=remade)
    star_colour: FloatProperty(name="Star colour", description="0 is white, 1 is true, more is stronger", default=1, min=0, soft_max=3, update=remade)
    twinkle: FloatProperty(name="Twinkle", description="Only shows when the picture moves", default=0.3, min=0, max=1, update=remade)
    milky: FloatProperty(name="Milky Way", default=1, min=0, soft_max=4, update=remade)
    trails: FloatProperty(name="Star trails", description="Hours the shutter stays open. 0 shows stars as points", default=0, min=0, max=12, update=remade)

    moon_size: FloatProperty(name="Moon size", description="1 is true, which looks small in a picture. It goes back to 1 near the sun so eclipses stay right", default=1, min=0.2, soft_max=12, update=live)
    moon_light: FloatProperty(name="Moonlight", default=1, min=0, soft_max=5, update=remade)
    moon_wash: FloatProperty(name="Moon hides stars", description="A bright moon drowns out faint stars. 1 is true", default=1, min=0, max=1, update=live)
    planets: BoolProperty(name="Planets", default=True, update=remade)

    lines: BoolProperty(name="Constellation lines", default=False, update=remade)
    names: BoolProperty(name="Constellation names", default=False, update=remade)
    star_names: BoolProperty(name="Star and planet names", default=False, update=remade)
    text_size: FloatProperty(name="Name size", default=1, min=0.3, max=4, update=remade)
    below: BoolProperty(name="Show below the horizon", description="For scenes in space: the whole sky, with no ground in the way", default=False, update=remade)
    radius: FloatProperty(name="Distance", description="How far away the sky is drawn. 0 puts it at the end of the camera's view, behind everything", subtype="DISTANCE", default=0, min=0, update=remade)

    hours: FloatProperty(name="Hours", description="How much time passes over the scene's frames", default=6, min=0.05, max=72, update=live)
    animated: BoolProperty(default=False)
    told: StringProperty()
    world_before: PointerProperty(type=bpy.types.World)


class LABSKY_OT_make(bpy.types.Operator):
    bl_idname = "lab_sky.make"
    bl_label = "Make the sky"
    bl_description = "Build the sky for this city, date and time. Your own world is kept and comes back when you remove the sky"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        scene = context.scene
        S = scene.lab_sky
        if not scene.camera:
            self.report({"WARNING"}, "There is no camera yet: the sky will sit at the middle of the scene. Press Update after adding one")
        elif scene.camera.type == "CAMERA" and scene.camera.data.type == "ORTHO":
            self.report({"WARNING"}, "This camera has no perspective, so it can't look at a sky properly")
        now, lat, lon, zone = when(S)
        B.build(scene, now, lat, lon)
        if S.animated:
            animate(scene)
        describe(S, E.sky(now, lat, lon), now, lat, lon, zone)
        return {"FINISHED"}


class LABSKY_OT_remove(bpy.types.Operator):
    bl_idname = "lab_sky.remove"
    bl_label = "Remove the sky"
    bl_description = "Take the sky out and bring your own world back"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        B.clear(context.scene)
        context.scene.lab_sky.animated = False
        context.scene.lab_sky.told = ""
        return {"FINISHED"}


JUMPS = {
    "NOW": ("Now", "This moment, by this computer's clock"),
    "sunrise": ("Sunrise", "Today's sunrise"),
    "golden": ("Golden hour", "The low, warm sun before sunset"),
    "sunset": ("Sunset", "Today's sunset"),
    "blue": ("Blue hour", "After sunset, with the first stars"),
    "dark": ("Full dark", "When the last sunlight has gone"),
    "FULL": ("Next full moon", "The night of the next full moon"),
    "ECLIPSE": ("Next solar eclipse", "The next eclipse of the sun this city can see"),
}


class LABSKY_OT_jump(bpy.types.Operator):
    bl_idname = "lab_sky.jump"
    bl_label = "Jump to"
    bl_options = {"REGISTER", "UNDO"}
    to: EnumProperty(items=[(k, *v) for k, v in JUMPS.items()])

    @classmethod
    def description(cls, _context, p):
        return JUMPS[p.to][1]

    def execute(self, context):
        S = context.scene.lab_sky
        now, lat, lon, zone = when(S)
        if self.to == "NOW":
            t = datetime.now(timezone.utc)
        elif self.to == "FULL":
            # the evening nearest to it, once the moon is up in a dark sky
            t = E.next_full_moon(now)
            day = E.moments(t - timedelta(hours=12), lat, lon, zone)
            t = max([d.astimezone(timezone.utc) for d in (day["blue"], day["moonrise"]) if d] or [t]) + timedelta(hours=1)
        elif self.to == "ECLIPSE":
            hit = E.next_solar_eclipse(now, lat, lon)
            if not hit:
                self.report({"WARNING"}, "No eclipse found")
                return {"CANCELLED"}
            t = hit[0]
            self.report({"INFO"}, f"{100 * hit[1]:.0f}% of the sun is covered")
        else:
            t = E.moments(now, lat, lon, zone)[self.to]
            if not t:
                self.report({"WARNING"}, f"{JUMPS[self.to][0]} doesn't happen here on this day")
                return {"CANCELLED"}
        set_time(S, t, minute_up=self.to in ("dark", "sunrise"))
        refresh(S, context, False)
        return {"FINISHED"}


class LABSKY_OT_look(bpy.types.Operator):
    bl_idname = "lab_sky.look"
    bl_label = "Look"
    bl_options = {"REGISTER", "UNDO"}
    look: EnumProperty(items=[(k, v[0], v[1]) for k, v in MOODS.items()])

    @classmethod
    def description(cls, _context, p):
        return MOODS[p.look][1]

    def execute(self, context):
        global _busy
        S = context.scene.lab_sky
        _busy = True
        try:
            for k in ("milky",):
                S.property_unset(k)
            for k, v in MOODS[self.look][2].items():
                setattr(S, k, v)
        finally:
            _busy = False
        refresh(S, context, True)
        return {"FINISHED"}


class LABSKY_OT_animate(bpy.types.Operator):
    bl_idname = "lab_sky.animate"
    bl_label = "Animate"
    bl_description = "Let time pass over the scene's frames, starting at the chosen time"
    bl_options = {"REGISTER", "UNDO"}
    stop: BoolProperty(default=False, options={"HIDDEN"})

    def execute(self, context):
        scene = context.scene
        S = scene.lab_sky
        if not B.find(scene):
            bpy.ops.lab_sky.make()
        S.animated = not self.stop
        if self.stop:
            drop_keys(B.Rig(scene))
        refresh(S, context, False)
        return {"FINISHED"}


class Panel:
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Real Sky"


class LABSKY_PT_main(Panel, bpy.types.Panel):
    bl_label = "Real Sky"

    def draw(self, context):
        S, L = context.scene.lab_sky, self.layout
        made = B.find(context.scene)
        L.prop(S, "city", icon="WORLD")
        row = L.row(align=True)
        row.prop(S, "day")
        row.prop(S, "month", text="")
        row.prop(S, "year")
        row = L.row(align=True)
        row.prop(S, "hour")
        row.prop(S, "minute")
        grid = L.grid_flow(columns=2, even_columns=True, align=True)
        for k, (name, _) in JUMPS.items():
            grid.operator("lab_sky.jump", text=name).to = k
        row = L.row(align=True)
        row.scale_y = 1.4
        row.operator("lab_sky.make", text="Update" if made else "Make the sky", icon="FILE_REFRESH" if made else "LIGHT_SUN")
        if made:
            row.operator("lab_sky.remove", text="", icon="X")
            box = L.box().column(align=True)
            for line in S.told.split("\n"):
                box.label(text=line)


class LABSKY_PT_look(Panel, bpy.types.Panel):
    bl_label = "Look"

    def draw(self, context):
        S, L = context.scene.lab_sky, self.layout
        grid = L.grid_flow(columns=2, even_columns=True, align=True)
        for k, v in MOODS.items():
            grid.operator("lab_sky.look", text=v[0]).look = k
        L.use_property_split = True
        L.use_property_decorate = False
        for group in (("north", "brightness", "exposure", "haze", "night_glow"), ("star_size", "star_light", "star_colour", "limit", "twinkle", "milky", "trails"),
                      ("moon_size", "moon_light", "moon_wash", "planets"), ("lines", "names", "star_names", "text_size"), ("below", "radius")):
            col = L.column(align=True)
            for k in group:
                col.prop(S, k)


class LABSKY_PT_time(Panel, bpy.types.Panel):
    bl_label = "Time-lapse"

    def draw(self, context):
        scene = context.scene
        S, L = scene.lab_sky, self.layout
        L.prop(S, "hours")
        n = max(1, scene.frame_end - scene.frame_start)
        L.label(text=f"{S.hours * 3600 / n:.0f} seconds pass in each frame")
        row = L.row(align=True)
        row.scale_y = 1.3
        row.operator("lab_sky.animate", text="Animate again" if S.animated else "Animate", icon="PLAY").stop = False
        if S.animated:
            row.operator("lab_sky.animate", text="", icon="X").stop = True


CLASSES = (LabSky, LABSKY_OT_make, LABSKY_OT_remove, LABSKY_OT_jump, LABSKY_OT_look, LABSKY_OT_animate, LABSKY_PT_main, LABSKY_PT_look, LABSKY_PT_time)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.lab_sky = PointerProperty(type=LabSky)


def unregister():
    del bpy.types.Scene.lab_sky
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
