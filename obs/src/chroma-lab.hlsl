// ---- Chroma Lab body (port of plugins/chrometone/js/engine.js: classic + Photo Chrome) ----
// Liquid metal from the picture's brightness: blur, tone curve, bands, metal gradient,
// relief lighting with a specular shine, bloom and grain. Photo surface = Photo Chrome
// (the photo's own relief reflects a gradient or a sky / ground horizon).
// Live differences: the relief is lit from the blurred tone (Photoshop blurs the toned
// picture again), bloom is a small spread around each pixel, and the shape looks that
// need a cut-out (Retro, Desert and Subject chrome) stay in Photoshop.

float lab_hash(float2 p)
{
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float lab_lum(float2 px)
{
    float4 s = image.Sample(textureSampler, (px + 0.5) / uv_size);
    return dot(s.rgb, float3(0.2126, 0.7152, 0.0722));
}

// brightness blurred over radius r (13 taps: centre, inner ring, outer ring)
float lab_blur(float2 px, float r)
{
    if (r < 0.75) return lab_lum(px);
    float s = lab_lum(px) * 0.2;
    float w = 0.2;
    bool fast = lab_quality == 0;          // Fast: 5 taps instead of 13
    for (int i = 0; i < 12; i++) {
        if (fast && i >= 4) break;
        float a = float(i) * (fast ? 1.5707963 : 0.5235988) + (i >= 4 ? 0.2617994 : (fast ? 0.7853982 : 0.0));
        float d = fast ? r * 0.7 : (i < 4 ? r * 0.45 : r);
        float k = fast ? 0.2 : (i < 4 ? 0.12 : 0.04);
        s += lab_lum(px + float2(cos(a), sin(a)) * d) * k;
        w += k;
    }
    return s / w;
}

float3 lab_grad6(float t, float3 c1, float3 c2, float3 c3, float3 c4, float3 c5, float3 c6,
    float p1, float p2, float p3, float p4, float p5, float p6)
{
    t = saturate(t) * 100.0;
    if (t <= p1) return c1;
    if (t <= p2) return lerp(c1, c2, (t - p1) / max(p2 - p1, 0.0001));
    if (t <= p3) return lerp(c2, c3, (t - p2) / max(p3 - p2, 0.0001));
    if (t <= p4) return lerp(c3, c4, (t - p3) / max(p4 - p3, 0.0001));
    if (t <= p5) return lerp(c4, c5, (t - p4) / max(p5 - p4, 0.0001));
    if (t <= p6) return lerp(c5, c6, (t - p5) / max(p6 - p5, 0.0001));
    return c6;
}

float3 lab_metal(float t)
{
    return lab_grad6(t, mc1.rgb, mc2.rgb, mc3.rgb, mc4.rgb, mc5.rgb, mc6.rgb, mp1, mp2, mp3, mp4, mp5, mp6);
}

float3 lab_sky(float t)
{
    return lab_grad6(t, sc1.rgb, sc2.rgb, sc3.rgb, sc3.rgb, sc3.rgb, sc3.rgb, sp1, sp2, sp3, 101.0, 102.0, 103.0);
}

float3 lab_ground(float t)
{
    return lab_grad6(t, gc1.rgb, gc2.rgb, gc3.rgb, gc4.rgb, gc4.rgb, gc4.rgb, gp1, gp2, gp3, gp4, 101.0, 102.0);
}

float lab_band(float v)
{
    float f = frac(v);
    if (band_shape == 1) return 1.0 - abs(2.0 * f - 1.0);
    if (band_shape == 2) {
        float e = max(0.001, band_soft / 100.0 * 0.25);
        float a = saturate((f - 0.5 + e) / (2.0 * e));
        float b = saturate((f - 1.0 + e) / (2.0 * e)) + saturate((e - f) / (2.0 * e));
        return saturate(a - b);
    }
    return 0.5 - 0.5 * cos(6.2831853 * v);
}

float lab_phase()
{
    return band_phase / 360.0 + elapsed_time * shimmer / 100.0 * 0.25;
}

// tone + bands for a brightness value
float lab_tone(float l)
{
    float t = saturate((l - tone_mid / 100.0) * tone_contrast / 100.0 + 0.5);
    if (invert_on == 1) t = 1.0 - t;
    if (band_count > 0.0 && band_mix > 0.0) t = t + (lab_band(t * band_count + lab_phase()) - t) * band_mix / 100.0;
    return t;
}

// 1D value noise in -1..1 (fx.js noise1)
float lab_noise1(float x, float seed)
{
    float i = floor(x);
    float f = x - i;
    float u = f * f * (3.0 - 2.0 * f);
    float a = lab_hash(float2(i, seed)) * 2.0 - 1.0;
    float b = lab_hash(float2(i + 1.0, seed)) * 2.0 - 1.0;
    return a + (b - a) * u;
}

float4 mainImage(VertData v_in) : TARGET
{
    float2 uv = v_in.uv;
    float4 src = image.Sample(textureSampler, uv);
    float2 px = floor(uv * uv_size);
    float ref = uv_size.y / 1080.0;
    float az = light_angle * 0.0174533;
    float el = 50.0 * 0.0174533;
    float3 ld = float3(cos(az) * cos(el), -sin(az) * cos(el), sin(el));
    float3 hv = normalize(ld + float3(0.0, 0.0, 1.0));
    float shin = 4.0 + gloss * 1.2;
    float sAmt = spec / 100.0;
    float depth = relief_depth / 100.0;
    float3 col;
    float S;

    if (surface == 1) {
        // Photo Chrome: the photo's own relief reflects the gradient or the horizon
        float r = max(1.0, (2.0 + tone_blur) * ref) * 1.6;
        float H = lab_blur(px, r);
        float gx = (lab_blur(px + float2(1.0, 0.0), r) - lab_blur(px - float2(1.0, 0.0), r)) * 0.5;
        float gy = (lab_blur(px + float2(0.0, 1.0), r) - lab_blur(px - float2(0.0, 1.0), r)) * 0.5;
        float dpt = max(0.15, depth);
        float str = 10.0 * dpt / max(0.25, ref);
        float3 n = normalize(float3(-gx * str, -gy * str, 1.0));
        float L = lab_lum(px);
        float A = lab_blur(px, 10.0 * ref * 1.6);
        float u = saturate(0.5 + n.y * 0.95 + (uv.y - 0.5) * 0.3 + abs(n.x) * 0.06);
        if (reflect_mode == 1) {
            float freq = 1.5 + wave_size / 100.0 * 10.0;
            float xx = uv.x * freq + elapsed_time * wave_drift / 100.0 * 0.5;
            float hz = clamp(horizon / 100.0 + wave / 100.0 * 0.12 * (0.7 * lab_noise1(xx, 7.0) + 0.3 * lab_noise1(xx * 2.7, 13.0)), 0.05, 0.95);
            float m = smoothstep(hz - 0.02, hz + 0.02, u);
            col = lerp(lab_sky(saturate(u / hz)), lab_ground(saturate((u - hz) / (1.0 - hz))), m);
        } else {
            float t = saturate(0.35 * u + 0.65 * saturate((H - 0.5) * tone_contrast / 100.0 + 0.5));
            if (invert_on == 1) t = 1.0 - t;
            if (band_count > 0.0 && band_mix > 0.0) t = t + (lab_band(t * band_count + lab_phase()) - t) * band_mix / 100.0;
            col = lab_metal(t);
        }
        float diff = max(0.0, dot(n, ld));
        float amb = 0.18 + 0.82 * pow(saturate(A * 0.6 + L * 0.4), 0.55);
        col *= clamp((1.0 - dpt * 0.6 * (1.0 - diff / ld.z)) * amb, 0.0, 1.4);
        S = saturate(pow(max(0.0, dot(n, hv)), shin) * sAmt * amb);
    } else {
        // classic: blur, tone, bands, metal gradient, relief from the toned brightness
        float rb = tone_blur * ref * 1.6;
        float l = lab_blur(px, rb);
        float T = lab_tone(l);
        col = lab_metal(T);
        S = 0.0;
        if (depth > 0.0 || sAmt > 0.0) {
            float rh = sqrt(rb * rb + relief_soft * relief_soft * ref * ref * 2.0);
            float st = 6.0 * depth / max(0.25, ref);
            float dx = (lab_tone(lab_blur(px + float2(1.0, 0.0), rh)) - lab_tone(lab_blur(px - float2(1.0, 0.0), rh))) * st;
            float dy = (lab_tone(lab_blur(px + float2(0.0, 1.0), rh)) - lab_tone(lab_blur(px - float2(0.0, 1.0), rh))) * st;
            float3 n = normalize(float3(-dx, -dy, 1.0));
            float diff = max(0.0, dot(n, ld));
            col *= clamp(1.0 - depth * 0.75 * (1.0 - diff / ld.z), 0.0, 1.4);
            S = saturate(pow(max(0.0, dot(n, hv)), shin) * sAmt);
        }
    }

    // bloom on the highlights, grain, shine screened in
    if (bloom > 0.0) {
        float b = max(0.0, max(dot(col, float3(0.2126, 0.7152, 0.0722)), S) - 0.75) * 4.0 * 0.4;
        float r = 8.0 * ref;
        for (int i = 0; i < 6; i++) {
            float a = float(i) * 1.0471976;
            float l2 = lab_lum(px + float2(cos(a), sin(a)) * r * 1.5);
            b += max(0.0, l2 - 0.8) * 4.0 * 0.1;
        }
        S = saturate(S + b * bloom / 100.0 * 0.6);
    }
    if (grain > 0.0) col += (lab_hash(px + frac(elapsed_time * 0.37) * 97.0 * float(grain_live)) * 2.0 - 1.0) * grain / 100.0 * 40.0 / 255.0;
    col = 1.0 - (1.0 - saturate(col)) * (1.0 - S);
    return float4(lerp(src.rgb, col, mix_amount / 100.0), src.a);
}
