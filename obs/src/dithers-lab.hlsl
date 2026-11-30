// ---- Dithers Lab body (port of plugins/dithers-brew/js/engine.js, lineart.js, patterns.js, ascii.js) ----
// Live, one pass per frame. Halftone screens, ordered and pattern dithers, line art and
// ASCII run per pixel exactly as in Photoshop (same spot shapes, tone-true rank tables,
// same 5x7 font). Error diffusion (Floyd-Steinberg, Atkinson, Jarvis ...) needs the
// pixels before it, which a live filter can't wait for: "Diffuse" stands in with
// interleaved gradient noise, and Stipple uses it in place of the blue-noise tile.
// Dot gain grows the ink instead of dilating it; misregistration shifts the plates.

float lab_hash(float2 p)
{
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float lab_tri(float t)
{
    return abs(2.0 * frac(t) - 1.0);
}

float lab_luma(float3 c)
{
    return dot(c, float3(0.299, 0.587, 0.114));
}

float3 lab_raw(float2 px)
{
    float4 s = image.Sample(textureSampler, (px + 0.5) / uv_size);
    return s.rgb + (1.0 - s.a);          // transparent areas print as paper (white), as in Photoshop
}

// Image card: levels, brightness / contrast, invert, sharpen
float3 lab_levels(float3 c)
{
    float b = clamp(pre_black, 0.0, 250.0);
    float w = max(b + 1.0, pre_white);
    float3 t = saturate((c * 255.0 - b) / (w - b)) * 255.0;
    float ct = clamp(pre_contrast, -100.0, 100.0) * 2.55;
    float cf = (259.0 * (ct + 255.0)) / (255.0 * (259.0 - ct));
    t = cf * (t - 128.0) + 128.0 + clamp(pre_bright, -100.0, 100.0) * 1.28;
    t = clamp(t, 0.0, 255.0);
    t = t + (255.0 - 2.0 * t) * (pre_invert / 100.0);
    return t / 255.0;
}

float3 lab_src(float2 px)
{
    float3 c = lab_levels(lab_raw(px));
    if (pre_sharpen > 0.0) {
        float r = max(1.0, 1.5 * uv_size.y / 1080.0);
        float3 bl = (lab_levels(lab_raw(px + float2(r, 0.0))) + lab_levels(lab_raw(px - float2(r, 0.0)))
            + lab_levels(lab_raw(px + float2(0.0, r))) + lab_levels(lab_raw(px - float2(0.0, r)))) * 0.25;
        c = saturate(c + pre_sharpen / 100.0 * 2.0 * (c - bl));
    }
    return c;
}

float boil_seed()
{
    return boil > 0.0 ? floor(elapsed_time * boil / 100.0 * 30.0) * 17.0 : 0.0;
}

// ---------------------------------------------------------------- tables
// raw spot / pattern value -> tone percentile (kinds 0-10 screens, 11-25 patterns)
float lab_rank(int kind, float raw)
{
    float4 V[9];
    float lo = 0.0;
    float hi = 1.0;
/*@GEN:rank@*/
    float x = saturate((raw - lo) / (hi - lo)) * 32.0;
    int i = int(min(x, 31.0));
    float a = V[i / 4][i - (i / 4) * 4];
    int j = i + 1;
    float b = V[j / 4][j - (j / 4) * 4];
    return lerp(a, b, x - float(i));
}

// ---------------------------------------------------------------- screens
float lab_spot(int k, float u, float v)
{
    float x = 2.0 * u - 1.0;
    float y = 2.0 * v - 1.0;
    if (k == 0 || k == 10) return 0.5 * (1.0 - 0.5 * (cos(3.14159265 * x) + cos(3.14159265 * y)));
    if (k == 1) return (0.6 * x * x + y * y) / 1.6;
    if (k == 2) return (abs(x) + abs(y)) / 2.0;
    if (k == 3) return max(abs(x), abs(y));
    if (k == 4) return abs(y);
    if (k == 5) return min(abs(x), abs(y));
    if (k == 6) {
        float X = u;
        float Y = v * 1.7320508;
        float d = min(X * X + Y * Y, (X - 1.0) * (X - 1.0) + Y * Y);
        d = min(d, (X - 0.5) * (X - 0.5) + (Y - 0.8660254) * (Y - 0.8660254));
        d = min(d, X * X + (Y - 1.7320508) * (Y - 1.7320508));
        d = min(d, (X - 1.0) * (X - 1.0) + (Y - 1.7320508) * (Y - 1.7320508));
        return min(1.0, sqrt(d) / 0.57735);
    }
    if (k == 7) {
        float t = sqrt(x * x + y * y) / 1.41421356 * 2.5;
        return abs(frac(t) - 0.5) * 2.0;
    }
    if (k == 8) return min(1.0, abs(y + 0.4 * sin(3.14159265 * x)) / 1.4);
    return (1.0 - cos(3.14159265 * x) * cos(3.14159265 * y)) / 2.0;
}

// threshold of screen k at pixel p (cell in px, angle in degrees)
float lab_screen_thr(float2 p, int k, float cell, float ang)
{
    float th = ang * 0.0174533;
    float c = cos(th);
    float s = sin(th);
    float cp = max(1.5, cell);
    float vs = k == 6 ? 1.7320508 : 1.0;
    float u = (p.x * c + p.y * s) / cp;
    float v = (-p.x * s + p.y * c) / (cp * vs);
    float t = lab_rank(k, saturate(lab_spot(k, frac(u), frac(v))));
    if (k == 10) t = clamp(t + (lab_hash(floor(p) + float2(7.0, 7.0) + boil_seed()) - 0.5) * 0.32, 0.0005, 0.9995);
    return t;
}

// ---------------------------------------------------------------- ordered / pattern dithers
float lab_bayer(float2 p, float n)
{
    float v = 0.0;
    float w = 1.0;
    for (int i = 0; i < 4; i++) {
        float s = n / exp2(float(i + 1));
        if (s < 1.0) break;
        float qx = fmod(floor(p.x / s), 2.0);
        float qy = fmod(floor(p.y / s), 2.0);
        float add = qy < 0.5 ? (qx < 0.5 ? 0.0 : 2.0) : (qx < 0.5 ? 3.0 : 1.0);
        v += add * w;
        w *= 4.0;
    }
    return (v + 0.5) / (n * n);
}

float lab_ign(float2 p)
{
    float f = frac(0.06711056 * p.x + 0.00583715 * p.y);
    return frac(52.9829189 * f);
}

float lab_pat_raw(int id, float2 p, float sp)
{
    float x = p.x;
    float y = p.y;
    float b = lab_bayer(p, 8.0);
    if (id == 0) return 1.0 - lab_tri(y / sp + 0.5) + b * 0.001;
    if (id == 1) return 1.0 - lab_tri(x / sp + 0.5) + b * 0.001;
    if (id == 2) return 1.0 - lab_tri((x + y) / (sp * 1.4142) + 0.5) + b * 0.001;
    if (id == 3) {
        float q = sp * 3.0;
        float a = floor(lab_hash(floor(p / q) + float2(3.0, 3.0)) * 4.0) * 0.785398;
        return 1.0 - lab_tri((-x * sin(a) + y * cos(a)) / sp + 0.5) + b * 0.001;
    }
    if (id == 4) {
        float q = sp * 2.0;
        float2 cc = floor(p / q);
        float u = x / q - cc.x;
        float v = y / q - cc.y;
        bool horiz = lab_hash(cc + float2(7.0, 1.0)) < 0.5;
        float d = horiz ? abs(v - 0.5) : abs(u - 0.5);
        float pad = length(float2(u - 0.5, v - 0.5));
        if (lab_hash(cc + float2(9.0, 2.0)) < 0.25) d = min(d, max(0.0, pad - 0.12) * 1.2);
        if (lab_hash(cc + float2(11.0, 3.0)) < 0.35) d = min(d, horiz ? abs(u - 0.5) + max(0.0, 0.5 - v) : abs(v - 0.5) + max(0.0, 0.5 - u));
        return d * 2.0 + b * 0.001;
    }
    if (id == 5) {
        float k = max(2.0, floor(sp / 2.0 + 0.5));
        if (fmod(x + y, 2.0 * k) < 0.5) return 0.05 + b * 0.2;
        if (fmod(x + y, 2.0) < 0.5) return 0.3 + b * 0.25;
        return 0.6 + b * 0.4;
    }
    if (id == 6) {
        float bh = max(3.0, floor(sp + 0.5));
        float bw = bh * 2.0;
        float row = floor(y / bh);
        float off = fmod(row, 2.0) > 0.5 ? bw / 2.0 : 0.0;
        float my = fmod(y, bh);
        float mx = fmod(x + off, bw);
        float e = min(min(my, bh - 1.0 - my), min(mx, bw - 1.0 - mx));
        return e < 0.5 ? 0.02 + b * 0.1 : 0.15 + (e / (bh / 2.0)) * 0.5 + b * 0.35;
    }
    if (id == 7) return 1.0 - lab_tri(y / sp + abs(frac(x / sp) - 0.5) * 1.2 + 0.5) + b * 0.001;
    if (id == 8) return 1.0 - lab_tri(y / sp + 0.35 * sin(6.2831853 * x / (sp * 2.5)) + 0.5) + b * 0.001;
    if (id == 9) return clamp(1.0 - lab_tri(x / sp + 0.5) + (frac(y / sp) < 0.25 ? 0.6 : 0.0), 0.0, 1.6) + b * 0.001;
    if (id == 10) return clamp(1.0 - lab_tri(y / sp + 0.5) + (frac(x / sp) < 0.25 ? 0.6 : 0.0), 0.0, 1.6) + b * 0.001;
    if (id == 11) {
        float q = sp * 1.5;
        float u = frac(x / q) * 2.0 - 1.0;
        float v = frac(y / q) * 2.0 - 1.0;
        return length(float2(u, v)) * (0.65 + 0.35 * cos(4.0 * atan2(v, u))) + b * 0.001;
    }
    if (id == 12) return 1.0 - max(lab_tri(x / sp), lab_tri(y / sp)) + b * 0.05;
    if (id == 13) {
        float q = sp * 2.0;
        float u = frac(x / q) - 0.5;
        float v = frac(y / q) - 0.5;
        float a = (atan2(v, u) + 3.14159265) / 6.2831853;
        return lab_tri(a * 12.0) * 0.7 + length(float2(u, v)) * 0.6 + b * 0.001;
    }
    float col = floor(x / max(2.0, sp / 2.0));
    float o = lab_hash(float2(col, 5.0)) * 97.0;
    float seg = floor((y + o) / (sp * 2.5));
    float len = lab_hash(float2(col, seg + 13.0));
    float within = frac((y + o) / (sp * 2.5));
    return (within < 0.15 + len * 0.7 ? len * 0.5 : 0.5 + len * 0.5) + b * 0.08;
}

// threshold (0..1) of dither pattern k at cell c; spacing sp in cells
float lab_dither_thr(float2 c, int k, float sp)
{
    float t = 0.5;
    int kind = -1;
    float raw = 0.0;
    if (k <= 3) t = lab_bayer(c, exp2(float(k + 1)));
    else if (k <= 7) {
        float n = k == 4 ? 4.0 : (k == 7 ? 6.0 : 8.0);
        kind = k == 6 ? 2 : (k == 7 ? 4 : 0);
        float2 m = (fmod(c, n) + 0.5) / n;
        raw = lab_spot(kind, m.x, m.y);
    }
    else if (k == 8 || k == 17) t = lab_ign(c + float2(boil_seed() * 3.1, boil_seed() * 1.7));
    else if (k == 9) t = lab_hash(c + float2(5.0, boil_seed()));
    else if (k >= 19) { kind = k - 8; raw = lab_pat_raw(k - 19, c, sp); }
    if (kind >= 0) t = lab_rank(kind, raw);
    float st = strength_amt / 100.0;
    t = 0.5 + (t - 0.5) * st;
    if (jitter_amt > 0.0) t += (lab_hash(c + float2(23.0, 0.0)) - 0.5) * jitter_amt / 100.0;
    return t;
}

// line art (Wave scan ... Crosswave): ink yes/no at cell c from demand d and blurred demand D
float lab_line_ink(float2 c, int k, float d, float D, float sp, float ps)
{
    float P = max(2.0, sp);
    float st = strength_amt / 100.0;
    float wt = clamp(weight_amt, 1.0, 8.0);
    float2 ctr = floor(uv_size / ps) * 0.5;
    float2 q = c + 0.5;
    if (k == 11 || k == 12 || k == 13) {
        float a = q.y;
        float b = q.x;
        if (line_dir == 1) { a = q.x; b = q.y; }
        else if (line_dir == 2) { a = (q.x - q.y) * 0.7071068; b = (q.x + q.y) * 0.7071068; }
        else if (line_dir == 3) { float2 dd = q - ctr; float r = length(dd); a = atan2(dd.y, dd.x) * max(r, 1.0); b = r; }
        if (k == 11) return lab_tri(b / P + st * wt * 0.8 * D) < d ? 1.0 : 0.0;
        if (k == 12) return lab_tri((b + st * wt * 0.5 * P * D * sin(6.2831853 * a / (P * 3.0))) / P) < d ? 1.0 : 0.0;
        return lab_tri(b / P) < d ? 1.0 : 0.0;
    }
    if (k == 14) return (D > 0.02 && lab_tri(D * (2.0 + wt * 2.0) + 0.5) > 1.0 - (0.06 + 0.14 * st)) ? 1.0 : 0.0;
    if (k == 15 || k == 16) {
        float2 dd = c - ctr;
        float t = length(dd) / P + (k == 15 ? atan2(dd.y, dd.x) / 6.2831853 : 0.0);
        return lab_tri(t) < d ? 1.0 : 0.0;
    }
    float cc = 1.0 - sqrt(max(0.0, 1.0 - d));
    float bend = st * wt * 0.25 * D;
    return (lab_tri(q.x / P + bend) < cc || lab_tri(q.y / P + bend) < cc) ? 1.0 : 0.0;
}

// ---------------------------------------------------------------- inks + demand
// tonal inks sorted light -> dark (Photoshop sorts them the same way)
float3 lab_ink_col(int i)
{
    float3 c[4];
    c[0] = ink1.rgb; c[1] = ink2.rgb; c[2] = ink3.rgb; c[3] = ink4.rgb;
    int n = int(clamp(float(ink_count), 2.0, 4.0));
    for (int a = 0; a < 3; a++) {
        for (int b = 0; b < 3 - a; b++) {
            if (b + 1 < n && lab_luma(c[b + 1]) > lab_luma(c[b])) { float3 t = c[b]; c[b] = c[b + 1]; c[b + 1] = t; }
        }
    }
    return c[i];
}

// demand (0..1, 1 = full ink) of layer L for colour mode
float lab_demand0(int L, float3 rgb)
{
    float d = 1.0 - lab_luma(rgb);
    if (color_mode == 1) {
        float nk = clamp(float(ink_count), 2.0, 4.0);
        d = saturate(d * nk - float(L));
    } else if (color_mode == 2) {
        float g = 1.0;
        float k0 = 1.0 - max(rgb.r, max(rgb.g, rgb.b));
        float k = k0 * g;
        float dd = 1.0 - k;
        float3 cmy = dd > 0.000001 ? (1.0 - rgb - k) / dd : float3(0.0, 0.0, 0.0);
        if (L == 0) d = cmy.z;
        else if (L == 1) d = cmy.y;
        else if (L == 2) d = cmy.x;
        else d = k;
        d = saturate(d);
    } else if (color_mode == 3) {
        d = L == 0 ? rgb.r : (L == 1 ? rgb.g : rgb.b);
    }
    if (threshold_amt != 50.0 && d > 0.0) d = saturate(d + (50.0 - threshold_amt) * 0.01);
    return d;
}

// dot gain: ink grows by whole pixels, about 1.2 of tone per px of growth over the cell
float lab_demand(int L, float3 rgb)
{
    float d = lab_demand0(L, rgb);
    if (gain_amt > 0.0 && d > 0.0) {
        float ref = uv_size.y / 1080.0;
        float cell = engine == 0 ? 300.0 / clamp(lpi, 3.0, 300.0) * ref : (engine == 1 ? max(1.0, pixel_size * ref) * 2.0 : 8.0);
        d = saturate(d + max(1.0, floor(gain_amt * ref + 0.5)) * 1.2 / max(2.0, cell));
    }
    return d;
}

// angle of layer L: mono = Angle, tonal 45/15/75/0, CMYK Y 0 / M 75 / C 15 / K 45, RGB 15/75/45
float lab_layer_angle(int L)
{
    if (color_mode == 0) return screen_angle;
    if (color_mode == 1) return L == 0 ? 45.0 : (L == 1 ? 15.0 : (L == 2 ? 75.0 : 0.0));
    if (color_mode == 2) return L == 0 ? 0.0 : (L == 1 ? 75.0 : (L == 2 ? 15.0 : 45.0));
    return L == 0 ? 15.0 : (L == 1 ? 75.0 : 45.0);
}

// ---------------------------------------------------------------- ASCII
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
    return 2;
}

