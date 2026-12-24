"use strict";
// The side-panel cards: one per stage of the pipeline, 2-5 controls each. kind: num (dial/fader), bool (switch), choice, color. fold = folded to start.
const CARDS = [
  { id: "straight", title: "Straighten and frame", fold: true, note: "Open the Photo view and drag the four corners onto a flat square in the picture. Looks do not change this. Batch folder uses the dials but not the corners.", items: [
    { k: "turn", kind: "choice", label: "Turn", options: ["None", "90 right", "180", "90 left"], help: "Turns the whole photo in quarter turns." },
    { k: "rotate", kind: "num", label: "Rotate", min: -45, max: 45, help: "Fine rotation in degrees, to level brick rows and planks." },
    { k: "leanX", kind: "num", label: "Lean sideways", min: -90, max: 90, help: "Fixes a photo taken from the left or right." },
    { k: "leanY", kind: "num", label: "Lean up or down", min: -90, max: 90, help: "Fixes a photo taken from above or below." },
    { k: "zoom", kind: "num", label: "Zoom in", min: 100, max: 400, unit: "%", help: "Uses a smaller part of the photo." },
    { k: "moveX", kind: "num", label: "Move sideways", min: -100, max: 100, help: "Picks another part of the photo." },
    { k: "moveY", kind: "num", label: "Move up or down", min: -100, max: 100, help: "Picks another part of the photo." },
    { k: "mirror", kind: "bool", label: "Mirror", help: "Flips the photo left to right." }] },
  { id: "source", title: "Photo clean-up", items: [
    { k: "square", kind: "bool", label: "Crop to square", help: "Use the centre square of the photo. Game engines and Pixel Scape expect square textures." },
    { k: "tile", kind: "num", label: "Make tileable", min: 0, max: 100, unit: "%", help: "Blends the edges so the texture repeats with no seam. 0 = off. Check it in the Tile 3x3 view." },
    { k: "mix", kind: "num", label: "Break up repeats", min: 0, max: 100, unit: "%", help: "Mixes in a shifted copy through a soft random mask so big features stop lining up in a grid when tiled. Best on stone, soil, sand and bark; it can break the lines of bricks and tiles. Needs Make tileable on." },
    { k: "seed", kind: "num", label: "Repeat pattern", min: 1, max: 99, help: "A different random mask for Break up repeats. Try a few until no feature stands out." },
    { k: "delight", kind: "num", label: "Remove lighting", min: 0, max: 100, unit: "%", help: "Flattens shadows and bright patches from the photo's lighting out of the colour map." },
    { k: "glare", kind: "num", label: "Remove shine", min: 0, max: 100, unit: "%", help: "Pulls down shiny hotspots and glare from a flash or the sun, so shine comes from the roughness map instead." },
    { k: "even", kind: "num", label: "Even out colour", min: 0, max: 100, unit: "%", help: "Removes big colour blotches (damp patches, tint drift) that make a texture look repetitive when tiled." },
    { k: "bright", kind: "num", label: "Brightness", min: -100, max: 100, help: "Lifts or darkens the colour map." },
    { k: "sat", kind: "num", label: "Saturation", min: -100, max: 100, help: "More or less colour in the colour map." }] },
  { id: "colour", title: "Colour", fold: true, items: [
    { k: "hue", kind: "num", label: "Hue", min: -180, max: 180, help: "Turns every colour around the colour wheel, in degrees." },
    { k: "warmth", kind: "num", label: "Warmth", min: -100, max: 100, help: "Cool blue to warm orange." },
    { k: "contrast", kind: "num", label: "Contrast", min: -100, max: 100, help: "Pushes darks and lights of the colour map apart or together." },
    { k: "tint", kind: "color", label: "Tint", help: "The colour that Tint amount moves the surface towards." },
    { k: "tintAmount", kind: "num", label: "Tint amount", min: 0, max: 100, unit: "%", help: "Paints the surface in the tint, keeping its light and dark parts." },
    { k: "vary", kind: "num", label: "Patchy tone", min: 0, max: 100, unit: "%", help: "Adds soft lighter and darker patches, so large walls look less flat." },
    { k: "aoBake", kind: "num", label: "Shade the cracks", min: 0, max: 100, unit: "%", help: "Darkens cracks and corners in the colour map itself. Leave at 0 when your app uses the AO map." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "height", title: "Height", note: "Brightness is a quick guess: if gaps or mortar look raised on the sphere, turn on Invert, or try AI depth.", items: [
    { k: "from", kind: "choice", label: "Height from", options: ["Brightness", "AI depth"], help: "Brightness: light = high. AI depth: a model on this computer works out the real shapes, and brightness adds the fine detail. Your photo is never uploaded. The first use downloads the model once (50 MB)." },
    { k: "fine", kind: "num", label: "Fine detail", min: 0, max: 100, help: "Grain, pores and tiny cracks." },
    { k: "medium", kind: "num", label: "Medium detail", min: 0, max: 100, help: "Pebbles, weave, wood grain, mortar." },
    { k: "large", kind: "num", label: "Large shapes", min: 0, max: 100, help: "Whole bricks, stones and tiles. With AI depth, this is how much of the model's shape is used." },
    { k: "contrast", kind: "num", label: "Contrast", min: -100, max: 100, help: "How deep the lows and high the highs are." },
    { k: "soften", kind: "num", label: "Soften", min: 0, max: 100, help: "Smooths the height map to remove photo noise." },
    { k: "low", kind: "num", label: "Low cut", min: 0, max: 99, help: "Everything lower than this becomes the bottom." },
    { k: "high", kind: "num", label: "High cut", min: 1, max: 100, help: "Everything higher than this becomes the top. Good for flat brick and tile faces." },
    { k: "mid", kind: "num", label: "Middle", min: -100, max: 100, help: "Moves the middle heights down or up without touching the top and bottom." },
    { k: "invert", kind: "bool", label: "Invert (dark = high)", help: "Use when the raised parts of your photo are darker than the gaps. AI depth works this out on its own; there, Invert only flips the fine and medium detail." }] },
  { id: "normal", title: "Normal", items: [
    { k: "strength", kind: "num", label: "Strength", min: 0, max: 200, unit: "%", help: "How strong the bumps look under light." },
    { k: "grain", kind: "num", label: "Fine grain", min: 0, max: 100, help: "Adds a very fine bump the photo is too soft to show. Only in the normal map." },
    { k: "flipX", kind: "bool", label: "Flip red", help: "Flips the bumps left to right, for the few apps that expect it." },
    { k: "directx", kind: "bool", label: "DirectX green (preview)", help: "Shows the normal map with the green channel flipped, as Unreal uses. Exports pick the right one for each app on their own." }] },
  { id: "rough", title: "Roughness", items: [
    { k: "level", kind: "num", label: "Base roughness", min: 0, max: 100, unit: "%", help: "0 = mirror shine, 100 = fully matte." },
    { k: "contrast", kind: "num", label: "From brightness", min: 0, max: 100, help: "Darker parts of the photo become rougher." },
    { k: "fromHeight", kind: "num", label: "From height", min: 0, max: 100, help: "Low areas (cracks, gaps) become rougher; raised parts get polished." },
    { k: "vary", kind: "num", label: "Patchy shine", min: 0, max: 100, help: "Adds soft smooth and matte patches, so reflections break up." },
    { k: "low", kind: "num", label: "Shiniest", min: 0, max: 100, unit: "%", help: "No part gets smoother than this." },
    { k: "high", kind: "num", label: "Most matte", min: 0, max: 100, unit: "%", help: "No part gets rougher than this." },
    { k: "invert", kind: "bool", label: "Invert", help: "Darker parts become shinier instead." }] },
  { id: "metal", title: "Metallic", items: [
    { k: "mode", kind: "choice", label: "Metal from", options: ["Off", "Flat", "Bright areas", "Grey areas", "Colourful areas"], help: "Off for stone, wood, fabric. Flat for all-metal. The others pick metal parts out of the photo." },
    { k: "level", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "How metallic the metal parts are." },
    { k: "threshold", kind: "num", label: "Threshold", min: 0, max: 100, help: "Where the metal mask starts (not used for Off and Flat)." }] },
  { id: "ao", title: "Ambient occlusion", items: [
    { k: "radius", kind: "num", label: "Radius", min: 2, max: 40, help: "How wide the soft shadow in cracks and corners spreads." },
    { k: "strength", kind: "num", label: "Strength", min: 0, max: 100, unit: "%", help: "How dark the cracks get." }] },
  { id: "curv", title: "Curvature", note: "Edges light, cavities dark. Use it as a mask for edge wear and dirt.", items: [
    { k: "radius", kind: "num", label: "Radius", min: 2, max: 40, help: "How wide an edge or cavity counts. Small = fine chips, large = whole brick edges." },
    { k: "strength", kind: "num", label: "Strength", min: 0, max: 100, unit: "%", help: "How far edges and cavities move away from middle grey." }] },
  { id: "cracks", title: "Cracks", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "How much of the surface is cracked. 0 = off." },
    { k: "count", kind: "num", label: "Size of pieces", min: 2, max: 24, help: "More = smaller pieces between the cracks." },
    { k: "width", kind: "num", label: "Width", min: 2, max: 100, help: "How wide the cracks are." },
    { k: "depth", kind: "num", label: "Depth", min: 0, max: 100, help: "How deep the cracks cut into the height map." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "scratch", title: "Scratches", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "How many scratches. 0 = off." },
    { k: "length", kind: "num", label: "Length", min: 5, max: 100, help: "How long the scratches are." },
    { k: "spread", kind: "num", label: "Directions", min: 0, max: 100, help: "0 = all the same way, like brushed metal. 100 = every direction." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "wear", title: "Worn edges", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "Rubs the raised edges down to the material below. 0 = off." },
    { k: "width", kind: "num", label: "Width", min: 0, max: 100, help: "How far the wear reaches in from an edge." },
    { k: "patchy", kind: "num", label: "Patchy", min: 0, max: 100, help: "0 = even wear, 100 = chipped in some places and whole in others." },
    { k: "colour", kind: "color", label: "Colour below", help: "The colour that shows where the surface has worn off." },
    { k: "rough", kind: "num", label: "Roughness", min: 0, max: 100, unit: "%", help: "How matte the worn parts are." },
    { k: "metal", kind: "bool", label: "Bare metal", help: "The worn parts are metal, as on chipped painted steel." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "rust", title: "Rust", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "How much of the surface has rusted. 0 = off." },
    { k: "size", kind: "num", label: "Patch size", min: 0, max: 100, help: "Small specks to large patches." },
    { k: "colour", kind: "color", label: "Colour", help: "Main rust colour. Lighter and darker spots are added." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "dirt", title: "Dirt", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "Dirt collects in low places first, then spreads. 0 = off." },
    { k: "spread", kind: "num", label: "Reach", min: 0, max: 100, help: "How far dirt creeps out of cracks and corners." },
    { k: "patchy", kind: "num", label: "Patchy", min: 0, max: 100, help: "0 = even, 100 = in clumps." },
    { k: "colour", kind: "color", label: "Colour", help: "Colour of the dirt." },
    { k: "rough", kind: "num", label: "Roughness", min: 0, max: 100, unit: "%", help: "Dry dust is 90 or more, grease is 30 or less." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "moss", title: "Moss", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "Moss starts in low, sheltered places. 0 = off." },
    { k: "thick", kind: "num", label: "Thickness", min: 0, max: 100, help: "How far the moss stands up from the surface." },
    { k: "size", kind: "num", label: "Patch size", min: 0, max: 100, help: "Small tufts to large patches." },
    { k: "colour", kind: "color", label: "Colour", help: "Main moss colour. Lighter and darker spots are added." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "snow", title: "Snow", fold: true, items: [
    { k: "amount", kind: "num", label: "Amount", min: 0, max: 100, unit: "%", help: "Snow lies on high parts first, then buries the rest. 0 = off." },
    { k: "thick", kind: "num", label: "Thickness", min: 0, max: 100, help: "How deep the snow is." },
    { k: "soft", kind: "num", label: "Soft edges", min: 0, max: 100, help: "Crisp fresh edges to soft drifts." },
    { k: "colour", kind: "color", label: "Colour", help: "White, or tint it for frost, ash or sand." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "water", title: "Water", fold: true, items: [
    { k: "level", kind: "num", label: "Water level", min: 0, max: 100, unit: "%", help: "Fills the low parts with puddles up to this height. 0 = off." },
    { k: "damp", kind: "num", label: "Damp edges", min: 0, max: 100, help: "How far the surface around the water looks wet." },
    { k: "murk", kind: "num", label: "Murky", min: 0, max: 100, unit: "%", help: "0 = clear water, 100 = you cannot see the bottom." },
    { k: "colour", kind: "color", label: "Water colour", help: "The colour of murky water." },
    { k: "ripple", kind: "num", label: "Ripples", min: 0, max: 100, help: "0 = still water." },
    { k: "seed", kind: "num", label: "Pattern", min: 1, max: 99, help: "A different random pattern. Try a few numbers." }] },
  { id: "emit", title: "Glow", fold: true, note: "Snow, moss and dirt cover the glow.", items: [
    { k: "mode", kind: "choice", label: "Glows from", options: ["Off", "Bright areas", "Dark areas", "Low areas", "High areas", "One colour"], help: "Which part of the surface gives off light: lava in the cracks, windows, screens." },
    { k: "threshold", kind: "num", label: "Threshold", min: 0, max: 100, help: "Where the glow starts. Higher = fewer areas." },
    { k: "soft", kind: "num", label: "Soft edge", min: 0, max: 100, help: "How gently the glow fades out." },
    { k: "key", kind: "color", label: "Picked colour", help: "Only for One colour: the colour in the photo that glows." },
    { k: "colour", kind: "color", label: "Glow colour", help: "The colour of the light." },
    { k: "strength", kind: "num", label: "Strength", min: 0, max: 100, unit: "%", help: "How bright the glow map is." }] },
  { id: "cut", title: "Cut-out", fold: true, items: [
    { k: "mode", kind: "choice", label: "Cut away", options: ["Off", "Bright areas", "Dark areas", "Low areas", "High areas", "One colour"], help: "Which part becomes see-through: gaps in a fence, holes in a grate, background behind leaves." },
    { k: "threshold", kind: "num", label: "Threshold", min: 0, max: 100, help: "Where the cut starts. Higher = less is cut away." },
    { k: "soft", kind: "num", label: "Soft edge", min: 0, max: 100, help: "0 = hard edge, as most games need." },
    { k: "key", kind: "color", label: "Picked colour", help: "Only for One colour: the colour in the photo to cut away." }] }
];
module.exports = { CARDS };
