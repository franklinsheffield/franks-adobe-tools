"use strict";
// Font Remix AI: asks Claude to turn a prompt into recipes (lists of the 12 edits). The answer is forced through a
// tool with a fixed schema and then normalised, so the engine only ever sees valid edits with clamped values.
// The network call itself runs in the main process (main.js) with the user's own Anthropic API key.
const E = require("./edits.js");

const MODEL = "claude-sonnet-5-5";
const API = "https://api.anthropic.com/v1/messages";

function editSchema() {
  return {
    anyOf: E.EDITS.map((e) => ({
      type: "object",
      description: e.name + ": " + e.help,
      properties: Object.assign({ op: { const: e.op } }, Object.fromEntries(e.params.map((p) => [p[0], { type: "number", minimum: p[2], maximum: p[3], description: p[5] }]))),
      required: ["op"].concat(e.params.map((p) => p[0])),
      additionalProperties: false
    }))
  };
}
function tool() {
  return {
    name: "set_recipes",
    description: "Return font remix recipes. Each recipe is an ordered list of outline edits applied to every glyph of the font.",
    input_schema: {
      type: "object",
      properties: {
        recipes: {
          type: "array", minItems: 1, maxItems: 4,
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: "2-4 word name for this look" },
              edits: { type: "array", maxItems: 6, items: editSchema() }
            },
            required: ["title", "edits"]
          }
        }
      },
      required: ["recipes"]
    }
  };
}

const SYSTEM = [
  "You design type remixes for Font Remix, a tool that modifies an existing open-licence font with outline edits.",
  "You can only use the edits in the tool schema; you cannot draw new letter shapes. Pick the fewest edits that match the prompt, in a sensible order",
  "(shape edits like weight/width/round before effects like stencil/inline/outline/shadow/distress; slant last).",
  "Amounts are on the scales described; keep them moderate unless the prompt asks for something extreme.",
  "Pixel and Distress strongly change the look, so only use them when the prompt asks for pixel, retro game, worn, rough, hand-made or similar.",
  "When asked for several recipes, make them clearly different takes on the same prompt."
].join(" ");

// font: { family, style, upm, xh, cap } ; count 1 (Remix) or 4 (Variations)
function request(prompt, font, count) {
  const n = count > 1 ? 4 : 1;
  const desc = `Source font: ${font.family} ${font.style}. Units per em ${font.upm}, x-height ${Math.round(font.xh)}, cap height ${Math.round(font.cap)}.`;
  return {
    model: MODEL, max_tokens: 1500, system: SYSTEM,
    tools: [tool()], tool_choice: { type: "tool", name: "set_recipes" },
    messages: [{ role: "user", content: `${desc}\nPrompt: "${String(prompt).slice(0, 500)}"\nReturn ${n} recipe${n > 1 ? "s" : ""}.` }]
  };
}
// Messages API response -> [{ title, recipe }]
function parse(res) {
  const block = (res && res.content || []).find((b) => b.type === "tool_use" && b.name === "set_recipes");
  if (!block) throw new Error("The AI didn't return a recipe");
  const list = (block.input && block.input.recipes) || [];
  const out = list.map((r, i) => ({ title: String(r.title || "Look " + (i + 1)).slice(0, 40), recipe: E.normalize({ edits: r.edits, strength: 100, seed: 1 + i * 17 }) })).filter((r) => r.recipe.edits.length);
  if (!out.length) throw new Error("The AI's recipe had no usable edits");
  return out;
}

module.exports = { MODEL, API, request, parse, tool };
