// Dithers Lab 1.3.0 for OBS (obs-shaderfilter by Exeldro). Lab suite, DB-01.
// Print screens live: halftone, ordered and pattern dithers, line art, ASCII, tonal / CMYK / RGB / palette inks.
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
uniform int engine<
    string label = "Engine";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Halftone";
    int option_1_value = 1;
    string option_1_label = "Dither";
    int option_2_value = 2;
    string option_2_label = "ASCII";
> = 0;
uniform int screen<
    string label = "Screen";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Round dot";
    int option_1_value = 1;
    string option_1_label = "Ellipse";
    int option_2_value = 2;
    string option_2_label = "Diamond";
    int option_3_value = 3;
    string option_3_label = "Square";
    int option_4_value = 4;
    string option_4_label = "Line";
    int option_5_value = 5;
    string option_5_label = "Cross-hatch";
    int option_6_value = 6;
    string option_6_label = "Hex dots";
    int option_7_value = 7;
    string option_7_label = "Rings";
    int option_8_value = 8;
    string option_8_label = "Wavy line";
    int option_9_value = 9;
    string option_9_label = "Checker dot";
    int option_10_value = 10;
    string option_10_label = "Xerox grain";
> = 0;
uniform int pattern<
    string label = "Dither";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Bayer 2x2";
    int option_1_value = 1;
    string option_1_label = "Bayer 4x4";
    int option_2_value = 2;
    string option_2_label = "Bayer 8x8";
    int option_3_value = 3;
    string option_3_label = "Bayer 16x16";
    int option_4_value = 4;
    string option_4_label = "Cluster 4x4";
    int option_5_value = 5;
    string option_5_label = "Cluster 8x8";
    int option_6_value = 6;
    string option_6_label = "Diamond 8x8";
    int option_7_value = 7;
    string option_7_label = "Line 6x6";
    int option_8_value = 8;
    string option_8_label = "Diffuse (live)";
    int option_9_value = 9;
    string option_9_label = "White noise";
    int option_10_value = 10;
    string option_10_label = "Threshold";
    int option_11_value = 11;
    string option_11_label = "Wave scan";
    int option_12_value = 12;
    string option_12_label = "Wave amplitude";
    int option_13_value = 13;
    string option_13_label = "Line weight";
    int option_14_value = 14;
    string option_14_label = "Contour lines";
    int option_15_value = 15;
    string option_15_label = "Spiral";
    int option_16_value = 16;
    string option_16_label = "Ripple";
    int option_17_value = 17;
    string option_17_label = "Stipple";
    int option_18_value = 18;
    string option_18_label = "Crosswave";
    int option_19_value = 19;
    string option_19_label = "Modulation lines";
    int option_20_value = 20;
    string option_20_label = "Modulation columns";
    int option_21_value = 21;
    string option_21_label = "Modulation tilt";
    int option_22_value = 22;
    string option_22_label = "Dispersed modulation";
    int option_23_value = 23;
    string option_23_label = "Circuit";
    int option_24_value = 24;
    string option_24_label = "Variable hatch";
    int option_25_value = 25;
    string option_25_label = "Brick";
    int option_26_value = 26;
    string option_26_label = "Knit";
    int option_27_value = 27;
    string option_27_label = "Serpentine";
    int option_28_value = 28;
    string option_28_label = "Vertical stitch";
    int option_29_value = 29;
    string option_29_label = "Horizontal stitch";
    int option_30_value = 30;
    string option_30_label = "Star";
    int option_31_value = 31;
    string option_31_label = "Grid";
    int option_32_value = 32;
    string option_32_label = "Clock";
    int option_33_value = 33;
    string option_33_label = "Cyber";
> = 8;
uniform int glyphs<
    string label = "Glyphs";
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
    int option_5_value = 5;
    string option_5_label = "Text FRANK";
> = 0;
uniform float lpi<
    string label = "LPI";
    string widget_type = "slider";
    float minimum = 5.0;
    float maximum = 150.0;
    float step = 1.0;
> = 35.0;
uniform float screen_angle<
    string label = "Angle";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 180.0;
    float step = 1.0;
> = 45.0;
uniform int edge_smooth<
    string label = "Edges";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Hard";
    int option_1_value = 1;
    string option_1_label = "Smooth";
> = 1;
uniform float pixel_size<
    string label = "Pixel size";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 12.0;
    float step = 1.0;
> = 1.0;
uniform int smooth_px<
    string label = "Resample";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Pixel";
    int option_1_value = 1;
    string option_1_label = "Smooth";
> = 0;
uniform float spacing_amt<
    string label = "Spacing";
    string widget_type = "slider";
    float minimum = 2.0;
    float maximum = 30.0;
    float step = 1.0;
> = 6.0;
uniform float weight_amt<
    string label = "Weight";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 8.0;
    float step = 1.0;
> = 2.0;
uniform int line_dir<
    string label = "Direction";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Across";
    int option_1_value = 1;
    string option_1_label = "Down";
    int option_2_value = 2;
    string option_2_label = "Diagonal";
    int option_3_value = 3;
    string option_3_label = "Radial";
> = 0;
uniform float ascii_cell<
    string label = "Cell size";
    string widget_type = "slider";
    float minimum = 8.0;
    float maximum = 64.0;
    float step = 1.0;
> = 24.0;
uniform float ascii_edge<
    string label = "Edges";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform int glyph_col<
    string label = "Glyph colour";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Inks";
    int option_1_value = 1;
    string option_1_label = "Picture";
    int option_2_value = 2;
    string option_2_label = "Ramp";
> = 0;
uniform float threshold_amt<
    string label = "Threshold";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float strength_amt<
    string label = "Strength";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 100.0;
