// Scanline Lab 1.4.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, CRT-06.
// Old CRT tube: scanlines, phosphor mask, curved glass, bloom, rolling band.
// Made by tools/build-obs.js from obs/src: edit those, not this file.

uniform float mix_amount<
    string label = "Mix";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float line_count<
    string label = "Lines";
    string widget_type = "slider";
    float minimum = 60.0;
    float maximum = 1200.0;
    float step = 1.0;
> = 240.0;
uniform float conv_x<
    string label = "Converge X";
    string widget_type = "slider";
    float minimum = -8.0;
    float maximum = 8.0;
    float step = 0.1;
> = 1.0;
uniform float conv_y<
    string label = "Converge Y";
    string widget_type = "slider";
    float minimum = -8.0;
    float maximum = 8.0;
    float step = 0.1;
> = 0.0;
uniform int mask_type<
    string label = "Mask";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "None";
    int option_1_value = 1;
    string option_1_label = "Grille";
    int option_2_value = 2;
    string option_2_label = "Shadow";
    int option_3_value = 3;
    string option_3_label = "Slot";
> = 1;
uniform float mask_scale<
    string label = "Mask size";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 6.0;
    float step = 0.5;
> = 1.0;
uniform float mask_strength<
    string label = "Mask strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 45.0;
uniform float scan_strength<
    string label = "Scan strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 55.0;
uniform float scan_width<
    string label = "Beam width";
    string widget_type = "slider";
    float minimum = 10.0;
    float maximum = 100.0;
    float step = 1.0;
> = 45.0;
uniform float tube_bloom<
    string label = "Bloom";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 35.0;
uniform float tube_curve<
    string label = "Curve";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 25.0;
uniform float tube_corner<
    string label = "Corners";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 30.0;
uniform float tube_vignette<
    string label = "Vignette";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 35.0;
uniform float noise_amt<
    string label = "Noise";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 6.0;
uniform float roll_pos<
    string label = "Band position";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 30.0;
uniform float roll_strength<
    string label = "Band strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float roll_speed<
    string label = "Band speed";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float flicker<
    string label = "Flicker";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float brightness<
    string label = "Brightness";
    string widget_type = "slider";
    float minimum = 50.0;
    float maximum = 200.0;
    float step = 1.0;
> = 115.0;
uniform float contrast<
    string label = "Contrast";
    string widget_type = "slider";
    float minimum = 50.0;
    float maximum = 200.0;
    float step = 1.0;
> = 105.0;
uniform int tint_mode<
    string label = "Phosphor";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Colour";
    int option_1_value = 1;
    string option_1_label = "Green";
    int option_2_value = 2;
    string option_2_label = "Amber";
    int option_3_value = 3;
    string option_3_label = "White";
> = 0;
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


// ---- Scanline Lab body (port of plugins/crt-phaser/js/engine.js, classic tube) ----
// One pass: virtual scanlines, RGB convergence, phosphor mask, beam profile,
// bloom, barrel curve, rounded corners, vignette, noise, rolling band.

