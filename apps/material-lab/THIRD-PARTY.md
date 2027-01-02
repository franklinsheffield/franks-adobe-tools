# Third-party parts in Material Lab

These parts keep their own licences.

- **Electron** (OpenJS Foundation and contributors): MIT. It holds Chromium and Node.js, and Chromium holds FFmpeg (LGPL 2.1, unmodified, as Electron ships it).
  Notices: `LICENSE.electron.txt` and `LICENSES.chromium.html` beside the app on Windows, and https://github.com/electron/electron/releases on every system.
- **TweetNaCl.js** (Dmitry Chestnykh and others): checks licence keys. Public domain (Unlicense).
- **Zen Dots** (Yoshimichi Ohira) and **Saira** (Omnibus-Type): the panel fonts. SIL Open Font License 1.1: `renderer/skin/OFL-ZenDots.txt`, `OFL-Saira.txt`.

## AI depth

- **Depth Anything V2 Small** (Lihe Yang and others, 2024): the depth model. Code and weights Apache-2.0, commercial use allowed:
  https://huggingface.co/depth-anything/Depth-Anything-V2-Small . ONNX conversion by onnx-community, also Apache-2.0.
  The weights are not inside the app: they download once from Hugging Face, unmodified, at a pinned version with a checksum.
  Licence text: https://www.apache.org/licenses/LICENSE-2.0
  **Never swap in the Base, Large or Giant sizes: their weights are CC-BY-NC-4.0 (no commercial use).**
- **ONNX Runtime Web** (Microsoft Corporation): runs the model. MIT licence:

  Copyright (c) Microsoft Corporation

  Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
  files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
  modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
  Software is furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
  WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
  COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
  ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
