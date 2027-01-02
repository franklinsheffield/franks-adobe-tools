// Decompressor Lab 1.4.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, DC-05.
// Digital decay: real JPEG blocks, chroma bleed, bit crush, fax, datamosh, glitch slices, pixel sort.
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
uniform int jpeg_on<
    string label = "JPEG";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 1;
uniform float jpeg_quality<
    string label = "Quality";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 100.0;
    float step = 1.0;
> = 12.0;
uniform float generations<
    string label = "Generations";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 30.0;
    float step = 1.0;
> = 3.0;
uniform int chroma_mode<
    string label = "Chroma";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "4:4:4";
    int option_1_value = 1;
    string option_1_label = "4:2:0";
    int option_2_value = 2;
    string option_2_label = "4:1:1";
> = 1;
uniform int block_size<
    string label = "Block size";
    string widget_type = "select";
    int option_0_value = 1;
    string option_0_label = "1x";
    int option_1_value = 2;
    string option_1_label = "2x";
    int option_2_value = 3;
    string option_2_label = "3x";
    int option_3_value = 4;
    string option_3_label = "4x";
> = 1;
uniform float fry<
    string label = "Deep fry";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform int crush_mode<
    string label = "Crush";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Bits";
    int option_1_value = 1;
    string option_1_label = "Fax";
> = 0;
uniform float bit_depth<
    string label = "Bits";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 8.0;
    float step = 1.0;
> = 8.0;
uniform float fax_level<
    string label = "Fax level";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float mosh_amount<
    string label = "Mosh";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float mosh_dir<
    string label = "Direction";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 360.0;
    float step = 1.0;
> = 0.0;
uniform float mosh_block<
    string label = "Block";
    string widget_type = "slider";
    float minimum = 2.0;
    float maximum = 64.0;
    float step = 1.0;
> = 16.0;
uniform float glitch_slices<
    string label = "Slices";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 40.0;
    float step = 1.0;
> = 0.0;
uniform float glitch_offset<
    string label = "Offset";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 200.0;
    float step = 1.0;
> = 40.0;
uniform float glitch_seed<
    string label = "Seed";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 99.0;
    float step = 1.0;
> = 1.0;
uniform int sort_on<
    string label = "Pixel sort";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float sort_lo<
    string label = "Low";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 25.0;
uniform float sort_hi<
    string label = "High";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 80.0;
uniform int sort_dir<
    string label = "Direction";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Across";
    int option_1_value = 1;
    string option_1_label = "Down";
> = 0;
uniform float sort_length<
    string label = "Length";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 100.0;
    float step = 1.0;
> = 60.0;
uniform int sort_reverse<
    string label = "Reverse";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float glitch_speed<
    string label = "Glitch speed";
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


// ---- Decompressor Lab body (port of plugins/decompressor/js/engine.js) ----
// Live, one pass per frame. Order: glitch slices and datamosh move where each pixel
// reads from, then a real 8x8 JPEG round trip (YCbCr, chroma subsampling, DCT,
// quantise with the JPEG tables, inverse DCT) on that block, then bit crush or fax.
// Pixel sort marches along the run of in-range pixels and lays a dark-to-bright ramp.
// Differences from Photoshop: generations are one pass with a lower quality (no
// repeated round trips), mosh blocks pull from upstream instead of being pushed,
// and fax uses noise in place of the sideways error carry. Glitch speed reseeds live.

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

