#!/bin/bash
# Figure Lab Local AI setup (Mac, Apple silicon). No sudo. Everything goes in ~/FigureLab-LocalAI.
# Hunyuan3D-2mv (shape from front/side/back). Model weights (~9 GB) download on first use.
set -euo pipefail
ROOT="$HOME/FigureLab-LocalAI"; mkdir -p "$ROOT"; cd "$ROOT"
command -v uv >/dev/null || { curl -LsSf https://astral.sh/uv/install.sh | sh; export PATH="$HOME/.local/bin:$PATH"; }
[ -d Hunyuan3D-2 ] || git clone --depth 1 https://github.com/Tencent-Hunyuan/Hunyuan3D-2
cd Hunyuan3D-2
[ -d .venv ] || uv venv -p 3.11 .venv
. .venv/bin/activate
uv pip install torch torchvision
uv pip install -r requirements.txt "transformers==4.57.6" "diffusers==0.35.2"   # transformers 5 can't load the weights
uv pip install -e .
cp "$(dirname "$0")/sculpt.py" "$ROOT/sculpt.py" 2>/dev/null || true
python -c "import torch, hy3dgen; print('ok', torch.backends.mps.is_available())"
echo "Figure Lab Local AI ready: $ROOT"
