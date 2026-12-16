// Figure Lab "AI Sculpt" (free): several photos or drawings of one character -> a 3D mesh, using free public
// Hugging Face Spaces through the Gradio client. Runs in the Electron main process (Node), not the page.
// Free Spaces share GPUs: each account gets a small daily GPU allowance (more with a free sign-in token),
// and busy Spaces queue. The result is rigged by Figure Lab's own rig, like a drawn figure.
//
// trellis:  TRELLIS (MIT licence). Any 1-4 views in any order, including a top view. Textured GLB.
// hunyuan:  Hunyuan3D-2mv. Named front / back / left / right views. Shape only (no texture: Figure Lab paints it
//           from your front view). Tencent Hunyuan 3D community licence: free, commercial use allowed under
//           1M monthly users, not licensed in the EU, UK or South Korea.
export const PROVIDERS = {
  trellis: { space: "trellis-community/TRELLIS", label: "TRELLIS (any views, textured, MIT)", views: ["front", "side", "back", "top", "other"], commercial: true },
  hunyuan: { space: "tencent/Hunyuan3D-2mv", label: "Hunyuan3D-2mv (front/back/left/right, shape only, Tencent community licence)", views: ["front", "back", "left", "right"], commercial: false }
};

async function client() { return await import("@gradio/client"); }

// images: [{ view, bytes: Uint8Array (PNG/JPG) }]; returns { glb: Uint8Array, provider }
export async function sculpt({ provider = "trellis", images, token, onStatus = () => {}, fetchImpl = fetch }) {
  const P = PROVIDERS[provider]; if (!P) throw new Error("Unknown AI service " + provider);
  if (!images || !images.length) throw new Error("Add at least one image");
  const { Client, handle_file } = await client();
  const opts = {}; if (token) opts.token = token;
  onStatus("Connecting to " + P.space + " (free, may queue)");
  const app = await Client.connect(P.space, opts);
  const blob = (b) => new Blob([b]);
  let fileRef;
  if (provider === "trellis") {
    try { await app.predict("/start_session", []); } catch { /* some versions create the folder themselves */ }
    onStatus("Cleaning backgrounds");
    const gallery = images.slice(0, 4).map((im) => ({ image: handle_file(blob(im.bytes)), caption: im.view }));
    const pre = await app.predict("/preprocess_images", [gallery]);
    const cleaned = pre.data[0];
    onStatus("Sculpting (about 1-2 minutes)");
    const r = await app.predict("/generate_and_extract_glb", [
      cleaned[0] ? cleaned[0].image || cleaned[0] : handle_file(blob(images[0].bytes)), cleaned, images.length > 1, 0, 7.5, 12, 3.0, 12, "stochastic", 0.95, 1024
    ]);
    fileRef = r.data[2] || r.data[3];
  } else {
    const byView = Object.fromEntries(images.map((im) => [im.view === "side" ? "left" : im.view, handle_file(blob(im.bytes))]));
    if (!byView.front) throw new Error("Hunyuan3D-2mv needs a front view");
    onStatus("Sculpting shape (about 1 minute)");
    const r = await app.predict("/shape_generation", [null, null, byView.front || null, byView.back || null, byView.left || null, byView.right || null, 5, 5.0, 1234, 256, true, 8000, false]);
    fileRef = r.data[0];
  }
  const url = fileRef && (fileRef.url || (fileRef.value && fileRef.value.url) || fileRef);
  if (!url || typeof url !== "string") throw new Error("The Space did not return a model file");
  onStatus("Downloading model");
  const res = await fetchImpl(url, token ? { headers: { Authorization: "Bearer " + token } } : {});
  if (!res.ok) throw new Error("Download failed: HTTP " + res.status);
  return { glb: new Uint8Array(await res.arrayBuffer()), provider };
}

// Map a free-Space error to plain advice
export function explain(err) {
  const m = String((err && err.message) || err);
  if (/quota|ZeroGPU|exceeded/i.test(m)) return "The free GPU allowance for today is used up. Add a free Hugging Face token in Settings for more, or use Turnaround (no AI) meanwhile.";
  if (/queue|too many/i.test(m)) return "The free Space is busy. Try again in a few minutes.";
  if (/sleep|paused|building|runtime/i.test(m)) return "The free Space is waking up or paused. Try again shortly, or pick the other AI service.";
  if (/fetch|network|ENOTFOUND|ECONN/i.test(m)) return "Can't reach Hugging Face. Check the internet connection.";
  return m;
}
