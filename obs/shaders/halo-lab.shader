// Halo Lab 1.4.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, MG-04.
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
uniform int motion_on<
    string label = "Animate";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float mo_speed<
    string label = "Speed %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 400.0;
    float step = 1.0;
> = 100.0;
uniform float mo_loop<
    string label = "Loop (frames)";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 600.0;
    float step = 1.0;
> = 0.0;
uniform float mo_seed<
    string label = "Seed";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 999.0;
    float step = 1.0;
> = 0.0;
uniform int mo_boil<
    string label = "Boil";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "Every frame";
    int option_2_value = 2;
    string option_2_label = "On 2s";
    int option_3_value = 3;
    string option_3_label = "On 3s";
    int option_4_value = 4;
    string option_4_label = "On 4s";
    int option_5_value = 6;
    string option_5_label = "On 6s";
    int option_6_value = 12;
    string option_6_label = "On 12s";
> = 0;
uniform int mo_hold<
    string label = "Frame hold";
    string widget_type = "select";
    int option_0_value = 1;
    string option_0_label = "Off";
    int option_1_value = 2;
    string option_1_label = "On 2s";
    int option_2_value = 3;
    string option_2_label = "On 3s";
    int option_3_value = 4;
    string option_3_label = "On 4s";
    int option_4_value = 6;
    string option_4_label = "On 6s";
    int option_5_value = 12;
    string option_5_label = "On 12s";
> = 1;
uniform float mo_drift_x<
    string label = "Drift X px/s";
    string widget_type = "slider";
    float minimum = -500.0;
    float maximum = 500.0;
    float step = 1.0;
> = 0.0;
uniform float mo_drift_y<
    string label = "Drift Y px/s";
    string widget_type = "slider";
    float minimum = -500.0;
    float maximum = 500.0;
    float step = 1.0;
> = 0.0;
uniform float mo_spin<
    string label = "Spin deg/s";
    string widget_type = "slider";
    float minimum = -360.0;
    float maximum = 360.0;
    float step = 1.0;
> = 0.0;
uniform float mo_pulse<
    string label = "Pulse %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float mo_pulse_rate<
    string label = "Pulse rate Hz";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 10.0;
    float step = 0.05;
> = 1.0;
uniform float mo_tempo<
    string label = "Tempo BPM";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 300.0;
    float step = 0.1;
> = 0.0;
uniform float mo_beat_shift<
    string label = "Beat shift %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform int mo_pulse_shape<
    string label = "Pulse shape";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Sine";
    int option_1_value = 1;
    string option_1_label = "Breathe";
    int option_2_value = 2;
    string option_2_label = "Heart";
    int option_3_value = 3;
    string option_3_label = "Beat";
    int option_4_value = 4;
    string option_4_label = "Build";
    int option_5_value = 5;
    string option_5_label = "Blink";
> = 0;
uniform float mo_flicker<
    string label = "Flicker %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float mo_flicker_rate<
    string label = "Flicker rate Hz";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 30.0;
    float step = 0.1;
> = 12.0;
uniform float mo_jitter<
    string label = "Jitter px";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 50.0;
    float step = 0.5;
> = 0.0;
uniform float mo_jitter_rate<
    string label = "Jitter rate Hz";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 30.0;
    float step = 0.1;
> = 12.0;
uniform float mo_smooth<
    string label = "Smoothness %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float mo_sweep<
    string label = "Sweep %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float mo_sweep_speed<
    string label = "Passes/s";
    string widget_type = "slider";
    float minimum = -4.0;
    float maximum = 4.0;
    float step = 0.01;
> = 0.25;
uniform float mo_sweep_width<
    string label = "Width %";
    string widget_type = "slider";
    float minimum = 5.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float mo_reveal<
    string label = "Reveal %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int mo_reveal_mode<
    string label = "Reveal mode";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Fade";
    int option_1_value = 1;
    string option_1_label = "Wipe";
    int option_2_value = 2;
    string option_2_label = "Dissolve";
    int option_3_value = 3;
    string option_3_label = "Scan";
    int option_4_value = 4;
    string option_4_label = "Iris";
    int option_5_value = 5;
    string option_5_label = "Brights";
    int option_6_value = 6;
    string option_6_label = "Clouds";
    int option_7_value = 7;
    string option_7_label = "Blocks";
