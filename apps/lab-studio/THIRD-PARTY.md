# Third-party models in Lab Studio

None of these ship inside the app. Each is downloaded once, when **Target object** is first used (about 270 MB in all), and checked
against a fixed size and SHA-256 (`src/models.js`).

| Model | Used for | Licence |
| --- | --- | --- |
| IS-Net "general use" (Xuebin Qin and others, 2022), ONNX copy from rembg | finding and cutting out the main subject | Repository Apache-2.0 |
| SlimSAM 77 (Zigeng Chen and others), ONNX copy by Xenova | the object under a click | Apache-2.0 |
| Depth Anything V2 **Small** (Lihe Yang and others), ONNX copy by onnx-community | depth, for the shape of the metal | Apache-2.0. Base, Large and Giant are non-commercial: don't use them |

**Settle before selling:** the IS-Net weights have no licence line of their own, and the authors' training pictures (DIS5K) may only be
used for research. Ask the authors, or swap the model, before the app is sold. `onnx-community/ISNet-ONNX` is no way out: it is labelled AGPL-3.0.

ONNX Runtime (Microsoft, MIT) runs the models: `onnxruntime-node`, and `onnxruntime-web` on Intel Macs.