float lab_hash(float2 p)
{
    p += lab_seed_off();
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float3 lab_src(float2 uv)
{
    return lab_img(clamp(uv, float2(0.0, 0.0), float2(1.0, 1.0))).rgb;
}

// one virtual scanline holds the average of the source rows it covers
float3 lab_line(float2 uv)
{
    float dy = 1.0 / line_count;
    float y0 = floor(uv.y * line_count) * dy;
    return (lab_src(float2(uv.x, y0 + dy * 0.2)) + lab_src(float2(uv.x, y0 + dy * 0.5)) + lab_src(float2(uv.x, y0 + dy * 0.8))) / 3.0;
}

float3 lab_bright(float2 uv)
{
    return max(lab_line(uv) - float3(0.588, 0.588, 0.588), float3(0.0, 0.0, 0.0)) * 1.6;
}

float lab_profile(float f, float sstr, float bw)
{
    return 1.0 - sstr * (1.0 - exp(-(f * f) / (2.0 * bw * bw * 0.09)));
}

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
    float2 sz = uv_size;
    float amt = mix_amount / 100.0;

    // barrel curve: output point -> point on the glass
    float u = uv.x * 2.0 - 1.0;
    float v = uv.y * 2.0 - 1.0;
    float r2 = u * u + v * v;
    float curv = tube_curve / 100.0 * 0.25;
    float su = u * (1.0 + curv * r2);
    float sv = v * (1.0 + curv * r2);
    if (abs(su) > 1.0 || abs(sv) > 1.0)
        return float4(lerp(src.rgb, float3(0.0, 0.0, 0.0), amt), lerp(src.a, 1.0, amt));
    float2 suv = float2(su, sv) * 0.5 + 0.5;
    suv = lab_fwd(suv);      // Motion: Drift/Spin move the lines and mask inside a still tube
    float2 px = suv * sz;

    // convergence error: red and blue beams land a little off
    float2 cv = float2(conv_x, conv_y) / sz;
    float3 c = float3(lab_line(suv + cv).r, lab_line(suv).g, lab_line(suv - cv).b);

    // bloom from the bright parts (two rings around the point)
    float bloom = tube_bloom / 100.0;
    if (bloom > 0.0) {
        float3 b = lab_bright(suv);
        for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7854;
            float2 d = float2(cos(a), sin(a)) / sz;
            b += lab_bright(suv + d * 7.0) + lab_bright(suv + d * 15.0) * 0.6;
        }
        c += b / 13.8 * bloom;
    }

    if (tint_mode == 1) c = dot(c, float3(0.299, 0.587, 0.114)) * float3(0.35, 1.08, 0.45);
    if (tint_mode == 2) c = dot(c, float3(0.299, 0.587, 0.114)) * float3(1.1, 0.72, 0.2);
    if (tint_mode == 3) c = dot(c, float3(0.299, 0.587, 0.114)) * float3(1.0, 1.0, 1.04);

    // phosphor mask
    float mstr = mask_strength / 100.0;
    if (mask_type > 0 && mstr > 0.0) {
        float col = floor(px.x / mask_scale);
        float row = floor(px.y / mask_scale);
        float ph = fmod(col, 3.0);
        if (mask_type == 2) ph = fmod(floor(col + fmod(row, 2.0) * 1.5), 3.0);
        if (mask_type == 3) {
            if (fmod(row + fmod(floor(col / 3.0), 2.0) * 2.0, 4.0) > 2.5) c *= 1.0 - mstr * 0.6;
        }
        float lo = 1.0 - mstr * 0.7;
        float hi = 1.0 + mstr * 0.35;
        c *= float3(ph < 0.5 ? hi : lo, (ph > 0.5 && ph < 1.5) ? hi : lo, ph > 1.5 ? hi : lo);
    }

    // scanline: bright beam centre, dark gap; brighter pixels make wider beams
    float lineh = sz.y / line_count;
    float f = frac(suv.y * line_count) - 0.5;
    float lum = saturate((c.r + c.g + c.b) / 3.0);
    float bw = clamp(scan_width / 100.0, 0.1, 1.0) * (0.6 + 0.4 * lum);
    float sstr = scan_strength / 100.0;
    float sl = lab_profile(f, sstr, bw);
    float vis = saturate((lineh - 1.2) / 1.6);
    if (vis < 1.0) {
        float m = 0.0;
        for (int s = 0; s < 8; s++) m += lab_profile((float(s) + 0.5) / 8.0 - 0.5, sstr, bw);
        sl = m / 8.0 + (sl - m / 8.0) * vis;
    }

    // vignette, rounded corners, noise, rolling band, flicker
    float vg = 1.0 - tube_vignette / 100.0 * pow(r2 / 2.0, 1.5) * 1.6;
    float corner = 1.0;
    float rad = tube_corner / 100.0 * 0.12 * min(sz.x, sz.y);
    float2 op = uv * sz;
    float2 q = min(op, sz - op);
    if (rad > 0.0 && q.x < rad && q.y < rad) corner = saturate(rad - length(float2(rad, rad) - q) + 1.0);
    float nz = (lab_hash(floor(op) + frac(lab_time() * 7.13) * 97.0) * 2.0 - 1.0) * noise_amt / 100.0 * 40.0 / 255.0;
    float bandy = frac(roll_pos / 100.0 + lab_time() * roll_speed / 400.0);
    float dyb = uv.y - bandy;
    float band = roll_strength / 100.0 * 0.35 * (exp(-pow(dyb * 12.0, 2.0)) + exp(-pow((dyb + 1.0) * 12.0, 2.0)) + exp(-pow((dyb - 1.0) * 12.0, 2.0)));
    float flk = 1.0 - flicker / 100.0 * 0.12 * (0.5 + 0.5 * sin(lab_time() * 47.0) * sin(lab_time() * 13.0));
    float k = vg * corner * (1.0 + band) * flk;

    float con = contrast / 100.0;
    float bri = brightness / 100.0;
    float3 o = saturate(((c * sl * k + nz) - 0.5) * con + 0.5 + (bri - 1.0) * 0.5);
    return float4(lerp(src.rgb, o, amt), lerp(src.a, 1.0, amt));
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
    v2.uv = uv - j;   // this tool moves its own pattern (lab_fwd in the body)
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
