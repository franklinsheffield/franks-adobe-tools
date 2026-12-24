# SPDX-License-Identifier: GPL-3.0-or-later
"""The Lab motion library on any humanoid skeleton in Blender.

A port of Figure Lab's retarget.js. A move is written for a reference body that stands in a T-pose, faces +Z, has its left at +X
and its head at +Y. Here that becomes a pose for a skeleton of any size, any resting pose and any axes:
 - directions, not raw angles: an arm drawn raised still hangs when the move says "hang"
 - the hips are placed so the lowest foot is as high as the move says
 - thick bodies: lying characters rest on the floor, and hands stay out of the chest and head"""
import json
import math
import os
import re
import zlib
from functools import lru_cache

import numpy as np
from mathutils import Matrix, Quaternion, Vector

LIMB = re.compile(r"(UpperArm|LowerArm|Hand|UpperLeg|LowerLeg)$")
NEXT = {"UpperArm": "LowerArm", "LowerArm": "Hand", "UpperLeg": "LowerLeg", "LowerLeg": "Foot"}
FINGER = re.compile(r"^(left|right)(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$")
SIDES = ("left", "right")
NEEDED = ("hips", "spine", "head", *(s + b for s in SIDES for b in ("UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot")))

# ------------------------------------------------------------------ bone names

_MIXAMO = {"hips": "hips", "spine": "spine", "spine1": "chest", "spine2": "upperChest", "neck": "neck", "head": "head"}
for _s in SIDES:
    for _a, _b in (("shoulder", "Shoulder"), ("arm", "UpperArm"), ("forearm", "LowerArm"), ("hand", "Hand"), ("upleg", "UpperLeg"), ("leg", "LowerLeg"), ("foot", "Foot"), ("toebase", "Toes")):
        _MIXAMO[_s + _a] = _s + _b
_UNREAL = {"pelvis": "hips", "spine_01": "spine", "spine_02": "chest", "spine_03": "upperChest", "neck_01": "neck"}
_UNREAL_LIMB = {"clavicle": "Shoulder", "upperarm": "UpperArm", "lowerarm": "LowerArm", "hand": "Hand", "thigh": "UpperLeg", "calf": "LowerLeg", "foot": "Foot", "ball": "Toes"}
_BLENDER_LIMB = {"shoulder": "Shoulder", "upper_arm": "UpperArm", "forearm": "LowerArm", "hand": "Hand", "thigh": "UpperLeg", "shin": "LowerLeg", "foot": "Foot", "toe": "Toes"}
_BLENDER = {"hips": "hips", "spine": "spine", "chest": "chest", "upper_chest": "upperChest", "neck": "neck", "head": "head",
            "spine.001": "spine", "spine.002": "chest", "spine.003": "upperChest"}
# VRoid ("J_Bip_L_UpperArm") and 3ds Max ("Bip01 L Thigh") say the side first
_SIDED = {**{v.lower(): v for v in _BLENDER_LIMB.values()}, "forearm": "LowerArm", "thigh": "UpperLeg", "calf": "LowerLeg", "clavicle": "Shoulder", "toebase": "Toes", "toe0": "Toes"}
_MIDDLE = {"hips": "hips", "pelvis": "hips", "spine": "spine", "spine1": "chest", "spine2": "upperChest", "chest": "chest", "upperchest": "upperChest", "neck": "neck", "head": "head"}
_PARTS = {"Thumb": ("Metacarpal", "Proximal", "Distal")}


def _finger(side, name, n):
    f = {"pinky": "Little"}.get(name, name.capitalize())
    return side + f + _PARTS.get(f, ("Proximal", "Intermediate", "Distal"))[int(n) - 1]


