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

GitHub releases are derived from `CHANGELOG.md` (Keep a Changelog format) and the version tags. Never hand-write release notes.

1. Move the `[Unreleased]` entries into a new `## [<version>] - <date>` section in `CHANGELOG.md`.
2. Propagate the version with `just bump <version>` (updates `tree-sitter.json` and all other manifests; see `CONTRIBUTING.md`).
3. Commit and tag `v<version>` (e.g. `v0.12.0`). The tag must match the new CHANGELOG section and the manifests' version.
4. Create the GitHub release for that tag with:
   - Title: the CHANGELOG heading verbatim, e.g. `[0.12.0] - 2026-11-23`.
   - Body: the content of that version's CHANGELOG section verbatim.

The latest GitHub release must always mirror the latest `v*` tag and its CHANGELOG section.
