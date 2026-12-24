// The small web server behind the browser source. It listens on this computer only (127.0.0.1), serves the app's own files
// and passes the latest pose numbers to every open output page. No camera picture or sound ever reaches it.
// Cast Spells' Host dock works it through GET /status and POST /command. A web page cannot: a command needs the x-puppet-lab
// header, which a browser only sends to another address after asking, and this server never says yes. It also refuses any Origin.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { folderOf } from "./puppets.js";
import { ID, FILE } from "./puppetfile.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPEN = ["renderer", "src", "models"]; // nothing else in the app folder can be read; puppets have their own rule below
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webm": "video/webm", ".wasm": "application/wasm", ".task": "application/octet-stream", ".woff2": "font/woff2" };
// connect-src 'self' also stops MediaPipe's own usage log, which would otherwise call Google
export const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; media-src 'self' blob: mediastream:; connect-src 'self' blob: data:; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// our own pages may hold a small inline script: allow exactly those, by hash
const policy = (file, body) => (path.extname(file) !== ".html" ? CSP : CSP.replace("script-src 'self'", ["script-src 'self'", ...[...body.toString().matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`)].join(" ")));

/** The one list of commands another app on this computer may send. Returns the cleaned command, or null. */
export function readCommand(text) {
  let c; try { c = JSON.parse(text); } catch { return null; }
  if (!c || typeof c !== "object") return null;
  if (c.do === "source" && ["camera", "voice", "stop"].includes(c.value)) return { do: "source", value: c.value };
  if (c.do === "expression" && (c.value === null || (typeof c.value === "string" && /^[a-z0-9-]{1,32}$/.test(c.value)))) return { do: "expression", value: c.value };
  if (c.do === "puppet" && typeof c.value === "string" && ID.test(c.value)) return { do: "puppet", value: c.value };
  if (c.do === "neutral") return { do: "neutral" };
  if (c.do === "show") return { do: "show" };
  return null;
}

/** onCommand(command) gets each accepted command; status() returns what the control window shows; own = the folder with the user's own puppets. */
export async function startServer({ port = 4817, tries = 10, onCommand = null, status = () => ({}), own = null } = {}) {
  const viewers = new Set(); let last = { p: null, m: "face", e: null, u: null, r: 0 }, bound = 0;
  const server = http.createServer(async (req, res) => {
    const say = (code, text) => { res.writeHead(code, { "content-type": "text/plain" }); res.end(text); };
    // only pages opened by this computer's own name: stops a web site from reaching in through a renamed address
    if (![`127.0.0.1:${bound}`, `localhost:${bound}`].includes(req.headers.host)) return say(403, "Local use only");
    const { pathname } = new URL(req.url, "http://x");
    if (req.method === "POST" && pathname === "/command" && onCommand) {
      if (req.headers["x-puppet-lab"] !== "1" || req.headers.origin) return say(403, "Not from a web page");
      let text = ""; req.setEncoding("utf8");
      for await (const part of req) if (text.length <= 1024) text += part;
      const c = readCommand(text); if (!c || text.length > 1024) return say(400, "Unknown command");
      onCommand(c); return say(202, "ok");
    }
    if (req.method !== "GET" && req.method !== "HEAD") return say(405, "Read only");
    if (pathname === "/status") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      return res.end(JSON.stringify({ ...status(), app: "puppet-lab", viewers: viewers.size, output: "/output", width: 1080, height: 1010 }));
    }
    if (pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(`retry: 1000\ndata: ${JSON.stringify(last)}\n\n`); viewers.add(res); req.on("close", () => viewers.delete(res)); return;
    }
    let rel; try { rel = decodeURIComponent({ "/": "/renderer/index.html", "/output": "/renderer/output.html" }[pathname] || pathname); } catch { return say(400, "Bad address"); }
    const pup = rel.match(/^\/puppets\/([^/]+)\/([^/]+)$/), home = pup && (pup[2] === "puppet.json" || FILE.test(pup[2])) && folderOf(own, pup[1]);
    if (home) { try { const body = await readFile(path.join(home, pup[2])); res.writeHead(200, { "content-type": TYPES[path.extname(pup[2])], "cache-control": "no-cache", "content-security-policy": CSP, "x-content-type-options": "nosniff" }); return res.end(body); } catch { return say(404, "Not found"); } }
    const file = path.normalize(path.join(ROOT, rel)), top = path.relative(ROOT, file).split(path.sep)[0];
    if (!OPEN.includes(top) || rel.includes("\0")) return say(404, "Not found");
    try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache", "content-security-policy": policy(file, body), "x-content-type-options": "nosniff" }); res.end(body); } catch { say(404, "Not found"); }
  });
  for (let i = 0; ; i++) {
    try { await new Promise((ok, no) => { server.once("error", no); server.listen(port && port + i, "127.0.0.1", () => { server.off("error", no); ok(); }); }); break; } catch (e) { if (e.code !== "EADDRINUSE" || i >= tries) throw e; }
  }
  bound = server.address().port;
  return {
    port: bound, url: `http://127.0.0.1:${bound}`,
    viewers: () => viewers.size,
    /** Send one frame to every output page: { p: pose or null, m: "face" | "voice", e: expression or null, u: puppet id, r: its version }. */
    send(frame) {
      last = frame; const line = `data: ${JSON.stringify(frame)}\n\n`;
      for (const v of viewers) if (v.writableLength < 65536) v.write(line); // a stalled viewer skips frames instead of piling them up
    },
    close() { for (const v of viewers) v.end(); return new Promise((r) => server.close(r)); },
  };
}
