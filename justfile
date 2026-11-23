# Recipes for tree-sitter-pascal.

set shell := ["bash", "-c"]

# Sibling checkout of the Zed extension that consumes this grammar.
ZED_PASCAL := "../zed-pascal"

# Sync language queries.
#
# Direction (for now): zed-pascal is the source of truth, so this copies
# FROM ../zed-pascal/languages/pascal/*.scm INTO ./queries/.
# When this repository becomes canonical, flip the recipe to copy
# queries/ -> ../zed-pascal/languages/pascal/ and run it before bumping
# the grammar rev pin in zed-pascal's extension.toml.
sync-queries:
    #!/usr/bin/env bash
    set -euo pipefail
    src="{{ZED_PASCAL}}/languages/pascal"
    if [ ! -d "$src" ]; then
        echo "error: $src not found (expected a sibling zed-pascal checkout)"
        exit 1
    fi
    mkdir -p queries
    cp "$src"/*.scm queries/
    echo "synced $(ls queries/*.scm | wc -l | tr -d ' ') query files from $src"

# Run the tree-sitter corpus tests and parse the examples.
test:
    tree-sitter test
    tree-sitter parse examples/* --quiet --time
