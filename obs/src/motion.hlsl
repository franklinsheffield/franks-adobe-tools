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

//@ENTRY@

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