> = 0;
uniform float mo_reveal_angle<
    string label = "Wipe angle";
    string widget_type = "slider";
    float minimum = -180.0;
    float maximum = 180.0;
    float step = 1.0;
> = 0.0;
uniform float mo_reveal_soft<
    string label = "Softness %";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 4.0;
uniform float mo_fps<
    string label = "Frame rate";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 240.0;
    float step = 0.001;
> = 30.0;

// ---- Lab Motion (1.4): the After Effects Motion groups, live in OBS ----
// Same controls and maths as ae/core/motion.h. tools/build-obs.js puts the part above
// @ENTRY@ before each effect body and the part below it after, and in the body turns
// elapsed_time into lab_time(), image.Sample(textureSampler, x) into lab_img(x),
// lab_hash into a seeded one and the body's mainImage into lab_effect.
// Animate off = the effect exactly as before.

float mo_fps_v() { return max(mo_fps, 1.0); }

// comp seconds, wrapped to the loop (Loop counts frames)
float mo_comp_time()
{
    float t = elapsed_time;
    if (mo_loop > 0.0) {
        float L = mo_loop / mo_fps_v();
        t = t - floor(t / L) * L;
    }
    if (mo_hold > 1) {                       // Frame hold: the motion steps, the picture keeps running
        float n = float(mo_hold) / mo_fps_v();
        t = floor(t / n + 0.001) * n;
    }
    return t;
}

// effective seconds: Speed applied. Each tool's own live parts run on this too.
float lab_time()
{
    if (motion_on == 0) return elapsed_time;
    return mo_comp_time() * mo_speed / 100.0;
}

float mo_loop_sec() { return mo_loop > 0.0 ? mo_loop / mo_fps_v() * mo_speed / 100.0 : 0.0; }

// cycles done by a motion of hz; whole cycles per loop when looping
float mo_cycles(float hz)
{
    float L = mo_loop_sec();
    if (L > 0.0) {
        float k = floor(hz * L + 0.5);
        if (k == 0.0) k = sign(hz);          // never none: a slow pulse still turns once
        return k / L * lab_time();
    }
    return hz * lab_time();
}

