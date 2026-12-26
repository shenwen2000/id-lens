# Changelog

## [0.2.0](https://github.com/shenwen2000/id-lens/releases/tag/v0.2.0)

### Compare JSON documents

- Compare integer fields in two raw documents in the browser, DevTools, the offline file, Node.js and the CLI. Jump to the first changed field and inspect both source locations.
- Distinguish JavaScript round-trip matches, overflow to null, type changes, edits, additions and removals. [Read the comparison rules](docs/diff.md).
- Reproduce a JavaScript parse and stringify cycle without replacing the original source. Explore [four before-and-after fixtures](cases/after/catalog.json).
- Use `--diff BEFORE AFTER --json` in CI, or call `diff(beforeText, afterText)` from Node.js. TypeScript declarations cover both inspection and comparison.
- Compare the [recorded JavaScript and Python results](compat/) for seven shared fixtures. The website shows saved measurements. User inputs stay in the local JavaScript inspector.

### Compatibility

Existing single-file commands and collision reports remain available. Comparisons match arrays by index and check integer-related fields only. The extension requires no additional permissions.

## [0.1.0](https://github.com/shenwen2000/id-lens/releases/tag/v0.1.0)

- First release of the JSON precision inspector, DevTools panel, standalone HTML and Node CLI.
- Detect collisions, rounding, display changes, unsafe exact values and overflow. Preview a copy with unsafe integer tokens quoted.
- Ship seven examples in English and Simplified Chinese.
