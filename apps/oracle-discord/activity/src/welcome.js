// The Oracle's hello as a member walks in (Frank 2026-11-30: "the speaker often double welcomes players").
// One welcome per hello: the host's greeting, then for a returning member their rank and streak, without a second
// "welcome" when the greeting already said it.

/** The greeting line, plus "Welcome back, <rank>." for a returning member unless the greeting already welcomes. */
export function helloLine(base, { back = false, rank = "", streak = "" } = {}) {
  if (!back) return base;
  const again = /\bwelcom/i.test(base) ? ` Good to see you, ${rank}.` : ` Welcome back, ${rank}.`;
  return base + again + (streak ? ` ${streak}` : "");
}