// cell geometry: 6 x 8 glyph px of k screen px
float lab_ascii_k()
{
    return max(1.0, floor(ascii_cell * uv_size.y / 1080.0 / 8.0 + 0.5));
}

// mean brightness of a cell (5 samples)
float3 lab_cell_rgb(float2 cell, float2 csz)
{
    float2 o = cell * csz;
    return (lab_src(o + csz * 0.5) + lab_src(o + csz * float2(0.25, 0.25)) + lab_src(o + csz * float2(0.75, 0.25))
        + lab_src(o + csz * float2(0.25, 0.75)) + lab_src(o + csz * float2(0.75, 0.75))) * 0.2;
}

// ink of one ASCII layer at pixel px for cell demand t
float lab_ascii_ink(float2 px, float t, float3 crgb, float2 cell, float2 csz, float k)
{
    float2 g = floor((px - cell * csz) / k);
    int set = glyphs;
    int idx = 0;
    bool edge = false;
    // edge ASCII: strong edges draw - \ | / along the edge
    if (ascii_edge > 0.0) {
        float2 o = cell * csz + csz * 0.5;
        float h = max(1.0, k);
        float a00 = lab_luma(lab_src(o + float2(-h, -h)));
        float a10 = lab_luma(lab_src(o + float2(0.0, -h)));
        float a20 = lab_luma(lab_src(o + float2(h, -h)));
        float a01 = lab_luma(lab_src(o + float2(-h, 0.0)));
        float a21 = lab_luma(lab_src(o + float2(h, 0.0)));
        float a02 = lab_luma(lab_src(o + float2(-h, h)));
        float a12 = lab_luma(lab_src(o + float2(0.0, h)));
        float a22 = lab_luma(lab_src(o + float2(h, h)));
        float gx = (a20 + 2.0 * a21 + a22) - (a00 + 2.0 * a01 + a02);
        float gy = (a02 + 2.0 * a12 + a22) - (a00 + 2.0 * a10 + a20);
        float m = length(float2(gx, gy)) / 4.0;
        float amt = max(0.35, ascii_edge / 100.0);
        if (m * 4.0 * amt > 0.35) {
            float phi = atan2(gy, gx) + 1.5707963;
            phi = phi - 3.14159265 * floor(phi / 3.14159265);
            set = 6;
            idx = int(fmod(floor(phi / 0.7853982 + 0.5), 4.0));
            edge = true;
        }
    }
    if (!edge && set == 5) {
        // text halftone: the letters of FRANK grow with darkness
        if (t < 0.04) return 0.0;
        float cols = ceil(uv_size.x / csz.x);
        idx = int(fmod(cell.y * cols + cell.x, 5.0));
        float f = sqrt(min(1.0, t * 1.15));
        float2 bsz = max(float2(1.0, 1.0), floor(csz * f * 0.96 + 0.5));
        float2 org = cell * csz + floor((csz - bsz) / 2.0);
        float2 pp = px - org;
        if (pp.x < 0.0 || pp.y < 0.0 || pp.x >= bsz.x || pp.y >= bsz.y) return 0.0;
        g = floor(pp / bsz * float2(5.0, 7.0));
    } else if (!edge) {
        int n = lab_glyph_count(set);
        idx = int(min(float(n - 1), floor(t * float(n))));
    }
    return lab_glyph_bit(set, idx, g);
}

