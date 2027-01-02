# Third-party parts in Mosh Lab

These parts keep their own licences.

- **Electron** (OpenJS Foundation and contributors): MIT. It holds Chromium and Node.js, and Chromium holds FFmpeg (LGPL 2.1, unmodified, as Electron ships it).
  Notices: `LICENSE.electron.txt` and `LICENSES.chromium.html` beside the app on Windows, and https://github.com/electron/electron/releases on every system.
- **TweetNaCl.js** (Dmitry Chestnykh and others): checks licence keys. Public domain (Unlicense).
- **Mediabunny** (Vanilagy and contributors): reads and writes video. Mozilla Public License 2.0, unmodified. Source: https://github.com/Vanilagy/mediabunny .
  Licence: https://www.mozilla.org/MPL/2.0/
- **gifenc** (Matt DesLauriers): writes GIFs. MIT, text below.
- **ONNX Runtime Web** (Microsoft Corporation): runs the song splitter. MIT, text below.
- **HT-Demucs v4** (Meta Platforms) as an ONNX file by StemSplitio: the song splitter's model. The code is MIT, but its author says the
  weights are for research only. Private copies download it on first use. **Copies for sale have the song splitter turned off.**
- **Zen Dots** (Yoshimichi Ohira) and **Saira** (Omnibus-Type): the panel fonts. SIL Open Font License 1.1: `renderer/skin/OFL-ZenDots.txt`, `OFL-Saira.txt`.

## The MIT licence, for the parts marked MIT

Copyright (c) 2017 Matt DesLauriers (gifenc)
Copyright (c) Microsoft Corporation (ONNX Runtime)
Copyright (c) Meta Platforms, Inc. and affiliates (HT-Demucs)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
