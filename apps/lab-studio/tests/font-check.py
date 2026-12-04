# Font Remix export check (run by tests/font-tests.js): python3 font-check.py list.json
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
bad = 0
pairs = json.load(open(sys.argv[1]))
for out, src in pairs:
    try:
        f, s = TTFont(out), TTFont(src)
        for tag in f.keys(): f[tag]
        gs = f.getGlyphSet()
        for g in f.getGlyphOrder(): gs[g].draw(BoundsPen(gs))
        assert len(f.getGlyphOrder()) == len(s.getGlyphOrder()), "glyph count"
        assert sorted(f["cmap"].getBestCmap()) == sorted(s["cmap"].getBestCmap()), "cmap"
    except Exception as e:
        bad += 1; print("FAIL", out, repr(e)[:300])
print("checked", len(pairs), "bad", bad)
