# SPDX-License-Identifier: GPL-3.0-or-later
"""Where everything in the sky is. No Blender in here, so it can be tested alone.

Directions come out in Blender's axes for a scene whose +Y points north: +X east, +Y north, +Z straight up."""
import json
import os
import zlib
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo

import astronomy as A
import numpy as np

HERE = os.path.join(os.path.dirname(__file__), "data")
AU_KM = 149597870.7
SUN_KM, MOON_KM = 695700.0, 1737.4
PLANETS = ("Mercury", "Venus", "Mars", "Jupiter", "Saturn")
PHASES = ("New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent")


def _json(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return json.load(f)


@lru_cache(1)
def cities():
    """'Name, Country' -> (latitude, longitude, time zone), biggest city first when names repeat"""
    d = _json("cities.json")
    out = {}
    for name, country, lat, lon, z in d["cities"]:
        out.setdefault(f"{name}, {country}", (lat, lon, d["zones"][z]))
    return out


@lru_cache(1)
def figures():
    return _json("figures.json")


@lru_cache(1)
def stars():
    """right ascension, declination (degrees), brightness (magnitude), colour (B-V), Hipparcos number"""
    with open(os.path.join(HERE, "stars.bin"), "rb") as f:
        a = np.frombuffer(zlib.decompress(f.read()), "<i4").reshape(5, -1)
    return a[0] / 1e4, a[1] / 1e4, a[2] / 100, a[3] / 100, a[4]


def unit(ra, dec):
    ra, dec = np.radians(ra), np.radians(dec)
    return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], -1)


def find_city(text):
    t = " ".join(text.lower().replace(",", " ").split())
    if not t:
        return None
    names = [(n, " ".join(n.lower().replace(",", " ").split())) for n in cities()]
    for test in (lambda k: k == t, lambda k: k.startswith(t), lambda k: t in k):
        for n, k in names:
            if test(k):
                return n
    return None


def to_utc(y, mo, d, h, mi, zone):
    """Local wall clock -> UTC. Days that don't exist (31/02) fall back to the month's last day."""
    while True:
        try:
            return datetime(y, mo, d, h, mi, tzinfo=ZoneInfo(zone)).astimezone(timezone.utc)
        except ValueError:
            d -= 1
            if d < 28:
                raise


def atime(utc):
    return A.Time.Make(utc.year, utc.month, utc.day, utc.hour, utc.minute, utc.second + utc.microsecond / 1e6)


def utc_of(t):
    return datetime(2000, 1, 1, 12, tzinfo=timezone.utc) + timedelta(days=t.ut)


def _mat(rot):
    """Astronomy Engine's rotation as an ordinary matrix: new = M @ old"""
    return np.array(rot.rot).T


# its horizon axes are north, west, up; ours are east, north, up
NWU = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1.0]])


def aim(alt, az):
    alt, az = np.radians(alt), np.radians(az)
    return np.array([np.cos(alt) * np.sin(az), np.cos(alt) * np.cos(az), np.sin(alt)])


def altaz(v):
    v = np.asarray(v) / np.linalg.norm(v)
    return float(np.degrees(np.arcsin(np.clip(v[2], -1, 1)))), float(np.degrees(np.arctan2(v[0], v[1])) % 360)


def covered(sep, r1, r2):
    """Share of a disc of radius r1 hidden by one of radius r2 whose centre is sep away"""
    if sep >= r1 + r2:
        return 0.0
    if sep <= abs(r2 - r1):
        return 1.0 if r2 >= r1 else (r2 / r1) ** 2
    a = r1 * r1 * np.arccos((sep * sep + r1 * r1 - r2 * r2) / (2 * sep * r1))
    b = r2 * r2 * np.arccos((sep * sep + r2 * r2 - r1 * r1) / (2 * sep * r2))
    c = 0.5 * np.sqrt((-sep + r1 + r2) * (sep + r1 - r2) * (sep - r1 + r2) * (sep + r1 + r2))
    return float((a + b - c) / (np.pi * r1 * r1))


def _body(body, t, here):
    """(direction bent by the air as we see it, distance in AU)"""
    e = A.Equator(body, t, here, True, True)
    h = A.Horizon(t, here, e.ra, e.dec, A.Refraction.Airless)
    # air lifts things near the horizon by up to half a degree; once something is well below it there is nothing to lift
    lift = A.RefractionAngle(A.Refraction.Normal, max(h.altitude, -1)) * min(max((h.altitude + 6) / 5, 0), 1)
    return aim(h.altitude + lift, h.azimuth), e.dist


