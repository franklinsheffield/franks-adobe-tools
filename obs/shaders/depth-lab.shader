// Depth Lab 1.4.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, DT-03.
// Depth from brightness (+ floor plane), drawn as contours, terraces, relief, depth waves, heat, anaglyph or haze.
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
uniform int style<
    string label = "Style";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Contours";
    int option_1_value = 1;
    string option_1_label = "Terraces";
    int option_2_value = 2;
    string option_2_label = "Relief";
    int option_3_value = 3;
    string option_3_label = "Ridges";
    int option_4_value = 4;
    string option_4_label = "Heat";
    int option_5_value = 5;
    string option_5_label = "Anaglyph";
    int option_6_value = 6;
    string option_6_label = "Haze";
> = 1;
uniform float photo<
    string label = "Photo mix";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform int depth_view<
    string label = "Show depth";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform int depth_mode<
    string label = "Depth from";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Brightness";
    int option_1_value = 1;
    string option_1_label = "Floor + bright";
> = 0;
uniform int depth_auto<
    string label = "Auto range";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 1;
uniform float horizon<
    string label = "Horizon";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 95.0;
    float step = 1.0;
> = 45.0;
uniform float pop<
    string label = "Pop";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float depth_smooth<
    string label = "Smooth";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 20.0;
    float step = 0.5;
> = 2.0;
uniform float depth_far<
    string label = "Far";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float depth_near<
    string label = "Near";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform int depth_invert<
    string label = "Invert";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float4 dc1<
    string label = "Colour 1";
> = {0.1059, 0.1216, 0.2314, 1};
uniform float4 dc2<
    string label = "Colour 2";
> = {0.2078, 0.3137, 0.4784, 1};
uniform float4 dc3<
    string label = "Colour 3";
> = {0.3098, 0.4863, 0.6745, 1};
uniform float4 dc4<
    string label = "Colour 4";
> = {0.502, 0.6275, 0.7373, 1};
uniform float4 dc5<
    string label = "Colour 5";
> = {0.6275, 0.698, 0.7647, 1};
uniform float4 dc6<
    string label = "Colour 6";
> = {0.949, 0.9098, 0.8118, 1};
uniform float dp1<
    string label = "Colour 1 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float dp2<
    string label = "Colour 2 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 25.0;
uniform float dp3<
    string label = "Colour 3 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float dp4<
    string label = "Colour 4 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 62.0;
uniform float dp5<
    string label = "Colour 5 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 75.0;
uniform float dp6<
    string label = "Colour 6 at";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float fog<
    string label = "Fog";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float4 fog_color<
    string label = "Fog colour";
> = {0.7882, 0.8392, 0.8745, 1};
uniform float levels<
    string label = "Levels";
    string widget_type = "slider";
    float minimum = 2.0;
    float maximum = 60.0;
    float step = 1.0;
> = 12.0;
uniform float line_width<
    string label = "Width";
    string widget_type = "slider";
    float minimum = 0.5;
    float maximum = 8.0;
    float step = 0.1;
> = 2.0;
uniform float line_every<
    string label = "Every";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 5.0;
    float step = 1.0;
> = 1.0;
uniform int line_by<
    string label = "Colour by";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Solid";
    int option_1_value = 1;
    string option_1_label = "Depth";
> = 0;
uniform float4 line_color<
    string label = "Line colour";
> = {0.0667, 0.0667, 0.0667, 1};
uniform int fill_on<
    string label = "Fill";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform int index_on<
    string label = "Index lines";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 1;
uniform float light_angle<
    string label = "Light angle";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 360.0;
    float step = 1.0;
> = 135.0;
uniform float shadow<
    string label = "Shadow";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 30.0;
    float step = 1.0;
> = 6.0;
uniform float light_strength<
    string label = "Strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 60.0;
uniform float light_shine<
    string label = "Shine";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 30.0;
uniform float light_detail<
    string label = "Detail";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float ridge_spacing<
    string label = "Spacing";
    string widget_type = "slider";
    float minimum = 2.0;
    float maximum = 30.0;
    float step = 1.0;
> = 7.0;
uniform float ridge_lift<
    string label = "Lift";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 40.0;
uniform int ridge_by<
    string label = "Colour by";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Depth";
    int option_1_value = 1;
    string option_1_label = "Photo";
> = 0;
uniform float4 ridge_bg<
    string label = "Background";
> = {0, 0, 0, 1};
uniform int ridge_dir<
    string label = "Direction";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Rows";
    int option_1_value = 1;
    string option_1_label = "Columns";
