// Render the Chamber's branded sound effects (activity/src/sfx-cues.js) with ElevenLabs sound effects, once.
//
//   node scripts/render-sfx.mjs --dry           list the files and the rough credit cost (no API calls)
//   node scripts/render-sfx.mjs                 generate any missing cue, then (re)master every file
//   node scripts/render-sfx.mjs --redo win      generate one cue again (all its variants), then master
//   node scripts/render-sfx.mjs --raw <dir>     where the unmastered generations are kept (default: a temp folder)
//
// The key comes from ELEVENLABS_API_KEY, or the environment's network secret adds the xi-api-key header for
// api.elevenlabs.io. Cost: about 15 credits per file (the whole set of 31 files was ~450 credits on 2026-11-30).
// Mastering needs ffmpeg: trim leading/trailing silence, level each cue to its loudness target, limit peaks,
// a short fade, then write activity/sfx/<file>.mp3 (stereo 96k, full dive) and, for lite cues,
// activity/sfx/lite/<file>.mp3 (mono 48k, phones).
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CUES, filesOf, allFiles, promptOf } from "../activity/src/sfx-cues.js";

const args = process.argv.slice(2), flag = (f) => args.includes(f), opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const out = new URL("../activity/sfx/", import.meta.url).pathname, lite = join(out, "lite"), raw = opt("--raw") || join(tmpdir(), "oracle-sfx-raw");
const idOf = (file) => (CUES[file] ? file : file.replace(/-\d+$/, ""));
const files = allFiles();

if (flag("--dry")) {
  for (const f of files) console.log(f.padEnd(20), CUES[idOf(f)].lite ? "full+lite" : "full     ", promptOf(f));
  console.log(`${files.length} files, about ${files.length * 15} credits if all are generated`); process.exit(0);
}
mkdirSync(raw, { recursive: true }); mkdirSync(lite, { recursive: true });
const redo = opt("--redo"), again = new Set(redo ? filesOf(redo) : []);
const headers = { "content-type": "application/json", ...(process.env.ELEVENLABS_API_KEY ? { "xi-api-key": process.env.ELEVENLABS_API_KEY } : {}) };

for (const f of files) {
  const src = join(raw, f + ".mp3");
  if (existsSync(src) && !again.has(f)) continue;
  if (existsSync(join(out, f + ".mp3")) && !again.has(f)) continue; // mastered already, nothing to regenerate
  const c = CUES[idOf(f)];
  const r = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128", { method: "POST", headers,
    body: JSON.stringify({ text: promptOf(f), duration_seconds: c.dur, prompt_influence: 0.6 }) });
  if (!r.ok) { console.error(f, r.status, (await r.text()).slice(0, 200)); continue; }
  writeFileSync(src, Buffer.from(await r.arrayBuffer())); console.log("generated", f);
}

const ff = (a) => execFileSync("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...a], { stdio: ["ignore", "pipe", "pipe"] });
/** Integrated loudness (LUFS) of a file after a filter chain. ffmpeg prints the ebur128 summary on stderr. */
const lufs = (file, chain) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-i", file, "-af", chain + ",apad=whole_dur=1,ebur128", "-f", "null", "-"]);
  const m = String(r.stderr).match(/I:\s+(-?[\d.]+) LUFS/g); return m ? Number(m.pop().match(/-?[\d.]+/)[0]) : -20; };
for (const f of files) {
  const src = join(raw, f + ".mp3"); if (!existsSync(src)) continue;
  const c = CUES[idOf(f)];
  const trim = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse";
  const I = lufs(src, trim); // measured after trimming (padded: ebur128 needs 0.4 s; silence is gated out), then gained to the target
  const gain = Math.max(-20, Math.min(30, c.lufs - I)).toFixed(1);
  const chain = `${trim},volume=${gain}dB,alimiter=limit=0.89:level=false,afade=t=in:d=0.004,areverse,afade=t=in:d=0.04,areverse`;
  ff(["-i", src, "-af", chain, "-ac", "2", "-ar", "44100", "-b:a", "96k", join(out, f + ".mp3")]);
  if (c.lite) ff(["-i", src, "-af", chain, "-ac", "1", "-ar", "32000", "-b:a", "48k", join(lite, f + ".mp3")]);
  console.log("mastered", f, `${I.toFixed(1)} LUFS -> ${c.lufs} (${gain} dB)`);
}
