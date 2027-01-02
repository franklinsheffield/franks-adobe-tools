"use strict";
// Depth for the effects that work with it (Depth Lab, ASCII Lab's depth colours, Illusion Lab, Scanline's Lidar): reads the picture with the
// depth AI (src/depth-ai/, its own process, started by main.js) and hangs the result on it as img.reading. stack.js turns that into a depth field.
//   give(img, steps, { of })                 a still. of: the full-size picture it was made from; every size of one picture shares one reading
//   give(img, steps, { clip, index, run })   a frame of a clip. Near and far stay the same for the whole clip, and frames asked for in order are
//                                            steadied against the one before. run: who is asking ("view", "play", "export"), each has its own order
// Without the model (no internet on first use) effects work from brightness as they did before, and note() says so.
const path = require("path"), SRC = path.join(__dirname, "..", "src");
const Raster = require(path.join(SRC, "raster.js")), Stack = require(path.join(SRC, "stack.js")), D = require(path.join(SRC, "depth-ai", "depth-ai.js"));
const SIDE = 1400, KEEP = 150, SAMPLES = 5, AGAIN = 60000;   // points sent to the model; frames kept; frames that set a clip's range; wait before another try

function createDepth({ ipcRenderer, status }) {
  const stills = new WeakMap(), clips = new WeakMap(); let next = 1, problem = "", since = 0;
  ipcRenderer.on("depth:progress", (e, p) => status("Downloading the AI depth model, once: " + Math.round(p * 100) + "% of 50 MB...", "busy"));
  async function read(img, quality, say) {
    if (say) status(say, "busy");
    const s = Raster.fit(img, SIDE), d = await ipcRenderer.invoke("depth:run", { w: s.w, h: s.h, data: s.data, quality }); problem = ""; return d;
  }
  async function still(of) {
    let job = stills.get(of);
    if (!job) { job = read(of, "fine", "AI depth: working out what is near and far...").then((d) => Object.assign({ id: next++ }, d, D.range(d))); stills.set(of, job); job.catch(() => stills.delete(of)); }
    return job;
  }
  async function frame(img, { clip, index, run }) {
    let c = clips.get(clip); if (!c) clips.set(clip, (c = { raw: new Map(), runs: {}, rg: null }));
    if (!c.rg) c.rg = (async () => {
      const list = []; for (let i = 0; i < SAMPLES; i++) list.push(await read(await clip.frame(Math.round((clip.frames - 1) * i / (SAMPLES - 1)), SIDE), "fast", "AI depth: looking through the clip, " + (i + 1) + "/" + SAMPLES + "..."));
      return D.range(list);
    })();
    let rg; try { rg = await c.rg; } catch (e) { c.rg = null; throw e; }
    const r = c.runs[run] || {}; if (r.index === index) return r.out;
    let d = c.raw.get(index); if (!d) { d = await read(img, "fast"); c.raw.set(index, d); if (c.raw.size > KEEP) c.raw.delete(c.raw.keys().next().value); }
    const steady = r.index === index - 1 ? r.steady : new D.Steady(rg), out = Object.assign({ id: next++ }, steady.next(d, img), D.UNIT);
    c.runs[run] = { index, steady, out }; return out;
  }
  async function give(img, steps, o) {
    if (!steps.some(Stack.needsDepth)) return img;
    if (problem && performance.now() - since < AGAIN) return img;
    const begun = o.clip && (clips.get(o.clip) || { runs: {} }).runs[o.run];
    try { img.reading = await (o.clip ? frame(img, o) : still(o.of || img)); } catch (e) {
      const why = e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "");
      if (begun && o.run !== "view") throw new Error(why);   // never half a clip with one depth and half with another
      problem = why; since = performance.now(); console.warn("AI depth: " + why);
    }
    return img;
  }
  const note = (steps) => (problem && steps.some(Stack.needsDepth) ? ". AI depth is off, using brightness: " + problem : "");
  return { give, note, retry() { problem = ""; } };
}
module.exports = { createDepth };
