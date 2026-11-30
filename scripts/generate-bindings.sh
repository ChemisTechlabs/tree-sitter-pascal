#!/usr/bin/env bash
# Regenerate the parser and binding artifacts. Run manually before a new
# release (AGENTS.md "Releases" step 1), or via `just bindings`.
set -euo pipefail
cd "$(dirname "$0")/.."

# Regenerate src/ (parser.c, grammar.json, tree_sitter/) from grammar.js
# with the npm-pinned tree-sitter CLI, same as CI.
npx tree-sitter generate

# Build the wasm binding artifact attached to GitHub releases. Needs
# emscripten (emcc); the release workflow builds it in CI, so skip locally
# when emcc is unavailable.
if command -v emcc >/dev/null 2>&1; then
  npx tree-sitter build --wasm
else
  echo "emcc not found; skipping wasm build (built by the release workflow in CI)"
fi

echo "bindings regenerated; commit any changes under src/"
