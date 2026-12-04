// Pre-render the human voice lines with ElevenLabs (activity/src/voices.js is the cast, voicebank.js plays them).
//
//   node scripts/render-voices.mjs --dry                 count lines and characters per role (no API calls, no cost)
//   node scripts/render-voices.mjs --role host:parlour   render one role's missing lines
//   node scripts/render-voices.mjs --all [--limit 50]    render every approved role's missing lines
//   node scripts/render-voices.mjs --samples [--only host-] design auditions with Voice Design (3 prompts per House host)
//   node scripts/render-voices.mjs --save host-parlour-a-2 save an approved audition to the account and cast it
//
// Only roles with an approved voice in activity/voice/cast.json ({ "host:parlour": "<voice id>" }) are rendered.
// The key comes from ELEVENLABS_API_KEY, or the environment's network secret adds the xi-api-key header for
// api.elevenlabs.io. Clips land in activity/voice/<role>/<key>.mp3 and activity/src/voice-manifest.js is rewritten.
// Already-rendered lines are skipped, so re-running costs nothing for lines that exist.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { ROLES, castOf } from "../activity/src/voices.js";
import { lineKey, script, renderable, speakable, cleanCues } from "../activity/src/voicebank.js";
import { PERSONAS } from "../activity/src/personas.js";
import { HOUSE_PERSONAS } from "../activity/src/hosts/house-personas.js";
import { HOSTS, HALL_HOSTS } from "../activity/src/hosts/index.js";
import { BANTER, PERSONA_BANTER } from "../activity/src/banter.js";
import { IDLE } from "../activity/src/idle.js";
import { GENERAL, BY_SYSTEM } from "../activity/src/jokes.js";
import { SHOP_TALK } from "../activity/src/store.js";
import { SPECIALS } from "../activity/src/persona-specials.js";
import { GREETINGS, ASK, OPEN, CLOSE } from "../src/oracle/voice.js";
import { available } from "../src/oracle/systems.js";
import { ARCADE_ROLE } from "../activity/src/boardroom/arcade-voice.js";
import vm from "node:vm";
/** The dialogue block inside a game page (Voices in pages/*.html), run on its own to read its LINES. */
function arcadeLines(page) {
  const start = page.indexOf("// Common Grounds Arcade: shared dialogue"); if (start < 0) return null;
  const root = {}; vm.runInNewContext(page.slice(start, page.indexOf("</script>", start)), { window: root, globalThis: root, module: undefined });
  return root.Voices ? root.Voices.LINES : null;
}
// The board games' dialogue (one copy per page; every page carries the same block).
const ARCADE = arcadeLines(readFileSync(new URL("../activity/src/boardroom/pages/five-pointed.html", import.meta.url), "utf8"));
const arcadeFor = (role) => strings(Object.entries(ARCADE || {}).filter(([sp]) => ARCADE_ROLE[sp] === role).map(([, v]) => Object.entries(v).filter(([k]) => k !== "name" && k !== "emoji").map(([, l]) => l)));

const here = new URL("../activity/", import.meta.url), voiceDir = new URL("voice/", here);
const args = process.argv.slice(2), flag = (f) => args.includes(f), opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const MODEL = opt("--model") || "eleven_multilingual_v2"; // 1 credit per character; eleven_flash_v2_5 is 0.5
const PER_CHAR = MODEL.includes("flash") || MODEL.includes("turbo") ? 0.5 : 1;

/** Every string anywhere inside a value (arrays and plain objects). */
const strings = (v, out = []) => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach((x) => strings(x, out)); else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out)); return out; };

