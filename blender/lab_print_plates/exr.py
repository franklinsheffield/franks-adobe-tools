# SPDX-License-Identifier: GPL-3.0-or-later
"""A small reader for the one kind of OpenEXR file this add-on makes: single part, scanlines, no compression.

Blender's own image loader hides the Cryptomatte layers of a multilayer file from Python, so they are read here.
"""
import struct

import numpy as np

TYPES = {0: np.dtype("<u4"), 1: np.dtype("<f2"), 2: np.dtype("<f4")}


def _text(b, i):
    e = b.index(b"\0", i)
    return b[i:e].decode("utf-8", "replace"), e + 1


def read(path, want=lambda name: True):
    """{channel name: float32 array, top row first} for every channel want() accepts, plus (width, height)."""
    with open(path, "rb") as f:
        b = f.read()
    magic, version = struct.unpack_from("<II", b, 0)
    if magic != 20000630 or version & 0x1A00:
        raise ValueError("Not a plain scanline EXR")
    i, head = 8, {}
    while b[i] != 0:
        name, i = _text(b, i)
        _kind, i = _text(b, i)
        size, = struct.unpack_from("<i", b, i)
        head[name] = b[i + 4:i + 4 + size]
        i += 4 + size
    i += 1
    if head["compression"][0] != 0:
        raise ValueError("Compressed EXR")
    x0, y0, x1, y1 = struct.unpack("<4i", head["dataWindow"])
    w, h = x1 - x0 + 1, y1 - y0 + 1
    chans, c, j = [], head["channels"], 0
    while c[j] != 0:
        name, j = _text(c, j)
        kind, = struct.unpack_from("<i", c, j)
        chans.append((name, TYPES[kind]))
        j += 16
    out, at = {}, 0
    row = 8 + sum(t.itemsize * w for _n, t in chans)
    start = i + 8 * h  # the table of row offsets
    raw = np.frombuffer(b, np.uint8, row * h, start).reshape(h, row)
    order = np.argsort(raw[:, :4].copy().view("<i4")[:, 0], kind="stable")
    for name, t in chans:
        n = t.itemsize * w
        if want(name):
            out[name] = raw[:, 8 + at:8 + at + n][order].copy().view(t).astype(np.float32)
        at += n
    return out, (w, h)


def murmur3(text):
    """The 32-bit hash Cryptomatte names its mattes with."""
    data, h, n = text.encode("utf-8"), 0, 0
    M = 0xFFFFFFFF

    def mix(k):
        k = (k * 0xCC9E2D51) & M
        k = ((k << 15) | (k >> 17)) & M
        return (k * 0x1B873593) & M

    n = len(data)
    for i in range(0, n - n % 4, 4):
        h ^= mix(int.from_bytes(data[i:i + 4], "little"))
        h = ((h << 13) | (h >> 19)) & M
        h = (h * 5 + 0xE6546B64) & M
    if n % 4:
        h ^= mix(int.from_bytes(data[n - n % 4:], "little"))
    h ^= n
    for shift, mul in ((16, 0x85EBCA6B), (13, 0xC2B2AE35), (16, None)):
        h ^= h >> shift
        if mul:
            h = (h * mul) & M
    return h


def matte_id(name):
    """A material name as the float Cryptomatte stores (the hash's bits, kept clear of infinities)."""
    h = murmur3(name)
    if (h >> 23) & 255 in (0, 255):
        h ^= 1 << 23
    return np.frombuffer(struct.pack("<I", h), "<f4")[0]


def mattes(chans, names):
    """({name: coverage}, total coverage) for the material mattes in a multilayer file."""
    layers = {}
    for full, a in chans.items():
        base, _dot, c = full.rpartition(".")
        layers.setdefault(base, {})[c.upper()] = a
    pairs = []
    for base in sorted(layers):
        L = layers[base]
        for i, c in (("R", "G"), ("B", "A")):
            if i in L and c in L:
                pairs.append((L[i], L[c]))
    if not pairs:
        raise ValueError("The render has no material mattes")
    total = np.zeros_like(pairs[0][1])
    for ids, cov in pairs:
        total += np.where(ids != 0, cov, 0)
    found = {}
    for name in names:
        key = matte_id(name)
        m = np.zeros_like(total)
        for ids, cov in pairs:
            m += np.where(ids == key, cov, 0)
        if m.max() > 0:
            found[name] = np.clip(m, 0, 1)
    return found, np.clip(total, 0, 1)
