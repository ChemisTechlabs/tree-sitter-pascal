# Tree-Sitter Pascal

Tree-sitter grammar for Pascal and its dialects: Object Pascal (Delphi),
Free Pascal (including PasCocoa) and Unleashed Pascal. Scope: `source.pascal`.

This is an independent project maintained by
[Chemis Techlabs](https://github.com/ChemisTechlabs), originally forked from
[Isopod/tree-sitter-pascal](https://github.com/Isopod/tree-sitter-pascal).

The primary consumer is the Zed extension
[ChemisTechlabs/zed-pascal](https://github.com/ChemisTechlabs/zed-pascal),
which pins a revision of this repository in its `extension.toml`.

## File types

`pas`, `pp`, `lpr`, `dpr`, `inc`, `p`

## Dialects and feature flags

Dialect-specific syntax is controlled by the feature flags at the top of
[`grammar.js`](grammar.js):

| Flag          | Dialect | Enables                                                                                                                                           |
| ------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `delphi`      | Delphi  | `dispinterface`, `dispid`, `delayed` external, `deprecated` on typerefs                                                                           |
| `fpc`         | FPC     | `generic`/`specialize`, `+=`/`-=`/`*=`/`/=`, inline `var`, bracket declaration hints (`[public; alias:'x'; cdecl]`), ABI/calling-convention hints |
| `templates`   | both    | Generic types and routines (`Foo<T>`, constraints, defaults)                                                                                      |
| `lambda`      | Delphi  | Anonymous procedures & functions (`reference to`)                                                                                                 |
| `rtti`        | Delphi  | Extended RTTI attributes, e.g. `[MyAttr(42)]`                                                                                                     |
| `public_name` | FPC     | `public name '_FOO'` declaration hint                                                                                                             |
| `objc`        | FPC     | PasCocoa: `objcclass`, `objcprotocol`, `objccategory`                                                                                             |
| `use_pp`      | both    | `{$if}/{$else}/{$endif}` preprocessor wrapper                                                                                                     |
| `unleashed`   | Unleashed | `{$mode unleashed}`: `match`, `lock`/`trylock`, `async`/`await`, `defer`, `leave`, `for parallel`, tuples, `embed`/`union` records, string interpolation, digit separators |

## Supported language features

- Classes, records, interfaces, class helpers
- Nested declarations
- Variant records
- Generics (Delphi- & FPC flavored)
- Anonymous procedures & functions
- Inline assembler (but no highlighting)
- Extended RTTI attributes
- FPC PasCocoa extensions
- Unleashed Pascal dialect (`{$mode unleashed}`)

## Tree-sitter features

- Syntax highlighting
- Scopes

## Queries

The canonical query files currently live in the zed-pascal extension under
`languages/pascal/` (`brackets`, `highlights`, `indents`, `injections`,
`locals`, `outline`, `overrides`, `textobjects`). This repository's
`queries/` directory is a copy of those, refreshed with:

```sh
just sync-queries   # copies ../zed-pascal/languages/pascal/*.scm -> queries/
```

## Development

Requires the tree-sitter CLI, `just`, and `jq`.

```sh
just test           # run corpus tests and parse the examples
just bump minor     # bump version (patch|minor|major|x.y.z) in all manifests
tree-sitter generate  # regenerate src/ from grammar.js (do not hand-edit src/)
```

## License

BSD-3-Clause (Copyright 2025-present Chemis Techlabs). Portions of this
project are derived from Isopod/tree-sitter-pascal, Copyright (c) 2018
Benjamin Gray, under the MIT License — see [NOTICE](NOTICE).