uniform float jitter_amt<
    string label = "Jitter";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform int color_mode<
    string label = "Colour";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Mono";
    int option_1_value = 1;
    string option_1_label = "Tonal";
    int option_2_value = 2;
    string option_2_label = "CMYK";
    int option_3_value = 3;
    string option_3_label = "RGB";
    int option_4_value = 4;
    string option_4_label = "Palette";
> = 0;
uniform int ink_count<
    string label = "Inks";
    string widget_type = "select";
    int option_0_value = 2;
    string option_0_label = "2";
    int option_1_value = 3;
    string option_1_label = "3";
    int option_2_value = 4;
    string option_2_label = "4";
> = 2;
uniform float4 ink1<
    string label = "Ink 1";
> = {0, 0, 0, 1};
uniform float4 ink2<
    string label = "Ink 2";
> = {0.1059, 0.1647, 0.2863, 1};
uniform float4 ink3<
    string label = "Ink 3";
> = {0.502, 0.502, 0.502, 1};
uniform float4 ink4<
    string label = "Ink 4";
> = {0.0941, 0.0941, 0.0941, 1};
uniform int paper_on<
    string label = "Paper";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Clear";
    int option_1_value = 1;
    string option_1_label = "Paper";
> = 1;
uniform float4 paper_col<
    string label = "Paper colour";
> = {1, 1, 1, 1};
uniform int palette<
    string label = "Palette";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Game Boy";
    int option_1_value = 1;
    string option_1_label = "Nokia 3310";
    int option_2_value = 2;
    string option_2_label = "PICO-8 (16)";
    int option_3_value = 3;
    string option_3_label = "Sweetie 16";
    int option_4_value = 4;
    string option_4_label = "Commodore 64";
    int option_5_value = 5;
    string option_5_label = "Apple II";
    int option_6_value = 6;
    string option_6_label = "EGA (16)";
    int option_7_value = 7;
    string option_7_label = "CGA palette 0";
    int option_8_value = 8;
    string option_8_label = "CGA palette 1";
    int option_9_value = 9;
    string option_9_label = "ZX Spectrum";
    int option_10_value = 10;
    string option_10_label = "Black & White";
    int option_11_value = 11;
    string option_11_label = "Newsprint";
    int option_12_value = 12;
    string option_12_label = "Sepia";
    int option_13_value = 13;
    string option_13_label = "Cyanotype";
    int option_14_value = 14;
    string option_14_label = "Navy & Cream";
    int option_15_value = 15;
    string option_15_label = "Riso: Blue Pink Yellow Green Black";
    int option_16_value = 16;
    string option_16_label = "Riso: Warm Set";
    int option_17_value = 17;
    string option_17_label = "Neon Night";
    int option_18_value = 18;
    string option_18_label = "Pastel";
    int option_19_value = 19;
    string option_19_label = "Earth Tones";
    int option_20_value = 20;
    string option_20_label = "Sunset";
    int option_21_value = 21;
    string option_21_label = "Ocean";
    int option_22_value = 22;
    string option_22_label = "Forest";
    int option_23_value = 23;
    string option_23_label = "Terminal Green";
    int option_24_value = 24;
    string option_24_label = "Amber CRT";
    int option_25_value = 25;
    string option_25_label = "Vaporwave";
    int option_26_value = 26;
    string option_26_label = "Autumn";
    int option_27_value = 27;
    string option_27_label = "Screen Print 6";
    int option_28_value = 28;
    string option_28_label = "Candy Shop";
> = 0;
uniform float spread<
    string label = "Spread";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 50.0;
uniform float pre_bright<
    string label = "Brightness";
    string widget_type = "slider";
    float minimum = -100.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float pre_contrast<
    string label = "Contrast";
    string widget_type = "slider";
    float minimum = -100.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float pre_black<
    string label = "Black point";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 250.0;
    float step = 1.0;
> = 0.0;
uniform float pre_white<
    string label = "White point";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 255.0;
    float step = 1.0;
> = 255.0;
uniform float pre_invert<
    string label = "Invert";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float pre_sharpen<
    string label = "Sharpen";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float gain_amt<
    string label = "Dot gain";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 8.0;
    float step = 1.0;
> = 0.0;
uniform float distress_amt<
    string label = "Distress";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float misreg_amt<
    string label = "Misregister";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 20.0;
    float step = 1.0;
> = 0.0;
uniform int colour_view<
    string label = "Colour in view";
    string widget_type = "select";
    int option_0_value = 0;
    string option_0_label = "Off";
    int option_1_value = 1;
    string option_1_label = "On";
> = 0;
uniform float crawl<
    string label = "Screen crawl";
    string widget_type = "slider";
    float minimum = 0.0;
    float maximum = 100.0;
    float step = 1.0;
> = 0.0;
uniform float boil<
    string label = "Noise boil";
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
> = 0;
uniform float mo_reveal_angle<
    string label = "Wipe angle";
    string widget_type = "slider";
    float minimum = -180.0;
    float maximum = 180.0;
    float step = 1.0;
> = 0.0;
uniform float mo_fps<
    string label = "Frame rate";
    string widget_type = "slider";
    float minimum = 1.0;
    float maximum = 240.0;
    float step = 0.001;
> = 30.0;

// ---- Lab Motion (1.3): the After Effects Motion group, live in OBS ----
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
    if (L > 0.0) return floor(hz * L + 0.5) / L * lab_time();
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


// ---- Dithers Lab body (port of plugins/dithers-brew/js/engine.js, lineart.js, patterns.js, ascii.js) ----
// Live, one pass per frame. Halftone screens, ordered and pattern dithers, line art and
// ASCII run per pixel exactly as in Photoshop (same spot shapes, tone-true rank tables,
// same 5x7 font). Error diffusion (Floyd-Steinberg, Atkinson, Jarvis ...) needs the
// pixels before it, which a live filter can't wait for: "Diffuse" stands in with
// interleaved gradient noise, and Stipple uses it in place of the blue-noise tile.
// Dot gain grows the ink instead of dilating it; misregistration shifts the plates.

