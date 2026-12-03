// The board games' own chatter, spoken (Frank 2026-11-30: "use what voice tokens we have left … expand what has voice").
// Every framed game page carries the Common Grounds Arcade dialogue (Voices in pages/*.html: The Watcher and the five
// Houses talk about themselves as the game goes) and fires 'arcade:say' { speaker, text } in its frame. Each speaker is
// recorded in a voice the Chamber already has; The Watcher has its own. The room re-sends the event to the Chamber
// ('chamber:arcade-say'), which plays the recording unless the voice is muted.

/** Game speaker -> voice role (voices.js). */
export const ARCADE_ROLE = { watcher: "host:watcher", oracle: "oracle:oracle-warm", alchemist: "host:alchemist", observatory: "host:observatory", seance: "host:parlour", parlour: "host:parlour", scriptorium: "host:scriptorium" };

/** Listen to one game frame's chatter. Safe to call on every load; a frame only gets one listener. */
export function hearFrame(frame) {
  const hook = () => { const w = frame.contentWindow; if (!w || w.__chamberHears) return; w.__chamberHears = true;
    w.addEventListener("arcade:say", (e) => { const d = e.detail || {}, role = ARCADE_ROLE[d.speaker]; if (role && d.text) dispatchEvent(new CustomEvent("chamber:arcade-say", { detail: { role, text: String(d.text) } })); }); };
  try { frame.addEventListener("load", hook); hook(); } catch { /* a frame from elsewhere: no voice */ }
}

