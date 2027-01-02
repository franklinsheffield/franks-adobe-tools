// Chroma Lab 1.4.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, CT-02.
// Liquid chrome from the picture: tone bands through a metal gradient, relief light, shine and bloom.
// Made by tools/build-obs.js from obs/src: edit those, not this file.

uniform float mix_amount<
    string label = "Mix";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int lab_quality<
    string label = "Quality";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Fast";
    int option_1_value = 1;
    string option_1_label = "Balanced";
    int option_2_value = 2;
    string option_2_label = "High";
> = 1;
uniform int surface<
    string label = "Surface";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Classic";
    int option_1_value = 1;
    string option_1_label = "Photo";
> = 0;
uniform int reflect_mode<
    string label = "Reflect";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Gradient";
    int option_1_value = 1;
    string option_1_label = "Horizon";
> = 0;
uniform float4 mc1<
    string label = "Metal 1";
> = {0.0392, 0.0471, 0.0627, 1};
uniform float4 mc2<
    string label = "Metal 2";
> = {0.3529, 0.3843, 0.4392, 1};
uniform float4 mc3<
    string label = "Metal 3";
> = {0.9569, 0.9686, 0.9804, 1};
uniform float4 mc4<
    string label = "Metal 4";
> = {0.7529, 0.7765, 0.8078, 1};
uniform float4 mc5<
    string label = "Metal 5";
> = {0.549, 0.5843, 0.6392, 1};
uniform float4 mc6<
    string label = "Metal 6";
> = {1, 1, 1, 1};
uniform float mp1<
    string label = "Metal 1 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float mp2<
    string label = "Metal 2 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 30.0;
uniform float mp3<
    string label = "Metal 3 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 55.0;
uniform float mp4<
    string label = "Metal 4 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 62.0;
uniform float mp5<
    string label = "Metal 5 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 70.0;
uniform float mp6<
    string label = "Metal 6 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int invert_on<
    string label = "Invert";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float tone_blur<
    string label = "Blur";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 20.0;
    float step = 0.5;
> = 2.0;
uniform float tone_contrast<
    string label = "Contrast";
    string widget_type = "slider";
    float minimum = 20.0;
    float maximum = 300.0;
    float step = 1.0;
> = 140.0;
uniform float tone_mid<
    string label = "Midpoint";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float band_count<
    string label = "Bands";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 10.0;
    float step = 1.0;
> = 3.0;
uniform float band_phase<
    string label = "Phase";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 360.0;
    float step = 1.0;
> = 0.0;
uniform int band_shape<
    string label = "Shape";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Sine";
    int option_1_value = 1;
    string option_1_label = "Triangle";
    int option_2_value = 2;
    string option_2_label = "Hard";
> = 0;
uniform float band_soft<
    string label = "Softness";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float band_mix<
    string label = "Band mix";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 60.0;
uniform float relief_depth<
    string label = "Depth";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 45.0;
uniform float light_angle<
    string label = "Light angle";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 360.0;
    float step = 1.0;
> = 135.0;
uniform float gloss<
    string label = "Gloss";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 40.0;
uniform float spec<
    string label = "Shine";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 60.0;
uniform float relief_soft<
    string label = "Softness";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 20.0;
    float step = 0.5;
> = 3.0;
uniform float horizon<
    string label = "Horizon";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 52.0;
uniform float wave<
    string label = "Wave";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 35.0;
uniform float wave_size<
    string label = "Wave size";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 40.0;
uniform float4 sc1<
    string label = "Sky 1";
> = {1, 1, 1, 1};
uniform float4 sc2<
    string label = "Sky 2";
> = {0.749, 0.851, 1, 1};
uniform float4 sc3<
    string label = "Sky 3";
> = {0.498, 0.6588, 0.9098, 1};
uniform float sp1<
    string label = "Sky 1 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float sp2<
    string label = "Sky 2 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 55.0;
uniform float sp3<
    string label = "Sky 3 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float4 gc1<
    string label = "Ground 1";
> = {0.2275, 0.1412, 0.0941, 1};
uniform float4 gc2<
    string label = "Ground 2";
> = {0.7216, 0.4157, 0.2353, 1};
uniform float4 gc3<
    string label = "Ground 3";
> = {0.8627, 0.6824, 0.549, 1};
uniform float4 gc4<
    string label = "Ground 4";
> = {1, 0.9451, 0.8627, 1};
uniform float gp1<
    string label = "Ground 1 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float gp2<
    string label = "Ground 2 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 45.0;
uniform float gp3<
    string label = "Ground 3 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 73.0;
uniform float gp4<
    string label = "Ground 4 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float bloom<
    string label = "Bloom";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 20.0;
uniform float grain<
    string label = "Grain";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform int grain_live<
    string label = "Grain motion";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Still";
    int option_1_value = 1;
    string option_1_label = "Live";
> = 0;
uniform float shimmer<
    string label = "Band shimmer";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float wave_drift<
    string label = "Horizon drift";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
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


// ---- Chroma Lab body (port of plugins/chrometone/js/engine.js: classic + Photo Chrome) ----
// Liquid metal from the picture's brightness: blur, tone curve, bands, metal gradient,
// relief lighting with a specular shine, bloom and grain. Photo surface = Photo Chrome
// (the photo's own relief reflects a gradient or a sky / ground horizon).
// Live differences: the relief is lit from the blurred tone (Photoshop blurs the toned
// picture again), bloom is a small spread around each pixel, and the shape looks that
// need a cut-out (Retro, Desert and Subject chrome) stay in Photoshop.

float lab_hash(float2 p)
{
    p += lab_seed_off();
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float lab_lum(float2 px)
{
    float4 s = lab_img((px + 0.5) / uv_size);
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
    return band_phase / 360.0 + lab_time() * shimmer / 100.0 * 0.25;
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

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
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
            float xx = uv.x * freq + lab_time() * wave_drift / 100.0 * 0.5;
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
    if (grain > 0.0) col += (lab_hash(px + frac(lab_time() * 0.37) * 97.0 * float(grain_live)) * 2.0 - 1.0) * grain / 100.0 * 40.0 / 255.0;
    col = 1.0 - (1.0 - saturate(col)) * (1.0 - S);
    return float4(lerp(src.rgb, col, mix_amount / 100.0), src.a);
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