/** The lines each role speaks. Only template lines (no {result}, {system}, {item}…) can be recorded ahead. */
export function linesFor(role) {
  const [k, id] = role.split(":"); let pool = [];
  if (k === "persona") pool = strings([PERSONAS[id], HOUSE_PERSONAS[id], Object.values(BANTER).map((g) => g[id]), PERSONA_BANTER[id], IDLE[id], SPECIALS[id] && SPECIALS[id].lines]);
  else if (k === "host") { const h = [...HOSTS, ...HALL_HOSTS].find((x) => x.id === id); pool = h ? strings([h.lines, h.banter, h.poke, h.perfect, (h.shelves || []).map((s) => s.talk)]) : []; }
  else if (k === "oracle") { // the Chamber's own lines (src/oracle/voice.js)
    pool = strings([GREETINGS, ASK, OPEN, CLOSE, GENERAL, BY_SYSTEM, Object.values(BANTER).map((g) => g.mystic), PERSONA_BANTER.mystic, IDLE.mystic, SHOP_TALK]); }
  pool = [...pool, ...arcadeFor(role)]; // the board games' chatter in this voice (arcade-voice.js)
  // A line whose only blank besides {name} is {system} is recorded once per system name, as the game fills it in.
  const labels = [...new Set(available().map((x) => x.label).filter(Boolean))];
  pool = pool.flatMap((l) => (/\{system\}/.test(l) && !/\{(?!name\}|system\})\w+\}/.test(l) ? labels.map((lb) => l.replace(/\{system\}/g, lb)) : [l]));
  return [...new Set(pool.filter(renderable).map(speakable))];
}

/** The casting auditions: one Voice Design prompt per Oracle voice and personality, three per House host. */
function sampleScripts() {
  const out = [];
  for (const role of ROLES) { const c = castOf(role), file = role.replace(":", "-");
    // Hosts audition prompts a/b/c; Oracle voices and personalities keep their first take's name and add -m (man) and -n (gender-neutral).
    const tag = (i) => (role.startsWith("host:") ? "-" + "abc"[i] : ["", "-m", "-n"][i]);
    if (c.alts) [c.brief, ...c.alts].forEach((brief, i) => out.push({ file: `${file}${tag(i)}`, role, brief, text: cleanCues(c.preview), guidance: c.guidance }));
    else out.push({ file, role, brief: c.brief, text: cleanCues(c.preview), guidance: c.guidance }); }
  return out;
}

const cast = () => (existsSync(new URL("cast.json", voiceDir)) ? JSON.parse(readFileSync(new URL("cast.json", voiceDir), "utf8")) : {});
const headers = (accept = "audio/mpeg") => ({ "content-type": "application/json", accept, ...(process.env.ELEVENLABS_API_KEY ? { "xi-api-key": process.env.ELEVENLABS_API_KEY } : {}) });

async function tts(voiceId, text, settings) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_64`, { method: "POST", headers: headers(), body: JSON.stringify({ text, model_id: MODEL, voice_settings: settings }) });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return Buffer.from(await r.arrayBuffer());
}

function writeManifest() {
  const M = {};
  for (const role of ROLES) { const d = new URL(role.replace(":", "-") + "/", voiceDir); if (existsSync(d)) { const ks = readdirSync(d).filter((f) => f.endsWith(".mp3") && f !== "sample.mp3").map((f) => f.slice(0, -4)).sort(); if (ks.length) M[role] = ks; } }
  const READY = ROLES.filter((r) => M[r] && linesFor(r).every((l) => M[r].includes(lineKey(l))));
  writeFileSync(new URL("src/voice-manifest.js", here), `// Generated by scripts/render-voices.mjs: the recorded line keys for each voice role, and READY = roles with every line\n// recorded. A voice or personality whose role is not READY is locked in the store (its audition sample still plays).\nexport const MANIFEST = ${JSON.stringify(M)};\nexport const READY = ${JSON.stringify(READY)};\n`);
  return M;
}

