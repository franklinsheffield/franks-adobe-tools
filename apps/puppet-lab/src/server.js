// The small web server behind the browser source. It listens on this computer only (127.0.0.1), serves the app's own files
// and passes the latest pose numbers to every open output page. No camera picture or sound ever reaches it.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPEN = ["renderer", "src", "puppets", "models"]; // nothing else in the app folder can be read
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm", ".task": "application/octet-stream" };
// connect-src 'self' also stops MediaPipe's own usage log, which would otherwise call Google
export const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: mediastream:; connect-src 'self' blob: data:; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export async function startServer({ port = 4817, tries = 10 } = {}) {
  const viewers = new Set(); let last = { p: null, m: "face", e: null }, bound = 0;
  const server = http.createServer(async (req, res) => {
    const say = (code, text) => { res.writeHead(code, { "content-type": "text/plain" }); res.end(text); };
    // only pages opened by this computer's own name: stops a web site from reaching in through a renamed address
    if (![`127.0.0.1:${bound}`, `localhost:${bound}`].includes(req.headers.host)) return say(403, "Local use only");
    if (req.method !== "GET" && req.method !== "HEAD") return say(405, "Read only");
    const { pathname } = new URL(req.url, "http://x");
    if (pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(`retry: 1000\ndata: ${JSON.stringify(last)}\n\n`); viewers.add(res); req.on("close", () => viewers.delete(res)); return;
    }
    let rel; try { rel = decodeURIComponent({ "/": "/renderer/index.html", "/output": "/renderer/output.html" }[pathname] || pathname); } catch { return say(400, "Bad address"); }
    const file = path.normalize(path.join(ROOT, rel)), top = path.relative(ROOT, file).split(path.sep)[0];
    if (!OPEN.includes(top) || rel.includes("\0")) return say(404, "Not found");
    try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache", "content-security-policy": CSP, "x-content-type-options": "nosniff" }); res.end(body); } catch { say(404, "Not found"); }
  });
  for (let i = 0; ; i++) {
    try { await new Promise((ok, no) => { server.once("error", no); server.listen(port && port + i, "127.0.0.1", () => { server.off("error", no); ok(); }); }); break; } catch (e) { if (e.code !== "EADDRINUSE" || i >= tries) throw e; }
  }
  bound = server.address().port;
  return {
    port: bound, url: `http://127.0.0.1:${bound}`,
    viewers: () => viewers.size,
    /** Send one frame to every output page: { p: pose or null, m: "face" | "voice", e: expression or null }. */
    send(frame) {
      last = frame; const line = `data: ${JSON.stringify(frame)}\n\n`;
      for (const v of viewers) if (v.writableLength < 65536) v.write(line); // a stalled viewer skips frames instead of piling them up
    },
    close() { for (const v of viewers) v.end(); return new Promise((r) => server.close(r)); },
  };
}
