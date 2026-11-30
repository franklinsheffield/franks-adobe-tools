# Lab Console for OBS

A dock inside OBS that adds the Lab looks to any source (camera, game capture, a whole scene) and lets you switch looks and turn knobs live while you stream or record.

Version 1.0 has two effects:

- **Scanline Lab**: old CRT tube. Scanlines, phosphor mask, curved glass, bloom, rolling band, flicker. 8 looks.
- **Halo Lab**: dreamy bloom. Light spreads from the bright parts, with tint, key colour and lens streaks. 13 looks.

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
- **Effect**: choose Scanline Lab or Halo Lab. The tile shows ON, OFF or — (not on this source). ADD, TURN ON/OFF and REMOVE work on the selected source.
- **Looks**: one click adds the effect (if needed) and applies the look.
- **Controls**: every knob of the effect, live. Double-click a slider to reset it. Controls marked LIVE move over time (band speed, flicker, pulse).
- **My looks**: save the current knobs under a name; apply or delete later. Saved looks stay on this computer.

The filters are ordinary OBS filters ("Scanline Lab", "Halo Lab" under *Filters* on the source), so they are saved with your scene collection and keep working with the dock closed.

## Without the dock

The `shaders` folder holds the same effects as files. On a source: Filters > + > *User-defined shader* > *Load shader text from file* > pick `scanline-lab.shader` or `halo-lab.shader`. All knobs appear in the filter's own settings.

## Good to know

- Halo Lab works on the GPU in one pass, so it is lighter than the Photoshop version but not free: on a slow computer use a smaller Radius or put it on one source, not the whole scene.
- Photoshop's Halo Lab measures each picture's brightest lights first. A live filter can't, so the OBS version treats white as the brightest light; on dark footage lower the Threshold.
- Scanline Lab's Phase looks (Waveform, Linear, Flux, Lidar) are not in OBS yet; they need several passes.
- The dock talks only to OBS on your own computer (localhost). Nothing is sent anywhere else.

## Troubleshooting

- **"Can't reach OBS"**: check step 2, and that the port in the dock matches OBS (4455).
- **"Wrong WebSocket password"**: copy it again from Show Connect Info.
- **"obs-shaderfilter is not installed"**: install it, restart OBS, press REFRESH in the dock.
- **The effect turns the source black or pink**: the shader failed to compile on your graphics card. Open the filter's settings in OBS to see the error, and send it to us.
