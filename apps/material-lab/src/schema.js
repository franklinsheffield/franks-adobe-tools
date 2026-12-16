"use strict";
// The side-panel cards: one per stage of the pipeline, 2-5 controls each. kind: num (dial/fader), bool (switch), choice.
const CARDS = [
  { id: "source", title: "Photo clean-up", items: [
    { k: "square", kind: "bool", label: "Crop to square", help: "Use the centre square of the photo. Game engines and Pixel Scape expect square textures." },
    { k: "tile", kind: "num", label: "Make tileable", min: 0, max: 100, unit: "%", help: "Blends the edges so the texture repeats with no seam. 0 = off. Check it in the Tile 2x2 view." },
    { k: "delight", kind: "num", label: "Remove lighting", min: 0, max: 100, unit: "%", help: "Flattens shadows and bright patches from the photo's lighting out of the colour map." },
    { k: "bright", kind: "num", label: "Brightness", min: -100, max: 100, help: "Lifts or darkens the colour map." },
    { k: "sat", kind: "num", label: "Saturation", min: -100, max: 100, help: "More or less colour in the colour map." }] },
  { id: "height", title: "Height", note: "Height is guessed from brightness. If gaps or mortar look raised on the sphere, turn on Invert.", items: [
    { k: "fine", kind: "num", label: "Fine detail", min: 0, max: 100, help: "Grain, pores and tiny cracks." },
    { k: "medium", kind: "num", label: "Medium detail", min: 0, max: 100, help: "Pebbles, weave, wood grain, mortar." },
    { k: "large", kind: "num", label: "Large shapes", min: 0, max: 100, help: "Whole bricks, stones and tiles." },
    { k: "contrast", kind: "num", label: "Contrast", min: -100, max: 100, help: "How deep the lows and high the highs are." },
    { k: "soften", kind: "num", label: "Soften", min: 0, max: 100, help: "Smooths the height map to remove photo noise." },
    { k: "invert", kind: "bool", label: "Invert (dark = high)", help: "Use when the raised parts of your photo are darker than the gaps." }] },
  { id: "normal", title: "Normal", items: [
    { k: "strength", kind: "num", label: "Strength", min: 0, max: 200, unit: "%", help: "How strong the bumps look under light." },
    { k: "directx", kind: "bool", label: "DirectX green (preview)", help: "Shows the normal map with the green channel flipped, as Unreal uses. Exports pick the right one for each app on their own." }] },
  { id: "rough", title: "Roughness", items: [
    { k: "level", kind: "num", label: "Base roughness", min: 0, max: 100, unit: "%", help: "0 = mirror shine, 100 = fully matte." },
    { k: "contrast", kind: "num", label: "From brightness", min: 0, max: 100, help: "Darker parts of the photo become rougher." },
    { k: "fromHeight", kind: "num", label: "From height", min: 0, max: 100, help: "Low areas (cracks, gaps) become rougher; raised parts get polished." },
    { k: "invert", kind: "bool", label: "Invert", help: "Darker parts become shinier instead." }] },
  { id: "metal", title: "Metallic", items: [
    { k: "mode", kind: "choice", label: "Metal from", options: ["Off", "Flat", "Bright areas", "Grey areas", "Colourful areas"], help: "Off for stone, wood, fabric. Flat for all-metal. The others pick metal parts out of the photo." },
    { k: "level", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "How metallic the metal parts are." },
    { k: "threshold", kind: "num", label: "Threshold", min: 0, max: 100, help: "Where the metal mask starts (not used for Off and Flat)." }] },
  { id: "ao", title: "Ambient occlusion", items: [
    { k: "radius", kind: "num", label: "Radius", min: 2, max: 40, help: "How wide the soft shadow in cracks and corners spreads." },
    { k: "strength", kind: "num", label: "Strength", min: 0, max: 100, unit: "%", help: "How dark the cracks get." }] }
];
module.exports = { CARDS };
