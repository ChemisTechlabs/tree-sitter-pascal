# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/) and
versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.12.0] - 2026-11-23

### Changed

- This repository is now an independent project maintained by Chemis
  Techlabs. It was originally forked from
  [Isopod/tree-sitter-pascal](https://github.com/Isopod/tree-sitter-pascal)
  (base: rev `489e273`, upstream v0.11.0).
- License changed from MIT to BSD-3-Clause; the upstream MIT notice is
  retained in `NOTICE`.
- Repository metadata repointed to `ChemisTechlabs/tree-sitter-pascal`;
  `author`/`authors` fields removed.
- Recognize `.inc` and `.p` file types in addition to `pas`/`pp`/`lpr`/`dpr`.
- `queries/` is now synced from the zed-pascal extension
  (`languages/pascal/*.scm`) via `just sync-queries`.
- Added a `just bump` recipe that propagates the version from
  `tree-sitter.json` to all other manifests.
- Ignored local artifacts (`.jj`, `.build`, `target`, `prebuilds`, `dist`,
  `.DS_Store`); removed screenshots.
