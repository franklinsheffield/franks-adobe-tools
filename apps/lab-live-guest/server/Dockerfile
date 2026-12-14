# Cast Spells guest relay, self-hosted (castrooms). Runs the same Worker code as Cloudflare
# under wrangler's local runtime (workerd), with Durable Object data kept in /data.
FROM node:22-bookworm-slim
WORKDIR /app
ENV CI=1 WRANGLER_SEND_METRICS=false NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --include=dev && npm cache clean --force
COPY wrangler.toml ./
COPY worker ./worker
EXPOSE 8787
# Secrets (ANTHROPIC_API_KEY, TURN_SECRET, TURN_HOST, optional YOUTUBE_API_KEY) are read from
# /app/.dev.vars, which compose mounts read-only from server/relay.vars on the host.
CMD ["npx", "wrangler", "dev", "--ip", "0.0.0.0", "--port", "8787", "--persist-to", "/data", "--show-interactive-dev-session=false", "--log-level", "warn"]
