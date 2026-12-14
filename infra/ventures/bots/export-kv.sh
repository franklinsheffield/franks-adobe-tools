#!/usr/bin/env bash
# Prints the oracle PROFILES KV (Cloudflare) as wrangler bulk JSON. Run on the Mac after `npx wrangler login`.
# Usage: NS=<namespace id> bash export-kv.sh > profiles.json
set -euo pipefail
NS=${NS:?set NS to the PROFILES namespace id (npx wrangler kv namespace list)}
npx wrangler kv key list --namespace-id "$NS" --remote | node -e '
const keys = JSON.parse(require("fs").readFileSync(0, "utf8")).map(k => k.name);
const { execFileSync } = require("child_process");
const out = keys.map(key => ({ key, value: execFileSync("npx", ["wrangler", "kv", "key", "get", key, "--namespace-id", process.env.NS, "--remote", "--text"], { encoding: "utf8" }) }));
process.stdout.write(JSON.stringify(out));'
