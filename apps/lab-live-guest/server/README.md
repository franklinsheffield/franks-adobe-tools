# castrooms: self-hosted Cast Spells rooms

The Cast Spells guest relay on the StratNav droplet (sn-main), at https://castrooms.stratnavmarketing.com.
It covers rooms for recording only: guest links, the waiting room, room chat, Team Inputs, stage controls and the Oracle.
No live streaming or watch link is served here (Frank, 2026-12-12, to protect the droplet's transfer allowance).
The Cloudflare Worker (lab-live-guest) stays up as a fallback.

## What runs
| Container | Job | Ports |
|---|---|---|
| relay | The Worker code from `../worker` under wrangler's local runtime; room data in the `relay-data` volume. Routed by sn-main's existing Traefik (HTTPS, Let's Encrypt) via labels | via Traefik 80/443 |
| turn | coturn. It relays guest video only when a network blocks a direct connection; time-limited credentials come from the relay at `/api/ice` | 3478 tcp/udp, 49160-49200 udp |

Guest video normally goes straight from the guest's browser to Cast Spells and never touches the droplet.

## Before installing
1. DNS: an A record for `castrooms.stratnavmarketing.com`, pointing to `164.92.65.38`, DNS only. Agency Command manages it.
2. Frank's OK for installs and ports (given 2026-12-12).

## Install (from Frank's Mac, ssh alias `sn-main`)
sn-main already runs Traefik on 80/443, and its apps live under `/opt/stratnav/<app>`. castrooms adds no web proxy and opens no web ports.
1. Read-only: find Traefik's network, entrypoint and certresolver (`docker network ls`, `docker inspect` on the Traefik container), the same ones the other stacks use.
2. Install:
```sh
rsync -a --exclude node_modules --exclude .wrangler apps/lab-live-guest/ sn-main:/opt/stratnav/castrooms/
ssh sn-main
cd /opt/stratnav/castrooms/server
cp .env.example .env     # fill in TRAEFIK_NETWORK / TRAEFIK_ENTRYPOINT / TRAEFIK_CERTRESOLVER from step 1
sed -i "s/^TURN_SECRET=.*/TURN_SECRET=$(openssl rand -hex 32)/" .env
cp relay.vars.example relay.vars && sed -i "s/^TURN_SECRET=.*/$(grep ^TURN_SECRET .env)/" relay.vars
chmod 600 .env relay.vars
ufw allow 3478 && ufw allow 49160:49200/udp     # TURN only
docker compose up -d --build
```
Frank adds `ANTHROPIC_API_KEY` to `relay.vars` himself, then runs `docker compose restart relay`.
Add an entry to `/opt/stratnav/CUTOVER.md`.

## Check
- `curl -s https://castrooms.stratnavmarketing.com/` should return "Cast Spells guest relay".
- `curl -s https://castrooms.stratnavmarketing.com/api/ice` should list a `turn:` entry.
- Logs: `docker compose logs -f relay turn`.

## Point Cast Spells at it
In Cast Spells' user.ini (lab-live folder), under `[LabLive]`, set
`GuestRelay=https://castrooms.stratnavmarketing.com`. Remove the line to go back to Cloudflare.

## Update
Run the rsync again, then `docker compose up -d --build relay`.

## Limits that protect the droplet
- Room cap of 6 (host + 5), enforced in the relay.
- TURN: at most 60 relayed sessions, at about 1.5 Mbit/s each.
- Memory caps: 512 MB for the relay, 256 MB for TURN.