float lab_hash(float2 p)
{
    p += lab_seed_off();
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
    float4 s = lab_img((px + 0.5) / uv_size);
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
    return boil > 0.0 ? floor(lab_time() * boil / 100.0 * 30.0) * 17.0 : 0.0;
}

// ---------------------------------------------------------------- tables
// raw spot / pattern value -> tone percentile (kinds 0-10 screens, 11-25 patterns)
float lab_rank(int kind, float raw)
{
    float4 V[9];
    float lo = 0.0;
    float hi = 1.0;
    if (kind == 0) { lo = 0.000096; hi = 0.999904;
        V[0] = float4(0.00008, 0.02047, 0.04109, 0.06281); V[1] = float4(0.08531, 0.10859, 0.13266, 0.15859); V[2] = float4(0.18484, 0.21250, 0.24250, 0.27437); V[3] = float4(0.30781, 0.34547, 0.38672, 0.43438); V[4] = float4(0.50121, 0.56563, 0.61328, 0.65453);
        V[5] = float4(0.69219, 0.72562, 0.75750, 0.78750); V[6] = float4(0.81516, 0.84141, 0.86734, 0.89141); V[7] = float4(0.91469, 0.93719, 0.95891, 0.97953); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 1) { lo = 0.000039; hi = 0.987539;
        V[0] = float4(0.00002, 0.05031, 0.10023, 0.15047); V[1] = float4(0.20047, 0.25020, 0.30062, 0.35063); V[2] = float4(0.40063, 0.45078, 0.50094, 0.55121); V[3] = float4(0.60098, 0.64609, 0.68578, 0.72344); V[4] = float4(0.75781, 0.79016, 0.82172, 0.85172);
        V[5] = float4(0.88043, 0.90580, 0.92516, 0.94188); V[6] = float4(0.95500, 0.96641, 0.97578, 0.98324); V[7] = float4(0.98906, 0.99375, 0.99687, 0.99891); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 2) { lo = 0.006250; hi = 0.993750;
        V[0] = float4(0.00002, 0.00234, 0.00859, 0.01875); V[1] = float4(0.03281, 0.05078, 0.07266, 0.09844); V[2] = float4(0.12812, 0.16172, 0.19922, 0.24063); V[3] = float4(0.28594, 0.33516, 0.38828, 0.44531); V[4] = float4(0.50062, 0.55469, 0.61172, 0.66484);
        V[5] = float4(0.71406, 0.75938, 0.80078, 0.83828); V[6] = float4(0.87187, 0.90156, 0.92734, 0.94922); V[7] = float4(0.96719, 0.98125, 0.99141, 0.99766); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 3) { lo = 0.006250; hi = 0.993750;
        V[0] = float4(0.00002, 0.00141, 0.00391, 0.01000); V[1] = float4(0.01563, 0.02641, 0.03516, 0.05063); V[2] = float4(0.06250, 0.08266, 0.09766, 0.12250); V[3] = float4(0.14063, 0.17016, 0.19141, 0.22562); V[4] = float4(0.25000, 0.27563, 0.31641, 0.34516);
        V[5] = float4(0.39063, 0.42250, 0.47266, 0.50766); V[6] = float4(0.56250, 0.60062, 0.66016, 0.70141); V[7] = float4(0.76563, 0.81000, 0.87891, 0.92641); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 4) { lo = 0.006250; hi = 0.993750;
        V[0] = float4(0.00313, 0.03750, 0.06250, 0.10000); V[1] = float4(0.12500, 0.16250, 0.18750, 0.22500); V[2] = float4(0.25000, 0.28750, 0.31250, 0.35000); V[3] = float4(0.37500, 0.41250, 0.43750, 0.47500); V[4] = float4(0.50000, 0.52500, 0.56250, 0.58750);
        V[5] = float4(0.62500, 0.65000, 0.68750, 0.71250); V[6] = float4(0.75000, 0.77500, 0.81250, 0.83750); V[7] = float4(0.87500, 0.90000, 0.93750, 0.96250); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 5) { lo = 0.006250; hi = 0.993750;
        V[0] = float4(0.00623, 0.07359, 0.12109, 0.19000); V[1] = float4(0.23438, 0.29859, 0.33984, 0.39937); V[2] = float4(0.43750, 0.49234, 0.52734, 0.57750); V[3] = float4(0.60938, 0.65484, 0.68359, 0.72437); V[4] = float4(0.75000, 0.77438, 0.80859, 0.82984);
        V[5] = float4(0.85938, 0.87750, 0.90234, 0.91734); V[6] = float4(0.93750, 0.94937, 0.96484, 0.97359); V[7] = float4(0.98438, 0.99000, 0.99609, 0.99859); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 6) { lo = 0.010825; hi = 0.993750;
        V[0] = float4(0.00002, 0.00219, 0.00656, 0.01188); V[1] = float4(0.02187, 0.03313, 0.04500, 0.06187); V[2] = float4(0.08031, 0.09969, 0.12219, 0.14719); V[3] = float4(0.17438, 0.20375, 0.23438, 0.26969); V[4] = float4(0.30562, 0.34219, 0.38469, 0.42781);
        V[5] = float4(0.47250, 0.51969, 0.57063, 0.62250); V[6] = float4(0.67781, 0.73344, 0.79344, 0.85406); V[7] = float4(0.91406, 0.95531, 0.98062, 0.99344); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 7) { lo = 0.000163; hi = 0.999878;
        V[0] = float4(0.00031, 0.03109, 0.06391, 0.09563); V[1] = float4(0.12812, 0.15891, 0.19172, 0.22562); V[2] = float4(0.25625, 0.29047, 0.32172, 0.35687); V[3] = float4(0.38906, 0.42297, 0.45609, 0.48969); V[4] = float4(0.52406, 0.55859, 0.59016, 0.62359);
        V[5] = float4(0.65438, 0.68312, 0.71359, 0.74359); V[6] = float4(0.77406, 0.80188, 0.83203, 0.85828); V[7] = float4(0.88875, 0.91594, 0.94484, 0.97109); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 8) { lo = 0.000015; hi = 0.995481;
        V[0] = float4(0.00008, 0.04359, 0.08703, 0.13078); V[1] = float4(0.17453, 0.21781, 0.26203, 0.30484); V[2] = float4(0.34906, 0.39203, 0.43625, 0.47922); V[3] = float4(0.52328, 0.56609, 0.60969, 0.64734); V[4] = float4(0.68234, 0.71484, 0.74547, 0.77438);
        V[5] = float4(0.80156, 0.82719, 0.85094, 0.87359); V[6] = float4(0.89438, 0.91375, 0.93188, 0.94812); V[7] = float4(0.96266, 0.97547, 0.98656, 0.99469); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 9) { lo = 0.000193; hi = 0.999807;
        V[0] = float4(0.00016, 0.02000, 0.04156, 0.06344); V[1] = float4(0.08469, 0.10906, 0.13281, 0.15812); V[2] = float4(0.18500, 0.21188, 0.24281, 0.27531); V[3] = float4(0.30906, 0.34531, 0.38844, 0.43188); V[4] = float4(0.50000, 0.56812, 0.61156, 0.65469);
        V[5] = float4(0.69094, 0.72469, 0.75719, 0.78812); V[6] = float4(0.81500, 0.84188, 0.86719, 0.89094); V[7] = float4(0.91531, 0.93656, 0.95844, 0.98000); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 10) { lo = 0.000096; hi = 0.999904;
        V[0] = float4(0.00008, 0.02047, 0.04109, 0.06281); V[1] = float4(0.08531, 0.10859, 0.13266, 0.15859); V[2] = float4(0.18484, 0.21250, 0.24250, 0.27437); V[3] = float4(0.30781, 0.34547, 0.38672, 0.43438); V[4] = float4(0.50121, 0.56563, 0.61328, 0.65453);
        V[5] = float4(0.69219, 0.72562, 0.75750, 0.78750); V[6] = float4(0.81516, 0.84141, 0.86734, 0.89141); V[7] = float4(0.91469, 0.93719, 0.95891, 0.97953); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 11) { lo = 0.000258; hi = 1.000742;
        V[0] = float4(0.00260, 0.16667, 0.16667, 0.16667); V[1] = float4(0.16667, 0.16667, 0.16667, 0.16667); V[2] = float4(0.16667, 0.16667, 0.16667, 0.50000); V[3] = float4(0.50000, 0.50000, 0.50000, 0.50000); V[4] = float4(0.50000, 0.50000, 0.50000, 0.50000);
        V[5] = float4(0.50000, 0.50000, 0.83333, 0.83333); V[6] = float4(0.83333, 0.83333, 0.83333, 0.83333); V[7] = float4(0.83333, 0.83333, 0.83333, 0.83333); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 12) { lo = 0.000258; hi = 1.000992;
        V[0] = float4(0.00260, 0.16667, 0.16667, 0.16667); V[1] = float4(0.16667, 0.16667, 0.16667, 0.16667); V[2] = float4(0.16667, 0.16667, 0.16667, 0.50000); V[3] = float4(0.50000, 0.50000, 0.50000, 0.50000); V[4] = float4(0.50000, 0.50000, 0.50000, 0.50000);
        V[5] = float4(0.50000, 0.50000, 0.83333, 0.83333); V[6] = float4(0.83333, 0.83333, 0.83333, 0.83333); V[7] = float4(0.83333, 0.83333, 0.83333, 0.83333); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 13) { lo = 0.001406; hi = 1.000008;
        V[0] = float4(0.00043, 0.04596, 0.05903, 0.07938); V[1] = float4(0.13108, 0.16932, 0.17978, 0.20621); V[2] = float4(0.26042, 0.29118, 0.29948, 0.33796); V[3] = float4(0.38802, 0.41107, 0.42231, 0.46533); V[4] = float4(0.51389, 0.52971, 0.54688, 0.59684);
        V[5] = float4(0.63802, 0.64805, 0.67612, 0.72695); V[6] = float4(0.76042, 0.76861, 0.80122, 0.85624); V[7] = float4(0.88108, 0.89072, 0.93104, 0.98167); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 14) { lo = 0.000258; hi = 1.000992;
        V[0] = float4(0.00118, 0.10629, 0.11873, 0.13378); V[1] = float4(0.14680, 0.16136, 0.17549, 0.18981); V[2] = float4(0.20356, 0.22010, 0.23167, 0.42921); V[3] = float4(0.44367, 0.45718, 0.47155, 0.48606); V[4] = float4(0.49966, 0.51476, 0.52725, 0.54200);
        V[5] = float4(0.55729, 0.57036, 0.76770, 0.78067); V[6] = float4(0.79490, 0.80908, 0.82480, 0.83946); V[7] = float4(0.85277, 0.86579, 0.88161, 0.89550); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 15) { lo = 0.000070; hi = 1.000992;
        V[0] = float4(0.00280, 0.10330, 0.10330, 0.10330); V[1] = float4(0.10590, 0.10590, 0.28559, 0.28559); V[2] = float4(0.28559, 0.29138, 0.29340, 0.45399); V[3] = float4(0.45920, 0.45920, 0.46441, 0.46441); V[4] = float4(0.54615, 0.61834, 0.62355, 0.62355);
        V[5] = float4(0.62876, 0.62876, 0.77083, 0.77344); V[6] = float4(0.77865, 0.77865, 0.78385, 0.91667); V[7] = float4(0.91667, 0.91667, 0.92101, 0.92101); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 16) { lo = 0.051563; hi = 0.996875;
        V[0] = float4(0.00260, 0.05208, 0.09896, 0.15104); V[1] = float4(0.16667, 0.16667, 0.16667, 0.16667); V[2] = float4(0.16667, 0.20833, 0.29167, 0.37500); V[3] = float4(0.44792, 0.50000, 0.50000, 0.50000); V[4] = float4(0.50000, 0.50000, 0.50000, 0.50000);
        V[5] = float4(0.50000, 0.50000, 0.50000, 0.50000); V[6] = float4(0.50000, 0.50000, 0.54688, 0.62500); V[7] = float4(0.70313, 0.76563, 0.84375, 0.92188); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 17) { lo = 0.020781; hi = 0.830599;
        V[0] = float4(0.00347, 0.11806, 0.22917, 0.34028); V[1] = float4(0.44444, 0.44444, 0.44444, 0.44444); V[2] = float4(0.44444, 0.44444, 0.44444, 0.44444); V[3] = float4(0.44965, 0.47569, 0.50174, 0.52257); V[4] = float4(0.54861, 0.57465, 0.59549, 0.63194);
        V[5] = float4(0.67014, 0.71354, 0.75347, 0.79167); V[6] = float4(0.83160, 0.87500, 0.90278, 0.91667); V[7] = float4(0.93403, 0.95139, 0.96528, 0.98264); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 18) { lo = 0.000258; hi = 1.000742;
        V[0] = float4(0.00087, 0.02778, 0.02778, 0.08333); V[1] = float4(0.08333, 0.16667, 0.16667, 0.25000); V[2] = float4(0.25000, 0.30556, 0.30556, 0.36111); V[3] = float4(0.36111, 0.41667, 0.41667, 0.50000); V[4] = float4(0.50000, 0.50000, 0.58333, 0.58333);
        V[5] = float4(0.63889, 0.63889, 0.69444, 0.69444); V[6] = float4(0.75000, 0.75000, 0.83333, 0.83333); V[7] = float4(0.91667, 0.91667, 0.97222, 0.97222); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 19) { lo = 0.000258; hi = 1.000742;
        V[0] = float4(0.00010, 0.05556, 0.09954, 0.12153); V[1] = float4(0.12153, 0.16667, 0.19068, 0.21181); V[2] = float4(0.21181, 0.25579, 0.29977, 0.36690); V[3] = float4(0.38889, 0.43287, 0.45486, 0.45486); V[4] = float4(0.50000, 0.54514, 0.54514, 0.56713);
        V[5] = float4(0.61111, 0.63310, 0.70023, 0.74421); V[6] = float4(0.78819, 0.78819, 0.80932, 0.83333); V[7] = float4(0.87847, 0.87847, 0.90046, 0.94444); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 20) { lo = 0.000258; hi = 1.600992;
        V[0] = float4(0.00174, 0.11111, 0.11111, 0.11111); V[1] = float4(0.11111, 0.11111, 0.11111, 0.33333); V[2] = float4(0.33333, 0.33333, 0.33333, 0.33333); V[3] = float4(0.36458, 0.38889, 0.61111, 0.61111); V[4] = float4(0.61111, 0.61111, 0.61111, 0.72222);
        V[5] = float4(0.77778, 0.83333, 0.83333, 0.83333); V[6] = float4(0.83333, 0.83333, 0.94444, 0.94444); V[7] = float4(0.94444, 0.94444, 0.94444, 0.94444); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 21) { lo = 0.000258; hi = 1.600742;
        V[0] = float4(0.00174, 0.11111, 0.11111, 0.11111); V[1] = float4(0.11111, 0.11111, 0.11111, 0.33333); V[2] = float4(0.33333, 0.33333, 0.33333, 0.33333); V[3] = float4(0.35417, 0.38889, 0.61111, 0.61111); V[4] = float4(0.61111, 0.61111, 0.61111, 0.72222);
        V[5] = float4(0.79167, 0.83333, 0.83333, 0.83333); V[6] = float4(0.83333, 0.83333, 0.94444, 0.94444); V[7] = float4(0.94444, 0.94444, 0.94444, 0.94444); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 22) { lo = 0.047148; hi = 0.973209;
        V[0] = float4(0.00039, 0.04938, 0.04938, 0.04938); V[1] = float4(0.09877, 0.09877, 0.09877, 0.14815); V[2] = float4(0.24691, 0.34568, 0.39506, 0.49383); V[3] = float4(0.49383, 0.49383, 0.55556, 0.55556); V[4] = float4(0.65432, 0.75309, 0.80247, 0.80247);
        V[5] = float4(0.80247, 0.80247, 0.80247, 0.80247); V[6] = float4(0.80247, 0.90123, 0.95062, 0.95062); V[7] = float4(0.95062, 0.95062, 0.95062, 0.95062); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 23) { lo = 0.000391; hi = 1.024609;
        V[0] = float4(0.00434, 0.18576, 0.30556, 0.30556); V[1] = float4(0.30556, 0.30556, 0.30556, 0.30556); V[2] = float4(0.30556, 0.30556, 0.30556, 0.41667); V[3] = float4(0.75000, 0.75000, 0.75000, 0.75000); V[4] = float4(0.75000, 0.75000, 0.75000, 0.75000);
        V[5] = float4(0.75000, 0.80556, 0.91667, 0.97222); V[6] = float4(0.97222, 0.97222, 0.97222, 0.97222); V[7] = float4(0.97222, 0.97222, 0.97222, 0.97222); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 24) { lo = 0.070968; hi = 1.000242;
        V[0] = float4(0.00010, 0.02778, 0.02778, 0.05556); V[1] = float4(0.05556, 0.08333, 0.08333, 0.13889); V[2] = float4(0.16667, 0.22222, 0.25000, 0.25000); V[3] = float4(0.25000, 0.31250, 0.34028, 0.34028); V[4] = float4(0.34028, 0.36806, 0.42361, 0.47917);
        V[5] = float4(0.56250, 0.61806, 0.68056, 0.68056); V[6] = float4(0.76389, 0.76389, 0.79167, 0.81944); V[7] = float4(0.84722, 0.90278, 0.90278, 0.98611); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
    else if (kind == 25) { lo = 0.005718; hi = 1.074222;
        V[0] = float4(0.00002, 0.00275, 0.01133, 0.02677); V[1] = float4(0.04673, 0.06761, 0.08763, 0.10841); V[2] = float4(0.14005, 0.17650, 0.21740, 0.25502); V[3] = float4(0.30068, 0.34886, 0.39853, 0.45284); V[4] = float4(0.50188, 0.55720, 0.60933, 0.66257);
        V[5] = float4(0.71007, 0.74725, 0.77633, 0.81409); V[6] = float4(0.85021, 0.88445, 0.90924, 0.93528); V[7] = float4(0.95747, 0.97560, 0.98949, 0.99682); V[8] = float4(1.00000, 1.00000, 1.00000, 1.00000); }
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
    float2 ph = float2(float(L) * 3.0, float(L) * 5.0) + float2(1.0, 0.6) * lab_time() * crawl / 100.0 * 40.0 * ref;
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
    if (palette == 0) {
        n = 4;
        C[0] = float3(0.0588, 0.2196, 0.0588); C[1] = float3(0.1882, 0.3843, 0.1882); C[2] = float3(0.5451, 0.6745, 0.0588); C[3] = float3(0.6078, 0.7373, 0.0588);
    }
    else if (palette == 1) {
        n = 2;
        C[0] = float3(0.2627, 0.3216, 0.2392); C[1] = float3(0.7804, 0.9412, 0.8471);
    }
    else if (palette == 2) {
        n = 16;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.1137, 0.1686, 0.3255); C[2] = float3(0.4941, 0.1451, 0.3255); C[3] = float3(0.0000, 0.5294, 0.3176);
        C[4] = float3(0.6706, 0.3216, 0.2118); C[5] = float3(0.3725, 0.3412, 0.3098); C[6] = float3(0.7608, 0.7647, 0.7804); C[7] = float3(1.0000, 0.9451, 0.9098);
        C[8] = float3(1.0000, 0.0000, 0.3020); C[9] = float3(1.0000, 0.6392, 0.0000); C[10] = float3(1.0000, 0.9255, 0.1529); C[11] = float3(0.0000, 0.8941, 0.2118);
        C[12] = float3(0.1608, 0.6784, 1.0000); C[13] = float3(0.5137, 0.4627, 0.6118); C[14] = float3(1.0000, 0.4667, 0.6588); C[15] = float3(1.0000, 0.8000, 0.6667);
    }
    else if (palette == 3) {
        n = 16;
        C[0] = float3(0.1020, 0.1098, 0.1725); C[1] = float3(0.3647, 0.1529, 0.3647); C[2] = float3(0.6941, 0.2431, 0.3255); C[3] = float3(0.9373, 0.4902, 0.3412);
        C[4] = float3(1.0000, 0.8039, 0.4588); C[5] = float3(0.6549, 0.9412, 0.4392); C[6] = float3(0.2196, 0.7176, 0.3922); C[7] = float3(0.1451, 0.4431, 0.4745);
        C[8] = float3(0.1608, 0.2118, 0.4353); C[9] = float3(0.2314, 0.3647, 0.7882); C[10] = float3(0.2549, 0.6510, 0.9647); C[11] = float3(0.4510, 0.9373, 0.9686);
        C[12] = float3(0.9569, 0.9569, 0.9569); C[13] = float3(0.5804, 0.6902, 0.7608); C[14] = float3(0.3373, 0.4235, 0.5255); C[15] = float3(0.2000, 0.2353, 0.3412);
    }
    else if (palette == 4) {
        n = 16;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(1.0000, 1.0000, 1.0000); C[2] = float3(0.4078, 0.2157, 0.1686); C[3] = float3(0.4392, 0.6431, 0.6980);
        C[4] = float3(0.4353, 0.2392, 0.5255); C[5] = float3(0.3451, 0.5529, 0.2627); C[6] = float3(0.2078, 0.1569, 0.4745); C[7] = float3(0.7216, 0.7804, 0.4353);
        C[8] = float3(0.4353, 0.3098, 0.1451); C[9] = float3(0.2627, 0.2235, 0.0000); C[10] = float3(0.6039, 0.4039, 0.3490); C[11] = float3(0.2667, 0.2667, 0.2667);
        C[12] = float3(0.4235, 0.4235, 0.4235); C[13] = float3(0.6039, 0.8235, 0.5176); C[14] = float3(0.4235, 0.3686, 0.7098); C[15] = float3(0.5843, 0.5843, 0.5843);
    }
    else if (palette == 5) {
        n = 15;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.4471, 0.1490, 0.2510); C[2] = float3(0.2510, 0.2000, 0.4980); C[3] = float3(0.8941, 0.2039, 0.9961);
        C[4] = float3(0.0549, 0.3490, 0.2510); C[5] = float3(0.5020, 0.5020, 0.5020); C[6] = float3(0.1059, 0.6039, 0.8980); C[7] = float3(0.7490, 0.7059, 0.9922);
        C[8] = float3(0.2510, 0.2941, 0.0275); C[9] = float3(0.8941, 0.4353, 0.1216); C[10] = float3(0.9451, 0.6510, 0.7490); C[11] = float3(0.1059, 0.7961, 0.0039);
        C[12] = float3(0.7490, 0.8000, 0.5020); C[13] = float3(0.5529, 0.8510, 0.7490); C[14] = float3(1.0000, 1.0000, 1.0000);
    }
    else if (palette == 6) {
        n = 16;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.0000, 0.0000, 0.6667); C[2] = float3(0.0000, 0.6667, 0.0000); C[3] = float3(0.0000, 0.6667, 0.6667);
        C[4] = float3(0.6667, 0.0000, 0.0000); C[5] = float3(0.6667, 0.0000, 0.6667); C[6] = float3(0.6667, 0.3333, 0.0000); C[7] = float3(0.6667, 0.6667, 0.6667);
        C[8] = float3(0.3333, 0.3333, 0.3333); C[9] = float3(0.3333, 0.3333, 1.0000); C[10] = float3(0.3333, 1.0000, 0.3333); C[11] = float3(0.3333, 1.0000, 1.0000);
        C[12] = float3(1.0000, 0.3333, 0.3333); C[13] = float3(1.0000, 0.3333, 1.0000); C[14] = float3(1.0000, 1.0000, 0.3333); C[15] = float3(1.0000, 1.0000, 1.0000);
    }
    else if (palette == 7) {
        n = 4;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.0000, 0.6667, 0.0000); C[2] = float3(0.6667, 0.0000, 0.0000); C[3] = float3(0.6667, 0.3333, 0.0000);
    }
    else if (palette == 8) {
        n = 4;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.3333, 1.0000, 1.0000); C[2] = float3(1.0000, 0.3333, 1.0000); C[3] = float3(1.0000, 1.0000, 1.0000);
    }
    else if (palette == 9) {
        n = 8;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.0000, 0.0000, 0.8431); C[2] = float3(0.8431, 0.0000, 0.0000); C[3] = float3(0.8431, 0.0000, 0.8431);
        C[4] = float3(0.0000, 0.8431, 0.0000); C[5] = float3(0.0000, 0.8431, 0.8431); C[6] = float3(0.8431, 0.8431, 0.0000); C[7] = float3(0.8431, 0.8431, 0.8431);
    }
    else if (palette == 10) {
        n = 2;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(1.0000, 1.0000, 1.0000);
    }
    else if (palette == 11) {
        n = 4;
        C[0] = float3(0.0784, 0.0784, 0.0784); C[1] = float3(0.4314, 0.4157, 0.3882); C[2] = float3(0.7412, 0.7216, 0.6784); C[3] = float3(0.9490, 0.9373, 0.9020);
    }
    else if (palette == 12) {
        n = 4;
        C[0] = float3(0.1686, 0.1059, 0.0549); C[1] = float3(0.4196, 0.2902, 0.1686); C[2] = float3(0.6902, 0.5412, 0.3529); C[3] = float3(0.9137, 0.8471, 0.7059);
    }
    else if (palette == 13) {
        n = 4;
        C[0] = float3(0.0431, 0.1647, 0.2902); C[1] = float3(0.1059, 0.3686, 0.5490); C[2] = float3(0.4353, 0.6588, 0.8392); C[3] = float3(0.9098, 0.9451, 0.9725);
    }
    else if (palette == 14) {
        n = 2;
        C[0] = float3(0.1059, 0.1647, 0.2863); C[1] = float3(0.9569, 0.9216, 0.8157);
    }
    else if (palette == 15) {
        n = 5;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.0000, 0.4706, 0.7490); C[2] = float3(1.0000, 0.2824, 0.6902); C[3] = float3(1.0000, 0.9098, 0.0000);
        C[4] = float3(0.0000, 0.6627, 0.3608);
    }
    else if (palette == 16) {
        n = 5;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(1.0000, 0.4235, 0.1843); C[2] = float3(1.0000, 0.2824, 0.6902); C[3] = float3(1.0000, 0.9098, 0.0000);
        C[4] = float3(0.4627, 0.3569, 0.6549);
    }
    else if (palette == 17) {
        n = 5;
        C[0] = float3(0.0510, 0.0078, 0.1294); C[1] = float3(1.0000, 0.1647, 0.4275); C[2] = float3(0.0196, 0.8510, 0.9098); C[3] = float3(0.8196, 0.9686, 1.0000);
        C[4] = float3(0.9765, 0.7843, 0.0549);
    }
    else if (palette == 18) {
        n = 6;
        C[0] = float3(0.9725, 0.9294, 0.9216); C[1] = float3(1.0000, 0.7098, 0.6549); C[2] = float3(0.9882, 0.8353, 0.8078); C[3] = float3(0.9765, 0.8627, 0.7686);
        C[4] = float3(0.9961, 0.7843, 0.6039); C[5] = float3(0.8471, 0.8863, 0.8627);
    }
    else if (palette == 19) {
        n = 6;
        C[0] = float3(0.1843, 0.1059, 0.0471); C[1] = float3(0.4353, 0.3059, 0.2157); C[2] = float3(0.6431, 0.4431, 0.2824); C[3] = float3(0.8510, 0.7020, 0.5490);
        C[4] = float3(0.9490, 0.9098, 0.8118); C[5] = float3(0.3765, 0.4235, 0.2196);
    }
    else if (palette == 20) {
        n = 6;
        C[0] = float3(0.1765, 0.0392, 0.1922); C[1] = float3(0.4157, 0.0196, 0.4471); C[2] = float3(0.6706, 0.1686, 0.4314); C[3] = float3(0.9412, 0.3529, 0.1569);
        C[4] = float3(1.0000, 0.7216, 0.1882); C[5] = float3(1.0000, 0.9529, 0.6902);
    }
    else if (palette == 21) {
        n = 5;
        C[0] = float3(0.0118, 0.0157, 0.3686); C[1] = float3(0.0000, 0.4667, 0.7137); C[2] = float3(0.0000, 0.7059, 0.8471); C[3] = float3(0.5647, 0.8784, 0.9373);
        C[4] = float3(0.7922, 0.9412, 0.9725);
    }
    else if (palette == 22) {
        n = 6;
        C[0] = float3(0.0431, 0.1686, 0.1137); C[1] = float3(0.1059, 0.2627, 0.1961); C[2] = float3(0.1765, 0.4157, 0.3098); C[3] = float3(0.3216, 0.7176, 0.5333);
        C[4] = float3(0.7176, 0.8941, 0.7804); C[5] = float3(0.9451, 0.9804, 0.9333);
    }
    else if (palette == 23) {
        n = 4;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.0000, 0.2314, 0.0000); C[2] = float3(0.0000, 0.5608, 0.0667); C[3] = float3(0.0000, 1.0000, 0.2549);
    }
    else if (palette == 24) {
        n = 4;
        C[0] = float3(0.0000, 0.0000, 0.0000); C[1] = float3(0.2275, 0.1216, 0.0000); C[2] = float3(0.6392, 0.3529, 0.0000); C[3] = float3(1.0000, 0.6902, 0.0000);
    }
    else if (palette == 25) {
        n = 6;
        C[0] = float3(0.1686, 0.0431, 0.2471); C[1] = float3(0.4157, 0.1725, 0.4392); C[2] = float3(0.7216, 0.2314, 0.3686); C[3] = float3(0.9412, 0.5412, 0.3647);
        C[4] = float3(0.9765, 0.9294, 0.4118); C[5] = float3(0.0314, 0.8510, 0.8392);
    }
    else if (palette == 26) {
        n = 5;
        C[0] = float3(0.2392, 0.1686, 0.1216); C[1] = float3(0.5451, 0.2706, 0.0745); C[2] = float3(0.8039, 0.5216, 0.2471); C[3] = float3(0.8549, 0.6471, 0.1255);
        C[4] = float3(0.9608, 0.8706, 0.7020);
    }
    else if (palette == 27) {
        n = 6;
        C[0] = float3(0.1020, 0.1020, 0.1020); C[1] = float3(0.9020, 0.2235, 0.2745); C[2] = float3(0.9451, 0.9804, 0.9333); C[3] = float3(0.6588, 0.8549, 0.8627);
        C[4] = float3(0.2706, 0.4824, 0.6157); C[5] = float3(1.0000, 0.7176, 0.0118);
    }
    else if (palette == 28) {
        n = 6;
        C[0] = float3(0.1686, 0.1765, 0.2588); C[1] = float3(0.9373, 0.1373, 0.2353); C[2] = float3(1.0000, 0.5608, 0.6392); C[3] = float3(1.0000, 0.8392, 0.8784);
        C[4] = float3(0.5529, 0.6000, 0.6824); C[5] = float3(0.9294, 0.9490, 0.9569);
    }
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

