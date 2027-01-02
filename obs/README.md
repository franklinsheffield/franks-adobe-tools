# Lab Console for OBS

A dock inside OBS that adds the Lab looks to any source (camera, game capture, a whole scene) and lets you switch looks and turn knobs live while you stream or record.

Version 1.4 has seven effects, in Lab order, and every one has the After Effects **Motion** controls:

- **Dithers Lab**: halftone screens, ordered and blue-noise dither, line art, modulation and pattern tiles, in mono, tonal, CMYK, RGB or a palette. 43 looks.
- **Chroma Lab**: liquid chrome and photo chrome, with relief, horizon, bloom and grain. 11 looks.
- **Depth Lab**: contours, terraces, relief, ridges (depth waves), heat, anaglyph 3D and depth haze. 22 looks.
- **Halo Lab**: dreamy bloom. Light spreads from the bright parts, with tint, key colour and lens streaks. 13 looks.
- **Decompressor Lab**: JPEG generations, deep fry, datamosh, pixel sort, fax and bit crush. 12 looks.
- **Scanline Lab**: old CRT tube. Scanlines, phosphor mask, curved glass, bloom, rolling band, flicker. 8 looks.
- **ASCII Lab**: the picture as characters, each one its own colour by tone, sweep, centre, photo or palette, with glow and background characters. 11 looks. (ASCII used to be a Dithers mode; it is its own effect now. Phrase and poem looks need Photoshop or Lab Studio.)

## What you need

- OBS Studio 30 or newer (Mac, Windows or Linux).
- The free **obs-shaderfilter** plugin by Exeldro, version 2.0 or newer: https://obsproject.com/forum/resources/obs-shaderfilter.1736/ (downloads are also on https://github.com/exeldro/obs-shaderfilter/releases).

## Install (about 3 minutes)

1. **Install obs-shaderfilter.** Download the installer for your system from the link above, run it, then restart OBS.
2. **Turn on the OBS WebSocket server.** In OBS: Tools > WebSocket Server Settings. Tick *Enable WebSocket server*. Keep port 4455 and *Enable Authentication* on. Press *Show Connect Info* and copy the password.
3. **Add the dock.** Unzip *Lab Console OBS* somewhere you will keep it (for example your Documents folder). In OBS: Docks > Custom Browser Docks. Give it the name `Lab Console` and paste the dock address as the URL:
   - the file you unzipped, written as a file link, for example
     Mac: `file:///Users/<you>/Documents/Lab Console OBS/lab-console.html`
     Windows: `file:///C:/Users/<you>/Documents/Lab Console OBS/lab-console.html`
   - or the web link you were sent, if you have one.
   Press Apply. The dock appears; drag it where you like.
4. **Connect.** In the dock, paste the WebSocket password and press CONNECT. It remembers the password on this computer and reconnects next time.

## Use

