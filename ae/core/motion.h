// Frank's Brew suite - After Effects shared Motion group.
// Every effect has these controls; each tool maps the evaluated values onto its
// own engine (see effects/<tool>/<tool>_motion.h). Motion off = still frame.
// Motion 2 (suite 3.2) adds: loops without a seam (Loop blend), Ease in, Frame hold, Tempo, Pulse
// shapes, Smoothness for shake and flicker, Sweep, timed reveals and four more reveal modes.
#pragma once
#include "brew_math.h"

namespace brew {

enum RevealMode { REVEAL_FADE = 0, REVEAL_WIPE, REVEAL_DISSOLVE, REVEAL_SCAN, REVEAL_IRIS, REVEAL_BRIGHT, REVEAL_CLOUDS, REVEAL_BLOCKS };
enum PulseShape { PULSE_SINE = 0, PULSE_BREATHE, PULSE_HEART, PULSE_BEAT, PULSE_BUILD, PULSE_BLINK };

struct Motion {
  bool animate = false;
  double speed = 100;        // % of every built-in motion
  double loopFrames = 0;     // 0 = endless, else seamless loop length
  double seed = 0;           // 0 = the look's own randomness
  double boil = 0;           // re-roll random parts every N frames (0 = off)
  double driftX = 0, driftY = 0;   // px/s at full resolution
  double spin = 0;           // deg/s
  double pulse = 0, pulseRate = 1;       // %, Hz
  double flicker = 0, flickerRate = 12;  // %, Hz
  double jitter = 0, jitterRate = 12;    // px, Hz
  double reveal = 100; int revealMode = REVEAL_FADE; double revealAngle = 0;
  double morph = 0;          // % toward Look B (handled by the effect glue)
  // Motion 2
  double easeIn = 0;         // s the motion takes to get up to speed (endless motion only)
  double hold = 1;           // the whole motion steps every N frames (stop motion); the footage keeps running
  double loopBlend = 25;     // % of the loop used to melt its end into its start, only when something would jump
  double tempo = 0;          // BPM: Pulse and the tools' swells count in beats; 0 = Hz
  int pulseShape = PULSE_SINE;
  double smooth = 0;         // % : 0 = Jitter and Flicker step, 100 = they glide
  double revealTime = 0, revealDelay = 0;  // s: the effect builds in by itself (and out again at the end of a loop)
  double revealSoft = 4;     // % edge softness
  double sweep = 0, sweepSpeed = 0.25, sweepWidth = 50;  // % how far the effect gathers in a travelling band, passes/s, % of the frame
};

inline double smoothstep01(double t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

// Time base for one frame: loop-aware helpers so loops are seamless.
struct Clock {
  double te = 0;        // effective seconds (speed applied, wrapped to the loop)
  double loopSec = 0;   // 0 = endless
  double fps = 30;
  long frame = 0;       // effective frame index (wraps with the loop)
  bool on = false;
  double tc = 0, loopComp = 0;   // comp seconds (wrapped), loop length in comp seconds
  double beat = 1;               // rate multiplier of Tempo
  double blend = 0;              // 0..1: how far this frame has melted into the loop's start
  bool canBlend = false;
  mutable bool raw = false;      // something moved that does not close by itself: the melt is needed

  static Clock make(const Motion& m, double timeSec, double fps) {
    Clock c; c.fps = fps > 0 ? fps : 30; c.on = m.animate;
    if (!m.animate) return c;
    double tc = timeSec;                       // comp seconds
    if (m.loopFrames > 0) {                    // the loop is counted in comp frames
      double L = m.loopFrames / c.fps;
      tc = std::fmod(tc, L); if (tc < 0) tc += L;
      c.loopSec = L * m.speed / 100;           // loop length in effective time
      c.loopComp = L;
    }
    c.frame = (long)std::floor(tc * c.fps + 1e-6);
    if (m.hold > 1) { long n = (long)m.hold; c.frame = (long)std::floor((double)c.frame / n) * n; tc = c.frame / c.fps; }
    c.tc = tc;
    double u = tc;
    if (c.loopComp > 0) {
      c.canBlend = m.loopBlend > 0;
      const double B = c.loopComp * clamp(m.loopBlend / 100, 0, 1);
      if (c.canBlend && tc > c.loopComp - B) c.blend = smoothstep01((tc - (c.loopComp - B)) / B);
    } else if (m.easeIn > 0 && tc > 0) u = tc < m.easeIn ? tc * tc / (2 * m.easeIn) : tc - m.easeIn / 2;
    c.te = u * m.speed / 100;
    if (m.tempo > 0) c.beat = m.tempo / 60;
    return c;
  }
  // the same frame one loop earlier: what the end of the loop melts into
  Clock earlier() const { Clock c = *this; c.te -= loopSec; return c; }
  // whole cycles in one loop, never none
  double whole(double hz) const { double k = std::round(hz * loopSec); return k == 0 && hz != 0 ? (hz < 0 ? -1 : 1) : k; }
  // cycles completed by a periodic motion of `hz`; whole cycles per loop when looping
  double cycles(double hz) const {
    if (!on) return 0;
    if (loopSec > 0) return whole(hz) / loopSec * te;
    return hz * te;
  }
  // number of the current step of something that changes `hz` times a second (wraps with the loop)
  long wrapTick(long t, double hz) const {
    if (loopSec > 0) { long k = (long)std::max(1.0, std::fabs(whole(hz))); t %= k; if (t < 0) t += k; }
    return t;
  }
  long tick(double hz) const { return wrapTick((long)std::floor(cycles(hz) + 1e-9), hz); }
  // distance travelled at `rate` units/s by a pattern repeating every `period` units (0 = never repeats)
  double drift(double rate, double period) const {
    if (!on || rate == 0) return 0;
    if (loopSec > 0) {
      double k = period > 0 ? std::round(rate * loopSec / period) : 0;
      if (k != 0) return k * period / loopSec * te;
      if (period > 0 && !canBlend) return 0;
      raw = true;
    }
    return rate * te;
  }
  double spin(double degPerSec) const { return drift(degPerSec, 360); }
  // deterministic random 0..1 for an integer tick
  static double rnd(long tick, double salt, double seed) { return (hashNoise((double)tick, salt, seed + 101) + 1) / 2; }
  // random 0..1 that steps `hz` times a second, or glides from one value to the next (smooth 0..1)
  double noise(double hz, double salt, double seed, double smooth) const {
    const long i = tick(hz);
    if (smooth <= 0) return rnd(i, salt, seed);
    const double x = cycles(hz), f = clamp(x - std::floor(x + 1e-9), 0, 1), s = std::min(1.0, smooth), t = clamp((f - (1 - s)) / s, 0, 1);
    const double a = rnd(wrapTick(i - 1, hz), salt, seed), b = rnd(i, salt, seed), c = rnd(wrapTick(i + 1, hz), salt, seed), d = rnd(wrapTick(i + 2, hz), salt, seed);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));   // Catmull-Rom: no stop at every value
  }
  // the frame index used for random parts: boil steps every N frames, else every frame
  long randomTick(const Motion& m) const { if (!on) return 0; return m.boil > 0 ? frame / (long)std::max(1.0, m.boil) : frame; }
};

