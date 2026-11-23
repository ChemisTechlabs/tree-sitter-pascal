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

# Bump the grammar version. tree-sitter.json is the source of truth; the
# new version is propagated to all other manifests.
# Usage: just bump patch | just bump minor | just bump major | just bump 1.2.3
bump level:
    #!/usr/bin/env bash
    set -euo pipefail
    v=$(jq -r '.metadata.version' tree-sitter.json)
    case "{{level}}" in
        major) new=$(echo "$v" | awk -F. '{print ($1+1) ".0.0"}');;
        minor) new=$(echo "$v" | awk -F. '{print $1 "." ($2+1) ".0"}');;
        patch) new=$(echo "$v" | awk -F. '{print $1 "." $2 "." ($3+1)}');;
        *)     new="{{level}}";;
    esac
    echo "$v -> $new"
    jq --arg v "$new" '.metadata.version = $v' tree-sitter.json > tree-sitter.json.tmp
    mv tree-sitter.json.tmp tree-sitter.json
    jq --tab --arg v "$new" '.version = $v' package.json > package.json.tmp
    mv package.json.tmp package.json
    for f in Cargo.toml pyproject.toml; do
        sed -e 's/^version = .*/version = "'"$new"'"/' "$f" > "$f.tmp"
        mv "$f.tmp" "$f"
    done
    sed -e 's/^VERSION := .*/VERSION := '"$new"'/' Makefile > Makefile.tmp
    mv Makefile.tmp Makefile
    sed -e 's/VERSION "[0-9.]*"/VERSION "'"$new"'"/' CMakeLists.txt > CMakeLists.txt.tmp
    mv CMakeLists.txt.tmp CMakeLists.txt

# Run the tree-sitter corpus tests and parse the examples.
test:
    tree-sitter test
    tree-sitter parse examples/* --quiet --time
