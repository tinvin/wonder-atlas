#!/usr/bin/env bash
# One-time narrator setup (Kokoro Heart). Safe to run again: it installs only what is missing,
# so a cached $ATLAS_KOKORO_DIR (CI caches the whole folder) makes it finish in about a second.
set -euo pipefail
model_dir="${ATLAS_KOKORO_DIR:-${HOME}/.cache/wonder-atlas-kokoro}"
release="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
engine="kokoro-onnx==0.5.0"
mkdir -p "$model_dir"
python="$model_dir/venv/bin/python"
if [[ -x "$python" ]] && "$python" -c 'import importlib.metadata as m, sys; sys.exit(m.version("kokoro-onnx") != sys.argv[1])' "${engine#*==}" 2>/dev/null; then
  echo "Narrator engine $engine already installed in $model_dir."
else
  python3 -m venv --clear "$model_dir/venv"
  "$python" -m pip install --quiet --disable-pip-version-check "$engine"
fi
model_files=(kokoro-v1.0.onnx voices-v1.0.bin)
for file in "${model_files[@]}"; do
  if [[ ! -s "$model_dir/$file" ]]; then
    curl --fail --location --retry 2 --silent --show-error "$release/$file" -o "$model_dir/$file.part"
    mv "$model_dir/$file.part" "$model_dir/$file"
  fi
done
