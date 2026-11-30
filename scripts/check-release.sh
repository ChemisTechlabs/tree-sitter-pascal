#!/usr/bin/env bash
# Validate a release tag before pushing. Single source of truth for the
# release checks; called by .githooks/pre-push (git push) and by
# `just push` (jj git push does not run git hooks).
#
# Usage: scripts/check-release.sh v0.13.0
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

tag="${1:?usage: check-release.sh <tag>}"
version="${tag#v}"

fail() {
  echo "check-release: $*" >&2
  exit 1
}

manifest_version() {
  case "$1" in
    tree-sitter.json) jq -r '.metadata.version' tree-sitter.json ;;
    package.json)     jq -r '.version' package.json ;;
    Cargo.toml | pyproject.toml) sed -n 's/^version = "\(.*\)"/\1/p' "$1" | head -1 ;;
    Makefile)         sed -n 's/^VERSION := \(.*\)/\1/p' Makefile | head -1 ;;
    CMakeLists.txt)   sed -n 's/.*VERSION "\(.*\)".*/\1/p' CMakeLists.txt | head -1 ;;
  esac
}

# 1. The tag must exist and point at HEAD (the release commit).
sha="$(git rev-parse "$tag" 2>/dev/null)" || fail "tag $tag does not exist"
head_sha="$(git rev-parse HEAD)"
[ "$sha" = "$head_sha" ] || fail "$tag must point at the release commit HEAD ($head_sha), got $sha"

# 2. CHANGELOG.md must contain a matching section.
grep -q "^## \[$version\] - " CHANGELOG.md ||
  fail "CHANGELOG.md has no '## [$version] - <date>' section"

# 3. All version manifests must equal the tag version.
for f in tree-sitter.json package.json Cargo.toml pyproject.toml Makefile CMakeLists.txt; do
  mv="$(manifest_version "$f")"
  [ "$mv" = "$version" ] || fail "$f version is '$mv', expected '$version'"
done

# 4. The full CI gate set (same `just check` recipe as ci.yml).
just check || fail "just check failed"

echo "check-release: $tag OK"
