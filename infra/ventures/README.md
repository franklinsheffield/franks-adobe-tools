# Ventures services on sn-main

Frank approved 2026-12-14 (thread "Move services onto the Ventures server"). Plan: `/mnt/project-files/ventures-server/migration-plan.md`.

- One compose stack per service under `/opt/stratnav/ventures/<svc>` on sn-main. Every cutover also gets a line in `/opt/stratnav/CUTOVER.md`.
- HTTPS comes from sn-main's existing Traefik (Let's Encrypt) on 80/443. No stack opens a port. Each `.env` sets `TRAEFIK_NETWORK`, `TRAEFIK_ENTRYPOINT` and `TRAEFIK_CERTRESOLVER` (the same values castrooms uses).
- Secrets go in each stack's `.env` (chmod 600) and in Bitwarden. Frank pastes keys himself.
- The Cloudflare Workers stay up as the fallback until each service is verified.
- RAM budget for the Ventures group is about 1.1 GB: dl 64, oracle + houses 384, terrain 128, runner 256, charter 256.
- Pixel Scape renders do not run on the server. They run on desktops through the app's Render helper.

| Stack | Host | Status |
|---|---|---|
| `dl/` | dl.stratnavmarketing.com | Built. Waits on DNS. |
| `bots/` | bots.stratnavmarketing.com | Built: Workers + job runner + desktop Render helper. Waits on DNS. |
| (in `bots/`) | houses.stratnavmarketing.com | Built: the Chamber backend shares the oracle container (one KV). Cutover goes last, together with the oracle bot. |
| `charter/` | charter.stratnavmarketing.com | Waits on the Course Charter repo. |

## Read-only check before the first install (from Frank's Mac)
```sh
ssh sn-main 'docker network ls --format "{{.Name}}"; docker ps --format "{{.Names}} {{.Image}}" | grep -i traefik; \
  docker inspect $(docker ps -q --filter ancestor=traefik --filter name=traefik | head -1) --format "{{json .Args}}{{json .Config.Cmd}}"'
```
Read the network name, the HTTPS entrypoint and the certresolver name off that output.
