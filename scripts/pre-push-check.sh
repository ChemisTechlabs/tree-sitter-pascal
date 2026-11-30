#!/usr/bin/env bash
# pre-push stage for pre-commit (see .pre-commit-config.yaml). Thin wrapper
# around scripts/check-release.sh (the single source of truth for release
# checks). jj git push does NOT run git hooks; use `just push` for jj pushes.
#
# pre-commit consumes the pre-push stdin (local_ref local_sha ...) itself and
# does not forward it to hooks, so when stdin yields no v* tag lines we fall
# back to validating every local v* tag not yet on the remote — the same
# semantic `just push` uses.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

found=0
while read -r local_ref local_sha remote_ref remote_sha; do
  [ "$local_sha" != "0000000000000000000000000000000000000000" ] || continue
  case "$local_ref" in
    refs/tags/v*)
      found=1
      ./scripts/check-release.sh "${local_ref#refs/tags/}"
      ;;
  esac
done

if [ "$found" -eq 0 ]; then
  for t in $(git tag -l 'v*'); do
    if ! git ls-remote --exit-code origin "refs/tags/$t" >/dev/null 2>&1; then
      ./scripts/check-release.sh "$t"
    fi
  done
fi

exit 0
