# Changelog

## [0.4.0](https://github.com/shenwen2000/id-lens/releases/tag/v0.4.0)

### Follow an ID across records

- Find collisions within and across records in [JSON Lines](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=en#orders). Jump to both original values and preview a quoted copy. Five examples include mixed namespaces, equivalent numeric spellings and negative IDs.
- Stream UTF-8 logs through `--jsonl`. Use `--json` for one result per affected line and a final summary. [The guide](docs/lines.md) explains memory bounds, exit codes and incomplete output.
- Choose a wildcard field path such as `$.orders[*].id` in the inspector or use `--scope` with scan, quote, diff, JSON Lines or any of the six local parser configurations. Empty selections fail explicitly in the CLI.
- Keep separate inputs and field choices for each browser mode. Recognize `.jsonl` and `.ndjson` files and DevTools responses. No new permissions.
- Add the [typed line scanner](extension/jsonl.d.ts) and [scope options](extension/analyzer.d.ts), `--version` and optional browser regression checks. Output pipe failures now return exit code 2 across CLI formats.

## [0.3.0](https://github.com/shenwen2000/id-lens/releases/tag/v0.3.0)

### Compare five languages

- Add Go's default JSON decoder and `UseNumber`, Java with Jackson, and Rust with serde_json. [Explore eight measured cases](https://shenwen2000.github.io/id-lens/compare/#repeat) across six configurations, including three spellings of 42.
- Run `--compare js,python,go,java,rust` or `--compare all` on a file or stdin. Repeat `--path` to select related fields with JSON Pointers. The CLI flags changes in stored values, different key counts and unavailable measurements.
- Export `--json` for CI or `--html` for an offline report in English and Simplified Chinese. Use [the offline examples](https://github.com/shenwen2000/id-lens/releases/download/v0.3.0/ID-Lens-Parsers.html) without installing a toolchain.
- Select exact original tokens from Node.js with `integerFields(text, pointers)`. The TypeScript declarations include typed paths and equality keys.
- Check the recorded results and the CLI with `npm run test:parsers` after [setting up the optional runtimes](compat/#setup).

### Compatibility

Existing scan, quote and diff commands, the extension, offline inspector, tests and static build keep their previous runtime requirements. The local parser comparison accepts up to 256 selected fields and 2 MiB of UTF-8 input. The website uses public measurements. Only the CLI runs the selected native parsers on private input.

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