// One swing of a pulse, -1..1 (Heartbeat and Beat rest at -0.5 and hit 1, so a hit also shows on pure black and white looks)
inline double pulseWave(int shape, double cycles) {
  const double TAU = 6.28318530717958647692, p = cycles - std::floor(cycles);
  auto bump = [&](double at, double w) { double d = p - at; d -= std::round(d); return std::exp(-d * d / (2 * w * w)); };
  switch (shape) {
    case PULSE_BREATHE: return (std::exp(std::sin(TAU * (p - 0.25))) - 0.36787944117144233) / 1.1752011936438014 - 1;
    case PULSE_HEART: return 1.5 * std::min(1.0, bump(0.12, 0.045) + 0.6 * bump(0.34, 0.06)) - 0.5;
    case PULSE_BEAT: return 1.5 * (p < 0.04 ? p / 0.04 : std::pow(1 - (p - 0.04) / 0.96, 3)) - 0.5;
    case PULSE_BUILD: return p < 0.94 ? p / 0.94 * 2 - 1 : 1 - 2 * smoothstep01((p - 0.94) / 0.06);
    case PULSE_BLINK: return p < 0.5 ? 1 : -1;
    default: return std::sin(TAU * cycles);
  }
}
// Swing of a tool's own breathing control: same shape and tempo as Pulse
inline double swell(const Motion& m, const Clock& c, double rate) { return c.on ? pulseWave(m.pulseShape, c.cycles(rate * c.beat)) : 0; }

