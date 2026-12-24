# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks for Real Sky. Run with a Python that has Blender in it:
    pip install bpy==5.1.2 && pip install blender/lab_real_sky/wheels/*.whl
    python blender/tests/test_real_sky.py"""
import math
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone

import bpy
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import astronomy as A
import lab_real_sky as R

E, B = R.E, R.B
PHX = "Phoenix, AZ, United States"
failed = []


def check(name, ok, got=""):
    print(("ok    " if ok else "FAIL  ") + name, got if not ok else "")
    if not ok:
        failed.append(name)


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


def minutes(t, h, m):
    return abs(t.hour * 60 + t.minute - h * 60 - m)


# --- the numbers, against published facts
lat, lon, zone = E.cities()[PHX]
check("cities can be found by part of the name", E.find_city("phoenix") == PHX and E.find_city("paris") == "Paris, France" and E.find_city("qqqq") is None)
check("31 February becomes the last day of February", E.to_utc(2026, 2, 31, 12, 0, "Europe/London") == utc(2026, 2, 28, 12))
check("summer time is right", E.to_utc(2026, 7, 1, 12, 0, "Europe/London") == utc(2026, 7, 1, 11))
day = E.moments(utc(2026, 12, 24, 3), lat, lon, zone)
check("Phoenix sun on 23/12/2026: 07:29 to 17:25", minutes(day["sunrise"], 7, 29) < 3 and minutes(day["sunset"], 17, 25) < 3, day)
peak, share = E.next_solar_eclipse(utc(2026, 1, 1), *E.cities()["Burgos, Spain"][:2])
check("total eclipse over Burgos on 12/08/2026, 18:29 UTC", share == 1 and abs(peak - utc(2026, 8, 12, 18, 29)) < timedelta(minutes=2), (peak, share))
check("full moon on 24/12/2026, 01:28 UTC", abs(E.next_full_moon(utc(2026, 12, 20)) - utc(2026, 12, 24, 1, 28)) < timedelta(minutes=3))
s = E.sky(utc(1969, 7, 20, 20, 17), 29.76, -95.37)
check("the Moon was a waxing crescent at the first landing", E.phase_name(s["moon"]["age"]) == "Waxing crescent" and 0.25 < s["moon"]["lit"] < 0.42, s["moon"]["lit"])
s = E.sky(utc(2026, 6, 21, 3), -90, 0)
check("winter at the south pole is dark", abs(s["sun"]["alt"] + 23.4) < 0.2, s["sun"]["alt"])
check("no sunset at midsummer in the far north", E.moments(utc(2026, 6, 21, 12), 69.65, 18.96, "Europe/Oslo")["sunset"] is None)
check("covered: apart, half in, ring", E.covered(3, 1, 1) == 0 and abs(E.covered(1, 1, 1) - 0.391) < 0.001 and E.covered(0, 1, 0.9) == 0.9 ** 2)

now = utc(2026, 12, 24, 4)
s = E.sky(now, lat, lon)
ra, dec, mag, _, hip = E.stars()
pole = E.altaz(s["stars"] @ E.unit(ra, dec)[list(hip).index(11767)])
check("Polaris stands north, as high as the latitude", abs(pole[0] - lat) < 0.8 and min(pole[1], 360 - pole[1]) < 1, pole)
m = s["moon"]
face = m["axes"].T @ -m["dir"]
check("the Moon shows us its near side", math.degrees(math.acos(face[0])) < 11 and abs(np.linalg.det(m["axes"]) - 1) < 1e-9, face)

# --- the scene
R.register()
scene = bpy.context.scene
S = scene.lab_sky
mine = scene.world
before = {k: len(getattr(bpy.data, k)) for k in ("objects", "meshes", "materials", "node_groups", "worlds", "actions", "lights", "collections", "curves")}
S.day, S.month, S.year, S.hour, S.minute = 23, "12", 2026, 21, 0
bpy.ops.lab_sky.make()
bpy.ops.lab_sky.look(look="CHART")


def seen(o, verts=slice(0, 4)):
    """Which way the camera looks to see part of an object"""
    bpy.context.view_layer.update()
    g = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    v = np.mean([g.matrix_world @ x.co for x in o.data.vertices[verts]], 0) - np.array(scene.camera.matrix_world.translation)
    return v / np.linalg.norm(v)


def part(kind):
    return next(o for o in scene.objects if o.get(B.TAG) == kind)


def astro(ra_, dec_, t, refraction=A.Refraction.Airless):
    """Astronomy Engine's own answer, by a different road than ours"""
    here, t = A.Observer(lat, lon, 0), E.atime(t)
    e = A.EquatorFromVector(A.RotateVector(A.Rotation_EQJ_EQD(t), A.VectorFromSphere(A.Spherical(dec_, ra_, 1), t)))
    h = A.Horizon(t, here, e.ra, e.dec, refraction)
    return E.aim(h.altitude, h.azimuth)


sirius = int(np.argmin(mag))
check("Sirius is drawn where it stands", seen(part("points")) @ astro(ra[sirius], dec[sirius], now) > math.cos(math.radians(0.05)))
check("Moon is drawn where it stands", seen(part("moon"), slice(None)) @ s["moon"]["dir"] > math.cos(math.radians(0.1)))
S.north = math.radians(90)
t = seen(part("points"))
check("turning north to -X turns the stars", np.allclose(t, [astro(ra[sirius], dec[sirius], now)[1], -astro(ra[sirius], dec[sirius], now)[0], astro(ra[sirius], dec[sirius], now)[2]], atol=2e-3), t)
sun = scene.world.node_tree.nodes["air"]
S.north = 0
scene.camera.location.x += 40
check("the sky follows the camera", seen(part("points")) @ astro(ra[sirius], dec[sirius], now) > math.cos(math.radians(0.05)))
check("stars show at night", part("dome").children and B.Rig(scene).state.nodes["limit"].outputs[0].default_value > 5)
S.hour = 12
st = B.Rig(scene).state.nodes
check("no stars at noon", st["limit"].outputs[0].default_value < -3 and part("lamp").data.energy == 0 and abs(math.degrees(sun.sun_elevation) - 32.8) < 0.2, math.degrees(sun.sun_elevation))
check("told in words", "rises 07:29, sets 17:25" in S.told and "23/12/2026 12:00" in S.told, S.told)

# --- time-lapse: every frame must match a sky made for that moment
S.hour, S.hours = 16, 24
scene.frame_start, scene.frame_end = 1, 241
bpy.ops.lab_sky.animate()
worst, el = 0, 0
for f in (1, 60, 133, 241):
    scene.frame_set(f)
    t = utc(2026, 12, 23, 23) + timedelta(hours=24 * (f - 1) / 240)
    worst = max(worst, math.degrees(math.acos(min(1, seen(part("points")) @ astro(ra[sirius], dec[sirius], t)))),
                math.degrees(math.acos(min(1, seen(part("moon"), slice(None)) @ E.sky(t, lat, lon)["moon"]["dir"]))))
    el = max(el, abs(math.degrees(sun.sun_elevation) - E.sky(t, lat, lon)["sun"]["alt"]))
check("a day of time-lapse stays true", worst < 0.12 and el < 0.05, (worst, el))
turns = []
for f in range(1, 242, 6):
    scene.frame_set(f)
    turns.append(sun.sun_rotation)
check("the sun never spins backwards", all(0 < b - a < 1.5 for a, b in zip(turns, turns[1:])), np.diff(turns).round(2))
S.day = 24
scene.frame_set(1)
check("changing the date redoes the animation", abs(math.degrees(sun.sun_elevation) - E.sky(utc(2026, 12, 24, 23), lat, lon)["sun"]["alt"]) < 0.05)
bpy.ops.lab_sky.animate(stop=True)
check("stopping removes the keyframes", not part("dome").animation_data or not part("dome").animation_data.action)

# --- eclipse
S.city = "Burgos, Spain"
S.day, S.month, S.year = 1, "1", 2026
S.moon_size = 6
bpy.ops.lab_sky.jump(to="ECLIPSE")
check("jump to the eclipse", (S.day, S.month, S.year, S.hour) == (12, "8", 2026, 20) and S.minute in (28, 29), (S.day, S.month, S.year, S.hour, S.minute))
r = max(part("moon").scale) / part("moon").location.length
check("the Moon keeps its true size in front of the sun", 1 < math.sin(sun.sun_size / 2) ** -1 * r < 1.08, r)
check("the corona comes out", B.Rig(scene).state.nodes["corona"].outputs[0].default_value > 0.9)
for k in ("NOW", "sunrise", "golden", "sunset", "blue", "dark", "FULL"):
    bpy.ops.lab_sky.jump(to=k)
check("full moon jump lands on a full moon", E.sky(*R.when(S)[:3])["moon"]["lit"] > 0.97)

# --- a small render, then tidy up
S.city, S.day, S.month, S.year = PHX, 10, "7", 2026
S.hour, S.minute = 23, 30
bpy.ops.lab_sky.look(look="PHOTO")
scene.camera.rotation_euler = (math.radians(115), 0, math.pi)
scene.render.engine = "CYCLES"
scene.cycles.samples = 4
scene.render.resolution_x, scene.render.resolution_y = 320, 180
with tempfile.TemporaryDirectory() as tmp:
    def pixels():
        scene.render.filepath = os.path.join(tmp, "a.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath, check_existing=False)
        a = np.empty(320 * 180 * 4, np.float32)
        img.pixels.foreach_get(a)
        bpy.data.images.remove(img)
        return a.reshape(180, 320, 4)[..., :3]
    dark = pixels()
    S.hour = 12
    noon = pixels()
check("the summer Milky Way shows and noon is bright", dark.mean() + 0.2 < noon.mean() and dark.std() > 0.05, (dark.mean(), dark.std(), noon.mean()))
bpy.ops.lab_sky.remove()
after = {k: len(getattr(bpy.data, k)) for k in before}
check("removing leaves nothing behind", after == before and scene.world == mine, (before, after))
R.unregister()
print("FAILED: " + ", ".join(failed) if failed else "all passed")
sys.exit(bool(failed))
