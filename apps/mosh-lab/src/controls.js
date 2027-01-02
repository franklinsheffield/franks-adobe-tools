"use strict";
// Every layer control in one place: the panel, project files, keyframes and Surprise me all read this table.
//   num: min, max, step, unit ("%" shows 0..1 as 0..100)   pick: options   on: switch
const pct = (label, help, min, max) => ({ kind: "num", label, help, min: min || 0, max: max == null ? 1 : max, step: 0.01, unit: "%" });
const num = (label, help, min, max, step, unit) => ({ kind: "num", label, help, min, max, step: step || 1, unit: unit || "" });
const CONTROLS = {
  amount: pct("Amount", "How strong this layer is."),
  residual: pct("Ghost", "How much of the real picture leaks through the mosh, like a codec's leftover detail.", 0, 0.6),
  block: num("Block size", "Size of the blocks (like codec macroblocks), in source pixels. Small = fine, big = chunky.", 4, 64, 4, " px"),
  repeat: num("Pour speed", "How far the frozen motion pushes each frame.", 0.5, 4, 0.1, "x"),
  decay: pct("Trail", "How long the trail lasts.", 0.3, 0.99),
  gain: num("Motion", "Makes the motion stronger or weaker. Below zero the picture runs backwards.", -3, 4, 0.1, "x"),
  flow: pct("Push", "Pushes the moshed pixels in one direction on every frame, even when nothing moves."),
  heading: num("Push angle", "Direction of the push: 0 = right, 90 = down, 180 = left, 270 = up.", 0, 360, 5, "°"),
  pull: pct("Pull", "Pulls the moshed pixels out of the middle, or into it below zero, on every frame.", -1, 1),
  twist: num("Twist", "Turns the moshed pixels around the middle by this many degrees per frame.", -6, 6, 0.1, "°"),
  refresh: num("Refresh every", "Shows the clean picture again after this many frames, then moshes on. 0 = never.", 0, 60, 1, " fr"),
  smooth: { kind: "on", label: "Liquid", help: "Blend motion between blocks for smooth flow. Off = blocky codec look." },
  fault: { kind: "pick", label: "Errors", help: "Which kind of block error appears.", options: { all: "All kinds", stuck: "Stuck blocks", moved: "Wrong place", crunch: "Crunch", bleed: "Colour bleed" } },
  slip: num("Slip", "How far the torn rows slide.", 0, 4, 0.1, "x"),
  rgb: num("Colour split", "How far the colours come apart.", 0, 6, 0.1, "x"),
  lo: pct("From", "Darkest brightness that is affected."),
  hi: pct("To", "Brightest brightness that is affected."),
  dir: { kind: "pick", label: "Direction", help: "Which way the effect runs.", options: { right: "Across", down: "Down" } },
  motionOnly: { kind: "on", label: "Moving only", help: "Only sort pixels that are moving." },
  reverse: { kind: "on", label: "Reverse", help: "Sort from bright to dark instead of dark to bright." },
  trails: { kind: "pick", label: "Trails", help: "Which earlier pixels stay: the lighter ones, the darker ones, or a mix of both.", options: { light: "Lighter", dark: "Darker", mix: "Mix" } },
  hold: num("Hold", "How long the picture sticks.", 2, 40, 1, " fr"),
  angle: num("Angle", "Direction in degrees.", 0, 360, 5, "°"),
  zoom: pct("Zoom", "Each repeat gets bigger, or smaller below zero.", -0.2, 0.2),
  turn: num("Turn", "Each repeat turns by this many degrees.", -20, 20, 0.5, "°"),
  hue: num("Hue", "Turns the colours around the colour wheel.", 0, 360, 5, "°"),
  shape: { kind: "pick", label: "Mirror", help: "Which part of the picture is reflected.", options: { left: "Left to right", right: "Right to left", top: "Top to bottom", bottom: "Bottom to top", four: "Four ways", kaleido: "Kaleidoscope" } },
  sides: num("Sides", "Kaleidoscope: how many times the picture repeats around the middle.", 2, 16),
  waves: num("Waves", "How many waves fit on the picture.", 0.5, 30, 0.5),
  speed: num("Speed", "How fast it moves. 0 = still.", 0, 6, 0.1, "x"),
  rough: pct("Rough", "0 = smooth waves, 100 = every line jumps on its own."),
  levels: num("Colours", "Steps per colour channel. 2 is the harshest.", 2, 32),
  dither: { kind: "on", label: "Dither", help: "Mixes the few colours in a dot pattern instead of flat bands." },
  depth: { ...num("Time spread", "How many frames lie between one side of the picture and the other. No keyframes on this dial.", 2, 32, 1, " fr"), still: true },
  way: { kind: "pick", label: "Direction", help: "Which way the streaks run.", options: { right: "Right", left: "Left", down: "Down", up: "Up" } },
  cycle: num("Colour speed", "How many degrees the colours turn per frame.", 0, 30, 0.5, "°"),
  solar: pct("Solarise", "Flips the bright colours, like an overexposed negative."),
  lines: pct("Scan lines", "How dark the scan lines are."),
  opacity: pct("Opacity", "How much of this layer you see over what is below it.")
};
const MASK = {
  bright: ["lo", "hi"], dark: ["lo", "hi"], centre: ["size", "soft", "x", "y"], edges: ["size", "soft", "x", "y"], moving: ["lo"], colour: ["hue", "size", "soft"], patches: ["size", "soft", "scale"], bars: ["size", "soft", "scale", "tilt"], map: []
};
const MASK_CONTROLS = {
  lo: { ...pct("From", "Brightness where the mask starts. For Moving areas: how much movement counts."), def: 0.45 }, hi: { ...pct("To", "Brightness where the mask is full."), def: 0.75 },
  size: { ...pct("Size", "How much of the picture is inside the mask."), def: 0.35 }, soft: { ...pct("Soft edge", "How gently the mask fades."), def: 0.15 },
  x: { ...pct("Across", "Moves the oval left or right."), def: 0.5 }, y: { ...pct("Up and down", "Moves the oval up or down."), def: 0.5 },
  hue: { ...pct("Colour", "Which colour is inside the mask, around the colour wheel from red to red."), def: 0 }, scale: { ...pct("Pattern size", "Small or large pattern."), def: 0.5 }, tilt: { ...pct("Tilt", "Turns the bars, from flat to upright and back."), def: 0 }
};
const fit = (c, v) => Math.max(c.min, Math.min(c.max, v));
const clean = (c, v) => (c.kind === "num" ? typeof v === "number" && Number.isFinite(v) : c.kind === "on" ? typeof v === "boolean" : Object.prototype.hasOwnProperty.call(c.options, v));
// "amount", "opacity" or "mask.size" -> its control
const controlFor = (key) => (key.startsWith("mask.") ? MASK_CONTROLS[key.slice(5)] : CONTROLS[key]);
module.exports = { CONTROLS, MASK, MASK_CONTROLS, controlFor, fit, clean };
