// ---- Decompressor Lab body (port of plugins/decompressor/js/engine.js) ----
// Live, one pass per frame. Order: glitch slices and datamosh move where each pixel
// reads from, then a real 8x8 JPEG round trip (YCbCr, chroma subsampling, DCT,
// quantise with the JPEG tables, inverse DCT) on that block, then bit crush or fax.
// Pixel sort marches along the run of in-range pixels and lays a dark-to-bright ramp.
// Differences from Photoshop: generations are one pass with a lower quality (no
// repeated round trips), a moved mosh block does not carry the edges of what it covers,
// and fax uses noise in place of the sideways error carry. Glitch speed reseeds live.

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

float3 lab_px(float2 px)
{
    return image.Sample(textureSampler, (px + 0.5) / uv_size).rgb;
}

float3 lab_ycc(float3 c)
{
    float3 v = c * 255.0;
    return float3(0.299 * v.r + 0.587 * v.g + 0.114 * v.b,
        128.0 - 0.168736 * v.r - 0.331264 * v.g + 0.5 * v.b,
        128.0 + 0.5 * v.r - 0.418688 * v.g - 0.081312 * v.b);
}

float3 lab_rgb(float3 y)
{
    float cb = y.y - 128.0;
    float cr = y.z - 128.0;
    return float3(y.x + 1.402 * cr, y.x - 0.344136 * cb - 0.714136 * cr, y.x + 1.772 * cb) / 255.0;
}

// smooth noise 0..1 for the datamosh field
float lab_mnoise(float2 p, float s)
{
    float2 i = floor(p);
    float2 f = frac(p);
    f = f * f * (3.0 - 2.0 * f);
    float2 o = float2(s * 1.37, s * 2.11);
    float a = lab_hash(i + o);
    float b = lab_hash(i + float2(1.0, 0.0) + o);
    float c = lab_hash(i + float2(0.0, 1.0) + o);
    float d = lab_hash(i + float2(1.0, 1.0) + o);
    return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}
// level of the pick noise that lets about `share` of the blocks through (bell-shaped around 0.5)
float lab_mosh_cut(float share)
{
    float s = clamp(share, 0.001, 0.999);
    return s >= 0.999 ? -1.0 : 0.5 + 0.115 * log((1.0 - s) / s);
}

// where this pixel reads from after glitch slices and datamosh (pixel coords)
float2 lab_remap(float2 px, float seed, float ref)
{
    float W = uv_size.x;
    float H = uv_size.y;
    for (int k = 0; k < 40; k++) {
        if (float(k) >= glitch_slices) break;
        float fk = float(k) * 3.17 + 1.0;
        float y0 = floor(lab_hash(float2(fk, seed)) * H);
        float bh = max(1.0, floor(2.0 * ref + lab_hash(float2(fk, seed + 7.3)) * 0.04 * H));
        float off = floor((lab_hash(float2(fk, seed + 19.1)) * 2.0 - 1.0) * glitch_offset * ref);
        if (px.y >= y0 && px.y < y0 + bh) px.x = px.x - off;
    }
    px.x = px.x - W * floor(px.x / W);
    if (mosh_amount > 0.0) {
        // patches of blocks slide along Direction together (as in Photoshop; the share of moved blocks is approximate here)
        float bs = max(2.0, floor(mosh_block * ref + 0.5));
        float2 b = floor(px / bs);
        float pick = 0.75 * lab_mnoise(b / float2(5.0, 3.0), seed) + 0.25 * lab_hash(b + float2(seed * 1.7, 3.0));
        if (pick >= lab_mosh_cut(mosh_amount / 100.0)) {
            float len = bs * (1.0 + 9.0 * lab_mnoise(b / 7.0, seed + 31.0));
            float an = mosh_dir * 0.0174533 + (lab_mnoise(b / 8.0, seed + 57.0) - 0.5) * 1.1;
            px = px - floor(float2(cos(an), -sin(an)) * len + 0.5);
        }
    }
    return clamp(px, float2(0.0, 0.0), uv_size - 1.0);
}

