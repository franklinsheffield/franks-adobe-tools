// ---- ASCII Lab body (live port of plugins/ascii-lab/js/engine.js) ----
// The picture as characters from the Photoshop 5x7 font, every character one colour.
// One pass per frame: each cell reads its own brightness (5 samples), picks a glyph from
// the chosen set light -> dark, then a colour from the gradient by the Colour by driver.
// Glow and Background characters read the 3 x 3 neighbouring cells.
// Live only: installed fonts, Phrase and Poem need Photoshop or Lab Studio.

float lab_hash(float2 p)
{
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float lab_luma(float3 c)
{
    return dot(c, float3(0.299, 0.587, 0.114));
}

float3 lab_rgb(float2 px)
{
    float4 s = image.Sample(textureSampler, (clamp(px, float2(0.0, 0.0), uv_size - 1.0) + 0.5) / uv_size);
    // Brighten stands in for Photoshop's Auto Tone (a live filter can't read the whole frame's levels)
    float3 c = 1.0 - pow(max(1.0 - s.rgb, float3(0.0, 0.0, 0.0)), float3(1.0, 1.0, 1.0) * (1.0 + brighten / 100.0 * 2.0));
    return c * s.a;
}

float lab_glyph_bit(int set, int idx, float2 g)
{
    float2 G[17];
    int n = 1;
/*@GEN:glyphs@*/
    if (g.x < 0.0 || g.y < 0.0 || g.x > 4.5 || g.y > 6.5) return 0.0;
    float bit = g.y * 5.0 + g.x;
    float v = G[idx].x;
    if (g.y > 3.5) { v = G[idx].y; bit -= 20.0; }
    return fmod(floor(v / exp2(bit)), 2.0);
}

int lab_glyph_count(int set)
{
/*@GEN:glyphcount@*/
    return 5;
}

// cell size in screen px: 6 x 8 glyph px of k screen px each (Cell size is the height at 1080p)
float lab_k()
{
    return max(1.0, floor(ascii_cell * uv_size.y / 1080.0 / 8.0 + 0.5));
}

float3 lab_cell_rgb(float2 cell, float2 csz)
{
    float2 o = cell * csz;
    return (lab_rgb(o + csz * 0.5) + lab_rgb(o + csz * float2(0.25, 0.25)) + lab_rgb(o + csz * float2(0.75, 0.25))
        + lab_rgb(o + csz * float2(0.25, 0.75)) + lab_rgb(o + csz * float2(0.75, 0.75))) * 0.2;
}

// dark paper: bright areas get the dense glyphs. Contrast, Density, Headroom as in Photoshop.
float lab_demand(float3 crgb)
{
    float l = lab_luma(crgb);
    float d = paper == 1 ? 1.0 - l : l;
    if (paper == 2 && lab_luma(paper_col.rgb) > 0.5) d = 1.0 - l;
    d = saturate((d - 0.5) * (1.0 + tone_contrast / 100.0 * 1.5) + 0.5);
    d = pow(max(d, 0.0), exp2(-density / 100.0 * 1.6));
    return d * (1.0 - clamp(headroom / 100.0, 0.0, 0.5));
}

// glyph index for a cell (0 = blank), with Glyph boil and Invert
int lab_glyph_idx(float2 cell, float t)
{
    float n = float(lab_glyph_count(glyphs));
    if (boil > 0.0) {
        float r = lab_hash(cell + floor(elapsed_time * (1.0 + boil / 10.0)));
        if (r < boil / 300.0) t = saturate(t + (lab_hash(cell * 1.7 + floor(elapsed_time * 7.0)) - 0.5) * 0.5);
    }
    int idx = int(min(n - 1.0, floor(t * n)));
    if (invert_on == 1) idx = int(n) - 1 - idx;
    return idx;
}

// Edge glyphs: -1, or 0..3 for - \ | / along a strong edge
int lab_edge_dir(float2 cell, float2 csz)
{
    if (ascii_edge <= 0.0) return -1;
    float2 o = cell * csz + csz * 0.5;
    float h = max(1.0, csz.y / 8.0);
    float a00 = lab_luma(lab_rgb(o + float2(-h, -h)));
    float a10 = lab_luma(lab_rgb(o + float2(0.0, -h)));
    float a20 = lab_luma(lab_rgb(o + float2(h, -h)));
    float a01 = lab_luma(lab_rgb(o + float2(-h, 0.0)));
    float a21 = lab_luma(lab_rgb(o + float2(h, 0.0)));
    float a02 = lab_luma(lab_rgb(o + float2(-h, h)));
    float a12 = lab_luma(lab_rgb(o + float2(0.0, h)));
    float a22 = lab_luma(lab_rgb(o + float2(h, h)));
    float gx = (a20 + 2.0 * a21 + a22) - (a00 + 2.0 * a01 + a02);
    float gy = (a02 + 2.0 * a12 + a22) - (a00 + 2.0 * a10 + a20);
    if (length(float2(gx, gy)) * max(0.35, ascii_edge / 100.0) <= 0.35) return -1;
    float phi = atan2(gy, gx) + 1.5707963;
    phi = phi - 3.14159265 * floor(phi / 3.14159265);
    return int(fmod(floor(phi / 0.7853982 + 0.5), 4.0));
}

float3 lab_grad4(float t)
{
    t = saturate(t) * 100.0;
    if (t <= gp1) return gc1.rgb;
    if (t <= gp2) return lerp(gc1.rgb, gc2.rgb, (t - gp1) / max(gp2 - gp1, 0.0001));
    if (t <= gp3) return lerp(gc2.rgb, gc3.rgb, (t - gp2) / max(gp3 - gp2, 0.0001));
    if (t <= gp4) return lerp(gc3.rgb, gc4.rgb, (t - gp3) / max(gp4 - gp3, 0.0001));
    return gc4.rgb;
}

float3 lab_nearest4(float3 c)
{
    float3 best = gc1.rgb;
    float bd = dot(c - gc1.rgb, c - gc1.rgb);
    float d = dot(c - gc2.rgb, c - gc2.rgb);
    if (d < bd) { bd = d; best = gc2.rgb; }
    d = dot(c - gc3.rgb, c - gc3.rgb);
    if (d < bd) { bd = d; best = gc3.rgb; }
    d = dot(c - gc4.rgb, c - gc4.rgb);
    if (d < bd) { best = gc4.rgb; }
    return best;
}

// driver value 0..1 for a cell
float lab_drive(int drv, float2 cell, float2 cells, float3 crgb)
{
    float2 f = (cell + 0.5) / cells;
    if (drv == 1) {
        float a = map_angle * 3.14159265 / 180.0;
        float2 u = float2(cos(a), sin(a));
        float lo = min(min(0.0, u.x), min(u.y, u.x + u.y));
        float hi = max(max(0.0, u.x), max(u.y, u.x + u.y));
        return (dot(f, u) - lo) / max(hi - lo, 0.0001);
    }
    if (drv == 2) {
        float2 c = float2(map_cx, map_cy) / 100.0;
        float asp = uv_size.y / max(uv_size.x, 1.0);
        float2 e = float2(f.x - c.x, (f.y - c.y) * asp);
        float rmax = max(max(length(float2(c.x, c.y * asp)), length(float2(1.0 - c.x, c.y * asp))),
                         max(length(float2(c.x, (1.0 - c.y) * asp)), length(float2(1.0 - c.x, (1.0 - c.y) * asp))));
        return length(e) / max(rmax, 0.0001);
    }
    if (drv == 3) return lab_hash(cell + float2(map_seed * 1.37, map_seed * 0.71));
    return lab_luma(crgb);
}

// colour of a cell
float3 lab_colour(float2 cell, float2 cells, float3 crgb)
{
    if (driver == 4) {
        float l = lab_luma(crgb);
        return saturate(l + (crgb - l) * (1.0 + boost / 100.0 * 1.5));
    }
    if (driver == 5) return lab_nearest4(crgb);
    float t = lab_drive(driver, cell, cells, crgb);
    if (driver2 >= 0 && map_mix > 0.0) t = lerp(t, lab_drive(driver2, cell, cells, crgb), map_mix / 100.0);
    t = saturate((t - 0.5) * (1.0 + map_contrast / 100.0 * 2.0) + 0.5);
    if (reverse_on == 1) t = 1.0 - t;
    if (steps >= 2.0) t = min(steps - 1.0, floor(t * steps)) / (steps - 1.0);
    return lab_grad4(t);
}

float4 mainImage(VertData v_in) : TARGET
{
    float2 uv = v_in.uv;
    float4 src = image.Sample(textureSampler, uv);
    float2 px = floor(uv * uv_size);
    float k = lab_k();
    float2 csz = float2(6.0, 8.0) * k;
    float2 cells = ceil(uv_size / csz);
    float2 cell = floor(px / csz);
    float2 g = floor((px - cell * csz) / k);

    float3 pc = paper == 1 ? float3(1.0, 1.0, 1.0) : (paper == 2 ? paper_col.rgb : (paper == 4 ? lab_rgb(px) : float3(0.0, 0.0, 0.0)));
    float3 o = pc;
    float alpha = paper == 3 ? 0.0 : 1.0;

    float3 crgb = lab_cell_rgb(cell, csz);
    int idx = lab_glyph_idx(cell, lab_demand(crgb));
    int ed = lab_edge_dir(cell, csz);
    float ink = ed >= 0 ? lab_glyph_bit(6, ed, g) : (idx > 0 ? lab_glyph_bit(glyphs, idx, g) : 0.0);
    float3 col = lab_colour(cell, cells, crgb);

    // background characters: faint light glyphs in the empty cells
    if (fill > 0.0 && idx == 0 && ed < 0) {
        float b = lab_glyph_bit(glyphs, 1, g) * (0.18 + 0.4 * fill / 100.0);
        o = lerp(o, col, b);
        alpha = max(alpha, b);
    }
    o = lerp(o, col, ink);
    alpha = max(alpha, ink);

    // glow: the 3 x 3 neighbouring cells' ink, blurred and screened on top
    if (glow > 0.0) {
        float3 acc = float3(0.0, 0.0, 0.0);
        for (int j = 0; j < 9; j++) {
            float2 nc = cell + float2(float(j - (j / 3) * 3 - 1), float(j / 3 - 1));
            float3 nr = lab_cell_rgb(nc, csz);
            float2 e = (nc + 0.5) * csz - (px + 0.5);
            float w = exp(-dot(e, e) / (csz.y * csz.y * 0.55));
            acc += lab_colour(nc, cells, nr) * lab_demand(nr) * 0.42 * w;
        }
        float3 gl = saturate(acc * (0.6 + glow / 100.0 * 1.4) * (0.45 + 0.45 * glow / 100.0));
        o = 1.0 - (1.0 - o) * (1.0 - gl);
        alpha = max(alpha, lab_luma(gl));
    }

    float4 res = float4(o, alpha * src.a);
    return lerp(src, res, mix_amount / 100.0);
}
