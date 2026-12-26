# ID Lens roadmap

**Goal** — make it easy to prove where an identifier or integer changed between an API, a JavaScript client and a stored payload.

ID Lens starts with raw JSON because once a parser has rounded a number the original digits can be gone. The long-term building block is a shared library of small, reproducible cases that can be tested across parsers. The inspector, CLI and browser extension use that same evidence.

## Available in 0.3

- Compare [five languages and six parser configurations](https://shenwen2000.github.io/id-lens/compare/#repeat) on eight public cases. Review the raw token, native type, stored value, printed spelling and distinct key count.
- Run [`--compare`](compat/#compare-your-own-json) on your own raw JSON with local JavaScript, Python, Go, Java and Rust parsers. Narrow the selection with repeated `--path` JSON Pointers.
- Export a self-contained HTML report or machine-readable JSON for CI. Reproduce the measurements with [the adapter suite](compat/#reproduce-the-results).

## Available since 0.2

- [Compare two documents](https://shenwen2000.github.io/id-lens/?mode=diff#orders) in the browser, DevTools or offline. Jump from a changed field to both raw tokens, or simulate JavaScript serialization on a copy.
- Run `--diff BEFORE AFTER --json` in CI or use the [typed Node API](docs/diff.md#node-api). The report separates changed values, type changes, additions, removals, overflow and matches with JavaScript rounding.
- Share [four reproducible examples](cases/after/catalog.json) and check [the comparison rules](docs/diff.md) before interpreting the output.

## Available since 0.1

- Original digits, field paths and line numbers for collisions, rounding, overflow and unsafe integers.
- A [browser demo](https://shenwen2000.github.io/id-lens/), DevTools panel, offline file and CLI with machine-readable results.
- [Seven public fixtures](cases/catalog.json) covering identifiers, timestamps, numeric notation and safe counterexamples.

## Next proposals

These are design proposals, with acceptance criteria for deciding when they are useful.

| Problem | Smallest useful change | Acceptance test |
| --- | --- | --- |
| Two unrelated fields happen to collide | Optional wildcard scope in the inspector such as `$.orders[*].id` | The two orders still collide. An unrelated cursor is excluded. Default whole-document results stay unchanged. |
| A log has one JSON record per line | Stream JSON Lines through the CLI | Report original line numbers and bound memory per record. State explicitly whether cross-line collisions are checked. |
| A decoder flag changes a numeric result | Add an opt-in Rust comparison with serde_json’s `float_roundtrip` feature | Run the same repeat case in two independent builds, report both feature sets and keep the default measurements unchanged. |

## Small first contributions

- Add a negative 64-bit ID case with a neighboring number that collides.
- Add a quoted counterexample for a timestamp so a reader can compare numeric and string APIs.
- Contribute a before-and-after migration example with escaped property names and a lossless control.

## How to influence priorities

[Share a reproducible case](https://github.com/shenwen2000/id-lens/issues/new?template=case.md) with an invented payload, the producer, the consumer and the behavior you expected. Repeated reports from different projects and reproducible breakage guide the next release. The scanner should remain usable offline, with no required accounts or telemetry.
