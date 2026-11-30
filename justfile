# Recipes for tree-sitter-pascal.

set shell := ["bash", "-c"]

# Sibling checkout of the Zed extension that consumes this grammar.
ZED_PASCAL := "../zed-pascal"

# Sync language queries.
#
# Direction: tree-sitter-pascal is canonical. This copies FROM
# ./queries/*.scm INTO ../zed-pascal/languages/pascal/. Run it after
# changing queries/ here, and before bumping the grammar rev pin in
# zed-pascal's extension.toml. Only *.scm files are copied; zed-pascal's
# config.toml is left untouched.
sync-queries:
    #!/usr/bin/env bash
    set -euo pipefail
    dst="{{ZED_PASCAL}}/languages/pascal"
    if [ ! -d "$dst" ]; then
        echo "error: $dst not found (expected a sibling zed-pascal checkout)"
        exit 1
    fi
    mkdir -p "$dst"
    cp queries/*.scm "$dst/"
    echo "synced $(ls queries/*.scm | wc -l | tr -d ' ') query files to $dst"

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

# Fail if any regex in queries/*.scm uses a construct that diverges between
# native tree-sitter (Rust regex crate) and web-tree-sitter (JavaScript RegExp):
# inline flags (?i)/(?s)/(?m)/(?x) (JS RegExp rejects them), named groups (?P<name>
# (Rust-only; JS uses (?<name>)) and lookaround (?=(?!(?<=(?<! (Rust regex has none).
# ';'-prefixed comment lines are blanked before scanning so prose mentions
# of these constructs (e.g. in injections.scm) do not trip the lint, while
# original line numbers are preserved for the offending file:line output.
lint-queries:
    #!/usr/bin/env bash
    set -euo pipefail
    rc=0
    for f in queries/*.scm; do
        [ -e "$f" ] || continue
        hits=$(sed 's/^[[:space:]]*;.*$//' "$f" | grep -nE '\(\?[iPmPx]|\(\?<?[=!]' || true)
        if [ -n "$hits" ]; then
            echo "error: engine-divergent regex construct(s) in $f:"
            while IFS= read -r line; do
                echo "  $f:${line%%:*}:${line#*:}"
            done <<< "$hits"
            rc=1
        fi
    done
    if [ "$rc" -ne 0 ]; then
        echo "lint-queries: FAILED"
        echo "  remove inline flags (?i)/(?s)/(?m)/(?x), Rust-only (?P<name>) groups and"
        echo "  lookaround (?=(?!(?<=(?<! ; spell case-insensitivity as [Ss] character"
        echo "  classes, which both engines accept."
        exit 1
    fi
    echo "lint-queries: OK — no engine-divergent regex constructs in queries/*.scm"

# Lint grammar.js with oxlint (per AGENTS.md). Use npx so the npm-pinned
# local install is used both locally and in CI (just recipes do not get
# node_modules/.bin on PATH).
lint-grammar:
    npx oxlint grammar.js

# Check grammar.js formatting with oxfmt (per AGENTS.md).
fmt-check-grammar:
    npx oxfmt --check grammar.js

# Run the tree-sitter corpus tests and parse the examples.
test: lint-queries lint-grammar fmt-check-grammar
    npx tree-sitter test
    npx tree-sitter parse examples/* --quiet --time

# Regenerate parser and binding artifacts manually before a release.
bindings:
    ./scripts/generate-bindings.sh

# Push with jj. jj git push does not run git hooks, so validate any v* tags
# that are not yet on the remote through the same scripts/check-release.sh
# the pre-commit pre-push hook uses. Usage: just push [jj git push args...]
push *ARGS:
    #!/usr/bin/env bash
    set -euo pipefail
    for t in $(git tag -l 'v*'); do
        if ! git ls-remote --exit-code origin "refs/tags/$t" >/dev/null 2>&1; then
            ./scripts/check-release.sh "$t"
        fi
    done
    jj git push {{ARGS}}

# All CI gates in one recipe, using the npm-pinned tree-sitter CLI.
# .github/workflows/ci.yml and the pre-commit pre-push hook both run `just check`
# so the pipeline and the push hook can never drift apart.
check: lint-queries lint-grammar fmt-check-grammar
    npx tree-sitter generate
    git diff --stat --exit-code -- src/
    npx tree-sitter test
    npx tree-sitter parse examples/* --quiet --time

# Manual parse-rate benchmark over the default targets (examples, test/fixtures).
# Not a CI gate. To benchmark other directories, call the script directly:
#   ./test/bench/bench.sh <dir-or-files...>
bench:
    ./test/bench/bench.sh
