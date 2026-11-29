# Contributing

## Workflow

1. Edit `grammar.js` (and `queries/*.scm` when they become canonical here).
2. Regenerate the parser — `src/` is generated, never hand-edit it:

   ```sh
   tree-sitter generate
   ```

3. Add corpus tests for new syntax in `test/corpus/*.txt` (one `===`
   block per case: name, source, expected tree).
4. Run the tests:

   ```sh
   just test
   ```

## Releasing (only for maintainers)

1. Bump the version (propagates to all manifests):

   ```sh
   just bump patch   # or minor / major / x.y.z
   ```

2. Commit and tag (`v0.12.0` style).
3. In `ChemisTechlabs/zed-pascal`: point `extension.toml`'s
   `[grammars.pascal] rev` at the new commit, run `just sync-queries`
   if queries changed, and release the extension.

## Notes

- `just sync-queries` currently copies queries **from** the zed-pascal
  extension **into** `queries/` (the extension is the source of truth).
  Flip the recipe direction when this repository becomes canonical.
- Keep dialect feature flags at the top of `grammar.js` documented in the
  README's dialect matrix.
- Reserved words are case-insensitive: every word-like keyword token in
  `grammar.js` must keep the `/i` regex flag (e.g. `/begin/i`). Never use
  `(?i)` inline in `queries/` — native tree-sitter (Rust regex) and
  web-tree-sitter (JS RegExp) disagree on it; write explicit `[xX]` classes
  instead.
