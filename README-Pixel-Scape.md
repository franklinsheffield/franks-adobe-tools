# Pixel Scape (PX-10)

Pixel Scape (formerly Worlds Lab) is a standalone desktop app (Electron + Three.js) for building 3D scenes. It has terrains, shapes, models, water, sky and lights, plus a live GPU view and a ray tracer. **Terrain Lab (TL-11)** turns real places into 3D terrain assets from elevation data and satellite photos. Renders go to Photoshop through the **Pixel Scape Bridge** panel.

- **App:** `apps/worlds-brew-app`
  - `npm run sync` copies the engine and the shared 3.0 kit into `engine/`.
  - `npm test` runs host-free tests, then the real app under Playwright/xvfb.
  - `npm run dist:mac` makes unsigned arm64 + x64 zips.
- **Engine:** `plugins/worlds-brew/js`, shared with the Photoshop panel. The Bridge panel is `plugins/worlds-brew/main.js`.
- **Internal IDs stay as they were:**
  - bundle `com.franks.worldsbrew.app`
  - plugin `com.franks.worldsbrew`

## Update notes

**0.30.0: footprints in the snow**

- Characters and creatures with footprints press them into settled snow: a soft bank, a steep wall and a floor with the tread of the boot, as real shapes that catch the light. Before, they were flat dark marks. In patchy snow the soil shows in between, and the dust of a step is white where snow lies.
- Cinema shows footprints now, in the soil and in the snow.
- Files for Blender and other programs (GLB, USD, FBX) and games carry the marks in the snow as shapes named after the character with "_step". In a film each one appears when the foot comes down.

**0.29.0: settled snow on characters and cloth**

- Settled snow goes along with the arms, legs and back of a walking character or creature, with cloth in the wind and with the pieces of a thing that breaks. The faces that were inside stay clean. The same in the edit view, GPU pictures, Cinema and games.
- Files for Blender and other programs (.glb): characters and creatures with bones carry their snow on the same bones, only where they face up in all of their moves.
- Winter Lantern: no more brown dots in front of the lamps.

**0.28.0: settled snow everywhere**

- **On moving things:** settled snow stays on an object that moves and slides off what tips over, in the live view, GPU pictures and Cinema. (Cloth, broken pieces and the limbs of a walking character still move under the pattern.)
- **In games:** the Play step and saved games show the same settled snow as the app.
- **In files for Blender, Lab Studio and other programs** (GLB, USD, FBX): a thin snow shape on every object and on leaves, named after it with "_snow", so it can be hidden or edited. On mountains and the ground it is painted into their pictures. Characters saved with their bones go without.

**0.27.0: snow that settles**

- **Settled snow** (Weather card): snow lies on the ground, mountains, plants and objects, on everything that faces up. Patches first, then a closed cover. The live view, GPU pictures and Cinema all show it, and it can be keyed over time. Flurry, Snowfall and Blizzard set it for you. Water stays clear. Files for Blender, Lab Studio and games leave it out for now.
- **Winter Lantern** has snow on its trees and lanterns, and the table in **Glass Orchard** fills the bottom of the picture.
- **Terrain Lab:** sunny tops in height colours no longer turn black.

**0.26.0: metals look right while you work**

- **Gold, chrome and lacquer** show the ground and the water while you edit and in Draft pictures, as they do in a Final picture. They used to mirror only the sky, so gold looked yellow until it was rendered.
- **No more black metals:** in a Final picture or film with water, the sun's glint could turn every metal black.

**0.25.0: playable scenes, GLB export and longer Cinema films**

- **Play:** a seventh step turns the scene you built into a small game. Walk around in it, and give objects a role: solid, push, collect, goal, danger, bounce, gate, checkpoint, message or player. There is a shelf of ready-made game pieces. Desktop only.
- **Save the game** as one `.html` file that plays offline in a browser.
- **Export scene as GLB** for game engines and other 3D programs, with materials, lamps, camera, movement, characters and creatures.
- Not in games yet: simulated liquids, physics results, smoke and fire simulations, footprints, rain and snow.
- **Long Cinema films** no longer stop partway with a memory error.
- **Dust of a breaking wall** stays in films made from saved physics.

**0.24.0: creatures, particles and grounded shadows**

- **Creatures:** the Creature card finds the bones of any closed model (animals, monsters, robots), or you click the joints yourself. About 20 moves play on the timeline: walk, strike, roar, fly and more. Weight sets how late tails, necks and wings swing.
- **Particles:** embers, sparks, ash, dust, magic, campfire, fire breath, lava fountain, rubble and more, on any object. Fire can come out of a creature's mouth.
- **Footprints:** characters and creatures press marks into the ground and kick up dust. (Cinema draws the particles, not the footprints.)
- **Shadows touch their objects:** the bright ring on the ground between a ball and its shadow is gone.
- **Simulated water** no longer shoots off and freezes in mid-air when stones seal off a pocket. Work out saved water again to get this.
- **New app base:** Electron 45 with current security fixes. On a Mac the app now needs macOS 13 or later.

**0.23.0: Showcase scenes and water that mirrors**

- **Showcase:** eight cinematic ready-made scenes open first on the Scenes shelf: Pine Ridge, Birch Lake, Storm Coast, Palm Lagoon, Dune Sculpture, Winter Lantern, Meadow Oak and Glass Orchard. Every part can be selected and changed. The older scenes are still there under Classic, Fantasy and Alien. Desktop only.
- **Water mirrors the scene:** trees, rocks and objects show in the water, bent by the waves and ripples, in the desktop live view and in GPU pictures and films. It used to show only the sky. (Cinema and the ray tracer already did.)
- **Snow and rain catch lamp light**, so flakes in front of a lit scene are no longer dark specks.

