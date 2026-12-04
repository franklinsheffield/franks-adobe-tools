# Lab Live guest relay

Cloudflare Worker behind Lab Live's **Team Inputs > Browser link** slots
(Lab Live lives in the private `franklinsheffield/lab-live` repo).

- `/g/<room>#<guestKey>`: page a teammate opens on a phone or laptop. Pick camera + mic, Join.
  Shows LIVE when their Lab Live source is on air, and the host's talkback messages.
- `/r/<room>#<hostKey>`: page Lab Live loads in a browser source to receive the feed.
- `/ws/<room>`: WebRTC signaling (one guest + one receiver per room, reconnects on its own).
- `/api/room...`: register a slot, tally, talkback, status (host key required).

Only connection setup, tally and talkback pass through the Worker. Video and audio go
directly between the guest's browser and Lab Live (STUN only for now; networks that
block direct connections will need a TURN server added to `ICE` in `worker/pages.mjs`).

Deployed by `.github/workflows/lab-live-guest-deploy.yml` on `main` to
`https://lab-live-guest.science-is-magic.workers.dev` (same Cloudflare account and
secrets as the Pixel Scape bot).

Tests: `npm test` (fast) and `tests/e2e.mjs` (two headless browsers with a fake camera
through `wrangler dev`: video + audio arrive, tally, talkback, reconnect, wrong key refused).