float4 lab_effect(VertData v_in)
{
    float2 uv = v_in.uv;
    float4 src = lab_img(uv);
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



// Jitter shakes the effect, Pulse + Flicker change its brightness, Reveal mixes it in.
float4 mainImage(VertData v_in) : TARGET
{
    if (motion_on == 0) return lab_effect(v_in);
    float2 uv = v_in.uv;
    float ref = uv_size.y / 1080.0;
    float2 j = float2(0.0, 0.0);
    if (mo_jitter > 0.0) {
        float tk = floor(mo_cycles(mo_jitter_rate));
        float2 r = float2(mo_rnd(tk, 3.0), mo_rnd(tk, 5.0)) * 2.0 - 1.0;
        j = floor(r * mo_jitter * ref + 0.5) / uv_size;
    }
    VertData v2 = v_in;
    v2.uv = lab_fwd(uv - j);
    float4 fx = lab_effect(v2);

    float g = 1.0;
    if (mo_pulse > 0.0) g *= 1.0 + mo_pulse / 100.0 * 0.5 * sin(6.2831853 * mo_cycles(mo_pulse_rate));
    if (mo_flicker > 0.0) {
        float r = mo_rnd(floor(mo_cycles(mo_flicker_rate)), 7.0);
        if (r > 0.5) g *= 1.0 - mo_flicker / 100.0 * (r - 0.5) * 2.0;
    }
    fx.rgb = saturate(fx.rgb * g);

    float a = saturate(mo_reveal / 100.0);
    if (a >= 1.0) return fx;
    float4 src = image.Sample(textureSampler, uv);
    float k = a;
    if (mo_reveal_mode == 1) {
        float ang = mo_reveal_angle * 0.0174532925;
        float ca = cos(ang);
        float sa = sin(ang);
        float span = abs(ca) * uv_size.x + abs(sa) * uv_size.y;
        float t = dot((uv - 0.5) * uv_size, float2(ca, sa)) / span + 0.5;
        k = saturate((a * 1.04 - t) / 0.04);
    } else if (mo_reveal_mode == 2) {
        float2 cell = floor(uv * uv_size / max(1.0, 2.0 * ref));
        k = mo_hash3(float3(cell, 77.0 + mo_seed)) < a ? 1.0 : 0.0;
    } else if (mo_reveal_mode == 3) {
        k = saturate((a * 1.04 - uv.y) / 0.04);
    }
    return lerp(src, fx, k);
}
