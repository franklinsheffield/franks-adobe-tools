"use strict";
// Full-size renders run here, so the window keeps answering while a big export or a batch is working.
const path = require("path");
const Stack = require(path.join(__dirname, "..", "src", "stack.js"));
onmessage = async (e) => {
  const { id, steps, src, full, tone, layers } = e.data;
  try {
    const r = await Stack.render(steps, src, full, { tone, layers, onStep: (i, n, s) => postMessage({ id, step: [i, n, s.tool] }) });
    const done = r.done.map((d) => ({ tool: d.step.tool, layers: d.r.res.layers.filter((x) => !x.hidden).map((L) => ({ name: L.name, rgba: L.rgba, mask: L.mask, color: L.color })) }));
    postMessage({ id, rgb: r.rgb, done, alpha: r.alpha }, done.length ? [] : [r.rgb.buffer]);
  } catch (err) { postMessage({ id, error: err.message }); }
};
postMessage({ ready: true });