if (flag("--dry")) {
  let total = 0; const rows = [];
  for (const role of ROLES) { const L = linesFor(role), c = castOf(role), chars = L.reduce((n, l) => n + script(l, c.address).length, 0); total += chars; rows.push([role, L.length, chars]); }
  for (const [r, n, c] of rows) console.log(`${r.padEnd(26)} ${String(n).padStart(5)} lines ${String(c).padStart(7)} chars`);
  console.log(`TOTAL ${rows.reduce((n, r) => n + r[1], 0)} lines, ${total} characters = ${Math.round(total * PER_CHAR)} credits on ${MODEL}`);
} else if (flag("--samples")) {
  // Voice Design: each prompt returns a few candidate voices; every candidate is saved as an mp3 to audition, and
  // samples.json keeps their generated ids so an approved one can be saved to the account with --save.
  const dir = new URL("samples/", voiceDir), only = opt("--only"); mkdirSync(dir, { recursive: true });
  const log = existsSync(new URL("samples.json", dir)) ? JSON.parse(readFileSync(new URL("samples.json", dir), "utf8")) : {};
  for (const sm of sampleScripts()) { if (only && !sm.file.startsWith(only)) continue; if (log[sm.file] && !flag("--redo")) { console.log("have", sm.file); continue; }
    let r; for (let tries = 0; tries < 6; tries++) { // the design endpoint rate-limits bursts: back off and retry
      r = await fetch("https://api.elevenlabs.io/v1/text-to-voice/design", { method: "POST", headers: headers("application/json"),
        body: JSON.stringify({ voice_description: sm.brief, text: sm.text, model_id: opt("--design-model") || "eleven_multilingual_ttv_v2", guidance_scale: sm.guidance / 10, loudness: 0.5 }) });
      if (r.status !== 429) break; await new Promise((ok) => setTimeout(ok, 20000 * (tries + 1)));
    }
    if (!r.ok) throw new Error(`Voice Design ${r.status} for ${sm.file}: ${(await r.text()).slice(0, 400)}`);
    const j = await r.json(); log[sm.file] = { role: sm.role, brief: sm.brief, previews: [] };
    (j.previews || []).forEach((pv, i) => { const f = `${sm.file}-${i + 1}.mp3`; writeFileSync(new URL(f, dir), Buffer.from(pv.audio_base_64, "base64")); log[sm.file].previews.push({ file: f, id: pv.generated_voice_id, secs: pv.duration_secs }); });
    writeFileSync(new URL("samples.json", dir), JSON.stringify(log, null, 2)); console.log("designed", sm.file, (j.previews || []).length, "takes"); }
} else if (opt("--save")) {
  // --save host-parlour-a-2 : save that audition as a voice on the account and cast it in its role.
  const want = opt("--save"), dir = new URL("samples/", voiceDir), log = JSON.parse(readFileSync(new URL("samples.json", dir), "utf8"));
  const [file, s] = Object.entries(log).find(([, s]) => s.previews.some((p) => p.file === want + ".mp3")) || []; if (!s) throw new Error("no audition " + want);
  const pv = s.previews.find((p) => p.file === want + ".mp3");
  const r = await fetch("https://api.elevenlabs.io/v1/text-to-voice", { method: "POST", headers: headers("application/json"), body: JSON.stringify({ voice_name: `SiM ${file}`, voice_description: s.brief.slice(0, 1000), generated_voice_id: pv.id }) });
  if (!r.ok) throw new Error(`save ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const { voice_id } = await r.json(), C = cast(); C[s.role] = voice_id; writeFileSync(new URL("cast.json", voiceDir), JSON.stringify(C, null, 2) + "\n"); console.log("cast", s.role, "=", voice_id);
} else if (flag("--all") || opt("--role")) {
  // --role takes one role or a comma list. Three requests run at once (the Creator plan allows a few in parallel).
  const C = cast(), roles = opt("--role") ? opt("--role").split(",") : ROLES, limit = +(opt("--limit") || Infinity); let made = 0, spent = 0;
  const jobs = [];
  for (const role of roles) {
    const vid = C[role]; if (!vid) { console.log("not approved yet:", role); continue; }
    const c = castOf(role), d = new URL(role.replace(":", "-") + "/", voiceDir); mkdirSync(d, { recursive: true });
    for (const l of linesFor(role)) { const f = new URL(lineKey(l) + ".mp3", d); if (!existsSync(f) && jobs.length < limit) jobs.push({ vid, f, t: script(l, c.address), s: c.settings }); }
  }
  const work = async () => { for (let j; (j = jobs.shift()); ) {
    for (let tries = 0; ; tries++) { try { writeFileSync(j.f, await tts(j.vid, j.t, j.s)); break; } catch (e) { if (tries > 4 || !/ 429| 5\d\d|fetch failed/.test(e.message)) throw e; await new Promise((ok) => setTimeout(ok, 5000 * (tries + 1))); } }
    made++; spent += j.t.length * PER_CHAR; if (made % 100 === 0) console.log("rendered", made); } };
  try { await Promise.all([work(), work(), work()]); } finally { writeManifest(); console.log(`rendered ${made} lines, about ${Math.round(spent)} credits`); }
} else if (flag("--manifest")) console.log(Object.fromEntries(Object.entries(writeManifest()).map(([k, v]) => [k, v.length])));
else if (flag("--list-samples")) for (const s of sampleScripts()) console.log(s.file, "|", s.guidance + "%", "|", s.brief);
else console.log("usage: --dry | --samples --voices '{json}' | --role <role> | --all [--limit n] | --manifest | --list-samples");