float mo_hash3(float3 q)
{
    float3 p3 = frac(q * float3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

// random 0..1 for a whole tick
float mo_rnd(float tick, float salt)
{
    return mo_hash3(float3(tick - floor(tick / 4093.0) * 4093.0, salt, mo_seed + 101.0));
}

// random 0..1 that steps hz times a second, or glides from value to value (Smoothness)
float mo_noise(float hz, float salt)
{
    float x = mo_cycles(hz);
    float i = floor(x);
    float n = 0.0;                           // steps in a loop: the last one glides into the first
    if (mo_loop_sec() > 0.0) n = max(1.0, abs(floor(hz * mo_loop_sec() + 0.5)));
    float b = mo_rnd(n > 0.0 ? i - floor(i / n) * n : i, salt);
    if (mo_smooth <= 0.0) return b;
    float s = min(1.0, mo_smooth / 100.0);
    float t = saturate((x - i - (1.0 - s)) / s);
    float ia = i - 1.0;
    float ic = i + 1.0;
    float id = i + 2.0;
    if (n > 0.0) {
        ia = ia - floor(ia / n) * n;
        ic = ic - floor(ic / n) * n;
        id = id - floor(id / n) * n;
    }
    float a = mo_rnd(ia, salt);
    float c = mo_rnd(ic, salt);
    float d = mo_rnd(id, salt);
    return b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
}

// Pulse shape: one swing, -1..1 (Heartbeat and Beat rest at -0.5 and hit 1). Tempo counts Pulse in beats.
float mo_bump(float p, float at, float w)
{
    float d = p - at;
    d = d - floor(d + 0.5);
    return exp(-d * d / (2.0 * w * w));
}
float mo_wave()
{
    float x = mo_cycles(mo_pulse_rate * (mo_tempo > 0.0 ? mo_tempo / 60.0 : 1.0)) + mo_beat_shift / 100.0;
    float p = x - floor(x);
    if (mo_pulse_shape == 1) return (exp(sin(6.2831853 * (p - 0.25))) - 0.36787944) / 1.1752012 - 1.0;
    if (mo_pulse_shape == 2) return 1.5 * min(1.0, mo_bump(p, 0.12, 0.045) + 0.6 * mo_bump(p, 0.34, 0.06)) - 0.5;
    if (mo_pulse_shape == 3) return 1.5 * (p < 0.04 ? p / 0.04 : pow(max(0.0, 1.0 - (p - 0.04) / 0.96), 3.0)) - 0.5;
    if (mo_pulse_shape == 4) return p < 0.94 ? p / 0.94 * 2.0 - 1.0 : 1.0 - 2.0 * smoothstep(0.0, 1.0, (p - 0.94) / 0.06);
    if (mo_pulse_shape == 5) return p < 0.5 ? 1.0 : -1.0;
    return sin(6.2831853 * p);
}

// Seed and Boil: an offset added to the effect's own random numbers
float2 lab_seed_off()
{
    if (motion_on == 0) return float2(0.0, 0.0);
    float tick = 0.0;
    if (mo_boil > 0) {
        float fr = floor(mo_comp_time() * mo_fps_v() + 0.001);
        tick = floor(fr / float(mo_boil));
        tick = tick - floor(tick / 997.0) * 997.0;
    }
    return float2(mo_seed * 7.13 + tick * 13.7, mo_seed * 3.71 + tick * 5.3);
}

// Drift + Spin move the effect's pattern; the picture stays still
float2 mo_drift_px()
{
    float ref = uv_size.y / 1080.0;
    return float2(mo_drift_x, mo_drift_y) * lab_time() * ref;
}
float mo_spin_rad()
{
    float L = mo_loop_sec();
    float s = mo_spin;
    if (L > 0.0) s = floor(mo_spin * L / 360.0 + 0.5) * 360.0 / L;
    return s * lab_time() * 0.0174532925;
}
bool mo_moving() { return motion_on != 0 && (mo_drift_x != 0.0 || mo_drift_y != 0.0 || mo_spin != 0.0); }

// output point -> point in pattern space
float2 lab_fwd(float2 uv)
{
    if (!mo_moving()) return uv;
    float a = mo_spin_rad();
    float ca = cos(a);
    float sa = sin(a);
    float2 c = uv_size * 0.5;
    float2 p = uv * uv_size - c;
    float2 q = float2(p.x * ca - p.y * sa, p.x * sa + p.y * ca) + c - mo_drift_px();
    return q / uv_size;
}
// pattern space -> picture point (the inverse), used for every read of the picture
float2 lab_inv(float2 uv)
{
    if (!mo_moving()) return uv;
    float a = mo_spin_rad();
    float ca = cos(a);
    float sa = sin(a);
    float2 c = uv_size * 0.5;
    float2 q = uv * uv_size + mo_drift_px() - c;
    float2 p = float2(q.x * ca + q.y * sa, -q.x * sa + q.y * ca) + c;
    return p / uv_size;
}
float4 lab_img(float2 uv)
{
    return image.Sample(textureSampler, lab_inv(uv));
}

// soft noise, about 0..1, for the Clouds reveal
float mo_val(float2 x, float salt)
{
    float2 i = floor(x);
    float2 f = x - i;
    f = f * f * (3.0 - 2.0 * f);
    float a = mo_hash3(float3(i, salt));
    float b = mo_hash3(float3(i + float2(1.0, 0.0), salt));
    float c = mo_hash3(float3(i + float2(0.0, 1.0), salt));
    float d = mo_hash3(float3(i + float2(1.0, 1.0), salt));
    return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}
float mo_clouds(float2 x)
{
    float v = 0.55 * mo_val(x + 37.0, 311.0 + mo_seed) + 0.275 * mo_val(x * 2.03 + 91.0, 328.0 + mo_seed);
    v += 0.1375 * mo_val(x * 4.12 + 17.0, 345.0 + mo_seed) + 0.069 * mo_val(x * 8.37 + 53.0, 362.0 + mo_seed);
    return saturate((v - 0.22) / 0.6);
}
// soft-edged reveal: in where t is below the amount
float mo_edge(float a, float t)
{
    float soft = max(0.002, mo_reveal_soft / 100.0);
    return saturate((a * (1.0 + soft) - t) / soft);
}


// ---- Halo Lab body (port of plugins/mobglow/js/engine.js) ----
// One pass: bright pass with a soft knee in linear light, spread over a spiral of
// taps from tight to wide (Falloff sets the mix), optional lens streaks, added as
// light with a soft shoulder. Photoshop measures the picture's brightest lights
// first; a live filter can't, so here the reference level is fixed at white.

float lab_hash(float2 p)
{
    p += lab_seed_off();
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
    float4 s = lab_img(uv);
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

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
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
    float pulse_k = 1.0 + pulse / 100.0 * 0.6 * sin(lab_time() * (0.5 + pulse_speed / 100.0 * 5.0));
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
    float gn = lab_hash(floor(uv * sz) + frac(lab_time() * 3.7) * 61.0) * 2.0 - 1.0;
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



// Jitter shakes the effect, Pulse + Flicker change its brightness, Reveal and Sweep mix it in.
float4 mainImage(VertData v_in) : TARGET
{
    if (motion_on == 0) return lab_effect(v_in);
    float2 uv = v_in.uv;
    float ref = uv_size.y / 1080.0;
    float2 j = float2(0.0, 0.0);
    if (mo_jitter > 0.0) {
        float2 r = float2(mo_noise(mo_jitter_rate, 3.0), mo_noise(mo_jitter_rate, 5.0)) * 2.0 - 1.0;
        j = r * mo_jitter * ref;
        if (mo_smooth <= 0.0) j = floor(j + 0.5);
        j = j / uv_size;
    }
    VertData v2 = v_in;
    v2.uv = lab_fwd(uv - j);
    float4 fx = lab_effect(v2);

    float g = 1.0;
    if (mo_pulse > 0.0) g *= 1.0 + mo_pulse / 100.0 * 0.5 * mo_wave();
    if (mo_flicker > 0.0) {
        float r = min(1.0, mo_noise(mo_flicker_rate, 7.0));
        if (r > 0.5) g *= 1.0 - mo_flicker / 100.0 * (r - 0.5) * 2.0;
    }
    fx.rgb = saturate(fx.rgb * g);

    float a = saturate(mo_reveal / 100.0);
    float sweep = saturate(mo_sweep / 100.0);
    if (a >= 1.0 && sweep <= 0.0) return fx;
    float4 src = image.Sample(textureSampler, uv);
    float ang = mo_reveal_angle * 0.0174532925;
    float2 dir = float2(cos(ang), sin(ang));
    float2 px = (uv - 0.5) * uv_size;
    float along = dot(px, dir) / (abs(dir.x) * uv_size.x + abs(dir.y) * uv_size.y) + 0.5;
    float k = 1.0;
    if (a < 1.0) {
        k = a;
        if (mo_reveal_mode == 1) k = mo_edge(a, along);
        else if (mo_reveal_mode == 2) k = mo_hash3(float3(floor(uv * uv_size / max(1.0, 2.0 * ref)), 77.0 + mo_seed)) < a ? 1.0 : 0.0;
        else if (mo_reveal_mode == 3) k = mo_edge(a, uv.y);
        else if (mo_reveal_mode == 4) k = mo_edge(a, length(px) / (length(uv_size) * 0.5));
        else if (mo_reveal_mode == 5) k = mo_edge(a, 1.0 - dot(src.rgb, float3(0.299, 0.587, 0.114)));
        else if (mo_reveal_mode == 6) k = a <= 0.0 ? 0.0 : mo_edge(a, mo_clouds(px / (260.0 * ref)));
        else if (mo_reveal_mode == 7) k = mo_edge(a, mo_hash3(float3(floor(uv * uv_size / max(1.0, 48.0 * ref)), 91.0 + mo_seed)));
    }
    if (sweep > 0.0) {                       // a band that leaves on one side as it enters on the other
        float d = along - mo_cycles(mo_sweep_speed);
        d = abs(d - floor(d + 0.5));
        float hw = max(0.02, mo_sweep_width / 100.0) * 0.5;
        k = k * (1.0 - sweep * (1.0 - (d < hw ? 0.5 + 0.5 * cos(3.14159265 * d / hw) : 0.0)));
    }
    return lerp(src, fx, k);
}