**0.22.0: cleaner Cinema pictures**

- **Leaves:** in Cinema, light now shines through leaves and needles, so trees glow against the sun and a pine is green instead of nearly black.
- **Sun in chrome:** its reflection is a round spot instead of a grid of dots, and soft shadow edges have fewer streaks.

**0.21.0: plants that hold up close**

- **Leaves and bark:** every kind of plant has its own leaf shape with veins and folds, and its own bark with relief: furrowed oak, flaky pine, white birch paper, ringed palm. Pines have needles. Leaves of bushes, oaks and birches grow along small twigs. Plants saved in 0.20 look as before until a setting changes and they grow again.
- **Everywhere:** the live view, GPU, Cinema, and the USD, FBX and Blender exports. The ray tracer keeps the simple leaves.
- **Blender add-on 1.0.1:** works in Blender 5.1 and newer (1.0.0 asked for 5.2). Objects with a space in their name are updated in place too.
- **Fixed:** branches were tinted pink or green at random.

**0.20.0 (2026-12-22): rain, snow, plants and Blender**

- **Weather** (step Light): drizzle to downpour, flurry to blizzard, with wind and wet ground. Drops are the same size in the world in GPU, Cinema and ray traced pictures, and can be keyed along a film.
- **Plants** (step Scene): grass, meadow, reeds, fern, bush, oak, birch, pine and palm, one at a time or as a field on the ground or a terrain. They move in the wind and leaves let light through.
- **Blender, both ways** (step Render, card "Send it out"): "Send to Blender" writes the scene with its camera, lights, sky and film. The free add-on (Blender 5.2 or newer, "Blender add-on...") opens it, follows new sends, and sends models back: a model that came from Pixel Scape is updated in place, new ones are added. The two programs only swap files in Documents/Pixel Scape/Blender. The add-on is GPL-3.0-or-later and comes with its source.

**0.19.0 (2026-12-22): sky, light, fur and a six-step window**

- **Six steps:** Scene, Build, Surface, Light, Animate, Render. Each step shows only its own cards.
- **Sky:** sunset colours that follow the sun, deep clouds, and a ground with relief up close.
- **Light:** moods, mood from a photo, moods along a film, beams and shafts, lens kit, light that follows music.
- **Also new:** fur, moving surfaces, light through solids, any picture as a 3D object, 44 recorded character moves (100 in all), and steadier aerial photos in Terrain Lab.
- **Also joined:** liquid and fire light, a camera path you can drag in the view, cleaner picture tracing, more light effects.
- **After the Mac test:** fur and coloured models show in Cinema, deep clouds are warm at a low sun, Lean and Roll start at 0, and a graphics card that gives up between renders is replaced.
- **Free 3D library:** its preview pictures now load from `web-pipeline-assets` (the kit site needs a sign-in). Earlier versions show empty tiles.
- **Hidden check:** `WB_SELFTEST_DIR=<folder>` starts the app without a window, renders in every engine, saves films and pictures of each step into that folder, then quits (`renderer/selftest.js`).

**Fur, moving surfaces and light through things (2026-12-22)**
- **Fur tab:** real strands on any shape or model. Eight looks (Short coat, Soft fur, Teddy, Shaggy, Wool, Velour, Grass, Quills), then Length, Density, Thickness, Curl, Clumping and Lie flat. **Brush the fur** combs, lengthens, shortens and shaves in the view. Sway moves it like a light wind. The strands take the colour of the surface under them, paint included.
- **Surfaces tab, Moving:** any layer can Flow, Churn, Ripple or Pulse. A looping film ends exactly where it starts. Ready-made: Lava, Rippling water, Silk, Energy, Data stream, Neon pulse. Paint layers can only pulse.
- **Material tab, Light through it:** Light in, Depth and Inside colour, with the finishes Wax, Skin, Jade, Leaf, Milk and Gummy.
- **Limits:** the Ray traced engine draws moving surfaces, but no fur and no light through solids. Fur is hidden while physics moves the object as cloth or pieces. An animated character with fur grows it again on every frame, which is slow. In Cinema the glow is worked out once per frame from the lamps and the sun, not from bounced light.
- **Code:** `fur.js`, `surfacemotion.js` in `plugins/worlds-brew/js`; `renderer/furview.js`, `furpanel.js`, `translucent.js`. `translucent(mat, look)` works on any MeshPhysicalMaterial.
- **Tests:** `TEST_ONLY="Fur:"`, `"Moving"` or `"Translucent" node tests/run.js`; `ONLY="app: fur" node tests/app-tests.js` in the app folder.

**0.18.0 (2026-12-22): modelling, painting, sculpting, 3D text, characters, physics, studio files**