// ---------------------------------------------------------------- one layer
float lab_layer(float2 px, int L)
{
    float ref = uv_size.y / 1080.0;
    float2 ph = float2(float(L) * 3.0, float(L) * 5.0) + float2(1.0, 0.6) * elapsed_time * crawl / 100.0 * 40.0 * ref;
    if (misreg_amt > 0.0 && L > 0) {
        float2 off = L == 1 ? float2(1.0, 0.0) : (L == 2 ? float2(0.0, 1.0) : (L == 3 ? float2(-1.0, -1.0) : float2(1.0, -1.0)));
        px = px - floor(off * misreg_amt * ref + 0.5);
    }
    float ink = 0.0;
    if (engine == 0) {
        float d = lab_demand(L, lab_src(px));
        if (d <= 0.0) return 0.0;
        float cell = 300.0 / clamp(lpi, 3.0, 300.0) * ref;
        float thr = lab_screen_thr(px + ph, screen, cell, lab_layer_angle(L));
        if (edge_smooth == 1) {
            float k = max(1.5, cell) * 0.8;
            ink = saturate(d * (k + 1.0) - thr * k);
        } else ink = d > thr ? 1.0 : 0.0;
    } else if (engine == 1) {
        float ps = max(1.0, pixel_size * (pixel_size > 1.0 ? ref : 1.0));
        float sp = spacing_amt * (pixel_size > 1.0 ? 1.0 : ref);
        int k = pattern;
        float2 c = floor(px / ps);
        if (smooth_px == 1 && ps > 1.5 && k < 11 && lab_quality > 0) {
            // Smooth: enlarge the dithered cells softly, then threshold (Photoshop: enlarge, blur,
            // threshold). High blends a 3x3 Gaussian of cells, Balanced the 4 nearest (bilinear).
            bool hq = lab_quality == 2;
            float2 f = px / ps;
            float2 c0 = hq ? floor(f) : floor(f - 0.5);
            float2 w = f - 0.5 - c0;
            float v = 0.0;
            float ws = 0.0;
            for (int j = 0; j < 9; j++) {
                if (!hq && j >= 4) break;
                float2 o = hq ? float2(float(j - (j / 3) * 3 - 1), float(j / 3 - 1)) : float2(float(j - (j / 2) * 2), float(j / 2));
                float2 cc = c0 + o;
                float2 e = (cc + 0.5 - f) / 1.1;
                float2 bw = lerp(1.0 - w, w, o);
                float wt = hq ? exp(-dot(e, e)) : bw.x * bw.y;
                float iv = lab_demand(L, lab_src((cc + 0.5) * ps)) > lab_dither_thr(cc + ph, k, sp) ? 1.0 : 0.0;
                v += iv * wt;
                ws += wt;
            }
            v /= ws;
            ink = hq ? smoothstep(0.48, 0.52, v) : smoothstep(0.45, 0.55, v);
        } else {
            float3 rgb = lab_src((c + 0.5) * ps);
            float d = lab_demand(L, rgb);
            if (k >= 11 && k <= 18 && k != 17) {
                // line art reads the demand blurred over half a line period
                float r = max(1.0, sp * 0.5) * ps;
                float D = d;
                if (lab_quality > 0) {
                    D = 0.0;
                    for (int j = -1; j <= 1; j++) {
                        for (int i = -1; i <= 1; i++) D += lab_demand(L, lab_src((c + 0.5) * ps + float2(float(i), float(j)) * r));
                    }
                    D = D / 9.0;
                }
                ink = lab_line_ink(c + ph, k, d, D, sp, ps);
            } else if (k == 10) ink = d >= 0.5 ? 1.0 : 0.0;
            else ink = d > lab_dither_thr(c + ph, k, sp) ? 1.0 : 0.0;
        }
    } else {
        float kk = lab_ascii_k();
        float2 csz = float2(6.0, 8.0) * kk;
        float2 cell = floor(px / csz);
        float3 crgb = lab_cell_rgb(cell, csz);
        float t = lab_demand(L, crgb);
        if (glyph_col == 2) t = lab_luma(crgb);        // ramp colours sit on dark paper: dense glyphs where bright
        ink = lab_ascii_ink(px, t, crgb, cell, csz, kk);
    }
    if (distress_amt > 0.0 && ink > 0.0) {
        float2 X = px / ref;
        float2 a = X / 7.0;
        float2 ai = floor(a);
        float2 af = a - ai;
        float2 uu = af * af * (3.0 - 2.0 * af);
        float n1 = lerp(lerp(lab_hash(ai + float(L)), lab_hash(ai + float2(1.0, 0.0) + float(L)), uu.x), lerp(lab_hash(ai + float2(0.0, 1.0) + float(L)), lab_hash(ai + 1.0 + float(L)), uu.x), uu.y);
        float2 b2 = X / 2.5;
        float2 bi = floor(b2);
        float2 bf = b2 - bi;
        float2 bu = bf * bf * (3.0 - 2.0 * bf);
        float n2 = lerp(lerp(lab_hash(bi + 5.0), lab_hash(bi + float2(6.0, 5.0)), bu.x), lerp(lab_hash(bi + float2(5.0, 6.0)), lab_hash(bi + 6.0), bu.x), bu.y);
        float n = 0.45 * n1 + 0.3 * n2 + 0.25 * lab_hash(floor(px) + float2(2.0, float(L)));
        float th = distress_amt / 100.0 * 0.62;
        ink *= saturate((n - (th - 0.03)) / 0.06);
    }
    return ink;
}

