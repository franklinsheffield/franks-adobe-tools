// Front door for the self-hosted Oracle pair on sn-main. One wrangler dev process runs this router, the oracle bot
// and the Oracle Chamber backend together, so both share ONE local PROFILES KV (Essence, profiles, progress)
// exactly like on Cloudflare, where both bind the same namespace.
//   /oracle/*  -> oracle bot (Discord interactions), prefix stripped
//   anything else (houses host: /api/*, /.proxy/api/*) -> Oracle Chamber backend
export function route(url) {
  if (url.pathname === "/oracle" || url.pathname.startsWith("/oracle/")) return { to: "BOT", path: url.pathname.slice(7) || "/" };
  return { to: "CHAMBER", path: url.pathname };
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url), r = route(url);
    url.pathname = r.path;
    return env[r.to].fetch(new Request(url, req));
  },
};