// one JPEG round trip of the 8x8 block that holds pixel q
float3 lab_jpeg(float2 q)
{
    float bsz = float(block_size);
    float2 cell = floor(q / bsz);
    float2 org = floor(cell / 8.0) * 8.0;
    float2 loc = cell - org;
    float3 B[64];
    float3 T[64];
    float CS[64];
    float QY[64];
    float QC[64];
/*@GEN:dct@*/
    // quality: each extra generation lowers it a little (Photoshop re-saves the picture)
    float qual = clamp(jpeg_quality / (1.0 + 0.025 * (generations - 1.0)), 1.0, 100.0);
    float sc = qual < 50.0 ? 5000.0 / qual : 200.0 - 2.0 * qual;
    for (int i = 0; i < 64; i++) {
        QY[i] = clamp(floor((QY[i] * sc + 50.0) / 100.0), 1.0, 255.0);
        QC[i] = clamp(floor((QC[i] * sc + 50.0) / 100.0), 1.0, 255.0);
    }
    for (int y = 0; y < 8; y++) {
        for (int x = 0; x < 8; x++) {
            float2 c = (org + float2(float(x), float(y))) * bsz + bsz * 0.5 - 0.5;
            B[y * 8 + x] = lab_ycc(lab_px(c));
        }
    }
    // chroma subsampling inside the block: 4:2:0 = 2x2 cells, 4:1:1 = 4x1 cells
    if (chroma_mode > 0) {
        int cw = chroma_mode == 2 ? 4 : 2;
        int chh = chroma_mode == 2 ? 1 : 2;
        for (int y = 0; y < 8; y++) {
            for (int x = 0; x < 8; x++) {
                int x0 = (x / cw) * cw;
                int y0 = (y / chh) * chh;
                float2 s = float2(0.0, 0.0);
                for (int yy = 0; yy < 2; yy++) {
                    for (int xx = 0; xx < 4; xx++) {
                        if (yy < chh && xx < cw) s += B[(y0 + yy) * 8 + x0 + xx].yz;
                    }
                }
                T[y * 8 + x] = float3(B[y * 8 + x].x, s / float(cw * chh));
            }
        }
        for (int i = 0; i < 64; i++) B[i] = T[i];
    }
    // forward DCT, rows then columns, quantise. Quality: Fast keeps the lowest 4x4
    // frequencies, Balanced 6x6, High all 8x8 (low JPEG qualities zero the top ones anyway)
    int nk = lab_quality == 0 ? 4 : (lab_quality == 1 ? 6 : 8);
    for (int y = 0; y < 8; y++) {
        for (int u = 0; u < 8; u++) {
            if (u >= nk) break;
            float3 s = float3(0.0, 0.0, 0.0);
            for (int x = 0; x < 8; x++) s += (B[y * 8 + x] - 128.0) * CS[x * 8 + u];
            T[y * 8 + u] = s;
        }
    }
    for (int v = 0; v < 8; v++) {
        if (v >= nk) break;
        for (int u = 0; u < 8; u++) {
            if (u >= nk) break;
            float3 s = float3(0.0, 0.0, 0.0);
            for (int y = 0; y < 8; y++) s += T[y * 8 + u] * CS[y * 8 + v];
            float3 qq = float3(QY[v * 8 + u], QC[v * 8 + u], QC[v * 8 + u]);
            B[v * 8 + u] = floor(s / qq + 0.5) * qq;
        }
    }
    // inverse DCT for this one pixel
    int px0 = int(loc.x);
    int py0 = int(loc.y);
    float3 o = float3(0.0, 0.0, 0.0);
    for (int v = 0; v < 8; v++) {
        if (v >= nk) break;
        float3 r = float3(0.0, 0.0, 0.0);
        for (int u = 0; u < 8; u++) {
            if (u >= nk) break;
            r += B[v * 8 + u] * CS[px0 * 8 + u];
        }
        o += r * CS[py0 * 8 + v];
    }
    float3 c = saturate(lab_rgb(o + 128.0));
    if (fry > 0.0) {
        float k = pow(1.0 + fry / 1000.0, generations * 0.45);
        float l = lab_luma(c);
        c = saturate(l + (c - l) * k);
    }
    return c;
}

