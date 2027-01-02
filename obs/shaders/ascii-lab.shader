// ASCII Lab 1.4.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, AL-11.
// The picture as characters, every character its own colour: tone, across, centre, photo or palette.
// Made by tools/build-obs.js from obs/src: edit those, not this file.

uniform float mix_amount<
    string label = "Mix";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int glyphs<
    string label = "Characters";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Classic";
    int option_1_value = 1;
    string option_1_label = "Dense";
    int option_2_value = 2;
    string option_2_label = "Digits";
    int option_3_value = 3;
    string option_3_label = "Binary";
    int option_4_value = 4;
    string option_4_label = "Blocks";
> = 1;
uniform float ascii_cell<
    string label = "Size";
    string widget_type = "slider";
    float minimum = 8.0;
    float maximum = 64.0;
    float step = 1.0;
> = 20.0;
uniform float ascii_edge<
    string label = "Edge glyphs";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 25.0;
uniform float brighten<
    string label = "Brighten";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 40.0;
uniform float tone_contrast<
    string label = "Contrast";
    string widget_type = "slider";
    float minimum = -100.0;
    float maximum = 100.0;
    float step = 1.0;
> = 10.0;
uniform float density<
    string label = "Density";
    string widget_type = "slider";
    float minimum = -100.0;
    float maximum = 100.0;
    float step = 1.0;
> = 25.0;
uniform float headroom<
    string label = "Headroom";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 50.0;
    float step = 1.0;
> = 12.0;
uniform int invert_on<
    string label = "Invert";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform int driver<
    string label = "Colour by";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Tone";
    int option_1_value = 1;
    string option_1_label = "Across";
    int option_2_value = 2;
    string option_2_label = "Centre";
    int option_3_value = 3;
    string option_3_label = "Random";
    int option_4_value = 4;
    string option_4_label = "Photo";
    int option_5_value = 5;
    string option_5_label = "Palette";
> = 0;
uniform float4 gc1<
    string label = "Colour 1";
> = {0.1843, 0.5608, 0, 1};
uniform float4 gc2<
    string label = "Colour 2";
> = {0.3725, 0.7804, 0.051, 1};
uniform float4 gc3<
    string label = "Colour 3";
> = {0.549, 1, 0.102, 1};
uniform float4 gc4<
    string label = "Colour 4";
> = {0.9569, 1, 0.8157, 1};
uniform float gp1<
    string label = "Colour 1 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float gp2<
    string label = "Colour 2 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 33.0;
uniform float gp3<
    string label = "Colour 3 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 55.0;
uniform float gp4<
    string label = "Colour 4 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int driver2<
    string label = "Mix in";
    string widget_type = "select";
    int option_0_value = -1;
    string option_0_label = "Nothing";
    int option_1_value = 0;
    string option_1_label = "Tone";
    int option_2_value = 1;
    string option_2_label = "Across";
    int option_3_value = 2;
    string option_3_label = "Centre";
    int option_4_value = 3;
    string option_4_label = "Random";
> = -1;
uniform float map_mix<
    string label = "Mix amount";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float map_angle<
    string label = "Angle";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 360.0;
    float step = 1.0;
> = 0.0;
uniform float map_cx<
    string label = "Centre X";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float map_cy<
    string label = "Centre Y";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float map_seed<
    string label = "Colour seed";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 99.0;
    float step = 1.0;
> = 1.0;
uniform float boost<
    string label = "Colour boost";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float map_contrast<
    string label = "Map contrast";
    string widget_type = "slider";
    float minimum = -100.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float steps<
    string label = "Steps";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 12.0;
    float step = 1.0;
> = 0.0;
uniform int reverse_on<
    string label = "Reverse";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform int paper<
    string label = "Paper";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Black";
    int option_1_value = 1;
    string option_1_label = "White";
    int option_2_value = 2;
    string option_2_label = "Colour";
    int option_3_value = 3;
    string option_3_label = "None";
    int option_4_value = 4;
    string option_4_label = "Photo";
> = 0;
uniform float4 paper_col<
    string label = "Paper colour";
> = {0.0196, 0.0157, 0.0471, 1};
uniform float glow<
    string label = "Glow";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 35.0;
uniform float fill<
    string label = "Background characters";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 30.0;
uniform float boil<
    string label = "Glyph boil";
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


// ---- ASCII Lab body (live port of plugins/ascii-lab/js/engine.js) ----
// The picture as characters from the Photoshop 5x7 font, every character one colour.
// One pass per frame: each cell reads its own brightness (5 samples), picks a glyph from
// the chosen set light -> dark, then a colour from the gradient by the Colour by driver.
// Glow and Background characters read the 3 x 3 neighbouring cells.
// Live only: installed fonts, Phrase and Poem need Photoshop or Lab Studio.

