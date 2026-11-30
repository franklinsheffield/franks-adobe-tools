// Scanline Lab 1.1.1 for OBS (obs-shaderfilter by Exeldro). Lab suite, CRT-06.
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

// ---- Scanline Lab body (port of plugins/crt-phaser/js/engine.js, classic tube) ----
// One pass: virtual scanlines, RGB convergence, phosphor mask, beam profile,
// bloom, barrel curve, rounded corners, vignette, noise, rolling band.

float lab_hash(float2 p)
{
    float3 p3 = frac(float3(p.x, p.y, p.x) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float3 lab_src(float2 uv)
{
    return image.Sample(textureSampler, clamp(uv, float2(0.0, 0.0), float2(1.0, 1.0))).rgb;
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

float4 mainImage(VertData v_in) : TARGET
{
    float2 uv = v_in.uv;
    float4 src = image.Sample(textureSampler, uv);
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
    float nz = (lab_hash(floor(op) + frac(elapsed_time * 7.13) * 97.0) * 2.0 - 1.0) * noise_amt / 100.0 * 40.0 / 255.0;
    float bandy = frac(roll_pos / 100.0 + elapsed_time * roll_speed / 400.0);
    float dyb = uv.y - bandy;
    float band = roll_strength / 100.0 * 0.35 * (exp(-pow(dyb * 12.0, 2.0)) + exp(-pow((dyb + 1.0) * 12.0, 2.0)) + exp(-pow((dyb - 1.0) * 12.0, 2.0)));
    float flk = 1.0 - flicker / 100.0 * 0.12 * (0.5 + 0.5 * sin(elapsed_time * 47.0) * sin(elapsed_time * 13.0));
    float k = vg * corner * (1.0 + band) * flk;

    float con = contrast / 100.0;
    float bri = brightness / 100.0;
    float3 o = saturate(((c * sl * k + nz) - 0.5) * con + 0.5 + (bri - 1.0) * 0.5);
    return float4(lerp(src.rgb, o, amt), lerp(src.a, 1.0, amt));
}
