<!-- entire-agent:begin -->

Read .entire/agent-guide.md for this repository's workflow, source inspection, and verification guidance.
@.entire/agent-guide.md
<!-- entire-agent:end -->

## Commits

All commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/). This applies from now onward. Pre-existing non-compliant commits are not rewritten.

Format: `<type>(<scope>): <description>`

## Policy

All contributions must comply with `AI_POLICY.md` and `CONTRIBUTING.md`.

## Linting and Formatting

`grammar.js` must be checked with `oxlint` and `oxfmt`. This is valid in a tree-sitter project: `grammar.js` is a standard JavaScript file and both tools operate on any `.js` source regardless of project type.

```bash
oxlint grammar.js
oxfmt --check grammar.js
```

## Editor and Agent Directories

Editor and agent dot directories (`.zed/`, `.vscode/`, `.idea/`, `.vibe/`, `.aidirectory/`, `.claude/`, `.cursor/`, `.windsurf/`, `.copilot/`) are personal per-user configuration. They must not be committed. All are listed in `.gitignore`.

## Releases

GitHub releases are derived from `CHANGELOG.md` (Keep a Changelog format) and the version tags. Never hand-write release notes. Keep each CHANGELOG item on a single line; do not wrap bullets across lines, since GitHub renders hard line breaks literally.

1. Run `just bindings` (or `scripts/generate-bindings.sh`) to regenerate the parser and wasm binding, and commit any resulting changes under `src/` (`parser.c`, `grammar.json`, `tree_sitter/`). CI fails if the committed parser is not in sync with `grammar.js`. `just check` covers the corpus tests and example parses.
2. Move the `[Unreleased]` entries into a new `## [<version>] - <date>` section in `CHANGELOG.md`.
3. Propagate the version with `just bump <version>` (updates `tree-sitter.json` and all other manifests; see `CONTRIBUTING.md`).
4. Commit and tag `v<version>` (e.g. `v0.13.0`). The tag must point at the release commit and match the new CHANGELOG section and the manifests' version.
5. Push the tag to `origin`.
6. Create the GitHub release for that tag with:
   - Title: `v<version>`, e.g. `v0.13.0`.
   - Body: the content of that version's CHANGELOG section verbatim, including the
     `## [<version>] - <date>` heading:
     `awk 'BEGIN{p="^## \[<version>\]"} $0 ~ p {f=1} /^## \[/ && $0 !~ p {f=0} f' CHANGELOG.md` (the end-rule guard keeps the opening heading itself in the body).

The latest GitHub release must always mirror the latest `v*` tag and its CHANGELOG section.

## Push Hooks

Release checks live in one place, `scripts/check-release.sh <tag>` (tag points at HEAD, CHANGELOG section and all manifests match the tag version, and `just check` passes — the exact recipe CI runs). It is invoked from both push paths so they always match:

- `git push` → the pre-commit `pre-push` stage (`.pre-commit-config.yaml`, via `scripts/pre-push-check.sh`) calls the script for every pushed `v*` tag. Enable once per clone: `pre-commit install --hook-type pre-push`
- `jj git push` → jj does not run git hooks (jj-vcs/jj#405); use `just push [args...]`, which runs the same pre-commit pre-push hook manually (validating every not-yet-remote `v*` tag) before delegating to `jj git push`.