float lab_hash(float2 p)
{
    p += lab_seed_off();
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
    float4 s = lab_img((clamp(px, float2(0.0, 0.0), uv_size - 1.0) + 0.5) / uv_size);
    // Brighten stands in for Photoshop's Auto Tone (a live filter can't read the whole frame's levels)
    float3 c = 1.0 - pow(max(1.0 - s.rgb, float3(0.0, 0.0, 0.0)), float3(1.0, 1.0, 1.0) * (1.0 + brighten / 100.0 * 2.0));
    return c * s.a;
}

float lab_glyph_bit(int set, int idx, float2 g)
{
    float2 G[17];
    int n = 1;
    if (set == 0) {
        n = 10;
        G[0] = float2(0.0, 0.0); G[1] = float2(0.0, 6336.0); G[2] = float2(1015808.0, 0.0); G[3] = float2(6336.0, 198.0);
        G[4] = float2(1020032.0, 132.0); G[5] = float2(31744.0, 31.0); G[6] = float2(139891.0, 26402.0); G[7] = float2(1030816.0, 686.0);
        G[8] = float2(359754.0, 10591.0); G[9] = float2(718382.0, 14397.0);
    }
    else if (set == 1) {
        n = 17;
        G[0] = float2(0.0, 0.0); G[1] = float2(0.0, 6336.0); G[2] = float2(0.0, 2182.0); G[3] = float2(135300.0, 4100.0);
        G[4] = float2(139792.0, 1058.0); G[5] = float2(6336.0, 198.0); G[6] = float2(6336.0, 2182.0); G[7] = float2(135364.0, 14468.0);
        G[8] = float2(135310.0, 14468.0); G[9] = float2(33825.0, 31777.0); G[10] = float2(34350.0, 14881.0); G[11] = float2(575022.0, 14897.0);
        G[12] = float2(951854.0, 14897.0); G[13] = float2(476718.0, 14897.0); G[14] = float2(714286.0, 14899.0); G[15] = float2(718382.0, 14397.0);
        G[16] = float2(359754.0, 10591.0);
    }
    else if (set == 2) {
        n = 11;
        G[0] = float2(0.0, 0.0); G[1] = float2(135364.0, 14468.0); G[2] = float2(139807.0, 2114.0); G[3] = float2(279086.0, 31812.0);
        G[4] = float2(410158.0, 14896.0); G[5] = float2(305544.0, 8479.0); G[6] = float2(492620.0, 14897.0); G[7] = float2(1001006.0, 6416.0);
        G[8] = float2(539711.0, 14896.0); G[9] = float2(476718.0, 14897.0); G[10] = float2(714286.0, 14899.0);
    }
    else if (set == 3) {
        n = 3;
        G[0] = float2(0.0, 0.0); G[1] = float2(135364.0, 14468.0); G[2] = float2(714286.0, 14899.0);
    }
    else if (set == 4) {
        n = 9;
        G[0] = float2(0.0, 0.0); G[1] = float2(17.0, 17.0); G[2] = float2(5141.0, 4117.0); G[3] = float2(21589.0, 21525.0);
        G[4] = float2(349525.0, 21845.0); G[5] = float2(357719.0, 30039.0); G[6] = float2(359775.0, 32095.0); G[7] = float2(491391.0, 32639.0);
        G[8] = float2(1048575.0, 32767.0);
    }
    else if (set == 5) {
        n = 5;
        G[0] = float2(492607.0, 1057.0); G[1] = float2(509487.0, 17701.0); G[2] = float2(1033774.0, 17969.0); G[3] = float2(841329.0, 17969.0);
        G[4] = float2(103729.0, 17701.0);
    }
    else if (set == 6) {
        n = 4;
        G[0] = float2(1015808.0, 0.0); G[1] = float2(133153.0, 16904.0); G[2] = float2(135300.0, 4228.0); G[3] = float2(139792.0, 1058.0);
    }
    if (g.x < 0.0 || g.y < 0.0 || g.x > 4.5 || g.y > 6.5) return 0.0;
    float bit = g.y * 5.0 + g.x;
    float v = G[idx].x;
    if (g.y > 3.5) { v = G[idx].y; bit -= 20.0; }
    return fmod(floor(v / exp2(bit)), 2.0);
}

int lab_glyph_count(int set)
{
    if (set == 0) return 10;
    if (set == 1) return 17;
    if (set == 2) return 11;
    if (set == 3) return 3;
    if (set == 4) return 9;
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
        float r = lab_hash(cell + floor(lab_time() * (1.0 + boil / 10.0)));
        if (r < boil / 300.0) t = saturate(t + (lab_hash(cell * 1.7 + floor(lab_time() * 7.0)) - 0.5) * 0.5);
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

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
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
