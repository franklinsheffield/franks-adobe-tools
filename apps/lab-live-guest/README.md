# Cast Spells guest relay

Cloudflare Worker behind Cast Spells' **Team Inputs > Browser link** slots
(Cast Spells lives in the private `franklinsheffield/lab-live` repo).

- `/g/<room>#<guestKey>`: page a teammate opens on a phone or laptop. Pick camera + mic, Join.
  Shows LIVE when their Cast Spells source is on air, and the host's talkback messages.
- `/r/<room>#<hostKey>`: page Cast Spells loads in a browser source to receive the feed.
- `/ws/<room>`: WebRTC signaling (one guest + one receiver per room, reconnects on its own).
- `/api/room...`: register a slot, tally, talkback, status (host key required).

Only connection setup, tally and talkback pass through the Worker. Video and audio go
directly between the guest's browser and Cast Spells. Pages get their ICE servers from
`/api/ice`: public STUN by default, plus a coturn TURN server with time-limited credentials when
`TURN_SECRET` and `TURN_HOST` are set (the self-hosted castrooms setup, see `server/README.md`).

Self-hosted copy for recording rooms: `server/` (Docker: relay behind the server's Traefik + coturn) on the
StratNav droplet at `https://castrooms.stratnavmarketing.com`. See `server/README.md`.

Deployed by `.github/workflows/lab-live-guest-deploy.yml` on `main` to
`https://lab-live-guest.science-is-magic.workers.dev` (same Cloudflare account and
secrets as the Pixel Scape bot).

Tests: `npm test` (fast) and `tests/e2e.mjs` (two headless browsers with a fake camera
through `wrangler dev`: video + audio arrive, tally, talkback, reconnect, wrong key refused).

## Room chat and the Oracle

- `/api/studio...` + `/chat/<studio>`: one room chat per Cast Spells install. Every guest slot
  gets a seat (its room id + guest key); SRT/NDI guests use the chat-only link `?chat=1&s=<studio>`.
  Guest text passes a small word filter; the host can mute a guest, remove a seat, or clear the chat.
- **The Oracle**: a message that starts with `@Oracle` or `Hey Oracle` (from the host, a guest,
  the host's on-device "Hey Oracle" wake word, or a guest's "Hold to ask Oracle" button) is answered
  in the chat by Claude (`worker/oracle.mjs`, model `claude-opus-5-5`, low effort, last 20 chat lines as
  context). Needs the `ANTHROPIC_API_KEY` secret (GitHub secret of the same name; the deploy
  workflow copies it to the Worker). Spend is capped per studio per day by `ORACLE_DAILY_CAP_USD`
  (set to 2 in wrangler.toml, sized for a $20 credit) and one question per 3 seconds; without a key the Oracle says it isn't connected.
- The e2e test points the Oracle at a local stand-in API (`ANTHROPIC_BASE_URL`), so no key or
  money is needed in CI.