def sky(utc, lat, lon):
    t = atime(utc)
    here = A.Observer(lat, lon, 0)
    M = NWU @ _mat(A.Rotation_EQJ_HOR(t, here))
    out = {"stars": M}

    d, dist = _body(A.Body.Sun, t, here)
    alt, az = altaz(d)
    out["sun"] = {"dir": d, "alt": alt, "az": az, "radius": float(np.arcsin(SUN_KM / (dist * AU_KM)))}

    d, dist = _body(A.Body.Moon, t, here)
    alt, az = altaz(d)
    ax = A.RotationAxis(A.Body.Moon, t)
    pole = np.array([ax.north.x, ax.north.y, ax.north.z])
    node = np.cross([0, 0, 1], pole)
    node /= np.linalg.norm(node)
    w = np.radians(ax.spin)
    x = node * np.cos(w) + np.cross(pole, node) * np.sin(w)
    g, s = (A.GeoVector(b, t, True) for b in (A.Body.Moon, A.Body.Sun))
    light = M @ np.array([s.x - g.x, s.y - g.y, s.z - g.z])
    ill = A.Illumination(A.Body.Moon, t)
    out["moon"] = {"dir": d, "alt": alt, "az": az, "radius": float(np.arcsin(MOON_KM / (dist * AU_KM))),
                   "axes": M @ np.stack([x, np.cross(pole, x), pole], 1), "light": light / np.linalg.norm(light),
                   "lit": ill.phase_fraction, "age": A.MoonPhase(t)}
    sep = float(np.arccos(np.clip(out["sun"]["dir"] @ out["moon"]["dir"], -1, 1)))
    out["apart"] = sep
    out["eclipse"] = covered(sep, out["sun"]["radius"], out["moon"]["radius"])

    out["planets"] = {}
    for n in PLANETS:
        b = getattr(A.Body, n)
        d, _ = _body(b, t, here)
        out["planets"][n] = {"dir": d, "alt": altaz(d)[0], "az": altaz(d)[1], "mag": A.Illumination(b, t).mag}
    return out


def phase_name(age):
    """The four named moments get 6 degrees (half a day) either side, the shapes between them the rest"""
    near = round(age / 90)
    return PHASES[near % 4 * 2] if abs(age - near * 90) < 6 else PHASES[int(age % 360 // 90) * 2 + 1]


def pole_of(utc):
    """Where the sky's turning point sits among the stars on this date"""
    return _mat(A.Rotation_EQD_EQJ(atime(utc))) @ np.array([0, 0, 1.0])


def moments(utc, lat, lon, zone):
    """The day's landmarks after local midnight, as local times: name -> datetime or None"""
    z = ZoneInfo(zone)
    day = utc.astimezone(z).replace(hour=0, minute=0, second=0, microsecond=0)
    t = atime(day.astimezone(timezone.utc))
    here = A.Observer(lat, lon, 0)
    R, S = A.Direction.Rise, A.Direction.Set
    got = {
        "sunrise": A.SearchRiseSet(A.Body.Sun, here, R, t, 1),
        "sunset": A.SearchRiseSet(A.Body.Sun, here, S, t, 1),
        "moonrise": A.SearchRiseSet(A.Body.Moon, here, R, t, 1),
        "moonset": A.SearchRiseSet(A.Body.Moon, here, S, t, 1),
        "golden": A.SearchAltitude(A.Body.Sun, here, S, t, 1, 4),
        "blue": A.SearchAltitude(A.Body.Sun, here, S, t, 1, -5),
        "dark": A.SearchAltitude(A.Body.Sun, here, S, t, 1, -18),
    }
    return {k: utc_of(v).astimezone(z) if v else None for k, v in got.items()}


def next_full_moon(utc):
    return utc_of(A.SearchMoonPhase(180, atime(utc).AddDays(1), 40))


def next_solar_eclipse(utc, lat, lon):
    """The next one this city sees with the sun up: (time of its peak, share covered)"""
    here = A.Observer(lat, lon, 0)
    e = A.SearchLocalSolarEclipse(atime(utc).AddDays(1), here)
    for _ in range(200):
        if e.peak.altitude > 0:
            return utc_of(e.peak.time), e.obscuration
        e = A.NextLocalSolarEclipse(e.peak.time, here)
    return None
