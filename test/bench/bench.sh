#!/usr/bin/env bash
# Parse-rate benchmark: parse a set of Pascal files and report the percentage
# with zero ERROR/MISSING nodes (tree-sitter-delphi13 methodology, cf.
# zed-pascal issue #6). Manual diagnostic, not wired into CI.
#
# Usage: ./test/bench/bench.sh [dir-or-file...]
#   (default: examples test/fixtures)

set -euo pipefail

EXTENSIONS="pas pp lpr dpr inc"

if [ $# -gt 0 ]; then
    targets=("$@")
else
    targets=(examples test/fixtures)
fi

# Collect source files from the targets.
files=()
for target in "${targets[@]}"; do
    if [ -f "$target" ]; then
        files+=("$target")
    elif [ -d "$target" ]; then
        find_args=()
        for ext in $EXTENSIONS; do
            find_args+=( -name "*.$ext" -o )
        done
        unset 'find_args[${#find_args[@]}-1]' # drop trailing -o
        while IFS= read -r -d '' f; do
            files+=("$f")
        done < <(find "$target" -type f \( "${find_args[@]}" \) -print0 | sort -z)
    else
        echo "error: no such file or directory: $target" >&2
        exit 1
    fi
done

if [ ${#files[@]} -eq 0 ]; then
    echo "error: no source files found (extensions: $EXTENSIONS)" >&2
    exit 1
fi

# Ensure the tree-sitter CLI is runnable; install dependencies if not.
if ! npx --no-install tree-sitter --version >/dev/null 2>&1; then
    echo "tree-sitter CLI not found; running npm install..." >&2
    npm install --no-audit --no-fund
fi

total=0
clean=0
total_ms=0
total_bytes=0
dirty=()

for f in "${files[@]}"; do
    out=$(npx tree-sitter parse "$f" --quiet --time 2>&1) || true
    errors=$( { grep -oE '\(ERROR|\(MISSING' <<< "$out" || true; } | wc -l | tr -d ' ')
    total=$((total + 1))
    if [ "$errors" -eq 0 ]; then
        clean=$((clean + 1))
    else
        dirty+=("$f ($errors error nodes)")
    fi
    ms=$(grep -oE 'Parse:[[:space:]]*[0-9.]+' <<< "$out" | grep -oE '[0-9.]+' || echo 0)
    bytes=$(wc -c < "$f" | tr -d ' ')
    total_ms=$(awk -v a="$total_ms" -v b="${ms:-0}" 'BEGIN { printf "%.2f", a + b }')
    total_bytes=$((total_bytes + bytes))
done

count=${#files[@]}
pct=$(awk -v c="$clean" -v n="$count" 'BEGIN { printf "%.2f", 100 * c / n }')
rate=$(awk -v b="$total_bytes" -v ms="$total_ms" 'BEGIN { if (ms > 0) printf "%.0f", b / ms; else printf "n/a" }')

echo "parsed $clean/$count = $pct% (files with zero ERROR/MISSING nodes)"
echo "total: $total_bytes bytes in $total_ms ms ($rate bytes/ms)"
if [ ${#dirty[@]} -gt 0 ]; then
    echo "dirty files:"
    for d in "${dirty[@]}"; do
        echo "  $d"
    done
fi
