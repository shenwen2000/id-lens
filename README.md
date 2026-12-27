<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?mode=jsonl&amp;lang=en#orders"><img src="docs/cover.svg" width="100%" alt="ID Lens · Two distinct order IDs become one JavaScript number"></a>
</p>

<p align="center">
  <strong>Find the digit that disappeared between your API, parser and database.</strong><br>
  Catch collisions in JSON and JSON Lines. Compare JavaScript, Python, Go, Java and Rust.
</p>

<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?mode=jsonl&amp;lang=en#orders"><strong>Try JSON Lines ↗</strong></a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/#orders">Inspect IDs</a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/?mode=diff#orders">Diff JSON</a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/compare/#repeat">Compare parsers</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/id-lens-extension-v0.4.0.zip">Extension</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/tag/v0.4.0">Downloads</a> &nbsp; · &nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>

## Why did a refund land on the wrong order?

Line 2 creates order `9007199254740992`. Line 8 refunds `9007199254740993`. Parse each line in JavaScript and use the number as a map key. **Both events now point to the same order.**

[Open the example](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=en#orders), choose `$.id` and click either number to jump to the original line. The cursor on line 4 stays out of the report and the quoted copy leaves it alone. Everything runs locally in your browser.

[![ID Lens shows different order IDs on lines 2 and 8 becoming a single JavaScript number](docs/lines.png)](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=en#orders)

### Check a log in your terminal

With Node.js 22.2+ you can run the same check from a clone, with zero runtime dependencies.

```sh
git clone https://github.com/shenwen2000/id-lens.git
cd id-lens
node bin/id-lens.cjs --jsonl --scope '$.id' cases/lines/orders.jsonl
```

```text
CROSS-LINE COLLISION  →  9007199254740992
  2:7  $.id  9007199254740992 (unsafe)
  8:7  $.id  9007199254740993 (rounded)
```

This example exits **1**. For CI, add `--json` to stream findings and a final summary. Exit **2** means the scan failed. A typo that selects no numbers also fails, so a broken path cannot silently pass the check.

[Field paths, streaming limits and Node API](docs/lines.md) · [Separate order IDs from user IDs](https://shenwen2000.github.io/id-lens/?mode=jsonl#mixed) · [Try a log with string IDs](https://shenwen2000.github.io/id-lens/?mode=jsonl#strings)

## How many keys do you get?

These three JSON numbers represent **one integer**. Parse them, then use each value as a key.

```json
[9007199254740993, 9007199254740993.00, 9.007199254740993e15]
```

| JavaScript | Python | Go | Go · UseNumber | Java · Jackson | Rust · serde_json |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **1** key | **2** keys | **1** key | **3** keys | **2** keys | **3** keys |

Go and Rust both produce three keys for different reasons. Go’s `UseNumber` keeps each spelling. In this run, Rust stores `…993` for the integer, `…994` for the decimal and `…992` for the exponent form.

[![The same JSON in six parser configurations. Highlighted digits show exactly where values change.](docs/parsers.png)](https://shenwen2000.github.io/id-lens/compare/#repeat)

[Explore all eight examples](https://shenwen2000.github.io/id-lens/compare/#orders) · [Try it with 42](https://shenwen2000.github.io/id-lens/compare/#forms) · [See parser versions and raw results](compat/) · [Download the offline comparison](https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/ID-Lens-Parsers.html)

The website replays measurements from real parsers. Switch on **Show differing printed values** to see when a display string hides the stored digits.

## Run it on your JSON

Start with Node.js 22.2+ and the languages you use. With Go on your path, this compares the two order IDs and writes a self-contained HTML report.

```sh
node bin/id-lens.cjs --compare js,go cases/orders.json --scope '$.orders[*].id' --html > report.html
```

Open `report.html` in a browser. This example exits **1** because two parsers merge the IDs. [Set up the optional runtimes](compat/#setup) to check all five languages or choose a subset.

```sh
node bin/id-lens.cjs --compare all cases/repeat.json
node bin/id-lens.cjs --compare java,rust cases/uint64.json --json
```

The CLI sends the original JSON to the selected local parsers. By default it compares up to 256 integer values and integer strings in a UTF-8 document up to 2 MiB. Use one wildcard path with `--scope` or repeat `--path` with exact JSON Pointers. Reports include the selected paths and values, so check them before sharing. [CLI details and exit codes](compat/#compare-your-own-json)

## Can you spot the missing order?

An API returns two orders. You put them in a map keyed by ID. Only one survives.

```js
const orders = JSON.parse('[{"id":9007199254740992},{"id":9007199254740993}]')
const byId = new Map(orders.map(order => [order.id, order]))

console.log(orders.length)  // 2
console.log(byId.size)      // 1
```

Parsing rounded the second ID down by one. ID Lens checks the **original JSON text** so you can see which values merged and where. The [browser inspector](https://shenwen2000.github.io/id-lens/#orders) runs locally with no installation.

[![ID Lens shows the order ID and cursor that changed between two raw payloads](docs/diff.png)](https://shenwen2000.github.io/id-lens/?mode=diff#orders)

## What changed between requests?

[Open Compare JSON](https://shenwen2000.github.io/id-lens/?mode=diff#orders). Paste the original response in **Before** and the next payload in **After**. If you only have the first one, select **Simulate JS output** to see what a native parse and stringify cycle would write. Click either side of a change to jump to its exact source location.

| Try an example | What the report shows |
| --- | --- |
| [Order IDs after serialization](https://shenwen2000.github.io/id-lens/?mode=diff#orders) | `$.orders[1].id` changes from `9007199254740993` to `9007199254740992`. The cursor changes too. |
| [API schema migration](https://shenwen2000.github.io/id-lens/?mode=diff#migration) | A number becomes a string, a quantity changes, one field disappears and another appears. |
| [Overflow](https://shenwen2000.github.io/id-lens/?mode=diff#overflow) | A huge integer becomes JSON `null`. |
| [String IDs](https://shenwen2000.github.io/id-lens/?mode=diff#strings) | Zero changes despite reordered properties and `2` becoming `2.0`. |

Compare checks paths where either side is an integer or an integer string. Arrays match by index. A match with JavaScript output is a clue about what happened. Two snapshots alone cannot prove which tool caused it. [Read the rules and Node API](docs/diff.md).

<details>
<summary><strong>Have only the raw response? Inspect collisions and preview a fix.</strong></summary>

[Inspect the original order IDs](https://shenwen2000.github.io/id-lens/#orders). Click a value to find it in the source, preview a quoted copy, or copy a report. Numeric IDs and paths are included. Review before sharing.

[![The single-document inspector groups two colliding IDs and explains cursor rounding](docs/preview.png)](https://shenwen2000.github.io/id-lens/#orders)

</details>

## Pick your workflow

### Browser or offline file

[Open the demo](https://shenwen2000.github.io/id-lens/) or [download the standalone HTML](https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/ID-Lens.html) and double-click it. Paste a response before parsing it, or drop a UTF-8 `.json`, `.jsonl` or `.ndjson` file into the editor. For large logs, use the streaming CLI. You can also open `extension/panel.html` directly from this repo.

### Chrome DevTools

1. [Download the extension ZIP](https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/id-lens-extension-v0.4.0.zip) and extract it. If you cloned the repo, use the `extension/` folder.
2. Open `chrome://extensions`, enable **Developer mode**, then select **Load unpacked** and choose the folder containing `manifest.json`.
3. Open DevTools on your app, find **ID Lens** in the tabs or the `»` menu, and reload the app.
4. Open **Network** inside ID Lens and select a response. Filter by method, host or path.

Use **Compare JSON** to bring an inspected response into Before. The toolbar icon opens a separate scratchpad. Only the DevTools panel sees requests. Older responses may be evicted. [Chrome installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [DevTools network API](https://developer.chrome.com/docs/extensions/reference/api/devtools/network)

### Terminal and CI

From the project root, use Node.js alone to scan, quote or diff JSON. This comparison finds two changed fields and exits with code 1.

```sh
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json
```

```text
ID Lens diff  |  Compared: 5  Changes: 2
…
First change: $.orders[1].id  (ROUNDED)
  before 4:13  9007199254740993 (number)  →  after 9:13  9007199254740992 (number)
```

```sh
node bin/id-lens.cjs --diff cases/before/migration.json cases/after/migration.json --json
node bin/id-lens.cjs cases/orders.json
node bin/id-lens.cjs --json cases/uint64.json
node bin/id-lens.cjs --strict cases/strings.json
node bin/id-lens.cjs --quote --scope '$.orders[*].id' cases/orders.json > quoted.json
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json --scope '$.orders[*].id'
```

Use `-` on either side of `--diff` to read stdin once. For a single scan you can omit the filename. Redirect output to a new file. The JSON report represents original digits and numeric outputs as strings.

| Exit code | Meaning |
| --- | --- |
| `0` | No detected change, or a successful quoted copy |
| `1` | Any reported diff. With `--compare`, a changed value or key count, or a parser that cannot return a result. For JSON or JSON Lines, collision, rounding, changed display or overflow. `--strict` also fails on an unsafe exact integer. |
| `2` | Invalid input, no scope match, exceeded limit, I/O problem, unsupported option or unavailable runtime |

Prefer a library? The [Node API](docs/diff.md#node-api) accepts two raw strings and returns the same object as `--diff --json`. [TypeScript declarations](extension/analyzer.d.ts) are included.

## Why the digits change

JavaScript numbers use binary64. Beyond [the safe integer range](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER), several integer inputs can land on one value. Even the shortest decimal output can differ from the exact stored integer.

| Stage | Pagination cursor |
| --- | --- |
| API response | `730027840032501799` |
| Integer stored by JavaScript | `730027840032501760` |
| Text printed by JavaScript | `730027840032501800` |

**For identifiers, send strings from the API.** Converting a rounded number to a string later cannot recover the original digits. The quoting preview changes every unsafe integer within the selected scope to a string. Narrow the field path to leave quantities alone. Check your schema before using that copy.

<details>
<summary><strong>Single-document detection and limits</strong></summary>

The [scanner](extension/analyzer.js) reads original number tokens, normalizes integral decimal and exponent forms, and groups distinct integers by native JavaScript value. Repeated occurrences of one integer do not count as a collision. Fields anywhere in the document can collide numerically, so check their business meaning.

It distinguishes rounding, exact values outside the safe range, changed display forms and overflow. It skips quoted numbers and non-integral decimals. Custom parsers may behave differently. Duplicate keys are rejected to avoid ambiguous paths. Source columns use UTF-16 positions.

A document is limited to 2,097,152 UTF-16 code units, 250,000 tokens, 128 nested levels, 1,024 characters per numeric token and 10,000 unsafe occurrences. Paths are bounded to 8,192 code units each and 4,194,304 combined for findings. Exceeding a limit produces an explicit error.

</details>

<details>
<summary><strong>Privacy and permissions</strong></summary>

Analysis runs in your browser, Node.js or the selected local command-line tools. For `--compare`, the full document goes to each requested parser, even with `--path` or `--scope`. The GitHub Pages demo loads a static page. ID Lens sends no payloads, saves no request history to disk, and uses no analytics. The extension requests no host permissions and injects no content scripts. Its network panel keeps up to 100 HTTP(S) JSON, Fetch or XHR entries in memory and requests a response body only when selected. Query strings, fragments and credentials are omitted from the list. Clearing the list and clearing the editor are separate actions. Reports include field paths and original numbers. Review them before sharing.

</details>

## Help catch the next case

The most useful contribution is a tiny example where two systems disagree. Start with [a negative 64-bit ID pair](ROADMAP.md#small-first-contributions), [propose a synthetic case](https://github.com/shenwen2000/id-lens/issues/new?template=case.md), or [report a bug](https://github.com/shenwen2000/id-lens/issues/new?template=bug_report.md). Please keep production data out of public issues.

```sh
npm run build
npm test
node scripts/build.cjs --check
```

The build produces the offline inspector, parser comparison, extension ZIP and source ZIP under `dist/`. No package install is needed. See the [contribution guide](CONTRIBUTING.md) and [roadmap](ROADMAP.md) for ways to contribute log fixtures or test more decoder options.

[Changelog](CHANGELOG.md) · [Releases](https://github.com/shenwen2000/id-lens/releases) · [MIT license](LICENSE)