> = 0;
uniform float ridge_tilt<
    string label = "Tilt";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float ridge_contrast<
    string label = "Contrast";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float ridge_glow<
    string label = "Glow";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float ana_strength<
    string label = "3D strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 40.0;
uniform int ana_grey<
    string label = "Grey left eye";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 1;
uniform float haze_blur<
    string label = "Far blur";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 30.0;
    float step = 1.0;
> = 6.0;
uniform float haze_warm<
    string label = "Near warmth";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float4 near_tint<
    string label = "Near tint";
> = {1, 0.702, 0.4196, 1};
uniform float scroll<
    string label = "Ridge scroll";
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


// ---- Depth Lab body (port of plugins/depthtone/js/engine.js) ----
// Photoshop builds depth from Select Subject (or a depth map layer). A live filter has
// neither, so depth here comes from brightness (bright = near), optionally standing on
// a floor plane that comes nearer towards the bottom of the frame (Floor + brightness),
// then smoothed and stretched between Far and Near. The 7 styles follow Photoshop:
// contours, terraces, relief, ridges (depth waves), heat, anaglyph and haze.

float lab_hash(float2 p)
{
    p += lab_seed_off();
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float3 lab_rgb(float2 px)
{
    return lab_img((px + 0.5) / uv_size).rgb;
}

float lab_lum(float2 px)
{
    return dot(lab_rgb(px), float3(0.299, 0.587, 0.114));
}

// brightness blurred over radius r (13 taps, or 5 when fast)
float lab_blurL(float2 px, float r, bool fast)
{
    if (r < 0.75) return lab_lum(px);
    float s = lab_lum(px) * 0.2;
    float w = 0.2;
    int n = fast ? 4 : 12;
    for (int i = 0; i < 12; i++) {
        if (i >= n) break;
        float a = float(i) * (fast ? 1.5707963 : 0.5235988) + (i >= 4 ? 0.2617994 : 0.7853982);
        float d = (i < 4 && !fast) ? r * 0.45 : r * (fast ? 0.7 : 1.0);
        float k = (i < 4 && !fast) ? 0.12 : (fast ? 0.2 : 0.04);
        s += lab_lum(px + float2(cos(a), sin(a)) * d) * k;
        w += k;
    }
    return s / w;
}

float3 lab_blurRGB(float2 px, float r)
{
    if (r < 0.75) return lab_rgb(px);
    float3 s = lab_rgb(px) * 0.2;
    float w = 0.2;
    for (int i = 0; i < 12; i++) {
        float a = float(i) * 0.5235988 + (i >= 4 ? 0.2617994 : 0.7853982);
        float d = i < 4 ? r * 0.45 : r;
        float k = i < 4 ? 0.12 : 0.04;
        s += lab_rgb(px + float2(cos(a), sin(a)) * d) * k;
        w += k;
    }
    return s / w;
}

// depth before the range stretch: brightness, or a floor plane with a brightness-lifted body
float lab_depth_raw(float2 px, float r, bool fast)
{
    float l = lab_blurL(px, r, fast);
    float d = l;
    if (depth_mode == 1) {
        float hz = clamp(horizon / 100.0, 0.0, 0.95);
        float t = (px.y / max(1.0, uv_size.y - 1.0) - hz) / (1.0 - hz);
        float fl = t <= 0.0 ? 0.0 : pow(t, 1.3);
        float lift = 0.06 + 0.0024 * pop;
        float body = saturate(fl * 0.75 + lift + 0.25 * l);
        d = lerp(fl * 0.75, body, smoothstep(0.2, 0.7, l)) + 0.08 * (lab_lum(px) - l);
    }
    return d;
}

// Auto range (like Photoshop's 1st..99th percentile stretch): low and high depth over a
// 6 x 6 grid of blurred samples, pulled in 3% so a few stray highlights don't set it.
// Off: the manual Far..Near range.
float2 lab_range()
{
    if (depth_auto == 0) return float2(depth_far / 100.0, depth_near / 100.0);
    float lo = 1e5;
    float hi = -1e5;
    float r = uv_size.y / 48.0;
    int g = lab_quality == 0 ? 3 : (lab_quality == 1 ? 4 : 6);     // grid: Fast 3x3, Balanced 4x4, High 6x6
    for (int j = 0; j < 6; j++) {
        if (j >= g) break;
        for (int i = 0; i < 6; i++) {
            if (i >= g) break;
            float2 p = (float2(float(i), float(j)) + 0.5) / float(g) * uv_size;
            float d = lab_depth_raw(p, r, true);
            lo = min(lo, d);
            hi = max(hi, d);
        }
    }
    float sp = hi - lo;
    return float2(lo + sp * 0.03, hi - sp * 0.03);
}

// depth 0 = far, 1 = near, blurred over extra radius rx, stretched over range rg
float lab_depth_r(float2 px, float rx, bool fast, float2 rg)
{
    float ref = uv_size.y / 1080.0;
    float r = sqrt(depth_smooth * depth_smooth * ref * ref * 3.0 + rx * rx);
    float d = saturate((lab_depth_raw(px, r, fast || lab_quality == 0) - rg.x) / max(0.0001, rg.y - rg.x));
    if (depth_invert == 1) d = 1.0 - d;
    return d;
}

float lab_depth(float2 px, float2 rg)
{
    return lab_depth_r(px, 0.0, false, rg);
}

float3 lab_grad6(float t)
{
    float3 c1 = dc1.rgb; float3 c2 = dc2.rgb; float3 c3 = dc3.rgb; float3 c4 = dc4.rgb; float3 c5 = dc5.rgb; float3 c6 = dc6.rgb;
    t = saturate(t) * 100.0;
    if (t <= dp1) return c1;
    if (t <= dp2) return lerp(c1, c2, (t - dp1) / max(dp2 - dp1, 0.0001));
    if (t <= dp3) return lerp(c2, c3, (t - dp2) / max(dp3 - dp2, 0.0001));
    if (t <= dp4) return lerp(c3, c4, (t - dp3) / max(dp4 - dp3, 0.0001));
    if (t <= dp5) return lerp(c4, c5, (t - dp4) / max(dp5 - dp4, 0.0001));
    if (t <= dp6) return lerp(c5, c6, (t - dp5) / max(dp6 - dp5, 0.0001));
    return c6;
}

// far = more fog
float3 lab_fog(float3 c, float t)
{
    float f = fog / 100.0 * (1.0 - t) * (1.0 - t);
    return lerp(c, fog_color.rgb, f);
}

// photo tone: the picture's own brightness darkens / lightens the colour
float lab_tone(float L)
{
    float ph = photo / 100.0;
    return (1.0 - ph) + ph * (0.3 + 1.4 * L);
}

// ridges (depth waves): rows of lines lifted by depth, nearer rows hide farther ones
float3 lab_ridges(float2 px, float ref, float2 rg)
{
    bool cols = ridge_dir == 1;
    float2 q = cols ? px.yx : px;
    float2 dim = cols ? uv_size.yx : uv_size;
    float H0 = dim.y;
    float step = max(2.0, floor(ridge_spacing * max(0.5, ref) + 0.5));
    float amp = ridge_lift / 100.0 * H0 * 0.2;
    float lw = max(0.8, line_width * 0.6 * max(0.5, ref));
    float ct = ridge_contrast / 100.0;
    float tilt = ridge_tilt / 100.0;
    float ex = 1.0 + tilt * 1.2;
    float span = H0 + amp;
    float rowsN = ceil(span / step);
    float scr = frac(lab_time() * scroll / 100.0 * 0.5);
    float3 bg = ridge_bg.rgb;
    float3 o = bg;
    // rows whose baseline is within [y - step, y + 1.6 amp + lw] can reach this pixel
    float kHi = tilt > 0.0 ? ceil(rowsN * pow(saturate((q.y + amp * 1.6 + lw + step) / span), 1.0 / ex)) + 1.0 : ceil((q.y + amp + lw) / step - scr) + 1.0;
    float kLo = tilt > 0.0 ? floor(rowsN * pow(saturate((q.y - step * 2.0) / span), 1.0 / ex)) - 1.0 : floor((q.y - step) / step - scr) - 1.0;
    float glowD = 1e5;
    float3 glowC = float3(0.0, 0.0, 0.0);
    for (int i = 0; i < 64; i++) {
        float k = kHi - float(i);
        if (k < kLo || k < -1.0) break;
        float y0 = tilt > 0.0 ? span * pow(saturate((k + scr) / rowsN), ex) : (k + scr) * step;
        float y1 = tilt > 0.0 ? span * pow(saturate((k + 1.0 + scr) / rowsN), ex) : (k + 1.0 + scr) * step;
        float gap = max(1.0, y1 - y0);
        float ampR = tilt > 0.0 ? amp * min(1.6, (gap / step) * 0.7 + 0.3) : amp;
        float row = clamp(floor(y0 + 0.5), 0.0, H0 - 1.0);
        float2 sp = cols ? float2(row, q.x) : float2(q.x, row);
        float2 sp0 = cols ? float2(row, q.x - 1.0) : float2(q.x - 1.0, row);
        float d = lab_depth_r(sp, 2.0 * ref, true, rg);
        float dp = lab_depth_r(sp0, 2.0 * ref, true, rg);
        if (ct > 0.0) {
            float s2 = d * d * (3.0 - 2.0 * d);
            d = saturate(0.5 + (d + (s2 - d) * ct - 0.5) * (1.0 + ct));
            s2 = dp * dp * (3.0 - 2.0 * dp);
            dp = saturate(0.5 + (dp + (s2 - dp) * ct - 0.5) * (1.0 + ct));
        }
        float yl = y0 - ampR * d;
        float ylp = y0 - ampR * dp;
        float ya = min(yl, ylp);
        float yb = max(yl, ylp);
        float dist = q.y < ya ? ya - q.y : (q.y > yb ? q.y - yb : 0.0);
        float a = saturate(lw / 2.0 + 0.5 - dist);
        float L = lab_lum(sp);
        float lum = 0.45 + 1.1 * pow(L, 0.8) * (photo > 0.0 ? 1.0 : 0.6) + (photo > 0.0 ? 0.0 : 0.25);
        float3 lc = (ridge_by == 1 ? lab_rgb(sp) : lab_grad6(d)) * lum;
        if (dist < glowD) { glowD = dist; glowC = lc; }
        if (a > 0.0) { o = lerp(bg, lc, a); break; }
        if (q.y >= yl && q.y < y0 + gap) { o = bg; break; }
    }
    if (ridge_glow > 0.0) o = min(float3(1.0, 1.0, 1.0), o + max(glowC - bg, float3(0.0, 0.0, 0.0)) * exp(-glowD / (6.0 * ref)) * ridge_glow / 100.0 * 0.9);
    return o;
}

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
    float2 px = floor(uv * uv_size);
    float ref = uv_size.y / 1080.0;
    float2 rg = lab_range();
    float az = light_angle * 0.0174533;
    float2 ld = float2(cos(az), -sin(az));
    float ph = photo / 100.0;
    float3 C = float3(0.0, 0.0, 0.0);

    if (depth_view == 1) {
        float d = lab_depth(px, rg);
        return float4(d, d, d, src.a);
    }

    if (style == 0) {
        // contours: anti-aliased isolines, heavier index line every 5th, optional band fill
        float lv = max(2.0, floor(levels + 0.5));
        float every = max(1.0, floor(line_every + 0.5));
        float D = lab_depth(px, rg);
        float gx = (lab_depth(px + float2(1.0, 0.0), rg) - lab_depth(px - float2(1.0, 0.0), rg)) * 0.5;
        float gy = (lab_depth(px + float2(0.0, 1.0), rg) - lab_depth(px - float2(0.0, 1.0), rg)) * 0.5;
        float L = lab_lum(px);
        if (fill_on == 1) {
            float qd = min(lv - 1.0, floor(D * lv)) / (lv - 1.0);
            C = lab_fog(lab_grad6(qd), qd) * lab_tone(L);
        } else if (ph > 0.0) C = float3(1.0, 1.0, 1.0) * ph * L * 0.6;
        else C = lab_grad6(0.0) * 0.14;
        float v = D * lv;
        float k = floor(v + 0.5);
        float gm = length(float2(gx, gy)) * lv;
        float wd = max(0.6, line_width * max(0.5, ref));
        if (fmod(k, every) < 0.5 && gm >= 0.012 && D > 0.002 && D < 0.998) {
            if (index_on == 1 && fmod(k, 5.0 * every) < 0.5) wd *= 2.0;
            float a = saturate(wd / 2.0 + 0.5 - abs(v - k) / gm);
            float3 lc = line_by == 1 ? lab_grad6(D) : line_color.rgb;
            C = lerp(C, lc, a);
        }
    } else if (style == 1) {
        // terraces: quantised bands with soft paper-cut shadows
        float lv = max(2.0, floor(levels + 0.5));
        float Q = min(lv - 1.0, floor(lab_depth(px, rg) * lv));
        float off = max(1.0, floor(shadow * ref + 0.5));
        float sh = 0.0;
        for (int i = 0; i < 3; i++) {
            float2 o = float2(float(i - 1), float(1 - i)) * off * 0.35;
            float2 s = px - ld * off + float2(o.y * ld.y, o.x * ld.x) + o * 0.3;
            sh += min(lv - 1.0, floor(lab_depth(s, rg) * lv)) > Q ? 1.0 : 0.0;
        }
        sh /= 3.0;
        float t = Q / (lv - 1.0);
        C = lab_fog(lab_grad6(t), t) * (1.0 - 0.6 * light_strength / 100.0 * sh) * lab_tone(lab_lum(px));
    } else if (style == 2) {
        // relief: lit sculpture from smooth depth + photo micro detail (diffuse, shine, occlusion)
        float dk = 60.0 * (uv_size.x / 480.0);
        float detail = 6.0 * light_detail / 100.0;
        float rb = max(2.0, 4.0 * ref);
        float Hc = lab_depth(px, rg) * dk + (lab_lum(px) - lab_blurL(px, rb, true) + 0.3 * lab_lum(px)) * detail;
        float Hx1 = lab_depth(px + float2(1.0, 0.0), rg) * dk + (lab_lum(px + float2(1.0, 0.0)) * 1.3 - lab_blurL(px + float2(1.0, 0.0), rb, true)) * detail;
        float Hx0 = lab_depth(px - float2(1.0, 0.0), rg) * dk + (lab_lum(px - float2(1.0, 0.0)) * 1.3 - lab_blurL(px - float2(1.0, 0.0), rb, true)) * detail;
        float Hy1 = lab_depth(px + float2(0.0, 1.0), rg) * dk + (lab_lum(px + float2(0.0, 1.0)) * 1.3 - lab_blurL(px + float2(0.0, 1.0), rb, true)) * detail;
        float Hy0 = lab_depth(px - float2(0.0, 1.0), rg) * dk + (lab_lum(px - float2(0.0, 1.0)) * 1.3 - lab_blurL(px - float2(0.0, 1.0), rb, true)) * detail;
        float k = light_strength / 100.0;
        float3 n = normalize(float3(-(Hx1 - Hx0) * 0.5 * k, -(Hy1 - Hy0) * 0.5 * k, 1.0));
        float el = 40.0 * 0.0174533;
        float3 l3 = float3(ld.x * cos(el), ld.y * cos(el), sin(el));
        float3 h3 = normalize(l3 + float3(0.0, 0.0, 1.0));
        float spc = light_shine / 100.0;
        float sp = pow(max(0.0, dot(n, h3)), 8.0 + 40.0 * spc) * spc;
        float AOh = lab_depth_r(px, uv_size.x / 48.0 * 1.6, false, rg) * dk;
        float ao = clamp(1.0 - (AOh - Hc) * 0.04, 0.45, 1.0);
        float m = (0.25 + 0.95 * max(0.0, dot(n, l3))) * ao;
        float Ds = lab_depth(px, rg);
        C = lab_fog(lab_grad6(Ds), Ds) * m * lab_tone(lab_lum(px)) + sp;
    } else if (style == 3) {
        C = lab_ridges(px, ref, rg);
    } else if (style == 4) {
        // heat: false colour depth, modulated by photo detail
        float L = lab_lum(px);
        float HP = L - lab_blurL(px, max(2.0, 4.0 * ref), true);
        C = lab_grad6(lab_depth(px, rg)) * (0.55 + 0.9 * L * (0.4 + ph) + HP * 1.5 * (0.3 + ph));
    } else if (style == 5) {
        // anaglyph: red / cyan from depth parallax
        float k = ana_strength / 100.0 * 0.025 * uv_size.x;
        float dsp = (lab_depth(px, rg) - 0.5) * k;
        float3 a = lab_rgb(float2(clamp(floor(px.x + dsp + 0.5), 0.0, uv_size.x - 1.0), px.y));
        float3 b = lab_rgb(float2(clamp(floor(px.x - dsp + 0.5), 0.0, uv_size.x - 1.0), px.y));
        C = float3(ana_grey == 1 ? dot(a, float3(0.3, 0.59, 0.11)) : a.r, b.g, b.b);
    } else {
        // haze: depth fog, far blur and near warmth
        float d = lab_depth(px, rg);
        float3 S = lab_rgb(px);
        float3 B = lab_blurRGB(px, max(1.0, haze_blur * ref) * 1.6);
        float f = pow(1.0 - d, 1.6) * fog / 100.0;
        float bl = saturate((0.55 - d) * 2.2);
        float3 v = S + (B - S) * bl;
        v += (fog_color.rgb - v) * f;
        C = v * (1.0 + 0.25 * d) + (near_tint.rgb - 0.5) * 0.18 * d * haze_warm / 100.0;
    }
    return float4(lerp(src.rgb, saturate(C), mix_amount / 100.0), src.a);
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
