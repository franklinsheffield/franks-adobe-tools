// Questions the House guide couldn't answer (KV "guide-miss:", kept 60 days, question text only), run by
// .github/workflows/guide-post.yml (mode: misses). Read them weekly and add entries to src/guide/knowledge.js.
// Env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID.
import { MISS_PREFIX } from "../src/guide/index.js";
const { CLOUDFLARE_API_TOKEN: T, CLOUDFLARE_ACCOUNT_ID: A } = process.env;
if (!T || !A) { console.error("Cloudflare secrets missing"); process.exit(1); }
const cf = async (path, raw = false) => { const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${A}/storage/kv/namespaces${path}`, { headers: { authorization: "Bearer " + T } }); if (!r.ok) throw new Error(path + ": " + r.status); return raw ? r.text() : r.json(); };
const ns = (await cf("?per_page=100")).result.find((n) => n.title === "oracle-profiles");
if (!ns) { console.log("no oracle-profiles namespace yet"); process.exit(0); }
const keys = (await cf(`/${ns.id}/keys?prefix=${encodeURIComponent(MISS_PREFIX)}&limit=1000`)).result.map((k) => k.name).sort();
console.log(`${keys.length} unanswered question(s) in the last 60 days`);
for (const k of keys) console.log(`${k.slice(MISS_PREFIX.length, MISS_PREFIX.length + 10)}  ${await cf(`/${ns.id}/values/${encodeURIComponent(k)}`, true)}`);
