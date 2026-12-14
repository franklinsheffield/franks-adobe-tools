# bots: Discord bots on sn-main

The Science is Magic oracle bot (/humandesign, /astrology, /iching, /profile and the rest) and the Pixel Scape /terrain bot, at `https://bots.stratnavmarketing.com`. They run the same Worker code as Cloudflare under wrangler's local runtime (workerd). The Cloudflare Workers stay up as the fallback.

| Container | Job | Cap |
|---|---|---|
| oracle | One workerd process runs three Workers: a router, the `apps/oracle-discord` bot and the `activity/` Chamber backend. The bot and the Chamber share one `PROFILES` KV (Essence, profiles, progress), the same way they share one namespace on Cloudflare. KV and Durable Objects live in the `oracle-data` volume. | 512 MB |
| terrain | `apps/pixel-scape-discord` Worker | 320 MB |
| runner | The job runner. It replaces GitHub Actions, which is blocked by account billing. It runs Oracle readings (`scripts/job.js`) here, two at a time, and queues /terrain renders for desktop Render helpers. | 256 MB |

RAM budget: caps total 1,088 MB (512 + 320 + 256), roughly 1.1 GB. The group is budgeted at about 1.4 GB, which leaves headroom for Docker overhead.

The Workers call the runner when `JOB_URL` is set in their vars. Without it they dispatch to GitHub Actions as before, so the Cloudflare copies are unchanged.

## Paths through Traefik
- `/oracle` goes to the oracle Worker. Its Interactions Endpoint URL is `https://bots.stratnavmarketing.com/oracle`.
- `/terrain` goes to the Pixel Scape Worker. Its Interactions Endpoint URL is `https://bots.stratnavmarketing.com/terrain`.
- `houses.stratnavmarketing.com/api/*` goes to the Chamber backend. The Activity's front end stays on Cloudflare, and Discord sends only `/api` here (see Houses cutover).
- `/helper/next` and `/helper/done/<id>` are for desktop Render helpers, which use their own `HELPER_KEY`.

## Install (Frank's Mac, after DNS resolves and the Traefik check in ../README.md)
```sh
# From the repo root on the Mac: copy only what the images need
ssh sn-main 'mkdir -p /opt/stratnav/ventures/bots/src/apps /opt/stratnav/ventures/bots/src/infra/ventures/bots'
rsync -a infra/ventures/bots/ sn-main:/opt/stratnav/ventures/bots/ --exclude src
rsync -a --exclude node_modules --exclude .wrangler --exclude activity/dist apps/oracle-discord apps/pixel-scape-discord sn-main:/opt/stratnav/ventures/bots/src/apps/
rsync -a infra/ventures/bots/runner sn-main:/opt/stratnav/ventures/bots/src/infra/ventures/bots/
rsync -a infra/ventures/bots/router sn-main:/opt/stratnav/ventures/bots/src/infra/ventures/bots/
ssh sn-main 'cd /opt/stratnav/ventures/bots && for f in env runner.env oracle.vars terrain.vars; do \
  [ -f "$f" ] || cp "$f.example" "$([ $f = env ] && echo .env || echo $f)"; done; chmod 600 .env runner.env oracle.vars terrain.vars; \
  K=$(openssl rand -hex 32); H=$(openssl rand -hex 32); \
  sed -i "s/^JOB_KEY=.*/JOB_KEY=$K/" runner.env oracle.vars terrain.vars; sed -i "s/^HELPER_KEY=.*/HELPER_KEY=$H/" runner.env'
```
Frank pastes the Discord values into `oracle.vars`, `terrain.vars` and `runner.env` from Bitwarden. They are the same values as the GitHub secrets: the public keys, the app ids and `ORACLE_KEY`. Fill `TRAEFIK_*` in `.env`, then run:
```sh
ssh sn-main 'cd /opt/stratnav/ventures/bots && docker compose up -d --build && \
  echo "$(date -u +%FT%TZ) ventures-bots up (bots.stratnavmarketing.com, Discord still on Cloudflare)" >> /opt/stratnav/CUTOVER.md'
```