- **Model tab** (key M): edit any shape or import by its points, edges and faces (extrude, inset, bevel, loop cut, split, crease), and stack live modifiers (mirror, array, smooth, round edges, cut / join). The second shape of a cut can be hidden in renders.
- **Sculpt tab** (key B): brushes that push, smooth, pinch and flatten a model. **Paint tab** (key P): colour, metal, relief and logos straight on a model.
- **Text tab:** solid words in any font and logos from SVG files, with eight edge styles. They stay editable.
- **Picture to 3D card** (Build step): any picture as a 3D object, with hard lines (crisp bevelled shapes) or shaded depth (a sculpted surface).
- **Moves tab:** characters with bones play 56 ready-made moves on the timeline. Pip, a sample character, comes with the app; `.vrm` files open too.
- **Physics tab:** objects fall, break, hang as cloth, smoke, burn or flow, and the sea gets real waves. Play and Render video work it out first.
- **Export scene** writes USD and FBX, **Save EXR** writes linear light, depth and masks, and FBX / USD files can be imported.
- **Terrain Lab** reads sharper survey heights and free aerial photos.
- **Known limits:** all of this is desktop only; the Discord build shows the results but has no controls for them. Changing words after editing the letters by hand takes the hand edits off. Characters bend without physics, export in their rest pose, and stand still once their points are edited in the Model tab.
- **Code for the window:** `renderer/meshedit.js`, `sculptlive.js`, `texpaint.js`, `text-app.js`, `char-app.js`, `physics-app.js`, `studio-app.js`. Each joins one engine module to `app.js`.

- **After the Mac test:** the ground picture repeats without a seam, scroll bars are dark, new objects land clear of the ones already there, and an object set to Breaks falls if it is off the ground.
- **Sky, clouds and ground (next version):** the sky turns gold, red and dark as the sun sets, clouds take that light in the live view and the GPU engine, and the ground has grit and relief up close.
- **Deep clouds (Sky card, desktop only):** clouds with thickness that the sun lights and shades, with a speed for films. New scenes start with them; saved scenes keep flat clouds until the switch is on. Ray traced renders still draw them flat. Metal and glass in the live view and GPU films reflect the clouds as they were when the sky last changed.
### Modelling

- **Editable mesh** (`plugins/worlds-brew/js/polymesh.js`): points, edges and many-sided faces, with extrude, inset, bevel (flat or round), loop cut, subdivide (split or Catmull-Clark, with creases), box / plane / cylinder / sphere to start from, and edge-loop and sharp-edge picking. `fromModel` / `toModel` convert to and from the `models.js` format with colours and texture coordinates; `place` keeps an edited object where it was in the scene.
- **Modifier stack** (`plugins/worlds-brew/js/modifiers.js`): mirror, array, subdivide, bevel and boolean, in any order, never changing the base mesh. A step that can't run is skipped and reported.
- **In the app:** the editable mesh (`pack` / `unpack`) and the modifier list are saved with the object, because `toModel` output is triangles. The boolean uses `manifold-3d` 4.0.0 (Apache 2.0), packaged with its `manifold.wasm`. Shaded objects split points at hard edges, so an edited object with Displacement on is built with `toModel(mesh, { smooth: 180 })` to keep gaps from opening.
- **Tests:** `TEST_ONLY=Modelling node tests/run.js` and `TEST_ONLY=Modifiers node tests/run.js`.

### Texture painting

- **Unwrapping is automatic.** The first stroke lays the model's surface out flat (`unwrap.js`, our own, no outside code) and adds a paint layer to its Surfaces. Pictures already on the model move along. Shapes become models.
- **Paint tab** (P): Paint, Erase, Soften, Raise, Lower, Fill (side, part or everything), Pick and Logo. The brush paints across the seams, because it works on the model and not on the flat picture.
- **Paint with** a colour with its own roughness and metal, a built-in surface, or a texture or Material Lab folder from My library.
- **Logo** prints a PNG, JPG or WebP as seen from the camera, flat, raised or pressed in.
- **Layers:** paint is an ordinary surface layer with colour, height, roughness and metal, at 1,024, 2,048 or 4,096 px. The live view, GPU, Cinema, saved scenes and presets all carry it. **Export** saves it as four PNGs.
- **Known limits:** terrain, water and lights can't be painted. The Ray traced engine shows the colour and shine, not the raised relief. A very large brush at 4,096 px is slow.
- **Code:** `unwrap.js`, `paint.js`, `brush.js`, `qoi.js` in `plugins/worlds-brew/js`; controls in `renderer/texpaint.js`.
- **Tests:** `TEST_ONLY="Texture painting" node tests/run.js`, and `PART=1` / `PART=2 node tests/paint-tests.js` in the app folder for the real app.

### 3D text and logos

- **Fonts:** eight free ones come with the app (`apps/worlds-brew-app/fonts`, SIL Open Font License), fonts on the computer are listed, and `.ttf .otf .ttc .woff` files can be opened. **Logos:** vector shapes only; live text and pictures in an SVG are skipped with a note.
- **Code:** `plugins/worlds-brew/js/text3d.js`, `outline.js`, `skeleton.js`. Uses opentype.js (MIT) and Clipper (Boost licence).
- **Tests:** `TEST_ONLY="3D text" node tests/run.js`.

### Pictures to 3D

- **Build > Pictures to 3D > Hard lines...** or **Shaded depth...**, or drop a PNG, JPG or WebP on empty ground with nothing selected. The picture is kept with the object, so every setting can be changed later, and the two looks can be switched.
- **Hard lines** (`trace.js`): colour areas, ink lines or a cut-out become smooth outlines with sharp corners, then a solid with the Text tab's edge styles. Neighbouring areas share one border, so there are no gaps.
- **Shaded depth** (`relief.js`): *Shape* puffs up the outline and the areas between drawn lines, finds the drawn light and lets the shading correct the slopes. *Light* makes bright parts high. *AI photo* uses Depth Anything V2 Small on this computer (`depth/`, 50 MB, downloaded on first use only).
- **Hard cases:** film grain is taken out before tracing (`degrain`), a background that glows or darkens is followed inwards from the edge (`backdrop`), loose dots such as stars go with it, and strings and feelers too thin for the grid are kept one point wide. To clear background seen *through* the subject, such as between two legs, set Background to Everywhere.
- **Limits:** one picture has no back, so it is flat or mirrored. Very detailed photos in hard lines are simplified and can take several seconds. Desktop app only.
- **Tests:** `TEST_ONLY="Picture 3D" node tests/run.js`, and `ONLY="pictures to 3D" node tests/app-tests.js` in the app folder.

