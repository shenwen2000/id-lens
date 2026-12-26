<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/#orders"><img src="docs/cover.svg" width="100%" alt="ID Lens · Two distinct order IDs become one JavaScript number"></a>
</p>

<p align="center">
  <strong>Catch 64-bit ID collisions and trace changed digits across JSON payloads.</strong>
</p>

<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?mode=diff#orders"><strong>Compare JSON ↗</strong></a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/#orders">Inspect IDs</a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/compare/#repeat">JS vs Python</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/download/v0.2.0/id-lens-extension-v0.2.0.zip">Chrome extension</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/download/v0.2.0/ID-Lens.html">Offline HTML</a> &nbsp; · &nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>

## Can you spot the missing order?

An API returns two orders. You put them in a map keyed by ID. Only one survives.

```js
const orders = JSON.parse('[{"id":9007199254740992},{"id":9007199254740993}]')
const byId = new Map(orders.map(order => [order.id, order]))

console.log(orders.length)  // 2
console.log(byId.size)      // 1
```

Parsing rounded the second ID down by one. ID Lens checks the **original JSON text** so you can see which values merged and where. It works locally with zero runtime dependencies.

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

## Same JSON, different keys

Two IDs can collapse into one JavaScript key. **One ID can also split into two Python keys.** Write `9007199254740993` as `9007199254740993.00` and the default Python decoder switches from an integer to a rounded float.

[Compare the stored values side by side →](https://shenwen2000.github.io/id-lens/compare/#repeat) · [Reproduce the results](compat/)

The JS vs Python page shows recorded results for seven fixtures. The two interactive tools use JavaScript locally for your own input.

| Open a case | What to look for |
| --- | --- |
| [Two order IDs](https://shenwen2000.github.io/id-lens/#orders) | The final digits differ. JavaScript produces the same key. |
| [Nanosecond timestamps](https://shenwen2000.github.io/id-lens/#timestamp) | Two events one nanosecond apart become indistinguishable. |
| [Unsigned 64-bit IDs](https://shenwen2000.github.io/id-lens/#uint64) | The top two integers in a uint64 range both round up. |
| [Repeated ID](https://shenwen2000.github.io/id-lens/#repeat) | Three spellings of the same integer count as one distinct value. |
| [String IDs](https://shenwen2000.github.io/id-lens/#strings) | Quoted identifiers preserve every digit. |

The [raw fixtures](cases/) run in the browser, extension and regression tests. The full set includes [scientific notation](https://shenwen2000.github.io/id-lens/#scientific) and [exact but unsafe values](https://shenwen2000.github.io/id-lens/#boundary).

## Pick your workflow

### Browser or offline file

[Open the demo](https://shenwen2000.github.io/id-lens/) or [download the standalone HTML](https://github.com/shenwen2000/id-lens/releases/download/v0.2.0/ID-Lens.html) and double-click it. Paste a response before parsing it, or drop a UTF-8 JSON file into the editor. You can also open `extension/panel.html` directly from this repo.

### Chrome DevTools

1. [Download the extension ZIP](https://github.com/shenwen2000/id-lens/releases/download/v0.2.0/id-lens-extension-v0.2.0.zip) and extract it. If you cloned the repo, use the `extension/` folder.
2. Open `chrome://extensions`, enable **Developer mode**, then select **Load unpacked** and choose the folder containing `manifest.json`.
3. Open DevTools on your app, find **ID Lens** in the tabs or the `»` menu, and reload the app.
4. Open **Network** inside ID Lens and select a response. Filter by method, host or path.

Use **Compare JSON** to bring an inspected response into Before. The toolbar icon opens a separate scratchpad. Only the DevTools panel sees requests. Older responses may be evicted. [Chrome installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [DevTools network API](https://developer.chrome.com/docs/extensions/reference/api/devtools/network)

### Terminal and CI

With Node.js 22.2 or later, clone and run the CLI directly. The first comparison finds two changed fields and exits with code 1.

```sh
git clone https://github.com/shenwen2000/id-lens.git
cd id-lens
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
node bin/id-lens.cjs --quote cases/orders.json > quoted.json
```

Use `-` on either side of `--diff` to read stdin once. For a single scan you can omit the filename. Redirect output to a new file. The JSON report represents original digits and numeric outputs as strings.

| Exit code | Meaning |
| --- | --- |
| `0` | No detected change, or a successful quoted copy |
| `1` | Any reported diff. For a single scan, collision, rounding, changed display or overflow. `--strict` also fails on an unsafe exact integer. |
| `2` | Invalid input, exceeded limit, I/O problem or unsupported option |

Prefer a library? The [Node API](docs/diff.md#node-api) accepts two raw strings and returns the same object as `--diff --json`. [TypeScript declarations](extension/analyzer.d.ts) are included.

## Why the digits change

JavaScript numbers use binary64. Beyond [the safe integer range](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER), several integer inputs can land on one value. Even the shortest decimal output can differ from the exact stored integer.

| Stage | Pagination cursor |
| --- | --- |
| API response | `730027840032501799` |
| Integer stored by JavaScript | `730027840032501760` |
| Text printed by JavaScript | `730027840032501800` |

**For identifiers, send strings from the API.** Converting a rounded number to a string later cannot recover the original digits. The quoting preview changes every unsafe integer to a string, including quantities. Check your schema before using that copy.

<details>
<summary><strong>Single-document detection and limits</strong></summary>

The [scanner](extension/analyzer.js) reads original number tokens, normalizes integral decimal and exponent forms, and groups distinct integers by native JavaScript value. Repeated occurrences of one integer do not count as a collision. Fields anywhere in the document can collide numerically, so check their business meaning.

It distinguishes rounding, exact values outside the safe range, changed display forms and overflow. It skips quoted numbers and non-integral decimals. Custom parsers may behave differently. Duplicate keys are rejected to avoid ambiguous paths. Source columns use UTF-16 positions.

A document is limited to 2,097,152 UTF-16 code units, 250,000 tokens, 128 nested levels, 1,024 characters per numeric token and 10,000 unsafe occurrences. Paths are bounded to 8,192 code units each and 4,194,304 combined for findings. Exceeding a limit produces an explicit error.

</details>

<details>
<summary><strong>Privacy and permissions</strong></summary>

Analysis runs in your browser or Node.js. The GitHub Pages demo loads a static page. ID Lens sends no payloads, saves no request history to disk, and uses no analytics. The extension requests no host permissions and injects no content scripts. Its network panel keeps up to 100 HTTP(S) JSON, Fetch or XHR entries in memory and requests a response body only when selected. Query strings, fragments and credentials are omitted from the list. Clearing the list and clearing the editor are separate actions. Reports include field paths and original numbers. Review them before sharing.

</details>

## Help catch the next case

The most useful contribution is a tiny example where two systems disagree. Start with [a negative 64-bit ID pair](ROADMAP.md#small-first-contributions), [propose a synthetic case](https://github.com/shenwen2000/id-lens/issues/new?template=case.md), or [report a bug](https://github.com/shenwen2000/id-lens/issues/new?template=bug_report.md). Please keep production data out of public issues.

```sh
npm run build
npm test
node scripts/build.cjs --check
```

The build produces the offline inspector, extension ZIP and source ZIP under `dist/`. No package install is needed. See the [contribution guide](CONTRIBUTING.md) and [roadmap](ROADMAP.md) for work on path filters, JSON Lines and additional parsers.

[Changelog](CHANGELOG.md) · [Releases](https://github.com/shenwen2000/id-lens/releases) · [MIT license](LICENSE)
