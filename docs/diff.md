# Trace an integer through two JSON documents

[Compare two orders](https://shenwen2000.github.io/id-lens/?mode=diff#orders) · [Try a schema migration](https://shenwen2000.github.io/id-lens/?mode=diff#migration) · [中文演示](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#orders)

Save the response body **before** anything parses it. Capture the next payload as text too. An API response and the JSON your client sends back are a good pair. If you have three or more stages, compare adjacent captures to narrow down where the change first appeared.

## A reproducible example

From the repository root, run the following with Node.js 22.2 or newer.

```sh
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json
```

Five integer paths are present. Two change, so the command exits with status 1.

| Path | Before | After |
| --- | --- | --- |
| `$.orders[1].id` | `9007199254740993` at 4:13 | `9007199254740992` at 9:13 |
| `$.next_cursor` | `730027840032501799` at 6:18 | `730027840032501800` at 14:18 |

The second file is the exact output of `JSON.stringify(JSON.parse(before), null, 2)` apart from the final newline. The changed order ID is now equal to the first order's ID. Open the [single-document inspector](https://shenwen2000.github.io/id-lens/#orders) to see that collision and the integer actually held in memory.

**A match alone cannot establish the cause.** Another process can emit the same digits. Only the two captured values and their locations are directly observed. Running the simulation in the browser illustrates what the native JavaScript parser and serializer would do.

## Focus on one field

In **Compare JSON**, select `$.orders[*].id`. The example now compares the two order IDs and reports just the changed second ID. The cursor stays out of the report. A simulated JS round trip still runs on the whole document.

```sh
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json --scope '$.orders[*].id'
```

The same [field paths](lines.md#field-paths) work in the Node API with `diff(before, after, { scope: '$.orders[*].id' })`. When neither document has an integer or an integer string at the selected path, the API returns zero comparisons. The CLI reports `NO_SCOPE_MATCH` and exits `2`. The browser prompts you to check the path.

## Comparison rules

A path participates when either side is a mathematically integral JSON number or a decoded string of ASCII digits with an optional leading minus sign.

- Numeric forms such as `2`, `2.0` and `20e-1` compare equal. The scanner compares exact decimal values before binary64 rounding. Numeric zero and negative zero compare equal.
- String identifiers retain all digits. `"007"` and `"7"` differ, and `"7"` and `7` have different types. JSON escapes are decoded for equality. A string like `"7.0"` or `"1e5"` is outside the integer-string rule.
- Object keys match by decoded name. Reordering object members or changing whitespace has no effect. Duplicate keys cause a parse error.
- Arrays match by **index**. Inserting an element can change the reported value at every later index. Align records by stable identifiers first if your API reorders them.
- Paths already present in Before appear in source order, followed by new paths in After order. The first reported change is the first in that ordering. A container replaced by an integer can produce a type change at the parent and removed integer paths for its children.
- Changes limited to prose, booleans, nulls, or non-integral decimals on both sides are ignored. A clean comparison covers integer paths only.

| Kind | Meaning | Example |
| --- | --- | --- |
| `rounded` | The integer changed to the numeric value that native JavaScript would write back, including decimal display changes. | `9007199254740993` → `9007199254740992` |
| `overflow` | An integer outside the finite JavaScript number range became JSON null. | `1e400` → `null` |
| `type` | Both values exist with different JSON types, apart from the overflow case. | `7` → `"7"` |
| `changed` | A different value of the same type, with no round-trip match. | `8` → `9` |
| `removed` | A participating path disappeared. | A missing `revision` field |
| `added` | A participating path appeared. | A new `sync_id` field |

## Terminal and CI

```sh
# Machine-readable report
node bin/id-lens.cjs --diff cases/before/migration.json cases/after/migration.json --json

# Read After from standard input in a POSIX shell
node bin/id-lens.cjs --diff cases/orders.json - < cases/after/orders.json

# A control example with object key reordering and equivalent number spellings
node bin/id-lens.cjs --diff cases/strings.json cases/after/strings.json
```

Use `-` for either side, at most once. The two paths are always required in diff mode. `--quote` and `--strict` only apply to single-input workflows.

| Exit | Action |
| --- | --- |
| `0` | No relevant changes. Check `stats.compared` to see whether any paths qualified. |
| `1` | At least one related path changed. Read `changes` in the JSON report, including intentional schema changes. |
| `2` | Invalid input, no matching path, unsupported options, an exceeded limit or an I/O error. Check stderr. |

## Node API

From a checkout or the extracted source archive, load the CommonJS entry point. [TypeScript declarations](../extension/analyzer.d.ts) are included.

```js
const { readFileSync } = require('node:fs')
const { diff, ScanError } = require('./')

try {
  const report = diff(
    readFileSync('cases/orders.json', 'utf8'),
    readFileSync('cases/after/orders.json', 'utf8')
  )
  console.log(report.changes[0]?.path) // $.orders[1].id
  console.log(report.stats.rounded)    // 2
} catch (error) {
  if (!(error instanceof ScanError)) throw error
  console.error(error.side, error.code, error.line, error.column)
  process.exitCode = 2
}
```

`diff(beforeText, afterText)` accepts two raw strings and returns the same object as `--diff --json`. `stats` contains `compared`, `changes` and a count for each kind. Every item in `changes` has a path, a kind and two sides.

```json
{
  "path": "$.orders[1].id",
  "kind": "rounded",
  "before": { "type": "number", "raw": "9007199254740993", "line": 4, "column": 13, "start": 91, "end": 107 },
  "after": { "type": "number", "raw": "9007199254740992", "line": 9, "column": 13, "start": 119, "end": 135 }
}
```

Line and column start at one. Use `text.slice(start, end)` with the same input string. Offsets start at zero, exclude the end and use UTF-16 code units. Browser textareas normalize line endings, so use the editor's text for browser offsets.

| What happened | Side in the machine-readable report |
| --- | --- |
| Field absent | The entire side is `null`. |
| Field contains JSON null | The side has `type: "null"` and `raw: "null"`. |
| Value hidden | The side has a type and location but `raw: null`. |
| Numeric token or digit string | `raw` is the original token as text. String tokens include their surrounding quotes. |

Reports hide non-integer strings and container contents. They still expose paths, numeric values and digit strings. Review before logging or sharing them.

## Limits

Per input, the scanner accepts at most 2,097,152 UTF-16 code units, 250,000 tokens, a depth of 128, 1,024 characters per numeric literal and 10,000 unsafe numeric occurrences. Each path is limited to 8,192 UTF-16 code units. The diff indexes up to 4,194,304 code units of unique paths across both documents, including non-integer fields. These limits apply to both complete documents even with a scope. A report can contain up to 10,000 changes. Exceeding a limit fails the comparison without truncating it.