### Character moves

- **Format:** the character's file is kept in the object (`o.rig.glb`) and its moves are the "strips" track of `motion.js`. `plugins/worlds-brew/js/charmotion.js` is made from Figure Lab's library by `tools/sync-motion.mjs`; don't edit it by hand.
- **Pip** is written by `node apps/figure-lab/scripts/export-pip.mjs`.

### Physics

- **What it does:** solid objects fall, bounce, float and knock into each other; objects break in five patterns, with uneven breaks, chips and dust; cloth hangs, drapes and flaps; smoke and fire rise, fire lights what is near it and smoke casts a shadow; liquid pours, splashes and fills (water, milk, honey, paint); water springs, bursts and rains onto terrain; the water plane becomes a rolling sea with foam, and things that fall in make rings.
- **How it plays:** a simulation is worked out once for the length and frame rate of the Motion timeline, then shows any moment in any order. Only the settings are saved with a scene (`o.sim`, `scene.sea`, `scene.physics`), never the result.
- **Code:** `plugins/worlds-brew/js/physics.js` is the front door (settings, looks, `bake`, `objectAt`, `snapshot`, `toTracks`); the parts are `simshape.js`, `simbreak.js`, `simcloth.js`, `simsmoke.js`, `simliquid.js`, `simsea.js`. `renderer/simview.js` draws results in the live view, GPU and Cinema renders.
- **Licences:** collisions use Rapier (`@dimforge/rapier3d-compat` 0.21.0, Apache 2.0); `npm run sync` copies it and its licence. Everything else is our own code. No Blender code.
- **Known limits:** the Water kind is a height surface made for terrain; use Liquid for anything that splashes or pours. Liquid does not push objects. Cinema and the ray tracer can't trace smoke; `overSmoke` lays it and its shadow over the finished picture, so it does not show in reflections or bend through water. Each fire adds up to two lamps. Make permanent leaves out the sea, smoke and dust.
- **Tests:** `TEST_ONLY=Physics node tests/run.js`, and in the app `npm run test:physics`.

### Games (the Play step)

- **Step 7, Play:** press Play in the Game card and walk around in the scene you built. W A S D or the arrows walk, the mouse looks, Space jumps, Shift runs, V switches between your eyes and from behind, R starts again. A gamepad and touch controls are built in. Esc twice, or "Back to editing", brings you back.
- **Role card:** what the selected object does: Solid, Walk through, Push, Collect, Goal, Danger, Bounce, Gate (opens when everything is collected and every enemy is beaten), Checkpoint, Message, Enemy, Player. Anything with movement keys is a moving platform.
- **Game pieces:** ready-made coins, finish, crates, ball, trampoline, spikes, gate, checkpoint, sign and character, in the Library of the Play step.
- **What the player can do** (Game card, or the Role card of the Player). Everybody walks, runs, sprints, jumps, falls, lands and swims. The set adds the rest:
  - Explorer: hold C to sneak, X rolls.
  - Fighter: click or F for jab, cross and kick in a row, right button or E blocks, Q draws the sword, X rolls. A block raised at the last moment throws a character off balance.
  - Sneaker: sneaks and rolls, is seen late, and beats an enemy that has not seen them with one hit.
  - Gamepad: X or the right trigger hits, B rolls, the left shoulder blocks, the left trigger sneaks, up on the cross draws the sword. Touch has a button for each.
- **Enemies:** give any object the role Enemy. It stands guard, walks about or hunts you, sees ahead but not through walls, calls others close by, chases, strikes, is knocked down and gets up. Characters fight with fists, a sword or claws; creatures use their own strike, stomp and roar. Health, strength and sight have sliders. "Beat everyone" is a way to win. The player's health comes back after six seconds of peace.
- **Arena:** "Add an arena" in the Game card builds a ring with a guard, a beast and you as the Fighter. Enemy and Beast are also pieces of their own.
- **Save the game:** one `.html` file that plays in a modern browser, also without internet. A forest scene such as Pine Ridge is about 43 MB; a simple scene about 9 MB.
- **Export GLB:** the whole scene for three.js, Unity, Godot, Unreal or Blender: shapes, materials, lamps, camera, movement, characters and creatures with their bones. Each object's role, and its particle effect, is in its `extras.pixelScape`.
- **Creatures** (from the Creature card) play their timeline moves, are solid along their bones, and can be the Player: they stand, walk and run in their own way. **Particle effects** run in the game as in the editor, also out of a creature's mouth. Other programs get the effect's settings in the `.glb`, not a picture of it.
- **Known limits:** leaves and branches do not stop the player, only trunks do. Physics results, simulated liquids, smoke and fire, footprints, and rain and snow are not in the game. A creature has no jump, block or roll of its own. Enemies walk straight at you and step aside when something is in the way; they do not plan a route through a maze. They never step off an edge or into deep water. Sneaking does not fit you under low things. Seen through your own eyes, you do not see your fists or sword. Gamepad and touch controls are written but not tried on real devices yet. Desktop app only.
- **Code:** `plugins/worlds-brew/js/game.js` (the rules), `glb.js` (the writer); `renderer/game-app.js` (cards, Play, the saved page), `renderer/play/player.js` (the player) and `fight.js` (actions and enemies), `plugins/worlds-brew/js/arena.js` (the ring and the beast; the player is bundled with `particledraw.js` and the particle engine, bundled to `renderer/vendor/player.js` by `npm run sync`).