def role_of(name):
    """What a bone is, from its name: Figure Lab, VRM, VRoid, Mixamo, 3ds Max, Unreal and Blender names"""
    if name in NEEDED or name in ("chest", "neck", "upperChest") or FINGER.match(name):
        return name
    n = re.sub(r"^mixamorig\d*_?", "", re.sub(r"^.*[:|]", "", name), flags=re.I).lower()
    n = re.sub(r"^def-", "", n)
    m = re.match(r"^(?:j_bip_|bip\d+[ _])(?:([clr])[ _])?(\w+)$", n)
    if m:
        side = {"l": "left", "r": "right"}.get(m[1])
        if not side:
            return _MIDDLE.get(m[2])
        f = re.match(r"^(thumb|index|middle|ring|little)([123])$", m[2])
        return _finger(side, *f.groups()) if f else side + _SIDED[m[2]] if m[2] in _SIDED else None
    if n in _MIXAMO:
        return _MIXAMO[n]
    m = re.match(r"^(left|right)hand(thumb|index|middle|ring|pinky)([123])$", n)
    if m:
        return _finger(*m.groups())
    if n in _UNREAL:
        return _UNREAL[n]
    m = re.match(r"^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_([lr])$", n)
    if m:
        return ("left" if m[2] == "l" else "right") + _UNREAL_LIMB[m[1]]
    m = re.match(r"^(thumb|index|middle|ring|pinky)_0([123])_([lr])$", n) or None
    if m:
        return _finger("left" if m[3] == "l" else "right", m[1], m[2])
    m = re.match(r"^(shoulder|upper_arm|forearm|hand|thigh|shin|foot|toe)\.([lr])$", n)
    if m:
        return ("left" if m[2] == "l" else "right") + _BLENDER_LIMB[m[1]]
    m = re.match(r"^(?:f_)?(thumb|index|middle|ring|pinky)\.0([123])\.([lr])$", n)
    if m:
        return _finger("left" if m[3] == "l" else "right", m[1], m[2])
    return _BLENDER.get(n)


def blender_name(role):
    """Names Blender can mirror, paste flipped and read at a glance"""
    for k, v in _BLENDER.items():
        if v == role and "." not in k:
            return k
    side = "L" if role.startswith("left") else "R"
    body = role[4:] if side == "L" else role[5:]
    for k, v in _BLENDER_LIMB.items():
        if v == body:
            return f"{k}.{side}"
    m = FINGER.match(role)
    f = {"Little": "pinky"}.get(m[2], m[2].lower())
    return f"{f if f == 'thumb' else 'f_' + f}.0{_PARTS.get(m[2], ('Proximal', 'Intermediate', 'Distal')).index(m[3]) + 1}.{side}"


# ------------------------------------------------------------------ the moves

@lru_cache(1)
def library():
    with open(os.path.join(os.path.dirname(__file__), "data", "moves.bin"), "rb") as f:
        raw = zlib.decompress(f.read())
    n = int.from_bytes(raw[:4], "little")
    head = json.loads(raw[4:4 + n])
    width = len(head["roles"]) * 4 + 8
    a = np.frombuffer(raw[4 + n:], "<i2").reshape(width, -1).cumsum(1, dtype=np.int16).T.astype(np.float64)  # the steps wrap round, and so does this
    a[:, :-8] /= 30000
    a[:, -8:-4] /= 8000
    a[:, -4:] /= 30000
    head["poses"], at = a, 0
    for m in head["moves"]:
        m["at"] = at
        at += m["frames"]
    head["by_id"] = {m["id"]: m for m in head["moves"]}
    return head


class Pose:
    __slots__ = ("q", "hips", "low", "curl", "point")


def pose_at(move, t, mirrored=False):
    """The reference body's pose t seconds into a move"""
    L = library()
    t = t % move["length"] if move["loop"] else min(max(t, 0), move["length"])
    x = t / move["length"] * (move["frames"] - 1)
    i = min(int(x), move["frames"] - 2)
    a, b = L["poses"][move["at"] + i], L["poses"][move["at"] + i + 1]
    r = a + (b - a) * (x - i)
    p = Pose()
    p.q = {k: Quaternion((r[n * 4 + 3], r[n * 4], r[n * 4 + 1], r[n * 4 + 2])).normalized() for n, k in enumerate(L["roles"])}
    p.hips, p.low = Vector(r[-8:-5]), r[-5]
    p.curl, p.point = dict(zip(SIDES, r[-4:-2])), dict(zip(SIDES, r[-2:]))
    if mirrored:
        swap = lambda k: "right" + k[4:] if k.startswith("left") else "left" + k[5:] if k.startswith("right") else k
        p.q = {k: Quaternion((s.w, s.x, -s.y, -s.z)) for k, s in ((k, p.q[swap(k)]) for k in p.q)}
        p.hips = Vector((-p.hips.x, p.hips.y, p.hips.z))
        p.curl, p.point = ({"left": d["right"], "right": d["left"]} for d in (p.curl, p.point))
    return p


