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