float3 lab_px(float2 px)
{
    return lab_img((px + 0.5) / uv_size).rgb;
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
        // a moshed block is copied 1-6 blocks along Direction; copies of copies make the long smears
        float bs = max(2.0, floor(mosh_block * ref + 0.5));
        float an = mosh_dir * 0.0174533;
        float2 d = float2(floor(cos(an) * bs + 0.5), floor(-sin(an) * bs + 0.5));
        for (int pass = 0; pass < 4; pass++) {
            bool moved = false;
            for (int s = 1; s <= 6; s++) {
                float fs = float(s);
                float2 b = floor((px - d * fs) / bs);
                float pick = lab_hash(b + float2(seed * 1.7, 3.0));
                float steps = 1.0 + floor(lab_hash(b + float2(5.0, seed * 2.3)) * 6.0);
                if (pick <= mosh_amount / 100.0 && steps >= fs) {
                    px = px - d * fs;
                    moved = true;
                    break;
                }
            }
            if (!moved) break;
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
    CS[0] = 0.3535534; CS[1] = 0.4903926; CS[2] = 0.4619398; CS[3] = 0.4157348; CS[4] = 0.3535534; CS[5] = 0.2777851; CS[6] = 0.1913417; CS[7] = 0.0975452;
    CS[8] = 0.3535534; CS[9] = 0.4157348; CS[10] = 0.1913417; CS[11] = -0.0975452; CS[12] = -0.3535534; CS[13] = -0.4903926; CS[14] = -0.4619398; CS[15] = -0.2777851;
    CS[16] = 0.3535534; CS[17] = 0.2777851; CS[18] = -0.1913417; CS[19] = -0.4903926; CS[20] = -0.3535534; CS[21] = 0.0975452; CS[22] = 0.4619398; CS[23] = 0.4157348;
    CS[24] = 0.3535534; CS[25] = 0.0975452; CS[26] = -0.4619398; CS[27] = -0.2777851; CS[28] = 0.3535534; CS[29] = 0.4157348; CS[30] = -0.1913417; CS[31] = -0.4903926;
    CS[32] = 0.3535534; CS[33] = -0.0975452; CS[34] = -0.4619398; CS[35] = 0.2777851; CS[36] = 0.3535534; CS[37] = -0.4157348; CS[38] = -0.1913417; CS[39] = 0.4903926;
    CS[40] = 0.3535534; CS[41] = -0.2777851; CS[42] = -0.1913417; CS[43] = 0.4903926; CS[44] = -0.3535534; CS[45] = -0.0975452; CS[46] = 0.4619398; CS[47] = -0.4157348;
    CS[48] = 0.3535534; CS[49] = -0.4157348; CS[50] = 0.1913417; CS[51] = 0.0975452; CS[52] = -0.3535534; CS[53] = 0.4903926; CS[54] = -0.4619398; CS[55] = 0.2777851;
    CS[56] = 0.3535534; CS[57] = -0.4903926; CS[58] = 0.4619398; CS[59] = -0.4157348; CS[60] = 0.3535534; CS[61] = -0.2777851; CS[62] = 0.1913417; CS[63] = -0.0975452;
    QY[0] = 16.0; QY[1] = 11.0; QY[2] = 10.0; QY[3] = 16.0; QY[4] = 24.0; QY[5] = 40.0; QY[6] = 51.0; QY[7] = 61.0;
    QY[8] = 12.0; QY[9] = 12.0; QY[10] = 14.0; QY[11] = 19.0; QY[12] = 26.0; QY[13] = 58.0; QY[14] = 60.0; QY[15] = 55.0;
    QY[16] = 14.0; QY[17] = 13.0; QY[18] = 16.0; QY[19] = 24.0; QY[20] = 40.0; QY[21] = 57.0; QY[22] = 69.0; QY[23] = 56.0;
    QY[24] = 14.0; QY[25] = 17.0; QY[26] = 22.0; QY[27] = 29.0; QY[28] = 51.0; QY[29] = 87.0; QY[30] = 80.0; QY[31] = 62.0;
    QY[32] = 18.0; QY[33] = 22.0; QY[34] = 37.0; QY[35] = 56.0; QY[36] = 68.0; QY[37] = 109.0; QY[38] = 103.0; QY[39] = 77.0;
    QY[40] = 24.0; QY[41] = 35.0; QY[42] = 55.0; QY[43] = 64.0; QY[44] = 81.0; QY[45] = 104.0; QY[46] = 113.0; QY[47] = 92.0;
    QY[48] = 49.0; QY[49] = 64.0; QY[50] = 78.0; QY[51] = 87.0; QY[52] = 103.0; QY[53] = 121.0; QY[54] = 120.0; QY[55] = 101.0;
    QY[56] = 72.0; QY[57] = 92.0; QY[58] = 95.0; QY[59] = 98.0; QY[60] = 112.0; QY[61] = 100.0; QY[62] = 103.0; QY[63] = 99.0;
    QC[0] = 17.0; QC[1] = 18.0; QC[2] = 24.0; QC[3] = 47.0; QC[4] = 99.0; QC[5] = 99.0; QC[6] = 99.0; QC[7] = 99.0;
    QC[8] = 18.0; QC[9] = 21.0; QC[10] = 26.0; QC[11] = 66.0; QC[12] = 99.0; QC[13] = 99.0; QC[14] = 99.0; QC[15] = 99.0;
    QC[16] = 24.0; QC[17] = 26.0; QC[18] = 56.0; QC[19] = 99.0; QC[20] = 99.0; QC[21] = 99.0; QC[22] = 99.0; QC[23] = 99.0;
    QC[24] = 47.0; QC[25] = 66.0; QC[26] = 99.0; QC[27] = 99.0; QC[28] = 99.0; QC[29] = 99.0; QC[30] = 99.0; QC[31] = 99.0;
    QC[32] = 99.0; QC[33] = 99.0; QC[34] = 99.0; QC[35] = 99.0; QC[36] = 99.0; QC[37] = 99.0; QC[38] = 99.0; QC[39] = 99.0;
    QC[40] = 99.0; QC[41] = 99.0; QC[42] = 99.0; QC[43] = 99.0; QC[44] = 99.0; QC[45] = 99.0; QC[46] = 99.0; QC[47] = 99.0;
    QC[48] = 99.0; QC[49] = 99.0; QC[50] = 99.0; QC[51] = 99.0; QC[52] = 99.0; QC[53] = 99.0; QC[54] = 99.0; QC[55] = 99.0;
    QC[56] = 99.0; QC[57] = 99.0; QC[58] = 99.0; QC[59] = 99.0; QC[60] = 99.0; QC[61] = 99.0; QC[62] = 99.0; QC[63] = 99.0;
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

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
    float ref = uv_size.y / 1080.0;
    float2 px = floor(uv * uv_size);
    float seed = glitch_seed + (glitch_speed > 0.0 ? floor(lab_time() * glitch_speed / 100.0 * 12.0) * 13.0 : 0.0);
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