# ------------------------------------------------------------------ the skeleton

def between(a, b):
    a, b = a.normalized(), b.normalized()
    d = a.dot(b)
    if d < -0.999999:
        ax = Vector((1, 0, 0)).cross(a)
        if ax.length < 1e-6:
            ax = Vector((0, 1, 0)).cross(a)
        return Quaternion(ax.normalized(), math.pi)
    c = a.cross(b)
    return Quaternion((1 + d, *c)).normalized()


def roles_of(arm):
    """role -> bone, first come first served, parents first"""
    out = {}
    for b in arm.data.bones:
        r = b.get("lab_role") or role_of(b.name)
        if r and r not in out:
            out[r] = b
    if "upperChest" in out:  # three spine bones: the arms hang from the top one, so that is the chest
        if "chest" in out:
            out["midChest"] = out["chest"]
        out["chest"] = out.pop("upperChest")
    return out


def missing(arm):
    have = roles_of(arm)
    return [r for r in NEEDED if r not in have]


class Skeleton:
    """A Blender armature seen the reference body's way: metres don't matter, but Y is up, Z is forward and its left is +X"""

    def __init__(self, arm, meshes=()):
        self.arm = arm
        self.role = roles_of(arm)
        at = {r: b.head_local.copy() for r, b in self.role.items()}
        up = (at["head"] - at["hips"]).normalized()
        left = at["leftUpperLeg"] - at["rightUpperLeg"]
        # a leaning figure still stands on a level floor: snap to the file's own axes when they are close
        up = self._snap(up)
        left = self._snap((left - up * left.dot(up)).normalized())
        left = (left - up * left.dot(up)).normalized()
        self.C = Matrix((left, up, left.cross(up)))  # Blender's armature space -> reference space
        self.Ci = self.C.transposed()
        self.bones = [b for b in arm.data.bones if not b.get("lab_control")]
        self.index = {b.name: i for i, b in enumerate(self.bones)}
        self.parent = [self.index.get(b.parent.name, -1) if b.parent else -1 for b in self.bones]
        self.head = [self.C @ b.head_local for b in self.bones]
        self.tail = [self.C @ b.tail_local for b in self.bones]
        self.at = {r: self.index[b.name] for r, b in self.role.items()}
        self.roles = [None] * len(self.bones)
        for r, i in self.at.items():
            self.roles[i] = r
        self.root = self.at["hips"]
        self.reach = [len(b.children_recursive) for b in self.bones]
        A = self.at
        T = library()
        leg = lambda s: (self.head[A[s + "UpperLeg"]] - self.head[A[s + "LowerLeg"]]).length + (self.head[A[s + "LowerLeg"]] - self.head[A[s + "Foot"]]).length
        self.scale = (leg("left") + leg("right")) / 2 / T["legLength"]
        self.fix = []
        for i, r in enumerate(self.roles):
            m = LIMB.search(r or "")
            q = None
            if m:
                s = "left" if r.startswith("left") else "right"
                to = self.head[A[s + NEXT[m[1]]]] if m[1] in NEXT else self._hand_end(s)
                d = to - self.head[i]
                if d.length > 1e-6:
                    q = between(d, Vector(T["bones"][r][2]))
            self.fix.append(q or (self.fix[self.parent[i]] if self.parent[i] >= 0 else Quaternion()))
        self.under = {}
        for s in SIDES:
            for b in ("UpperArm", "LowerArm"):
                i = A[s + b]
                self.under[i] = [k for k in range(len(self.bones)) if self._below(k, i)]
        self.body = self._measure(meshes) if meshes else None

    @staticmethod
    def _snap(v):
        k = max(range(3), key=lambda i: abs(v[i]))
        axis = Vector([math.copysign(1, v[k]) if i == k else 0 for i in range(3)])
        return axis if v.dot(axis) > math.cos(math.radians(25)) else v

    def _below(self, k, i):
        while k >= 0:
            if k == i:
                return True
            k = self.parent[k]
        return False

    def _hand_end(self, s):
        """Where the hand points: at its middle finger, else along its bone, else on from the forearm"""
        A = self.at
        for f in ("MiddleProximal", "IndexProximal"):
            if s + f in A:
                return self.head[A[s + f]]
        i = A[s + "Hand"]
        arm = self.head[i] - self.head[A[s + "LowerArm"]]
        own = self.tail[i] - self.head[i]
        return self.head[i] + (own if own.length > 1e-6 and own.normalized().dot(arm.normalized()) > 0.5 else arm)

    # how thick the body is, from its skin
    def _measure(self, meshes):
        pos, own = [], []
        Ai = self.arm.matrix_world.inverted()
        for o in meshes:
            me = o.data
            n = len(me.vertices)
            co = np.empty(n * 3)
            me.vertices.foreach_get("co", co)
            M = np.array(self.C.to_4x4() @ Ai @ o.matrix_world)
            co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
            bone = np.array([self.index.get(g.name, -1) for g in o.vertex_groups] or [-1])
            best = np.full(n, -1)
            for v in me.vertices:
                w = 0
                for g in v.groups:
                    if g.weight > w and bone[g.group] >= 0:
                        w, best[v.index] = g.weight, bone[g.group]
            pos.append(co)
            own.append(best)
        pos, own = np.concatenate(pos), np.concatenate(own)
        if (own >= 0).sum() < 20:
            return None
        A, head = self.at, [np.array(h) for h in self.head]

        def shape(roles, origin):
            who = [A[r] for r in roles if r in A]
            p = pos[np.isin(own, who)] - head[A[origin]]
            if origin not in A or len(p) < 20:
                return None
            y0, y1 = p[:, 1].min(), p[:, 1].max()
            k = np.minimum(9, ((p[:, 1] - y0) / max(y1 - y0, 1e-9) * 10).astype(int))
            rows = [None] * 10
            for i in range(10):
                q = p[k == i]
                if len(q):
                    x0, x1, z0, z1 = q[:, 0].min(), q[:, 0].max(), q[:, 2].min(), q[:, 2].max()
                    rows[i] = ((x1 - x0) / 2, (z1 - z0) / 2, (x0 + x1) / 2, (z0 + z1) / 2)
            for i in list(range(1, 10)) + list(range(8, -1, -1)):
                near = rows[i - 1] if i and rows[i - 1] else rows[i + 1] if i < 9 else None
                rows[i] = rows[i] or near
            return (y0, y1, rows)

        arm = {}
        for s in SIDES:
            i, j = A[s + "LowerArm"], A[s + "Hand"]
            d, p = head[j] - head[i], pos[own == i] - head[i]
            t = np.clip(p @ d / max(d @ d, 1e-12), 0, 1)[:, None]
            arm[s] = float(np.linalg.norm(p - t * d, axis=1).mean() * 0.8) if len(p) else 0.0
        skin = []
        for r in ("hips", "spine", "midChest", "chest", "head"):
            if r in A:
                p = pos[own == A[r]] - head[A[r]]
                if len(p):
                    skin.append((A[r], p[::max(1, len(p) // 150)]))
        return {"floor": float(pos[:, 1].min()), "arm": arm, "skin": skin,
                "chest": shape(("hips", "spine", "chest"), "chest"), "head": shape(("head",), "head")}

    # -> how far each bone has turned from rest, in reference space, and where the hips are
    def solve(self, p):
        D = []
        for i, r in enumerate(self.roles):
            q = p.q.get(r) if r else None
            m = None if q else FINGER.match(r or "")
            if q:
                D.append(q @ self.fix[i])
            elif m:
                hand = p.q[m[1] + "Hand"]
                D.append(hand @ self._curl(m, p) @ self.fix[self.at[m[1] + "Hand"]])
            else:
                D.append(D[self.parent[i]].copy() if self.parent[i] >= 0 else Quaternion())
        hips = self.head[self.root] + p.hips * self.scale
        P = self._places(D, hips)
        feet = [self.at[s + "Foot"] for s in SIDES]
        lift = p.low * self.scale - min(P[i].y - self.head[i].y for i in feet)
        self._shift(P, lift)
        if self.body:
            low = min(P[i].y + float((pts @ np.array(D[i].conjugated() @ Vector((0, 1, 0)))).min()) for i, pts in self.body["skin"])
            if self.body["floor"] - low > 0:
                self._shift(P, self.body["floor"] - low)
            self._arms_out(D, P)
        return D, P

    @staticmethod
    def _curl(m, p):
        thumb = m[2] == "Thumb"
        straight = p.point[m[1]] if m[2] == "Index" else 0
        step = {"Metacarpal": 0, "Proximal": 0.4 if thumb else 1, "Intermediate": 2, "Distal": 1 if thumb else 2.7}[m[3]]
        a = math.radians(step * 68 * p.curl[m[1]] * (1 - straight))
        s = 1 if m[1] == "left" else -1
        return Quaternion((0, 1, 0), s * 0.6 * a) if thumb else Quaternion((0, 0, 1), -s * a)

    def _places(self, D, hips):
        P = []
        for i, h in enumerate(self.head):
            j = self.parent[i]
            P.append(hips.copy() if i == self.root else h.copy() if j < 0 else P[j] + D[j] @ (h - self.head[j]))
        return P

    def _shift(self, P, dy):
        for v in P:
            v.y += dy

    def _push(self, shape, l, pad):
        y0, y1, rows = shape
        k = (l.y - y0) / max(y1 - y0, 1e-9) * 10 - 0.5
        if k < -0.5 or k > 9.5:
            return None
        a = min(max(math.floor(k), 0), 9)
        b = min(9, a + 1)
        f = min(max(k - a, 0), 1)
        rx, rz, cx, cz = (u * (1 - f) + v * f for u, v in zip(rows[a], rows[b]))
        rx, rz = rx + pad, rz + pad
        x, z = (l.x - cx) / rx, (l.z - cz) / rz
        d = math.hypot(x, z)
        if d >= 1:
            return None
        z += (1 - d) * 0.5  # near the middle there is no clear way out: go forward
        n = math.hypot(x, z) or 1
        return Vector((cx + x / n * rx, l.y, cz + z / n * rz))

    def _arms_out(self, D, P):
        A, B = self.at, self.body
        for s in SIDES:
            a, b, h = (A[s + k] for k in ("UpperArm", "LowerArm", "Hand"))
            pad = B["arm"][s]

            def clear(p):
                moved = False
                for part in ("chest", "head"):
                    if B[part] and part in A:
                        i = A[part]
                        o = self._push(B[part], D[i].conjugated() @ (p - P[i]), pad)
                        if o:
                            p, moved = P[i] + D[i] @ o, True
                if p.y < B["floor"] + pad:
                    p, moved = Vector((p.x, B["floor"] + pad, p.z)), True
                return p if moved else None

            for i, end in ((a, b), (b, h)):
                to = clear(P[end])
                if to:
                    q, pivot = between(P[end] - P[i], to - P[i]), P[i].copy()
                    for k in self.under[i]:
                        D[k] = q @ D[k]
                        if k != i:
                            P[k] = pivot + q @ (P[k] - pivot)

    def basis(self, D, P):
        """What Blender keeps on each bone that has a job: name -> (rotation, location or None)"""
        out = {}
        for i, b in enumerate(self.bones):
            if not self.roles[i]:
                continue
            rest = b.matrix_local.to_3x3()
            to_b = lambda q: (self.Ci @ q.to_matrix() @ self.C)
            j = self.parent[i]
            own = to_b(D[i])
            above = to_b(D[j]) if j >= 0 else Matrix.Identity(3)
            m = rest.inverted() @ above.transposed() @ own @ rest
            loc = None
            if i == self.root:
                loc = rest.inverted() @ (self.Ci @ (P[i] - self.head[i]))
            out[b.name] = (m.to_quaternion(), loc)
        return out
