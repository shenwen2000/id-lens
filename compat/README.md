# What counts as one ID?

[Explore the measurements](https://shenwen2000.github.io/id-lens/compare/#repeat) · [Raw results](results.json) · [Selected paths](probes.json) · [CLI](#compare-your-own-json)

A producer writes the same ID three ways. A consumer uses the parsed values as keys. Depending on the decoder, one ID occupies **one, two or three entries**. This can break lookups even when every ID looks plausible in a log.

## Count the distinct keys

Each adapter reads the [original fixtures](../cases/) independently, selects the same fields, then inserts the native values into a set or map. The source baseline treats equivalent integer spellings as equal. A string and a number are distinct, and leading zeros in strings matter.

| Example | Source | JS | Python | Go | Go · UseNumber | Java | Rust |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Two order IDs](https://shenwen2000.github.io/id-lens/compare/#orders) | 2 | 1 | 2 | 1 | 2 | 2 | 2 |
| [One ID, three forms](https://shenwen2000.github.io/id-lens/compare/#repeat) | 1 | 1 | 2 | 1 | 3 | 2 | 3 |
| [42 written three ways](https://shenwen2000.github.io/id-lens/compare/#forms) | 1 | 1 | 1 | 1 | 3 | 2 | 2 |
| [String IDs](https://shenwen2000.github.io/id-lens/compare/#strings) | 2 | 2 | 2 | 2 | 2 | 2 | 2 |
| [Nanoseconds](https://shenwen2000.github.io/id-lens/compare/#timestamp) | 2 | 1 | 2 | 1 | 2 | 2 | 2 |
| [Unsigned 64-bit](https://shenwen2000.github.io/id-lens/compare/#uint64) | 2 | 1 | 2 | 1 | 2 | 2 | 2 |
| [Safe range](https://shenwen2000.github.io/id-lens/compare/#boundary) | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| [Overflow](https://shenwen2000.github.io/id-lens/compare/#scientific) | 3 | 2 | 2 | rejected | 3 | 2 | rejected |

A key count alone cannot tell you whether the stored values are correct. In [repeat.json](../cases/repeat.json), JavaScript returns one key but has already rounded all three values down by one. With [forms.json](../cases/forms.json), every number still equals 42. Java and Rust distinguish the integer and floating-point keys. Go's `UseNumber` also distinguishes the spellings `42.0` and `4.2e1`.

### What ran

| Adapter | Recorded environment | Parser and key equality |
| --- | --- | --- |
| [JavaScript](javascript.cjs) | Node.js 24.14.0 | [JSON.parse](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse) returns numbers as `Number`. A `Set` counts distinct values. |
| [Python](python.py) | CPython 3.12.16 | [json.loads](https://docs.python.org/3.12/library/json.html#json.JSONDecoder) returns `int` or `float`. Equal integers and floats share a set entry. |
| [Go](go/) | Go 1.27.5 | [Unmarshal](https://pkg.go.dev/encoding/json#Unmarshal) into `any` reads numbers as `float64`. Keys are stored in a `map[any]struct{}`. |
| [Go · UseNumber](go/) | Go 1.27.5 | [Decoder.UseNumber](https://pkg.go.dev/encoding/json#Decoder.UseNumber) returns `json.Number`. The map compares the token text. Converting that token later can introduce rounding. |
| [Java](java/) | JDK 17.0.15 · Jackson 3.3.1 | [Jackson](https://github.com/FasterXML/jackson-databind) reads into `Object.class`. A `HashSet<Object>` distinguishes `Integer`, `Long`, `BigInteger` and `Double`. |
| [Rust](rust/) | Rust 1.101.0 · serde_json 1.0.157 | Default [serde_json::Value](https://docs.rs/serde_json/latest/serde_json/enum.Value.html) in a `HashSet`. The probe shows whether a [Number](https://docs.rs/serde_json/latest/serde_json/struct.Number.html) holds an unsigned integer, signed integer or float. |

These observations apply to the listed versions, targets and decoder options. Typed objects, alternative features and other libraries can change the results. For identifiers that must survive every hop, agree on a canonical string format. See [RFC 8259 §6](https://www.rfc-editor.org/rfc/rfc8259#section-6) for numeric interoperability.

## Setup

Run from the [repository root](../) with Node.js 22.2+. JavaScript inspection, diffs, the default tests and the static build need no other runtime or package installation. Choose only the languages you want to run.

| Language | What to install | One-time preparation |
| --- | --- | --- |
| `js` or `javascript` | Node.js 22.2+ | None |
| `python` | Python 3.9+ | Set `IDLENS_PYTHON` to the executable if needed. The default is `python` on Windows and `python3` elsewhere. |
| `go` | Go 1.18+ | Put `go` on PATH. The standard library runs both configurations. |
| `java` | JDK 17+ with `java` on PATH | `node compat/java/setup.cjs` downloads three pinned Jackson JARs from Maven Central and verifies SHA-256. |
| `rust` | Stable Rust, Cargo and a native linker | `cargo fetch --locked --manifest-path compat/rust/Cargo.toml` downloads the locked crates. |

The [Java setup](java/setup.cjs) can also check existing files with `--check`. In comparison mode the CLI checks the local JARs, disables Go module downloads and uses Cargo's frozen mode. No installer runs on your JSON. First runs may compile local code.

## Compare your own JSON

Select related fields to prevent unrelated counters, prices and IDs from being counted as keys of the same set.

```sh
node bin/id-lens.cjs --compare js,go cases/orders.json --scope '$.orders[*].id'
node bin/id-lens.cjs --compare js,go cases/orders.json --path /orders/0/id --path /orders/1/id
node bin/id-lens.cjs --compare java,rust cases/repeat.json --json
node bin/id-lens.cjs --compare all cases/forms.json --html > report.html
```

Use a filename, omit it or pass `-` for stdin. The language list can contain a single language. `all` runs all five, with two Go results. An unavailable runtime fails the command so CI never mistakes a partial comparison for a complete one.

- **Field scopes.** One [field path](../docs/lines.md#field-paths) such as `--scope '$.orders[*].id'` selects related values in source order. An empty match fails before starting any parser. A scope cannot be combined with `--path`. All parsers still receive the entire document, including unrelated fields.
- **Selection.** Without `--path` or `--scope`, the CLI visits mathematically integral numbers and strings matching `^-?[0-9]+$` in source order. With repeated [JSON Pointers](https://www.rfc-editor.org/rfc/rfc6901), results follow argument order. For `{"a/b":{"~":[42]}}`, use `--path /a~1b/~0/0`. The empty pointer selects the root. Array indexes are zero-based. JSON Pointers reject wildcard selection, duplicate selectors and missing or non-integral fields.
- **Limits.** Up to 256 selected values in a 2 MiB UTF-8 document after one optional BOM. The usual [scanner limits](../extension/analyzer.js) still apply. Native decoders can have stricter number or depth limits. Each external adapter has a two-minute timeout.
- **Privacy.** Each selected local parser reads the full document, even when only one field is selected. Native errors are summarized without including the original text. Reports contain selected paths, identifiers and the runtime versions. Review them before sharing. The web comparison contains only the public fixtures.
- **Outputs.** Plain text goes to stdout by default. Choose `--json` for CI or `--html` for a self-contained file with the same comparison table. Redirect to a new file. Reports with more than three fields are paginated and count keys across all selected fields.

| Exit | Meaning |
| --- | --- |
| `0` | Every selected parser preserved the source values and distinct key count. Different type names or printed forms alone do not fail the check. |
| `1` | At least one stored value changed, the number of keys changed or a parser could not return a result. The command still produces a report. |
| `2` | Input, selector, invocation, limit, installation or runtime error. No comparison report is emitted. |

### Reading a report

`fields` contains the original paths and token spellings, including quotes. `sourceKeys` counts distinct exact source values. Each entry in `parsers` includes a runtime name, `keys`, a list of zero-based `changed` indexes and the parsed `values`. The optional `display` is what the adapter prints when it differs from `stored`. JSON uses strings for numeric evidence, including `Infinity`.

For example, the recorded Rust decoder turns `900719925474090.00` into the exact binary64 value `900719925474089.875` and prints `900719925474089.9`. The [Rust tests](rust/tests/probe.rs) cover the difference.

An adapter that cannot measure the input returns an `error` code in place of keys and values. `number_out_of_range` and `invalid_json` describe document-level failures. A single unselected `1e400` still makes default Go and Rust reject the document. `unsupported_value` and `missing_path` describe a failed selection. Other successful profiles remain visible.

## Reproduce the results

```sh
node compat/check.cjs --check
node compat/check.cjs --check --all
npm run test:parsers
```

The first command checks JavaScript and Python. Supply a Python executable as the final argument if needed. The second runs all adapters. They compare values, types, display forms and native key counts, and print the actual runtime versions. The last command also replays every public fixture through the CLI and checks custom stdin cases.

## Add a comparison

1. Pick an existing [fixture](../cases/) or [add a synthetic case](../CONTRIBUTING.md#add-a-regression-case). Add ordered paths to [probes.json](probes.json), using strings for object keys and integers for array indexes. Reserve the slug `custom` for CLI reports.
2. Run `node compat/check.cjs --record` with all toolchains. Review every changed result and runtime version in [results.json](results.json). Investigate differences before accepting new expectations.
3. Add a short explanation in both languages to [page.html](page.html), update the table above and add an assertion to [the comparison tests](../test/compare.test.cjs). Run `npm run build`, `npm test`, `npm run test:parsers` and `node scripts/build.cjs --check`. Commit the generated pages with the source.

To add a parser, read the original bytes in that language, record the native type and exact stored value as text, and count the selected values in a native set or map. Support fixture mode and a `--stdin` envelope containing `raw` and `paths`. Include the decoder options, dependency versions, native tests and a reproducible command. Use invented identifiers only.