// Brightness multiplier from Pulse + Flicker
inline double motionGain(const Motion& m, const Clock& c) {
  if (!c.on) return 1;
  double g = 1;
  if (m.pulse > 0) g *= 1 + m.pulse / 100 * 0.5 * swell(m, c, m.pulseRate);
  if (m.flicker > 0) {
    double r = std::min(1.0, c.noise(m.flickerRate, 7, m.seed, m.smooth / 100));
    if (r > 0.5) g *= 1 - m.flicker / 100 * (r - 0.5) * 2;
  }
  return g;
}

// How much of the effect is in (0..1): the Reveal slider times the timed reveal
inline double revealAmount(const Motion& m, const Clock& c) {
  double a = clamp(m.reveal / 100, 0, 1);
  if (c.on && m.revealTime > 0) {
    double u = (c.tc - m.revealDelay) / m.revealTime;
    if (c.loopComp > 0) u = std::min(u, (c.loopComp - c.tc) / m.revealTime);   // and out again at the end of the loop
    a *= smoothstep01(u);
  }
  return a;
}
// soft value noise, about 0..1, for the Clouds reveal
inline double cloudNoise(double x, double y, double seed) {
  double v = 0, amp = 0.55;
  for (int o = 0; o < 4; o++, x *= 2.03, y *= 2.03, amp *= 0.5) {
    double ix = std::floor(x), iy = std::floor(y), fx = smoothstep01(x - ix), fy = smoothstep01(y - iy);
    auto H = [&](double a, double b) { return (hashNoise(a, b, 311 + seed + o * 17) + 1) / 2; };
    v += amp * ((H(ix, iy) * (1 - fx) + H(ix + 1, iy) * fx) * (1 - fy) + (H(ix, iy + 1) * (1 - fx) + H(ix + 1, iy + 1) * fx) * fy);
  }
  return clamp((v - 0.22) / 0.6, 0, 1);
}

