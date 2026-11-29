# Parse-rate benchmark

Manual diagnostic that parses a corpus of Pascal files with the tree-sitter CLI
and reports the percentage of files that parse with **zero `ERROR` or `MISSING`
nodes**. This mirrors the methodology of tree-sitter-delphi13 (referenced by
zed-pascal issue #6), which measures real-world Delphi corpora such as the
RAD Studio RTL/VCL/FMX sources and reports a 98.47% clean-parse rate.

Not a CI gate: this is a locally runnable tool for gauging grammar coverage
against real code.

## Usage

```sh
./test/bench/bench.sh [dir-or-file...]
```

With no arguments it parses the default targets `examples` and `test/fixtures`.
Directories are searched recursively for `*.pas`, `*.pp`, `*.lpr`, `*.dpr` and
`*.inc` files; explicit file paths are parsed as-is.

Each file is parsed individually with `npx tree-sitter parse <file> --quiet
--time` and inspected for `ERROR`/`MISSING` nodes. The script prints:

- `parsed N/M = P%` — share of files with zero ERROR/MISSING nodes;
- total bytes, total parse time and aggregate throughput (bytes/ms);
- the list of dirty files with their error-node counts.

It requires `node_modules` and runs `npm install --no-audit --no-fund`
automatically if the `tree-sitter` CLI is missing.

## Reproducing the delphi13 numbers

Drop a real-world Delphi corpus into a directory and pass it as the argument:

```sh
./test/bench/bench.sh /path/to/rad-studio-source
```

Note that this repo's grammar targets Pascal, not full Delphi/Object Pascal,
so results against VCL/FMX sources will be materially lower than
tree-sitter-delphi13's 98.47% and are useful mainly as a coverage baseline
when extending the grammar.
