# Front End Web Lab: handoff brief

State as of 2026-11-30. Owner: Frank (GitHub `franklinsheffield`).

## What the project is

The Web Pipeline Kit: a Next.js starter and pattern site for building parallax sections, interactive React UI, buyer-psychology themes and 3D space scenes the same way every time. The live site is https://web-pipeline-kit.vercel.app. Its 3D model and asset libraries also supply Pixel Scape and the asset packs in Adobe Tool Workshop.

The StratNav role that Frank also calls "Front End Web Lab" (UI Design Engineer) has its own generated brief in the private `agency-monorepo` at `docs/agents/outside/front-end-web-lab.md`. That is StratNav work and is not copied here.

## Where things live

| Place | Holds |
|---|---|
| Repo `web-pipeline-kit` (private) | Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Lenis, Framer Motion, three.js/R3F. Read `README.md`, `TASKS.md` and `AGENTS.md` first. This Next.js version has breaking changes: read `node_modules/next/dist/docs/` before writing code |
| `src/components/{parallax,reactive,css,webgl,space,models}/` | Component pipelines. `src/gallery/registry.tsx` drives `/gallery` and `src/patterns/` drives `/patterns` |
| `src/previews/` and `npm run previews` | Planned patterns at `/preview/<id>`. The script marks a pattern built once its component exists |
| Repo `web-pipeline-assets` (public) | Hosted optimised GLBs, an Unsplash photo set (240 photos) and the Science is Magic Discord art |
| Frank's Mac: `/Volumes/USB DISK/2027/Web Build Assets/` | Full-size originals and the asset library, synced from the kit |

## State

- All 189 previews are built components, and 189 of 189 pass desktop, phone and reduced-motion checks.
- Done since then: HorizonX-style depth parallax (7 components), vibe-coloured site, space worlds v2 (NASA maps), cutout-art parallax, a 3D model library (150 curated, the `/models` page lists 6,471 glTF), an asset library (`/assets`, 1,502 items), mockups and buyer themes with `/themes` pages.
- The last commit on main was 2026-11-25 ("Connect buyer themes to vibes, patterns and assets").

## Open items (from TASKS.md)

1. Redeploy from Frank's Mac: in the kit folder run `npm install`, then `dot_clean -m .next`, then `npx vercel --prod --archive=tgz`. Several sections are waiting on this.
2. More painted scenes (desert, ocean world, city) in `scripts/paint-layers.py`.
3. A `real-star-catalogue` pattern. It needs the HYG v4.2 file (CC BY-SA 4.0).
4. More realistic models (Poly Haven full catalogue, Smithsonian, NASA). These must be downloaded on the Mac because the cloud is blocked.
5. Fix: some Poly Haven GLBs built from OBJ sources have no UVs (4 of 12 sampled).
6. Thin categories (aircraft, planets, creatures) and effect sub-categories are each under 100 items.
7. More mockup products, and icon sets for thin vibes (art-deco has none).
8. Optional: host `asset-library/` on a CDN and set `NEXT_PUBLIC_ASSET_LIBRARY_BASE`.
9. The `/models/photos` page does not exist yet, so the photo catalogue's `catalog/index.json` in `web-pipeline-assets` is left un-updated on purpose.

## Standing rules

- Follow "Rules every component follows" and "Adding a component" in the kit README for every change.
- Before shipping, every component needs a gallery demo plus touch and reduced-motion fallbacks, and must pass type-check, lint, `next build` and a browser check on desktop, phone and reduced motion.
- Record a licence for every asset. Only CC0 or self-rendered items go into paid packs, and CC-BY items need credits.
- The cloud container can't fetch the live Vercel site (proxy 403). Check it on the Mac.
- Use a branch and PR for every change. Don't push to main.
