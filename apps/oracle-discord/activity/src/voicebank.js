// Pre-rendered human voice lines (voices.js is the cast). A line is recorded once per role with ElevenLabs by
// scripts/render-voices.mjs and stored as activity/voice/<role>/<key>.mp3; voice-manifest.js lists what exists.
// When the host speaks a line that has a recording, the recording plays and the text-box tick stays quiet.
// Lines with no recording yet (a reading's own text, the member's data) are shown as text with the soft tick.
import { MANIFEST, READY } from "./voice-manifest.js";

/** Strip formatting so a line on screen and the line in the script give the same key. */
export const speakable = (s) => String(s || "").replace(/\*\*|__|\*|`/g, "").replace(/\s+/g, " ").trim();

/** Put the template back: the member's name becomes {name} again, so one recording serves everyone. */
export const template = (text, name) => {
  const t = speakable(text);
  return name && name.length > 1 ? t.split(name).join("{name}") : t;
};

/** What the actor actually reads: {name} becomes the role's spoken address ("darling", "matey"…), and other
 *  placeholders are left out of recordings (a line with {result} or {system} is not pre-rendered), and
 *  *stage directions* are acted, not read. */
/** v2/Flash models read [bracket cues] aloud, so pauses become an ellipsis and every other cue is dropped. */
export const cleanCues = (t) => String(t).replace(/\s*\[(?:pause|long pause|beat)\]\s*/gi, "… ").replace(/\s*\[[a-z][a-z ]*\]\s*/gi, " ").replace(/\s{2,}/g, " ").trim();
export const script = (tpl, address = "seeker") => cleanCues(speakable(String(tpl).replace(/\*[^*\n]+\*\s*/g, ""))).replace(/\{name\}/g, address).replace(/\s+([,.!?])/g, "$1");
export const renderable = (tpl) => !/\{(?!name\})\w+\}/.test(tpl) && speakable(tpl).length > 1;

/** FNV-1a of the template: the clip's file name. */
export function lineKey(tpl) { let h = 2166136261; for (const c of speakable(tpl)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0).toString(36); }

/** The recording for this line, or null. `roles` is one role or a list in order of preference: a line belongs to
 *  one speaker's pool, so in a House the host's own lines are found under the host and a personality's under it. */
export function clipFor(roles, text, name, manifest = MANIFEST) {
  const k = lineKey(template(text, name));
  for (const role of [].concat(roles)) { const set = manifest[role]; if (set && set.includes(k)) return `voice/${role.replace(":", "-")}/${k}.mp3`; }
  return null;
}

/** Lines on screen are often several pool lines joined ("greeting + quip + joke"). Split into sentences and match
 *  the longest run of sentences that is one recorded line, left to right; parts with no recording are skipped. */
const sentences = (t) => speakable(t).split(/(?<=[.!?…])\s+/).filter(Boolean);
export function clipsFor(roles, text, name, manifest = MANIFEST) {
  const whole = clipFor(roles, text, name, manifest); if (whole) return [whole];
  const S = sentences(text), out = [];
  for (let i = 0; i < S.length; ) { let j = S.length;
    for (; j > i; j--) { const c = clipFor(roles, S.slice(i, j).join(" "), name, manifest); if (c) { out.push(c); break; } }
    i = j > i ? j : i + 1; }
  return out;
}

/** The plan for saying a line: recorded clips where they exist, and the sentences between them as live parts
 *  ({ live: template }, at most ~350 characters each) for the Worker to voice (livevoice.js). */
export function planFor(roles, text, name, manifest = MANIFEST) {
  const whole = clipFor(roles, text, name, manifest); if (whole) return [{ url: whole }];
  const S = sentences(text), out = []; let gap = [];
  const flush = () => { if (gap.length) out.push({ live: template(gap.join(" "), name) }); gap = []; };
  for (let i = 0; i < S.length; ) { let j = S.length, hit = null;
    for (; j > i; j--) { hit = clipFor(roles, S.slice(i, j).join(" "), name, manifest); if (hit) break; }
    if (hit) { flush(); out.push({ url: hit }); i = j; }
    else { if (gap.length && (gap.join(" ") + " " + S[i]).length > 350) flush(); gap.push(S[i]); i++; } }
  flush();
  return out.filter((x) => x.url || /[\p{L}\p{N}]/u.test(x.live));
}

let audio = null, muted = false, queue = [], live = null, run = 0;
export const setClipsMuted = (m) => { muted = !!m; if (m) stopClip(); };
/** fn(role, template) => Promise<url | null>: voices a line with no recording (main.js wires it when signed in). */
export const setLiveVoice = (fn) => { live = fn; };
export function stopClip() { run++; queue = []; if (audio) { audio.onended = null; audio.pause(); audio = null; } }
/** Say a line: its recordings and, when live voice is on, the parts in between. Returns true when anything will
 *  play (so the text tick stays quiet). */
export function playClip(roles, text, name, { volume = 1, onend } = {}) {
  stopClip(); if (muted || typeof Audio === "undefined") return false;
  const role = [].concat(roles)[0];
  const parts = planFor(roles, text, name).filter((x) => x.url || live);
  if (!parts.length) return false;
  queue = parts.map((x) => (x.url ? Promise.resolve(x.url) : live(role, x.live).catch(() => null))); // live parts start fetching now
  const mine = run;
  const next = async () => { const p = queue.shift(); if (!p) { audio = null; if (onend) onend(); return; }
    const url = await p; if (mine !== run) return; if (!url) return next();
    audio = new Audio(url); audio.volume = volume; audio.onended = next; audio.play().catch(() => { audio = null; queue = []; }); };
  next(); return true;
}

/** A role is ready once every one of its lines is recorded. Until then its voice is locked in the store. */
export const roleReady = (role, ready = READY) => ready.includes(role);
/** The approved audition take for a role (voice/<role>/sample.mp3), so a locked voice can still be heard. */
export const sampleFor = (role) => `voice/${String(role).replace(":", "-")}/sample.mp3`;
export function playSample(role, { volume = 1, onend } = {}) {
  stopClip(); if (muted || typeof Audio === "undefined") return false;
  audio = new Audio(sampleFor(role)); audio.volume = volume; if (onend) audio.onended = onend;
  audio.play().catch(() => { audio = null; });
  return true;
}