### Studio file formats (USD, FBX, EXR)

- **Save a scene for other 3D apps:** `.usdz` (one file), `.usda` (text plus a pictures folder) or `.fbx` (pictures packed inside). Objects, mountains, materials, layered surfaces (baked to pictures), lamps, camera with its real lens, and movement (one step per frame, when the scene has motion). USD also carries the sky, glass and lacquer. FBX can't, so those stay behind.
- **Bring models in:** `.fbx`, `.usd`, `.usda`, `.usdc`, `.usdz`. Each object arrives separately, at its real size and place, with its colour picture. Lamps, cameras, rigs and movement in the file are left out.
- **EXR for compositing:** linear light with bright spots kept, depth in metres (`Z`), masks for objects, ground and sky, and Cryptomatte (pick any object by name). GPU and Cinema renders only; the Ray traced engine has no linear light. The exposure dial is included, the film look and bloom are not.
- **Known limits:** a rigged character with a changing shape is saved in its rest pose. Checked in Blender 5.3 only. Its FBX reader shows objects at scale 0.01 (the size is right), dims lamps and turns softboxes into bulbs, so USD is the better choice for Blender.
- **Code:** `plugins/worlds-brew/js/exchange.js` (the shared scene description), `usd.js`, `fbx.js`, `exr.js`; `renderer/studio-app.js` (what the window calls), `studioscene.js`, `compositing.js`. The writers are our own; Autodesk's FBX SDK is not used. Files are read with the USD and FBX loaders from three.js r188 (MIT), which `npm run sync` bundles. Tests: `TEST_ONLY="Studio formats" node tests/run.js` and `ONLY="studio formats" npm test`.

### Moods and light effects

- **Mood tab:** 18 ready-made moods set the sky, sun, colours and effects together. Objects, lamps and the camera are left alone. **Strength** runs from the scene as it was (0) to the full mood (100), and dials moved by hand stay put. **No mood** brings the old light back.
- **Own moods:** Save mood keeps the scene's light and look in `Documents/Pixel Scape/Library/Moods`. Share mood writes a small `.pxmood` file for someone else. The sun is stored as seen from the camera, so backlight stays backlight in another scene.
- **Effects:** sun rays, soft glow, red halo, light leak, dark edges, film grain, colour fringe, warmth, tint, contrast, colour, faded blacks, two-colour toning, and own colours for the sky, horizon and shade.
- **Light shapers:** window, blinds, leaves, bars or slit: a cut-out model between the sun and the view centre. **Lamps over time:** candle, fire, pulse, neon buzz, TV, strobe, lightning, party.
- **Over time:** the dials are ordinary scene settings, so they take motion keys. With REC on, picking another mood later on the timeline fades from one to the other.
- **Mood from a photo:** drop a photo or film still on the Mood card. It reads sky, sun side, light, contrast and colour, then compares small test renders with the photo and corrects itself. The photo stays on this computer. It becomes one of your own moods.
- **Moods along the film:** drop a mood on the timeline, or Add at playhead. Each block has its own fade; drag to move, Delete removes. The kind of sky and the film look stay those of the first mood, because they can't be faded.
- **Lens kit:** flare, star bursts, wide-screen streaks and bokeh (round, hexagon, oval, star, heart) for bright points out of focus.
- **Light in the air:** beams from up to 8 lamps and shafts from the sun, with slowly drifting haze in them. Shafts and the first four lamps are broken by whatever casts a shadow. Pair shafts with a window or blinds shaper.
- **Light that follows music:** the Music tab reads a track on this computer (beat, bass, middle, treble). Glow, brightness, colour and lamps set to "Music" follow it, and the track goes into the finished film (AAC, or Opus where AAC is missing; a WAV beside PNG frames). Fast flashing can trigger seizures: the tab says so.
- **Code:** `plugins/worlds-brew/js/mood.js` (settings, moods, lamps, shapers), `renderer/moodfx.js` (one pass over the finished picture in the live view, GPU, Cinema, ray traced and film renders), `renderer/mood-app.js` (the tab). Sky colours are read through `skyOf(scene)` in `scene.js`. All our own code.
- **Known limits:** sun rays need the sun in or near the picture. Cinema shows the effects when the render finishes, not while it builds up. Save EXR leaves the effects out, so they can be graded later. A light shaper stays where it is when the sun moves: pick it again.
- **More code:** `js/moodpic.js` (reading a photo), `js/music.js` (reading a track), `js/motion.js` (moods along the film), `renderer/lightair.js` (lens and beams), `renderer/music-app.js` (Music tab).
- **More limits:** a photo match copies light and colour, not places or objects, and very mixed skies such as a blue top over an orange horizon come out softer than the photo. Not tested on a Mac or a real graphics card yet.
- **Tests:** `TEST_ONLY=Moods node tests/run.js`, and `ONLY=moods npm test` in the app.

### Sharper real places in Terrain Lab