// pixel sort: runs of pixels with brightness inside Low..High become a dark-to-bright ramp
float4 lab_sort(float2 q, float ref)
{
    float2 dir = sort_dir == 1 ? float2(0.0, 1.0) : float2(1.0, 0.0);
    float len = sort_dir == 1 ? uv_size.y : uv_size.x;
    float lo = sort_lo / 100.0;
    float hi = sort_hi / 100.0;
    float3 c0 = lab_px(q);
    float l0 = lab_luma(c0);
    if (l0 < lo || l0 > hi) return float4(c0, 0.0);
    float maxRun = max(2.0, sort_length / 100.0 * len);
    int nst = lab_quality == 0 ? 16 : (lab_quality == 1 ? 32 : 48);
    float st = max(1.0, floor(maxRun / float(nst)));
    float3 dark = c0;
    float3 bright = c0;
    float ld = l0;
    float lb = l0;
    float a = 0.0;
    float b = 0.0;
    for (int i = 1; i <= 48; i++) {
        if (i > nst) break;
        float t = float(i) * st;
        float2 p = q - dir * t;
        if (t > maxRun || p.x < 0.0 || p.y < 0.0) break;
        float3 c = lab_px(p);
        float l = lab_luma(c);
        if (l < lo || l > hi) break;
        a = t;
        if (l < ld) { ld = l; dark = c; }
        if (l > lb) { lb = l; bright = c; }
    }
    for (int i = 1; i <= 48; i++) {
        if (i > nst) break;
        float t = float(i) * st;
        float2 p = q + dir * t;
        if (a + t > maxRun || p.x >= uv_size.x || p.y >= uv_size.y) break;
        float3 c = lab_px(p);
        float l = lab_luma(c);
        if (l < lo || l > hi) break;
        b = t;
        if (l < ld) { ld = l; dark = c; }
        if (l > lb) { lb = l; bright = c; }
    }
    float run = a + b;
    if (run < 1.0) return float4(c0, 0.0);
    float f = a / run;
    if (sort_reverse == 1) f = 1.0 - f;
    return float4(lerp(dark, bright, f), 1.0);
}

float4 mainImage(VertData v_in) : TARGET
{
    float2 uv = v_in.uv;
    float4 src = image.Sample(textureSampler, uv);
    float ref = uv_size.y / 1080.0;
    float2 px = floor(uv * uv_size);
    float seed = glitch_seed + (glitch_speed > 0.0 ? floor(elapsed_time * glitch_speed / 100.0 * 12.0) * 13.0 : 0.0);
    float2 q = lab_remap(px, seed, ref);

    float3 c = lab_px(q);
    bool sorted = false;
    if (sort_on == 1) {
        float4 s = lab_sort(q, ref);
        if (s.a > 0.5) { c = s.rgb; sorted = true; }
    }
    if (jpeg_on == 1 && !sorted) c = lab_jpeg(q);

    if (crush_mode == 1) {
        // fax: grey, 2 px scan lines, threshold with a little scanner noise, pure black and white
        float rows = max(1.0, floor(2.0 * ref + 0.5));
        float ry = floor(q.y / rows) * rows;
        float l = 0.5 * (lab_luma(lab_px(float2(q.x, ry))) + lab_luma(lab_px(float2(q.x, ry + rows - 1.0))));
        // scanner noise + the sideways error carry read as a fine dither in the greys
        float ign = frac(52.9829189 * frac(0.06711056 * q.x + 0.00583715 * ry / rows * 7.0));
        l += (lab_hash(float2(q.x, ry + seed * 31.0)) - 0.5) * 40.0 / 255.0 + (ign - 0.5) * 0.4;
        c = l > fax_level / 100.0 ? float3(1.0, 1.0, 1.0) : float3(0.0, 0.0, 0.0);
    } else if (bit_depth < 8.0) {
        float lv = pow(2.0, floor(bit_depth)) - 1.0;
        c = floor(saturate(c) * lv + 0.5) / lv;
    }
    return float4(lerp(src.rgb, c, mix_amount / 100.0), src.a);
}
