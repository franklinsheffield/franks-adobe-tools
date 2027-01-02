// Lab suite 3.1 - After Effects glue for the second Motion group: timing, loops, sweep.
// Shared by brew_ae.h (six effects) and crt_ae.cpp. Include after the AE SDK headers and motion.h.
// Its ids come last in every effect's enum, so projects saved with 3.0 keep all their values and
// the new controls open at their "nothing changes" settings.
#pragma once
#include "motion.h"

namespace brewm2 {
// ids are consecutive from `base`: topic, 12 controls, end topic (14 ids). Append only.
enum { M2_TOPIC = 0, M2_EASEIN, M2_HOLD, M2_LBLEND, M2_TEMPO, M2_PSHAPE, M2_SMOOTH, M2_RTIME, M2_RDELAY, M2_RSOFT,
       M2_SWEEP, M2_SWEEPS, M2_SWEEPW, M2_END, M2_COUNT };

static const char* REVEALS8 = "Fade|Wipe|Dissolve|Scan down|Iris|Brights first|Clouds|Blocks";
static const char* HOLDS = "Every frame|On 2s|On 3s|On 4s|On 6s|On 12s";
static const int HOLD_N[] = { 1, 2, 3, 4, 6, 12 };
static const char* PULSE_SHAPES = "Sine|Breathe|Heartbeat|Beat|Build up|Blink";

#define M2_FS(NAME, VMIN, VMAX, SMIN, SMAX, DFLT, PREC, ID) \
  AEFX_CLR_STRUCT(def); PF_ADD_FLOAT_SLIDERX(NAME, VMIN, VMAX, SMIN, SMAX, DFLT, PREC, 0, 0, ID);

inline PF_Err addMotion2(PF_InData* in_data, int base) {
  PF_Err err = PF_Err_NONE; PF_ParamDef def;
  AEFX_CLR_STRUCT(def); PF_ADD_TOPIC("Motion timing + sweep", base + M2_TOPIC);
  M2_FS("Ease in (s)", 0, 20, 0, 5, 0, 2, base + M2_EASEIN);
  AEFX_CLR_STRUCT(def); PF_ADD_POPUP("Frame hold", 6, 1, HOLDS, base + M2_HOLD);
  M2_FS("Loop blend (%)", 0, 50, 0, 50, 25, 0, base + M2_LBLEND);
  M2_FS("Tempo (BPM, 0 = Hz)", 0, 300, 0, 200, 0, 1, base + M2_TEMPO);
  AEFX_CLR_STRUCT(def); PF_ADD_POPUP("Pulse shape", 6, 1, PULSE_SHAPES, base + M2_PSHAPE);
  M2_FS("Shake smoothness (%)", 0, 100, 0, 100, 0, 0, base + M2_SMOOTH);
  M2_FS("Auto reveal (s, 0 = off)", 0, 30, 0, 5, 0, 2, base + M2_RTIME);
  M2_FS("Reveal delay (s)", 0, 60, 0, 5, 0, 2, base + M2_RDELAY);
  M2_FS("Reveal softness (%)", 0, 100, 0, 100, 4, 0, base + M2_RSOFT);
  M2_FS("Sweep (%)", 0, 100, 0, 100, 0, 0, base + M2_SWEEP);
  M2_FS("Sweep speed (passes/s)", -4, 4, -2, 2, 0.25, 2, base + M2_SWEEPS);
  M2_FS("Sweep width (%)", 5, 100, 5, 100, 50, 0, base + M2_SWEEPW);
  AEFX_CLR_STRUCT(def); PF_END_TOPIC(base + M2_END);
  return err;
}

inline void readMotion2(brew::Motion& m, PF_ParamDef* p[], int base) {
  auto f = [&](int i) { return (double)p[base + i]->u.fs_d.value; };
  auto pop = [&](int i, int n) { const int v = p[base + i]->u.pd.value - 1; return v < 0 ? 0 : v >= n ? n - 1 : v; };
  m.easeIn = f(M2_EASEIN); m.hold = HOLD_N[pop(M2_HOLD, 6)]; m.loopBlend = f(M2_LBLEND);
  m.tempo = f(M2_TEMPO); m.pulseShape = pop(M2_PSHAPE, 6); m.smooth = f(M2_SMOOTH);
  m.revealTime = f(M2_RTIME); m.revealDelay = f(M2_RDELAY); m.revealSoft = f(M2_RSOFT);
  m.sweep = f(M2_SWEEP); m.sweepSpeed = f(M2_SWEEPS); m.sweepWidth = f(M2_SWEEPW);
}
}  // namespace brewm2
