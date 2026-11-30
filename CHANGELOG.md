# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/) and
versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.13.1] - 2026-11-29

### Added

- `.githooks/pre-push` enforcing the release steps on `v*` tag pushes (tag at HEAD, CHANGELOG and manifests match, `src/` in sync with `grammar.js`, corpus passes)
- Release pipeline job that creates the GitHub release from `CHANGELOG.md` on tag push and attaches the wasm artifact

### Changed

- GitHub releases are titled `v<version>` (e.g. `v0.13.0`) with the full CHANGELOG section, including the `## [<version>] - <date>` heading, as the body
- CHANGELOG items are kept on a single line each; wrapped bullets render as hard line breaks on GitHub

## [0.13.0] - 2026-11-29

### Added

- Query linting for engine-divergent regexes, `asm` block injection, and a benchmark target (`queries/`, `2440105`)
- CI workflow running tree-sitter tests plus a wasm release build
- `oxlint`/`oxfmt` config and dependencies; `grammar.js` lint and format checks
- Pascal test fixtures imported from zed-pascal
- Corpus cases locking in case-insensitive reserved words
- `queries/` is now the source of truth, synced to zed-pascal via `just sync-queries`
- Agent policies and guidelines (`AI_POLICY.md`, `AGENTS.md`); GitHub release process documented in `AGENTS.md`

### Fixed

- Accept `abstract`/`sealed` both before and after the `class` keyword
- Correct `sealed`/`safecall` keyword regexes

## [0.12.0] - 2026-11-23

### Changed

- This repository is now an independent project maintained by Chemis Techlabs. It was originally forked from [Isopod/tree-sitter-pascal](https://github.com/Isopod/tree-sitter-pascal) (base: rev `489e273`, upstream v0.11.0).
- License changed from MIT to BSD-3-Clause; the upstream MIT notice is retained in `NOTICE`.
- Repository metadata repointed to `ChemisTechlabs/tree-sitter-pascal`; `author`/`authors` fields removed.
- Recognize `.inc` and `.p` file types in addition to `pas`/`pp`/`lpr`/`dpr`.
- `queries/` is now synced from the zed-pascal extension (`languages/pascal/*.scm`) via `just sync-queries`.
- Added a `just bump` recipe that propagates the version from `tree-sitter.json` to all other manifests.
- Ignored local artifacts (`.jj`, `.build`, `target`, `prebuilds`, `dist`, `.DS_Store`); removed screenshots.
