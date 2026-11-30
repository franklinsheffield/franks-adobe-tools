# Adobe Tool Workshop: handoff brief

State as of 2026-11-30. Owner: Frank (GitHub `franklinsheffield`). Venture: Gray Space Studios.

## What the project is

1. **Lab suite**: Photoshop UXP plugins plus After Effects and Premiere Pro effects for Frank's team's branding work. Tools: Dithers, Chroma, Depth, Halo, Scanline, Decompressor, Paint, Batch Mock, Font, all named "<tool> Lab" (display names only; plugin IDs unchanged).
2. **Pixel Scape** (formerly Worlds Lab): standalone Electron 3D scene builder with Terrain Lab (satellite photo to 3D terrain), plus a Discord Activity and `/terrain` bot.
3. **Science is Magic** Discord server: the Oracle bot (`/humandesign`, `/astrology`, `/iching`, `/profile`), the Oracle Chamber Activity with game rooms, and five Houses that reuse one engine per channel (Oracle, Alchemist's House with Vell, Observatory with Altair, Séance Parlour with Madame Rook, Scriptorium with Wren).

## Where things live

| Path (repo `franks-adobe-tools`, public) | Holds |
|---|---|
| `plugins/`, `shared/`, `tokens/`, `tools/` | Photoshop plugins and the shared core. `npm test` runs `tests/run.js`; `npm run build` builds .ccx |
| `ae/`, `premiere/` | After Effects and Premiere Pro effects |
| `apps/worlds-brew-app/` | Pixel Scape desktop app |
| `apps/pixel-scape-discord/` | Pixel Scape Activity, `/terrain` bot, Cloudflare worker |
| `apps/oracle-discord/` | Oracle bot, Chamber and Houses. Rooms in `activity/src/<room>/`, House hosts in `activity/src/hosts/`. Tests: `node --test tests/*.test.js` |
| `.github/workflows/` | Releases (`lab-release.yml`, `ae-release.yml`), deploys (`oracle-deploy.yml`, `pixel-scape-deploy.yml`) and Discord server ops (`server-layout.yml`, `house-gate.yml`, `emoji-swap.yml`, `launch-posts.yml`, `play-posts.yml`) |
| `HANDOFF-3.0.md`, `README-*.md`, `release/` | Older handoff, per-app readmes, release notes |

Other places: project shared folder (renders, previews, asset packs); Frank's Mac `~/Downloads/franks-adobe-tools` and `/Volumes/USB DISK/2027/AI/Claudes Folder/franks-adobe-tools`; art set in repo `web-pipeline-assets` (branch `claude/project-thread-98ozqu`, `discord/science-is-magic/`). Lab Suite Playbook (Claude Doc, read before tool work): https://claude.ai/artifact/Amao2LuNY1YtJ4kj2ATjes

## State

- **Lab 3.0**: Photoshop, After Effects and Premiere all merged and released as a private GitHub release `lab-v3.0` (5 assets). The Mac AE zip is built on Frank's Mac because the account has no macOS runners. Released to Frank's public Discord on 2026-11-27 for a one-week feedback window ending about 2026-12-02.
- **Pixel Scape**: app 0.14 merged and Mac-tested. Discord app verified by Discord on 2026-11-27. Category gated to level 6+, Founding Member or Pixel Scape Access since 2026-11-28.
- **Science is Magic**: Oracle bot live since 2026-11-27. Chamber has 10+ game rooms and the Scriptorium has 10 games. House gate and level-based server layout went live on 2026-11-28 03:01Z. Emoji set is 100/100. Latest main is PR #316 (emoji swap workflow fix).

## Open items

1. After the Lab 3.0 feedback week (about 2026-12-02): delete the downloads post, lock down GitHub, start the 4.0 build.
2. Emoji role locks (PRs #315, #316) are not applied yet. Frank was asked whether to lock now or once House roles have members.
3. Pixel Scape level 6 reward post: on hold until Frank says to rewrite it.
4. House progression and monetization plan (Discord SKUs) is locked in but not built: https://claude.ai/artifact/FMroJ4tZbvombuFgBmYcN1
5. Cross-House tables, House Duel and House Cup open at Server level 4. They are planned, not built. No betting with tokens, Essence or cash.
6. Scriptorium: Letterbox, `/letters`, Commonplace Book and Sign of the Day are not built yet.
7. Observatory: star-hop to Messier link, then Phase 5 (Star Party, meteor watch, races, co-op).
8. Alchemist's House: Discovery Bench, then Commissions.
9. Selling plan (Gumroad, one-time 3-device licence, prices approved) is not launched: https://claude.ai/artifact/Hwc4DxqGGMvmKiNBw3Kjdm

## Standing rules (Frank)

- Every milestone is merged into main with update notes. Never push straight to main.
- Work order for the Adobe tools: Photoshop, then After Effects, then Premiere, then Pixel Scape.
- Every game gets animation, sound and its own Essence store items. Card games share the one card-back item type.
- New rooms must add a trophy hook `ctx.trophy?.("<roomId>", level, { won, perfect })`, an entry in `activity/src/trophies.js`, `BANTER[roomId]` lines, a `ROOM_BOOKS` entry, and Study `PLAY`/`NEW`/`FACTS` rows. Keep `credits.js` current. Follow the phone performance rules in `activity/src/perf.js`.
- Readings show data first, then possible meanings ("may"), then open questions. No advice and no yes/no verdicts.
- Real-sky features ask for the player's city only. All date entry uses DD/MM/YYYY.
- Multiplayer cannot be tested live: ship it and never ask Frank to test it.
- Panels: black theme, thin white strokes, light-blue press glow, vertical scrolling. Rows of buttons use equal sizes and spacing.
- Mac: one thread at a time. Close every document and dialog you opened. Never drive the Photoshop colour picker.
- When Frank must click something, give him the direct link and alert him in project chat.
- Out of scope: StratNav agency work. Never copy it in here.

## Recommended first steps for a new owner

1. Read the Playbook and `apps/oracle-discord/README.md`.
2. Run `npm test` at the repo root and in `apps/oracle-discord` to get a baseline.
3. Ask Frank about open items 1 and 2, which are waiting on him.