## Saved birth profiles (oracle KV), one time
Before the oracle cutover, copy the `PROFILES` KV from Cloudflare. On the Mac this needs `wrangler login` once:
```sh
NS=<PROFILES namespace id from: npx wrangler kv namespace list> bash infra/ventures/bots/export-kv.sh > profiles.json
scp profiles.json sn-main:/opt/stratnav/ventures/bots/ && rm profiles.json
ssh sn-main 'cd /opt/stratnav/ventures/bots && docker compose cp profiles.json oracle:/data/profiles.json && \
  docker compose exec oracle wrangler kv bulk put /data/profiles.json --binding PROFILES --local --persist-to /data && \
  docker compose exec oracle rm /data/profiles.json && rm profiles.json'
```
The profiles are sealed with `ORACLE_KEY`, so it must be the same key on both sides.

## Check before the cutover
- `curl -s https://bots.stratnavmarketing.com/oracle` and `/terrain` answer, and an unsigned POST returns 401.
- `ssh sn-main 'docker compose -f /opt/stratnav/ventures/bots/docker-compose.yml exec runner node -e "fetch(\"http://127.0.0.1:8090/healthz\").then(r=>r.text()).then(console.log)"'`

## Cutover (Frank's click, one per bot)
In the Discord Developer Portal (https://discord.com/developers/applications), open the app, go to General Information, and set Interactions Endpoint URL to the `/oracle` or `/terrain` URL above, then press Save. Discord sends a signed ping first and only saves if the server answers it.
**Rollback:** paste the old `*.workers.dev` URL back. It is in each `wrangler.toml` `PUBLIC_URL` or in the Cloudflare dashboard.

## Houses cutover (the oracle bot moves at the same time, because they share one KV)
1. Have the server stack up with `GATEWAY_OFF=1` and checked: `curl -s https://houses.stratnavmarketing.com/api/health` shows `profiles:true, tables:true`.
2. Run the KV copy above. It must happen right before the switch, so no Essence changes in between are lost.
3. **Frank, Discord Developer Portal** (https://discord.com/developers/applications): open the oracle app.
   - Under Activities > URL Mappings, add the prefix `/api` with the target `houses.stratnavmarketing.com/api`. Keep the root `/` mapping on Cloudflare.
   - Under General Information, set Interactions Endpoint URL to `https://bots.stratnavmarketing.com/oracle`.
4. **Frank, Cloudflare dashboard**: open Workers > oracle-chamber > Settings > Variables and Secrets and delete `DISCORD_BOT_TOKEN`. That stops the Cloudflare Gateway listener, so Essence gifts aren't read twice. On the server, set `GATEWAY_OFF=0` in `oracle.vars`, then run `docker compose restart oracle`.
5. Log the cutover in `/opt/stratnav/CUTOVER.md`.

Multiplayer tables can't be tested live; per the standing rule, we assume they work. Open tables on Cloudflare at switch time are dropped (they only last for one game).

**Rollback:**
1. Remove the `/api` URL mapping.
2. Paste the old `science-is-magic-oracle.science-is-magic.workers.dev` endpoint back.
3. Re-add `DISCORD_BOT_TOKEN` on Cloudflare and set `GATEWAY_OFF=1` on the server.
4. Essence earned on the server after the switch stays on the server. Copy it back with `wrangler kv bulk` the same way, in reverse.

## Render helper (desktops)
`apps/pixel-scape-discord/scripts/render-helper.js` long-polls `/helper/next`, runs `scripts/job.js` on that computer with local Chrome, and the job posts to Discord itself.
- On the Mac, double-click `scripts/Render-Helper.command`. Keys go in `~/.pixel-scape-helper` (chmod 600) as `HELPER_KEY` and `DISCORD_APP_ID`.
- If no helper picks a job up within 5 minutes, the bot edits its reply to say renders are offline.
- Next step: a Render helper switch inside the Pixel Scape desktop app and a zip in the dl hub.

## Tests
- `node --test infra/ventures/bots/runner/runner.test.mjs`
- `cd apps/pixel-scape-discord && npm test`
- `cd apps/oracle-discord && npm test`
- End to end (2026-12-14, container): a signed /terrain interaction went to wrangler dev (HTTP 200, deferred), then to the runner, then out to a helper long-poll with all inputs.
