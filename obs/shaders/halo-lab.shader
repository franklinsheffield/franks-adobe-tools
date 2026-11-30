// Halo Lab 1.2.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, MG-04.
// Dreamy bloom: light spreads from the bright parts, with streaks and a tint.
// Made by tools/build-obs.js from obs/src: edit those, not this file.

uniform float mix_amount<
    string label = "Mix";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int quality<
    string label = "Quality";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Fast";
    int option_1_value = 1;
    string option_1_label = "Normal";
    int option_2_value = 2;
    string option_2_label = "High";
> = 1;
uniform float glow_radius<
    string label = "Radius";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 1000.0;
    float step = 1.0;
> = 431.0;
uniform float glow_strength<
    string label = "Strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 500.0;
    float step = 1.0;
> = 299.0;
uniform float glow_threshold<
    string label = "Threshold";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 3.0;
    float step = 0.01;
> = 1.45;
uniform float glow_gamma<
    string label = "Gamma";
    string widget_type = "slider";
    float minimum = 0.1;
    float maximum = 3.0;
    float step = 0.01;
> = 0.63;
uniform float glow_sat<
    string label = "Saturation";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 52.0;
uniform float glow_falloff<
    string label = "Falloff";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform int key_mode<
    string label = "Key";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Brightness";
    int option_1_value = 1;
    string option_1_label = "Light colour";
> = 0;
uniform int keycol_on<
    string label = "Key colour";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float4 keycol_color<
    string label = "Key hue";
> = {0.5412, 0.302, 1, 1};
uniform float keycol_range<
    string label = "Hue range";
    string widget_type = "slider";
    float minimum = 5.0;
    float maximum = 180.0;
    float step = 1.0;
> = 30.0;
uniform int tint_on<
    string label = "Tint";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float4 tint_color<
    string label = "Tint colour";
> = {0.8784, 0.1882, 0.3529, 1};
uniform int streak_dir<
    string label = "Streaks";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "Horizontal";
    int option_2_value = 2;
    string option_2_label = "Vertical";
    int option_3_value = 3;
    string option_3_label = "Cross";
> = 0;
uniform float streak_length<
    string label = "Streak length";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 60.0;
uniform float streak_strength<
    string label = "Streak strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 40.0;
uniform int streak_color<
    string label = "Streak colour";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Blue";
    int option_1_value = 1;
    string option_1_label = "Own";
> = 0;
uniform float grain_amt<
    string label = "Grain";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float darken<
    string label = "Background darken";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float pulse<
    string label = "Pulse";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float pulse_speed<
    string label = "Pulse speed";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 30.0;

// ---- Halo Lab body (port of plugins/mobglow/js/engine.js) ----
// One pass: bright pass with a soft knee in linear light, spread over a spiral of
// taps from tight to wide (Falloff sets the mix), optional lens streaks, added as
// light with a soft shoulder. Photoshop measures the picture's brightest lights
// first; a live filter can't, so here the reference level is fixed at white.