- **Heights:** the desktop app now reads Mapterhorn, which joins 134 open national surveys. Ground spacing is about 0.5 to 2 m where a laser survey exists (US, Switzerland, New Zealand, UK, France, Germany, the Nordics and more) and 30 m elsewhere. If it can't be reached, the older 10 to 30 m source is used and the readout says so.
- **Aerial photos:** free photos for the US (USGS / USDA NAIP), Switzerland (swisstopo) and France (IGN). The US has two: the USGS photo map (about 2 m, fast) and, for closer boxes, the sharper NAIP service (down to 0.3 m), which is slow and often overloaded. When it fails, the photo map is used and the readout says so. Everywhere else, and when a service doesn't answer, the 10 m Sentinel-2 satellite photo is used with a note.
- **Close-up detail** (Off / Natural / Strong): adds bumps and grain finer than the survey and photo, matched to how rough the real ground is nearby. **This detail is invented, not measured.** The panel, the layer name and `terrain.json` (`invented`) say so, with the sizes below which it applies. Off adds nothing.
- **In a scene:** up to 512 x 512 mesh and a 4,096 px photo. Fine measured relief and close-up detail arrive as surface layers.
- **Credits and licences:** the terms of the sources allow paid use, and most ask for credit, which the panel and `terrain.json` carry. swisstopo needs "(c) swisstopo" and may limit heavy use. Japan stays on the older heights because its data came to Mapterhorn under its own approval.
- **Browser / Discord version:** unchanged sources and smaller sizes.
- **Code:** `geo/mapterhorn.js`, `geo/webp.js` (lossless WebP reader), `geo/aerial.js`, `geo/detail.js`, `geo/fetch.js`.

**0.17.0 (2026-12-21): motion timeline and video**

- **Timeline** under the view: play, step, REC and a playhead. The camera, the sky and each object have a row; open a row to see its separate values. Drag keys to retime them, click one to change how it moves to the next key.
  - Once something has a key, moving it at another time sets a new key. With REC on, every change is recorded, including sun, haze, water and lens.
  - Looking around never changes the film: the camera only gets a key from "+ Camera key" or REC.
- **Motion tab** (Inspector): nine camera moves (Orbit, Slow arc, Push in, Pull back, Crane up, Slide past, Fly over, Dolly zoom, Spiral), hand-held shake, Follow selected, sun moves (Sunrise, Sunset, Sun crossing) and ready-made object moves.
- **Video:** MP4 (H.264, HD colour, every frame complete so editors scrub it smoothly) or a folder of numbered PNG frames, with motion blur. Films use the output size and the GPU or Cinema engine. Cancel leaves no half-made file.
- **Tilt:** objects can now lean and roll, with the Rotate rings or the Lean and Roll dials. Mountains and lamps keep their own turn controls.
- **Known limits:** not in the Discord build. Motion blur is for the GPU engine only. MP4 has no sound. The Ray traced engine is for stills only.
- **Code:** `plugins/worlds-brew/js/motion.js` (the saved format is described at the top), `renderer/motion-app.js`, `renderer/video.js`. MP4 writing uses Mediabunny 1.66.8 (MPL 2.0), bundled unchanged by `npm run sync`.
- **Tests:** `TEST_PART=1/2 node tests/run.js` runs half the suite, so the halves can run side by side.
**0.16.0 (2026-12-21): Cinema render, real mountains, camera and light**

- **Mountains:** a terrain used to be a 96 x 96 grid. It now grows from that grid to 512 x 512 in the live view and 1,024 x 1,024 in Final renders. Each step adds sharper ridges, then simulated rain cuts gullies and leaves rubble. The surface is painted per pixel: layered rock, rubble, plants, wet gullies, snow and beaches.
  - New dials: Ridges and Rain carving (Shape tab), Ground (Alpine, Desert, Volcanic, Arctic) and Snow line (Material tab). The old Erosion dial is now called Smoothing.
  - While a dial or the brush moves you see a quick version; the mountain sharpens about a second after you stop. Imported heightmaps keep detail up to 512 x 512.
  - Old scenes open with the new mountains. Set Ridges and Rain carving to 0 for the plain shape.
- **Cinema render** (next to GPU and Ray traced): follows real light around the scene, so you get soft shadows, colour spill, real glass and lens blur. You watch the picture clean up and can press Finish now or Cancel. Draft is 48 samples per pixel, Final 400. Depth and mask passes work as before.
- **Camera:** lenses in millimetres, film size, f-stop, focus distance (or focus on the selected object), a Miniature dial, exposure, bloom and three looks (Natural, Filmic, Punchy).
- **Light:** Spot and Area (softbox) lamps next to Bulb, aim, beam and panel size, colour temperatures, sun softness, and a one-click Studio lights set.
- **Material:** Custom material with metal, roughness, lacquer, glass, velvet and glow, plus 11 finishes (Car paint, Copper, Glass, Clay and more).
- **Known limits:** lens blur, bloom and sun softness show only in Cinema. The live view draws softboxes as wide soft spots. The Ray traced engine and the Photoshop panel still use the 96 grid. Cinema is not in the Discord build, where the live mountain is 256 x 256.
- **Code:** `plugins/worlds-brew/js/lens.js` (camera and lamp maths), `terrainhd.js` (mountains); `renderer/cinema.js`, `renderer/terrainlook.js`. The path tracer is three-gpu-pathtracer 0.0.24 (MIT), the last version that runs on three r180; `npm run sync` bundles it.
**0.15.0 (2026-11-27): Frank's 3D library inside Pixel Scape**

