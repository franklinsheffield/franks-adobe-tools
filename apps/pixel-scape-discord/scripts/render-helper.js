#!/usr/bin/env node
// Pixel Scape Render helper: renders /terrain jobs on THIS computer for the self-hosted bot (sn-main).
// It long-polls https://bots.stratnavmarketing.com/helper/next, runs scripts/job.js locally (same job the
// GitHub Actions workflow ran) and the job posts the image/.glb straight to Discord.
//   HELPER_URL=https://bots.stratnavmarketing.com HELPER_KEY=... DISCORD_APP_ID=... node scripts/render-helper.js
// Optional: HELPER_NAME (shown in the server's status), CHROMIUM_PATH (auto-detected on Mac/Linux/Windows).
const { spawn } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const E = process.env;
const URL_ = (E.HELPER_URL || "https://bots.stratnavmarketing.com").replace(/\/$/, "");
const NAME = E.HELPER_NAME || os.hostname();

function findChrome() {
  if (E.CHROMIUM_PATH) return E.CHROMIUM_PATH;
  const c = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"];
  return c.find((p) => fs.existsSync(p)) || "";
}

function jobEnv(inputs, base = E, chrome = findChrome()) {
  return { ...base, TOKEN: inputs.token, PLACE: inputs.place, SIZE: inputs.size || "10", VIEW: inputs.view || "oblique",
    FORMAT: inputs.format || "both", RELIEF: inputs.relief || "auto", USER: inputs.user || "someone",
    DISCORD_APP_ID: base.DISCORD_APP_ID, CHROMIUM_PATH: chrome };
}

function run(inputs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, "job.js")], { cwd: path.join(__dirname, ".."), env: jobEnv(inputs), stdio: "inherit" });
    const kill = setTimeout(() => child.kill("SIGKILL"), 12 * 60 * 1000);
    child.on("exit", (code) => { clearTimeout(kill); resolve(code || 0); });
  });
}

async function tellError(token) {
  await fetch(`https://discord.com/api/v10/webhooks/${E.DISCORD_APP_ID}/${token}/messages/@original`, {
    method: "PATCH", headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: "Pixel Scape hit an error building this one. Try again in a minute." }) }).catch(() => {});
}

async function loop() {
  if (!E.HELPER_KEY || !E.DISCORD_APP_ID) { console.error("Set HELPER_KEY and DISCORD_APP_ID."); process.exit(1); }
  if (!findChrome()) console.warn("No Chrome/Chromium found: set CHROMIUM_PATH. Images may fail.");
  console.log(`Render helper "${NAME}" connected to ${URL_}. Leave this window open; Ctrl+C stops it.`);
  const auth = { authorization: "Bearer " + E.HELPER_KEY, "x-helper-name": NAME };
  for (let wait = 1000; ; ) {
    try {
      const r = await fetch(URL_ + "/helper/next", { headers: auth, signal: AbortSignal.timeout(35000) });
      if (r.status === 401) { console.error("The server refused HELPER_KEY."); process.exit(1); }
      if (r.status === 200) {
        const job = await r.json();
        console.log(new Date().toISOString(), "rendering", job.inputs.place, "for", job.inputs.user);
        const code = await run(job.inputs);
        if (code) await tellError(job.inputs.token);
        await fetch(URL_ + "/helper/done/" + job.id, { method: "POST", headers: auth }).catch(() => {});
      } else if (r.status !== 204) throw new Error("HTTP " + r.status);
      wait = 1000;
    } catch (e) {
      console.warn("server not reachable:", e.message, `(retry in ${wait / 1000}s)`);
      await new Promise((s) => setTimeout(s, wait)); wait = Math.min(wait * 2, 60000);
    }
  }
}

if (require.main === module) loop();
module.exports = { jobEnv, findChrome };