- **Source**: pick the source to work on, or *Whole scene*. With *Follow the source I click in OBS* on, clicking a source in OBS's Sources list picks it here.
- **Effect**: choose one of the seven effects. The tile shows ON, OFF or — (not on this source). ADD, TURN ON/OFF and REMOVE work on the selected source.
- **Looks**: one click adds the effect (if needed) and applies the look.
- **Controls**: every knob of the effect, live. Double-click a slider to reset it. Controls marked LIVE move over time (band speed, flicker, pulse, dither boil, chrome shimmer, ridge scroll, glitch speed). Long lists (screen, dither, glyph set, palette) are dropdowns.
- **My looks**: save the current knobs under a name; apply or delete later. Saved looks stay on this computer.
- **Load shared looks**: brings in looks saved in Photoshop, After Effects, Premiere or a Lab app. Pick files in `Documents/Lab/Looks`. Looks that need more than a live filter are left out.
- **Motion**: the same motion controls as the After Effects Lab effects, on every effect. Turn on *Animate*, then:
  - *Speed* scales all movement, including the effect's own LIVE controls. *Loop* (frames) makes every periodic motion land on whole cycles, so a recording loops cleanly. *Seed* changes the random pattern; *Boil* re-rolls it every 1, 2, 3, 4, 6 or 12 frames. *Frame hold* steps the motion like stop motion while your video keeps running.
  - *Drift X / Y* and *Spin* move the effect's pattern (dots, dither grid, scanlines, blocks, streaks) over a still picture.
  - *Pulse* and *Flicker* change the effect's brightness; *Jitter* shakes it. *Smoothness* turns the shake and flicker from steps into a glide (1 to 3 Hz at 100 feels handheld). *Pulse shape* is Sine, Breathe, Heart, Beat, Build or Blink.
  - *Tempo* counts Pulse in beats: press TAP TEMPO along to your track, then move *Beat shift* until it lands on the beat. *Pulse rate* 1 is every beat, 0.25 once a bar.
  - *Sweep* gathers the effect into a soft band that travels across the picture, always in one direction.
  - *Reveal* mixes the effect in (Fade, Wipe at any angle, Dissolve, Scan, Iris, Brights first, Clouds, Blocks; *Softness* sets the edge). REVEAL IN / REVEAL OUT run it over the seconds you set, like a transition.
  - *Look B + Morph* blends every knob from the current look to Look B. MORPH TO B runs it over the seconds you set; press again to go back. Menus switch half way.
  - Twelve presets: Still, Gentle drift, VHS shake, Heartbeat, Strobe, Slow reveal, Float, Sweep, Handheld, On the beat, Stop motion, Clouds in. Hover any control to see what it does. *My looks* save the motion too; picking a built-in look keeps your motion.
  - With Animate off the effect is exactly as in 1.2 and costs nothing extra.

The filters are ordinary OBS filters ("Dithers Lab", "Halo Lab" and so on under *Filters* on the source), so they are saved with your scene collection and keep working with the dock closed.

## Without the dock

The `shaders` folder holds the same effects as files. On a source: Filters > + > *User-defined shader* > *Load shader text from file* > pick one of the `.shader` files (for example `dithers-lab.shader`). All knobs appear in the filter's own settings.

## Good to know

- Halo Lab works on the GPU in one pass, so it is lighter than the Photoshop version but not free: on a slow computer use a smaller Radius or put it on one source, not the whole scene.
- Photoshop's Halo Lab measures each picture's brightest lights first. A live filter can't, so the OBS version treats white as the brightest light; on dark footage lower the Threshold.
- **Depth Lab** has no Select Subject or depth map live, so depth comes from brightness (bright = near), or *Floor + bright*, which also stands the picture on a floor plane. *Auto range* stretches depth like Photoshop does.
- **Dithers Lab**: error diffusion (Floyd-Steinberg, Atkinson and the rest) can't run per pixel on the GPU, so those looks use *Diffuse (live)*, a blue-noise dither that looks close and doesn't crawl. The DTF print looks stay in Photoshop.
- **Chroma Lab**: the Shape and Subject looks need Photoshop's shape and subject tools, so they stay in Photoshop.
- **Decompressor Lab** re-compresses each frame once and imitates the extra generations; datamosh and pixel sort are approximations of the Photoshop versions.
- **Speed (1.2):** a filter runs at its source's own size, so a 4K camera costs four times the pixels of 1080p. With *Run effects at 1080p on bigger sources* on (the default), the dock puts the Lab filters between two OBS Scaling filters, "Lab · 1080p" and "Lab · full size": the effect runs at 1080p and the source keeps its size in every scene. Every effect also has **Quality**: Fast, Balanced (default) or High. Use Fast on slower computers; High matches Photoshop most closely.
- Decompressor and Depth (Ridges) are the heaviest effects; on a slow computer use Fast and keep them on one source.
- Scanline Lab's Phase looks (Waveform, Linear, Flux, Lidar) are not in OBS yet; they need several passes.
- The dock talks only to OBS on your own computer (localhost). Nothing is sent anywhere else.

## Troubleshooting

- **"Can't reach OBS"**: check step 2, and that the port in the dock matches OBS (4455).
- **"Wrong WebSocket password"**: copy it again from Show Connect Info.
- **"obs-shaderfilter is not installed"**: install it, restart OBS, press REFRESH in the dock.
- **The effect turns the source black or pink**: the shader failed to compile on your graphics card. Open the filter's settings in OBS to see the error, and send it to us.