- **3D library card** (left side, under Add): search about 6,800 free models from the web-pipeline-kit library (CC0, CC BY and public domain), filter by kind, then click one to add it in front of the camera or drag it into the view. The status line shows the licence, and the credit line for CC BY models.
- **In Discord:** works in the Activity too. Everyone in the call sees the model, the same as any import. The list, files and pictures go through the Activity's own Worker (`/api/lib/...`), so no new URL mappings are needed. Scans over 40 MB and point clouds are left to the website.
- **Model reader:** now opens meshopt-compressed and quantised .glb files (EXT_meshopt_compression, KHR_mesh_quantization, KHR_texture_transform, EXT_texture_webp), which is how the library's files are stored. Any such file dropped or imported by hand works too.
- **Bot:** `/model find`, `/model random` and `/model show` in Science is Magic (see `apps/pixel-scape-discord/README.md`).

**0.14.0 (2026-11-26): sharper Terrain Lab pictures**

- **3D preview** in Terrain Lab now draws at full screen resolution on Retina displays (it was drawing at half and looked soft).
- **My photo keeps its own sharpness:** the terrain texture is now sized from your photo's pixel size, not from the satellite picture under it. A 25 cm drone or aerial photo over a 2 km box gives a 7680 px texture (the most a graphics card texture safely takes with the earth band); Preview uses up to 4096 px, Build up to 7680 px. The satellite picture is smoothly enlarged underneath.
- **Tip:** Preview always uses a light mesh (160) and a 640 px satellite photo. For the sharpest result set Photo detail 4096 and Mesh detail 2048 and press **Build**; render the scene at **Final** quality and 4K.
- The satellite photo is still Sentinel-2 (10 m pixels), so small boxes stay soft unless you load your own photo. Sharper US aerial photos (USDA NAIP, 0.6 m) are a candidate for a later update.

**0.13.0 (2026-11-26): My photo: your own aerial, drone or map picture on the terrain**

- **Photo: My photo** in Terrain Lab (next to Satellite and Heights). **Load photo...** takes a picture plus any side files picked with it (or found next to it):
  - **GeoTIFF** lands at its real place by itself (plain, LZW or Deflate; strips or tiles; 8 or 16-bit; palette). Map projections: lat/long, web mercator and UTM (WGS84, NAD83, ETRS89).
  - **JPG / PNG / WebP / TIFF with a world file** (`.jgw .pgw .tfw .wld` ...) lands by itself too. The `.prj` gives the projection; without one it is guessed from the numbers and the status line says so.
  - **Drone photo looking straight down** (DJI-style GPS, height above take-off, lens and heading) is placed roughly from those. Pin it for a close fit.
  - **Anything else** (a screenshot, a scan, a photo from a plane window) is pinned by hand.
- **Pin...** opens the pin aligner: your photo on the left, the box on the right (scroll to zoom, drag to move). Click a spot on the photo, then the same spot on the map. 2 pins = move / turn / size, 3 = also stretch, 4 or more = also perspective (shots taken at an angle). **Overlay** shows the photo laid over the map as you go; with spare pins it says how far they miss, in metres. **Undo pin**, **Clear pins**, **Done**, **Cancel**.
- **Box to photo** fits the box to the photo. If a placed photo is outside the box, the box moves to it.
- The photo goes over the satellite picture, which still fills anything the photo doesn't cover. Roof colours of buildings come from your photo where it covers them. The map shows the photo's outline (**MY PHOTO**).
- **Files:** `terrain.json` records the photo, how it was placed and the pins; the credits list your photo first.
- **Fix:** the third Photo button was cut off; it is now **Heights**.
- Big pictures are shrunk to 8192 px on the long side on loading; the placement is kept exact.

**0.12.0 (2026-11-26): real buildings in Terrain Lab**

- **Buildings card** in Terrain Lab (on by default):
  - Buildings come from **Overture Maps** (OpenStreetMap, Microsoft and Google open buildings merged). They are read straight from Overture's planet-wide tile archive with byte-range requests, so there is no key and no big download (a 2 x 2 km city box is about 4 tiles).
  - **Height:** the mapped height where there is one, else floors x 3.2 m, else an estimate from the building type and size. The status line says how many have a real height.
  - Each building sits on the terrain at the lowest ground under its outline, so none float on slopes. Towers with mapped parts (podium + tower) are built from their parts.
  - **Colours:** mapped roof / facade colours where known; otherwise the roof is taken from the satellite photo and walls get a light stone palette.
  - **Building height** 0.5 to 3x (on top of the terrain height scale) and **Smallest** (everything / no sheds / houses up / big buildings only).
- **Files:** `terrain.glb` gets the buildings as a second node (`<name> buildings`, vertex colours), so Blender, C4D and Unity see them as their own object. Library terrains also save `buildings.json`, and the buildings credit goes into `terrain.json`.
- **Scene:** Add to scene (and dropping a library terrain) adds the buildings as their own object, lined up with the terrain. It is a separate object, so move or scale it along with the terrain.
- **Quick picks:** Downtown Phoenix, Midtown Manhattan, San Francisco, Chicago Loop.
- **Fix:** the Terrain Lab map was blank after the 0.11 sea fix (the map tiles were drawn transparent).
- **Fix:** bad pixels in the elevation source (single spikes and whole garbage patches thousands of metres deep, e.g. the East River at full detail) are now repaired from the ground around them. Real cliffs and sea floor are left alone.

**0.11.0 (2026-11-26): renamed to Pixel Scape; Terrain Lab (real places to 3D terrain); three .glb fixes**