float lab_hash(float2 p)
{
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float3 lab_lin(float3 c)
{
    return srgb_nonlinear_to_linear(saturate(c));
}

float lab_tosrgb1(float x)
{
    x = saturate(x);
    return x <= 0.0031308 ? x * 12.92 : 1.055 * pow(x, 1.0 / 2.4) - 0.055;
}

float3 lab_tosrgb(float3 c)
{
    return float3(lab_tosrgb1(c.r), lab_tosrgb1(c.g), lab_tosrgb1(c.b));
}

float lab_shoulder1(float x)
{
    return x <= 0.8 ? x : 0.8 + 0.2 * (1.0 - exp(-(x - 0.8) / 0.2));
}

float lab_hue(float3 c)
{
    float mx = max(c.r, max(c.g, c.b));
    float mn = min(c.r, min(c.g, c.b));
    float d = mx - mn;
    if (d <= 0.0) return 0.0;
    float h = 0.0;
    if (mx == c.r) h = (c.g - c.b) / d;
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h = h * 60.0;
    if (h < 0.0) h += 360.0;
    return h;
}

// light that blooms from one sample (linear light in, linear light out)
float3 lab_bright(float2 uv)
{
    float4 s = image.Sample(textureSampler, uv);
    float3 l = lab_lin(s.rgb) * s.a;
    float y = dot(l, float3(0.2126, 0.7152, 0.0722));
    float mx = max(l.r, max(l.g, l.b));
    float mn = min(l.r, min(l.g, l.b));
    if (key_mode == 1) y = mx * (0.15 + 0.85 * (mx - mn) / max(mx, 0.0001));
    if (keycol_on == 1) {
        float dh = abs(lab_hue(l) - lab_hue(keycol_color.rgb));
        if (dh > 180.0) dh = 360.0 - dh;
        float m = saturate(1.0 - dh / clamp(keycol_range, 5.0, 180.0));
        y *= m * m * (3.0 - 2.0 * m) * saturate((mx - mn) / max(mx, 0.0001) * 3.0);
    }
    float t = clamp(glow_threshold, 0.0, 3.0) / 2.0;
    float knee = 0.5 * t + 0.0001;
    if (y <= t - knee) return float3(0.0, 0.0, 0.0);
    float x = clamp(y - t + knee, 0.0, 2.0 * knee);
    float wgt = max(x * x / (4.0 * knee), y - t) / max(y, 0.0001);
    float3 c = pow(max(l * wgt, float3(0.0, 0.0, 0.0)), float3(glow_gamma, glow_gamma, glow_gamma));
    float m3 = (c.r + c.g + c.b) / 3.0;
    if (tint_on == 1) {
        float3 tl = lab_lin(tint_color.rgb);
        c = m3 * tl / max(0.02, dot(tl, float3(0.2126, 0.7152, 0.0722)));
    } else {
        c = m3 + (c - m3) * (glow_sat / 100.0 * 3.0);
    }
    return max(c, float3(0.0, 0.0, 0.0));
}

float3 lab_streak(float2 uv, float2 dir, float len, float jit)
{
    float3 acc = float3(0.0, 0.0, 0.0);
    float wsum = 0.0;
    for (int i = -24; i <= 24; i++) {
        float tt = (float(i) + jit - 0.5) / 24.0;
        float w = 1.0 - abs(tt);
        float3 b = lab_bright(uv + dir * tt * len);
        float bs = b.r + b.g + b.b;
        acc += b * saturate((bs - 0.9) / 0.9) * w;
        wsum += w;
    }
    return acc / wsum;
}

float4 mainImage(VertData v_in) : TARGET
{
    float2 uv = v_in.uv;
    float4 src = image.Sample(textureSampler, uv);
    float2 sz = uv_size;
    float amt = mix_amount / 100.0;

    // spiral of taps, Radius is in px on a 2048 px long side (as in Photoshop)
    float R = max(1.0, glow_radius) * max(sz.x, sz.y) / 2048.0;
    float spread = lerp(2.2, 0.7, glow_falloff / 100.0);
    // a per-pixel turn and step of the spiral turns its gaps into fine, even grain
    float2 pp = floor(uv * sz);
    float rot = lab_hash(pp) * 6.2832;
    float jit = lab_hash(pp + float2(17.0, 59.0));
    // Taps are spread evenly over the radius and weighted to the Falloff curve, and each
    // tap reads two points across its own patch: much less grain at the outer edge (1.0.1).
    float3 g = float3(0.0, 0.0, 0.0);
    float wsum = 0.0;
    // Quality: 48, 96 or 192 taps (more taps = finer grain, more GPU)
    int taps = quality == 0 ? 48 : (quality == 2 ? 192 : 96);
    float ftaps = float(taps);
    float ex = min(spread, 1.0);
    for (int i = 0; i < 192; i++) {
        if (i >= taps) break;
        float fi = float(i);
        float t = (fi + jit) / ftaps;
        float d = R * pow(t, ex);
        float w = pow(max(t, 0.5 / ftaps), ex / spread - 1.0);
        float a = fi * 2.39996 + rot;
        float2 dir = float2(cos(a), sin(a));
        float2 tng = float2(-dir.y, dir.x) * (0.8 * d / sqrt(ftaps));
        g += 0.5 * (lab_bright(uv + (dir * d + tng) / sz) + lab_bright(uv + (dir * d - tng) / sz)) * w;
        wsum += w;
    }
    g += lab_bright(uv) * 0.5 * wsum / ftaps;
    wsum *= 1.0 + 0.5 / ftaps;
    float pulse_k = 1.0 + pulse / 100.0 * 0.6 * sin(elapsed_time * (0.5 + pulse_speed / 100.0 * 5.0));
    float k = clamp(glow_strength, 0.0, 500.0) / 100.0 * 3.0 * pulse_k;
    g = g / wsum * k;

    // lens streaks from the brightest lights only
    if (streak_dir > 0 && streak_strength > 0.0) {
        float len = max(2.0, streak_length / 100.0 * max(sz.x, sz.y) * 0.5);
        float3 s = float3(0.0, 0.0, 0.0);
        if (streak_dir == 1 || streak_dir == 3) s += lab_streak(uv, float2(1.0 / sz.x, 0.0), len, jit);
        if (streak_dir == 2 || streak_dir == 3) s += lab_streak(uv, float2(0.0, 1.0 / sz.y), len, jit);
        if (streak_color == 0) s = (s.r + s.g + s.b) / 3.0 * float3(0.45, 0.75, 1.8);
        g += s * streak_strength / 100.0 * 6.0 * k;
    }

    // grain inside the glow
    float gn = lab_hash(floor(uv * sz) + frac(elapsed_time * 3.7) * 61.0) * 2.0 - 1.0;
    g += gn * grain_amt / 100.0 * 0.12 * min(1.0, (g.r + g.g + g.b) * 2.0);

    // add as light with a soft shoulder over the (optionally darkened) picture
    float fd = 1.0 - saturate(darken / 100.0) * src.a;
    float3 base = lab_lin(src.rgb * src.a * fd);
    float3 lit = base + max(g, float3(0.0, 0.0, 0.0));
    float3 o = lab_tosrgb(max(base, float3(lab_shoulder1(lit.r), lab_shoulder1(lit.g), lab_shoulder1(lit.b))));
    float oa = max(src.a, saturate(max(o.r, max(o.g, o.b))));
    float3 orgb = o / max(oa, 0.0001);
    return lerp(src, float4(orgb, oa), amt);
}
