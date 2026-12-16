#!/usr/bin/env bash
# Download the pinned, public local model and start a loopback-only inference server.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
  printf '%s\n' 'Use a llama.cpp binary for your platform and follow README.md for model setup.' >&2
  exit 1
fi
directory="${CONTINUITY_MODEL_DIR:-$PWD/var/model}"
mkdir -p "$directory"
directory="$(cd "$directory" && pwd)"
release=b13171
weights_revision=9217f5db79a29953eb74d5343926648285ec7e67
weights=qwen2.5-0.5b-instruct-q4_k_m.gguf
archive="llama-$release-bin-ubuntu-x64.tar.gz"
download() {
  local url="$1" target="$2" hash="$3"
  if [[ ! -f "$target" ]]; then
    curl --fail --location --retry 2 --output "$target.part" "$url"
    printf '%s  %s\n' "$hash" "$target.part" | sha256sum --check
    mv "$target.part" "$target"
  else
    printf '%s  %s\n' "$hash" "$target" | sha256sum --check
  fi
}
download "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/$weights_revision/$weights?download=true"   "$directory/$weights" 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db
download "https://github.com/ggml-org/llama.cpp/releases/download/$release/$archive"   "$directory/$archive" 9dfd06783e12d2d03db426fa77497f380acea847b8b3ce1c24b9d6b11b401e9b
if [[ ! -x "$directory/llama-$release/llama-server" ]]; then
  tar -xzf "$directory/$archive" -C "$directory"
fi
export LD_LIBRARY_PATH="$directory/llama-$release${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$directory/llama-$release/llama-server" --model "$directory/$weights"   --alias campus-qwen --host 127.0.0.1 --port "${CONTINUITY_MODEL_PORT:-3011}"   --threads "${CONTINUITY_MODEL_THREADS:-3}" --ctx-size 4096 --parallel 2 --n-gpu-layers 0