- **Rename:** Worlds Lab is now **Pixel Scape** (app code PX-10; Bridge panel 1.1.0). `Documents/Worlds Lab` moves to `Documents/Pixel Scape` on first start; the Bridge panel still finds the old folder. Internal IDs are unchanged.
- **Terrain Lab** (header button **Terrain Lab...**, or Cmd/Ctrl+T):
  - **Place:** 16 quick picks, place search, or paste lat/long from Google Maps. A shaded-relief map: drag to pan, click to set the centre, double-click to zoom.
  - **Area:** width / depth 0.5 to 50 km, turn, Square, Half size, Double size.
  - **Height:** real ground heights from AWS Terrain Tiles (USGS 3DEP ~10 m in the USA, SRTM ~30 m elsewhere). Height scale (1x = true scale), smoothing, water level (off / sea / custom).
  - **Photo:** the clearest recent Sentinel-2 picture (10 m true colour, ESA Copernicus, free with credit). It checks clouds, shadows and gaps inside the box itself and prefers a high sun. Season filter; or colour by height instead.
  - **Mesh:** grid 256 to 2048, an earth-layer base (skirt) or none.
  - **Preview** (fast), **Build** (full detail; saved to `My library / Terrains / <name>`: `terrain.glb`, `height16.png`, `photo.jpg`, `thumb.jpg`, `terrain.json`), **Add to scene**, **Export...** (.glb in real metres, Y up, plus the 16-bit heightmap, photo and JSON).
  - Library terrains drop into any scene like other items. Downloads are cached, so rebuilding a place works offline.
- **.glb fixes:**
  - The centre (XYZ) scale handle no longer blows models up: it now sizes from up/down pointer travel (double per 150 px).
  - JPEG / WebP textures inside .glb / .gltf now import (they loaded flat before). A model with one texture also gets it as a full-detail UV surface layer.
  - **Import folder** on a folder holding several PBR sets now imports each set.

**0.10.0 (2026-11-25): dynamic view ball, My library, texture / terrain / shader importers**

- **View ball** (top right of the view):
  - Drag the ball to orbit. Let go while it is moving and it keeps turning a little.
  - Click an axis end for a smooth snap to that view. Click the same end again for the opposite view.
  - Double-click the ball for Home.
  - A button strip under the ball:
    - drag **ZOOM** up or down;
    - drag **PAN**;
    - **FRAME** fits the selection, or the whole scene when nothing is selected;
    - **HOME** returns to the scene's opening view.
  - Camera lock is respected.
- **My library** (left column). It lives in `Documents/Worlds Lab/Library/{Textures, Terrains, Shaders}`.
  - Use **Import files...** or **Import folder...** (sub-folders are included), or put files into the folder yourself (**Show folder**).
  - Click an item to use it on the selection, or drag it onto an object in the view.
  - Imports never overwrite a file with the same name: a copy becomes "Rock 2".
- **Textures:** PNG, JPG and WebP. Each texture goes on the object as a surface layer.
- **Terrains:**
  - Import a heightmap (white = high). 16-bit PNGs keep every step; JPG works too.
  - **Import heightmap...** and **Use generated shape** are on the terrain's Shape tab.
  - **Save to library** stores the terrain with its sculpting (`.wbterrain`).
  - Erosion, terraces and sculpting still work on imported maps. Scenes save the map inside the scene file.
- **Shaders:**
  - **GLSL files** (`.glsl`, `.frag`, `.fs`) are supported in two styles:
    - Shadertoy style (`mainImage`, iTime, iResolution);
    - GLSL-sandbox style (`main`, time, resolution).
  - A shader is baked into a surface layer, so the live view, the ray tracer and Photoshop all get the same picture. The code stays on the layer.
  - The Surfaces tab has **Time**, **Detail** (256 to 2048 px) and **Bake** for re-drawing it.
  - A shader that does not compile is marked in red, and the error shows in the status bar.
  - Shader files dropped from Finder are imported and put on the object under the pointer.
- **PBR material folders** (colour / height / normal / roughness / metal maps, found by file name) become one shader. The colour layer takes its shine from the roughness and metal maps. The height map becomes a layer in the new **Relief** blend mode, which shapes the bump and leaves the colour alone.
- **Engine:**
  - 16-bit PNG decoding (`pngdec.js`).
  - Heightmap terrains (`scene.js` `heightFromPic` / `o.hmap`).
  - The Relief blend mode works in both the CPU and GPU surface maths.
- **Bridge:** every Photoshop modal call goes through the shared `runModal` (watchdog, Cancel, closed-document check).
- **Tested:**
  - App tests in the cloud cover the view ball, all importers, GLSL pixel checks for both styles, a compile error, the PBR layers, a 16-bit heightmap, and saving a terrain.
  - Smoke-tested on the Mac: plasma shader, lava PBR set, 16-bit twin-peaks heightmap, view-ball drag / FRAME / HOME, and a ray-traced draft render.
- **Known gaps:**
  - On a Chrome sphere the ray tracer shows mostly the reflection, with only a faint shader, while the GPU view shows the shader strongly. Use a Matte or Glossy base material for shader colour that matches in both.
  - Normal maps are only used as a light relief when there is no height map.
  - GPU water still has no reflections.

**0.9.0 (2026-11-24): 3.0 interface**

- Night Arcade style, pixel type, LCD value boxes, hover help on every control, and one HELP switch. Matches the Lab 3.0 plugins.

**0.8.0 (2026-11-24): Photoshop bridge**

- Shared folder `Documents/Worlds Lab`:
  - Renders, plus depth, object mask and sky mask passes.
  - Match document size.
  - Send layer to Worlds Lab.
- The Worlds Lab Bridge panel places a render as one layer group in a single undo step.
