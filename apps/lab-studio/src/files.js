"use strict";
// Which files the app opens, in one place: the dialogs, drag and drop, batch, watch and the main process all read this.
const PLAIN = ["png", "jpg", "jpeg", "webp", "avif", "bmp"], TIFF = ["tif", "tiff"];
const MAC_ONLY = ["heic", "heif", "psd"];   // read by macOS itself (sips)
const pictures = (platform) => PLAIN.concat(TIFF, "svg", platform === "darwin" ? MAC_ONLY : []);
const CLIPS = ["gif", "mp4", "m4v", "mov", "webm"], MODELS = ["glb", "gltf"];
const ext = (file) => (/\.([^./\\]+)$/.exec(file) || ["", ""])[1].toLowerCase();
const isPicture = (file, platform) => pictures(platform || process.platform).includes(ext(file));

const stem = (file) => file.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "");
// The name a finished file gets: photo.png -> photo. When photo.jpg is in the same folder too, both keep their
// type in the name (photo-png, photo-jpg), so one result never replaces the other.
function outName(file, all) {
  const me = stem(file), low = me.toLowerCase();
  return all.some((f) => f !== file && stem(f).toLowerCase() === low && ext(f) !== ext(file)) ? me + "-" + ext(file) : me;
}
module.exports = { PLAIN, TIFF, MAC_ONLY, CLIPS, MODELS, pictures, isPicture, ext, stem, outName };
