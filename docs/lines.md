# Find ID collisions across JSON Lines

Two different IDs can turn into the same map key even when they appear thousands of records apart. ID Lens reads each original number token before JavaScript can round it. Use a field path to compare related values.

[Try the eight-record log](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=en#orders) · [Open the raw fixture](../cases/lines/orders.jsonl) · [中文演示](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=zh#orders)

## Reproduce a collision

With Node.js 22.2+ in the repository root, run the following command. It needs no package installation.

```sh
node bin/id-lens.cjs --jsonl --scope '$.id' cases/lines/orders.jsonl
```

```text
CROSS-LINE COLLISION  →  9007199254740992
  2:7  $.id  9007199254740992 (unsafe)
  8:7  $.id  9007199254740993 (rounded)
```

The command exits `1`. The two original IDs differ by one. If you use either parsed number as a key, both lookups reach the same entry. The cursor on line 4 is outside the selected field. Remove `--scope '$.id'` to see its rounding too.

In **JSON Lines**, choose `$.id`, then click a number in the diagram to select its exact token. **Quote unsafe integers** makes a separate preview. Save it as `.jsonl` after checking that your downstream schema accepts strings. The editor uses LF line endings, and the preview preserves the digits and spacing in the editor.

[![The two original tokens on lines 2 and 8 point to a single JavaScript value](lines.png)](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=en#orders)

| Try a different log | What to check |
| --- | --- |
| [Order IDs and user IDs](https://shenwen2000.github.io/id-lens/?mode=jsonl#mixed) | A shared numeric value may be harmless across two namespaces. Choose `$.order_id` and the cross-line collision disappears. An exactly stored unsafe number remains. |
| [Batches of negative IDs](https://shenwen2000.github.io/id-lens/?mode=jsonl#batches) | `$.items[*].id` reaches the items in every record. |
| [One integer written three ways](https://shenwen2000.github.io/id-lens/?mode=jsonl#repeat) | Different spellings of the same mathematical integer count as repeats. |
| [Quoted IDs](https://shenwen2000.github.io/id-lens/?mode=jsonl#strings) | With all fields selected, the scanner sees no numeric IDs. A numeric scope of `$.id` reports no match. |

## Field paths

Start at `$` and match a complete path. In JSON Lines, the root is each record. A blank field in the editor or omitting the CLI option checks every field. In Bash and PowerShell, put a path in single quotes so the shell preserves `$` and `*`. Windows Command Prompt uses double quotes for paths such as `"$.orders[*].id"`.

| Path | Selection |
| --- | --- |
| `$` | The root value only |
| `$.id` | A root property named `id` |
| `$.orders[*].id` | The `id` of each order in an array |
| `$[0].id` | The first element's `id` in a root array |
| `$.groups[*].items[*].id` | All item IDs inside each group |
| `$["user.id"]["0"]` | A key containing a dot, then a property named `0` |

Dot notation accepts ASCII letters, `_` and `$`, with digits allowed after the first character. Use bracketed JSON strings for other names and for escaped characters. `[0]` selects an array index. `["0"]` selects an object property. `[*]` matches one array level. Only the forms above are supported. Recursive descent, property wildcards, predicates, slices and expressions are rejected. No code runs from a path.

```sh
node bin/id-lens.cjs --scope '$.orders[*].id' cases/orders.json
node bin/id-lens.cjs --quote --scope '$.orders[*].id' cases/orders.json > orders-quoted.json
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json --scope '$.orders[*].id'
node bin/id-lens.cjs --compare js --scope '$.orders[*].id' cases/orders.json --html > report.html
```

- **Scan and quote** count matching numeric tokens. Only mathematical integers can produce findings. A matching fraction counts as a number, while a quoted ID does not.
- **[Compare two documents](diff.md)** checks paths where either side has an integer or an integer string. Array elements still match by index.
- **[Compare local parsers](../compat/#compare-your-own-json)** selects up to 256 integers or integer strings in document order. Use repeated `--path` JSON Pointers instead for an explicit ordered list. Combining `--path` and `--scope` is an error.
- **Validation** covers the complete input, including excluded fields. A bad selector is `INVALID_SCOPE`. A valid selector with no eligible matches anywhere in the input returns exit `2`. Individual records can omit the field. A path checks values and does not enforce a required property on every record.

## Streaming and CI

For larger files, use the CLI. Add `--json` for newline-delimited JSON output. Standard input works with `-` or no filename.

```sh
node bin/id-lens.cjs --jsonl --json --scope '$.id' cases/lines/orders.jsonl > findings.ndjson
node bin/id-lens.cjs --jsonl --strict cases/lines/strings.jsonl
```

The first command emits two `record` objects and a final `summary`, each on its own line. The example produces this summary.

```json
{"type":"summary","lines":8,"records":8,"blank":0,"numbers":8,"integers":8,"unsafe":2,"rounded":1,"overflow":0,"collisions":1,"crossings":1}
```

- Each `record` contains the physical `line`, per-record `stats` and `findings`, plus any new `crossings`. Clean and blank lines produce no output. A crossing preserves `first` and `second` with their original digits (`raw`), paths, physical line numbers and positions. Lines and columns start at one. `start` and `end` are zero-based UTF-16 offsets within the line, with an exclusive end.
- `collisions` counts distinct JavaScript values that correspond to multiple exact integers anywhere in the file. `crossings` counts the subset observed across different lines. Each cross-line group is reported once, at the first record that proves it. A group found both inside one record and across records counts once in each total.
- `value` is JavaScript's printed text. `stored` is the exact stored integer as a string, or `null` for overflow. The scanner groups by the actual JavaScript number, including signed infinities, and compares exact integer identities. Repeating an identical ID never creates a collision by itself.
- `--jsonl` accepts `--scope`, `--json` and `--strict`. Use the web preview for quoting a small log. The CLI's `--quote`, `--diff` and `--compare` modes take single JSON documents as inputs.

| Exit | What the caller should do |
| --- | --- |
| `0` | Scan completed without a failing finding. Exactly stored unsafe integers can still be listed. |
| `1` | Review rounding, display changes, overflow or collisions. `--strict` also fails on exactly stored unsafe integers. |
| `2` | Treat results as incomplete. Inspect stderr for syntax, encoding, scope, I/O or limit errors. |

**Check the exit status and the final summary.** The CLI writes findings as it reads. If a later record is invalid, earlier output remains available. The scan stops at the error and emits no success summary. Paths and original numeric values can be sensitive. Keep reports private until reviewed.

## Input conventions and limits

The [JSON Lines format](https://jsonlines.org/) uses UTF-8 and one JSON value per line. The CLI accepts LF or CRLF and an optional final newline. For log files it also tolerates a single leading UTF-8 BOM and skips blank or whitespace-only lines while preserving physical line numbers. Empty files and all-blank files fail. A multi-line, pretty-printed JSON document belongs in **Inspect**.

| Where | Bound |
| --- | --- |
| CLI | 2 MiB of UTF-8 per line, excluding the LF or CRLF terminator. Input is read incrementally with output backpressure. |
| Both | Up to 10,000 distinct unsafe JavaScript numeric values per scan. Stored evidence is limited to 4,194,304 UTF-16 code units of raw tokens and paths. |
| Each record | [Scanner limits](../extension/analyzer.js) apply, including 250,000 tokens, 128 nested levels, 1,024 characters per number and 10,000 unsafe occurrences. These checks include fields outside the scope. |
| Editor | The entire buffer fits in 2,097,152 UTF-16 code units, with at most 10,000 unsafe occurrences and 4,194,304 code units of finding paths. The editor keeps locations for highlighting and quoting. |

A limit error stops the scan. Nothing is silently evicted. Narrowing the scope can reduce the number of values tracked. Splitting a log into independent scans loses comparisons across the split.

## Node API

```js
const { analyze, diff, quoteUnsafe } = require('./extension/analyzer.js')
const { create } = require('./extension/jsonl.js')

const log = create({ scope: '$.id' })
log.push('{"id":9007199254740992}')
log.push('')  // skipped, still counted as line 2
const row = log.push('{"id":9007199254740993}')
console.log(row.crossings[0].first.line, row.crossings[0].second.line) // 1 3
console.log(log.finish().crossings) // 1

const source = '{"id":9007199254740993,"cursor":9007199254740993}'
const options = { scope: '$.id' }
console.log(analyze(source, options).stats.unsafe) // 1
const quoted = quoteUnsafe(source, { ...options, requireMatch: true })
console.log(diff(source, quoted, options).stats.type) // 1
```

Create one scanner per file. Each `push` takes one decoded string without the newline and returns a record or `null` for a blank line. `finish()` validates the overall match and returns totals. A scan error ends that scanner. Process and discard records one at a time to keep the memory benefit.

The single-document API lets callers decide how to handle empty selections. Check `stats.numbers` for `analyze`, `stats.compared` for `diff` or request `requireMatch` for `quoteUnsafe`. See the [scanner declarations](../extension/analyzer.d.ts) and [line reader declarations](../extension/jsonl.d.ts).