// nearest palette colour (Palette mode)
float3 lab_nearest(float3 c)
{
    float3 C[16];
    int n = 2;
/*@GEN:palettes@*/
    float3 best = C[0];
    float bd = 1e9;
    for (int i = 0; i < 16; i++) {
        if (i >= n) break;
        float3 e = c - C[i];
        float d = e.r * e.r * 0.3 + e.g * e.g * 0.59 + e.b * e.b * 0.11;
        if (d < bd) { bd = d; best = C[i]; }
    }
    return best;
}

float4 mainImage(VertData v_in) : TARGET
{
    float2 uv = v_in.uv;
    float4 src = image.Sample(textureSampler, uv);
    float2 px = floor(uv * uv_size);
    float ref = uv_size.y / 1080.0;
    float3 paper = paper_col.rgb;
    float3 o = paper;
    float alpha = 1.0;

    if (color_mode == 4) {
        // Palette: the picture, nudged by the screen / dither threshold, snaps to the nearest colour
        float3 rgb;
        float t = 0.5;
        if (engine == 0) {
            rgb = lab_src(px);
            t = lab_screen_thr(px, screen, 300.0 / clamp(lpi, 3.0, 300.0) * ref, screen_angle);
        } else if (engine == 1) {
            float ps = max(1.0, pixel_size * (pixel_size > 1.0 ? ref : 1.0));
            float2 c = floor(px / ps);
            rgb = lab_src((c + 0.5) * ps);
            int k = pattern >= 11 && pattern <= 18 ? 8 : pattern;
            t = lab_dither_thr(c, k, spacing_amt);
        } else {
            float kk = lab_ascii_k();
            float2 csz = float2(6.0, 8.0) * kk;
            float2 cell = floor(px / csz);
            float3 crgb = lab_cell_rgb(cell, csz);
            float ink = lab_ascii_ink(px, 1.0 - lab_luma(crgb), crgb, cell, csz, kk);
            o = lerp(paper, lab_nearest(crgb), ink);
            alpha = paper_on == 1 ? 1.0 : ink;
            rgb = o;
        }
        if (engine != 2) o = lab_nearest(saturate(rgb + (t - 0.5) * spread / 100.0));
    } else if (engine == 2 && glyph_col > 0) {
        // ASCII glyph colour: Picture (cell colour) or Ramp (inks by cell brightness)
        float kk = lab_ascii_k();
        float2 csz = float2(6.0, 8.0) * kk;
        float2 cell = floor(px / csz);
        float3 crgb = lab_cell_rgb(cell, csz);
        float ink = lab_layer(px, 0);
        float3 gc = lab_raw((cell + 0.5) * csz);
        if (glyph_col == 2) {
            float n = clamp(float(ink_count), 2.0, 4.0);
            float x = saturate(lab_luma(crgb)) * (n - 1.0);
            int i = int(min(x, n - 2.0));
            float3 r0 = i == 0 ? ink1.rgb : (i == 1 ? ink2.rgb : ink3.rgb);
            float3 r1 = i == 0 ? ink2.rgb : (i == 1 ? ink3.rgb : ink4.rgb);
            gc = lerp(r0, r1, x - float(i));
        }
        o = lerp(paper, gc, ink);
        alpha = paper_on == 1 ? 1.0 : ink;
    } else {
        // Mono / Tonal: inks light -> dark, each on top of the last
        // CMYK: Y, M, C, K multiplied on paper.  RGB: red, green, blue added on black
        int n = color_mode == 0 ? 1 : (color_mode == 1 ? int(clamp(float(ink_count), 2.0, 4.0)) : (color_mode == 2 ? 4 : 3));
        if (color_mode == 2 && paper_on == 0) o = float3(1.0, 1.0, 1.0);
        if (color_mode == 3) o = float3(0.0, 0.0, 0.0);
        float cover = 0.0;
        for (int L = 0; L < 4; L++) {
            if (L >= n) break;
            float a = lab_layer(px, L);
            if (color_mode == 2) {
                float3 pc = L == 0 ? float3(1.0, 0.949, 0.0) : (L == 1 ? float3(0.925, 0.0, 0.549) : (L == 2 ? float3(0.0, 0.682, 0.937) : float3(0.0, 0.0, 0.0)));
                o *= lerp(float3(1.0, 1.0, 1.0), pc, a);
            } else if (color_mode == 3) {
                o += (L == 0 ? float3(1.0, 0.0, 0.0) : (L == 1 ? float3(0.0, 1.0, 0.0) : float3(0.0, 0.0, 1.0))) * a;
            } else {
                float3 ic = color_mode == 0 ? ink1.rgb : lab_ink_col(L);
                o = lerp(o, ic, a);
            }
            cover = max(cover, a);
        }
        if (paper_on == 0 && color_mode < 2) {
            alpha = cover;
            o = cover > 0.0 ? o : float3(0.0, 0.0, 0.0);
        }
    }

    if (colour_view == 1) {
        // the original picture on top: Multiply, or Color with 3+ inks / palettes
        float3 orig = lab_raw(px);
        if (color_mode == 4 || (color_mode == 1 && ink_count >= 3)) o = saturate(orig * (lab_luma(o) / max(lab_luma(orig), 0.03)));
        else o = o * orig;
    }
    float4 res = float4(o, alpha * src.a);
    return lerp(src, res, mix_amount / 100.0);
}