// Post pass: Jitter (shift the effect), Reveal and Sweep (mix with the source). sc = render scale.
inline void motionPost(const Motion& m, const Clock& c, const Image& src, OutImage& out, double sc) {
  int w = out.w, h = out.h;
  if (c.on && m.jitter > 0) {
    const double s = m.smooth / 100, k = m.jitter * sc;
    double dx = (c.noise(m.jitterRate, 3, m.seed, s) * 2 - 1) * k, dy = (c.noise(m.jitterRate, 5, m.seed, s) * 2 - 1) * k;
    if (s <= 0) { dx = std::round(dx); dy = std::round(dy); }       // steps land on whole pixels, glides in between
    if (dx != 0 || dy != 0) {
      std::vector<float> o = out.px;
      for (int y = 0; y < h; y++) {
        const double sy = clamp(y - dy, 0, h - 1); const int y0 = (int)sy, y1 = std::min(h - 1, y0 + 1); const float ty = (float)(sy - y0);
        for (int x = 0; x < w; x++) {
          const double sx = clamp(x - dx, 0, w - 1); const int x0 = (int)sx, x1 = std::min(w - 1, x0 + 1); const float tx = (float)(sx - x0);
          const float *A = &o[((size_t)y0 * w + x0) * 4], *B = &o[((size_t)y0 * w + x1) * 4], *C = &o[((size_t)y1 * w + x0) * 4], *D = &o[((size_t)y1 * w + x1) * 4];
          float* p = &out.px[((size_t)y * w + x) * 4];
          for (int q = 0; q < 4; q++) { const float t = A[q] + (B[q] - A[q]) * tx, b = C[q] + (D[q] - C[q]) * tx; p[q] = t + (b - t) * ty; }
        }
      }
    }
  }
  const double a = revealAmount(m, c), sweep = c.on ? clamp(m.sweep / 100, 0, 1) : 0;
  if (a >= 1 && sweep <= 0) return;
  double ang = m.revealAngle * 3.14159265358979 / 180, ca = std::cos(ang), sa = std::sin(ang);
  double span = std::fabs(ca) * w + std::fabs(sa) * h, soft = std::max(0.002, m.revealSoft / 100), diag = std::sqrt((double)w * w + (double)h * h) / 2;
  const double at = c.on ? c.cycles(m.sweepSpeed) : 0, half = clamp(m.sweepWidth / 100, 0.02, 1) / 2, cell = std::max(1.0, 48 * sc);
  auto edge = [&](double t) { return clamp((a * (1 + soft) - t) / soft, 0, 1); };
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    size_t i = (size_t)y * w + x;
    const double along = ((x - w / 2.0) * ca + (y - h / 2.0) * sa) / span + 0.5;
    double k = 1;
    if (a < 1) switch (m.revealMode) {
      case REVEAL_WIPE: k = edge(along); break;
      case REVEAL_DISSOLVE: { double r = (hashNoise(std::floor(x / std::max(1.0, 2 * sc)), std::floor(y / std::max(1.0, 2 * sc)), 77 + m.seed) + 1) / 2; k = r < a ? 1 : 0; break; }
      case REVEAL_SCAN: k = edge((double)y / h); break;
      case REVEAL_IRIS: k = edge(std::sqrt((x - w / 2.0) * (x - w / 2.0) + (y - h / 2.0) * (y - h / 2.0)) / diag); break;
      case REVEAL_BRIGHT: k = edge(1 - (src.R[i] * 0.299 + src.G[i] * 0.587 + src.B[i] * 0.114) / 255); break;
      case REVEAL_CLOUDS: k = a <= 0 ? 0 : edge(cloudNoise((x - w / 2.0) / (260 * sc), (y - h / 2.0) / (260 * sc), m.seed)); break;
      case REVEAL_BLOCKS: k = edge((hashNoise(std::floor(x / cell), std::floor(y / cell), 91 + m.seed) + 1) / 2); break;
      default: k = a;
    }
    if (sweep > 0) {                      // a band that leaves on one side as it enters on the other
      double d = along - at; d = std::fabs(d - std::round(d));
      k *= 1 - sweep * (1 - (d < half ? 0.5 + 0.5 * std::cos(3.14159265358979 * d / half) : 0));
    }
    float* p = &out.px[i * 4];
    p[0] = (float)(src.R[i] + (p[0] - src.R[i]) * k); p[1] = (float)(src.G[i] + (p[1] - src.G[i]) * k);
    p[2] = (float)(src.B[i] + (p[2] - src.B[i]) * k); p[3] = (float)(src.A[i] + (p[3] - src.A[i]) * k);
  }
}

// Renders a frame with draw(clock, out). Near the end of a loop, when something in it does not close by
// itself (a slow Drift or Spin), the frame one loop earlier is melted in, so the motion only ever runs forward.
template <class F> bool loopRender(const Clock& c, OutImage& out, F draw) {
  c.raw = false;
  if (!draw(c, out)) return false;
  if (!c.raw || c.blend <= 0) return true;
  OutImage o2; if (!draw(c.earlier(), o2)) return false;
  for (size_t i = 0; i < out.px.size(); i++) out.px[i] = (float)(out.px[i] + (o2.px[i] - out.px[i]) * c.blend);
  return true;
}

} // namespace brew
