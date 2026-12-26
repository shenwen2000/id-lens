# ID Lens

[简体中文](README.zh-CN.md) · Chrome DevTools · Offline HTML · Node.js CLI · MIT

**Find different IDs that become the same number in JavaScript.** Start with a raw JSON response. ID Lens shows the original digits, the affected field paths, the shortest JavaScript output and, when it differs, the integer actually stored.

![ID Lens highlights two order IDs that collapse into one JavaScript number and a rounded pagination cursor](docs/preview.png)

## See a collision

Paste this into the editor or select **Examples → Order ID collision**.

```json
{"orders":[{"id":9007199254740992},{"id":9007199254740993}]}
```

Both IDs become `9007199254740992` under native `JSON.parse`. Select either original value to jump to its source. **Quote unsafe integers** previews a copy with the exact numeric tokens inside strings. Check the consuming schema before changing types.

For identifiers, prefer sending strings from the API. A parsed number alone cannot recover lost digits.

## Use the inspector

- **No setup** — open `extension/panel.html` in a modern browser. You can paste JSON, drop a UTF-8 file, or work through five examples. The portable `dist/ID-Lens.html` includes all resources in one file after building.
- **Chrome** — open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the `extension` directory. If you downloaded the extension ZIP, extract it and select the directory containing `manifest.json`. [Chrome installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)
- **Network** — open DevTools on your application, select **ID Lens** under the tab overflow if needed, then reload the application. Choose **Network** in ID Lens, filter by host, path or method, and select a response. Chrome may evict older response bodies. [DevTools network API](https://developer.chrome.com/docs/extensions/reference/api/devtools/network)
- **Toolbar** — click the extension icon to inspect pasted data in a separate tab. Live requests are available inside DevTools only.

Formatting keeps the number tokens intact. Quoting applies to **all** unsafe integer occurrences, including numeric fields that may represent quantities. Exponent notation keeps its original spelling. Neither action writes to the original file or changes the inspected application.

## Use in a terminal

Node.js 22.2 or newer. No package installation or API keys required.

```sh
node bin/id-lens.cjs response.json
node bin/id-lens.cjs --json response.json
node bin/id-lens.cjs --strict response.json
node bin/id-lens.cjs --quote response.json > quoted.json
```

Use `-` or omit the file for standard input. Choose a different output file for redirection. The JSON report uses strings for the original digits and numeric outputs.

| Exit | Meaning |
| --- | --- |
| 0 | No detected change, or a successful quoted copy |
| 1 | A collision, rounding, changed decimal display or overflow. With `--strict`, any unsafe integer triggers this code |
| 2 | Invalid input, exceeded limits, an I/O problem or an unsupported option |

## What a finding means

| Finding | Interpretation |
| --- | --- |
| Integer collision | Distinct integer values anywhere in the document have the same JavaScript number. Repeated occurrences of the same integer do not count. Check that the fields have the same business meaning. |
| Rounded integer | The integer represented by the binary64 number differs from the source. |
| Outside safe range | The integer is exactly representable. Neighbors may round to it. |
| Display mismatch | The exact stored integer is correct, but the shortest decimal output spells a different integer. |
| Number overflow | The result is positive or negative infinity. JSON serialization produces `null`. |

For example, `730027840032501799` becomes the stored integer `730027840032501760`. JavaScript prints `730027840032501800`. ID Lens compares exact digit strings before grouping by the native number. See [Number.MAX_SAFE_INTEGER](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER).

The scanner handles negative integers and integral decimal or exponent forms. It excludes quoted numbers and non-integral decimals. It models the native parser. An application with a custom lossless parser can behave differently. Duplicate property names are rejected to avoid ambiguous paths. Source columns use UTF-16 positions.

## Privacy and limits

The extension requests no host permissions, injects no content scripts, and makes no external requests. While open, its DevTools panel keeps a list of up to 100 HTTP(S) JSON, Fetch or XHR entries in memory. It asks DevTools for the body only after selection. Query strings, fragments and credentials are omitted from the list. Clear the input separately from the list. Reports include field paths and original numeric values. Review them before sharing.

Inputs are capped at 2,097,152 UTF-16 code units, 250,000 tokens, 128 nested levels, 1,024 characters per numeric token and 10,000 unsafe occurrences. Paths are bounded to 8,192 code units each and 4,194,304 combined for findings. A limit produces an explicit error. Large files fall back to plain text editing.

## Develop

```sh
npm test
npm run build
```

The tests cover the scanner, CLI and DevTools adapter. The deterministic build produces the offline inspector, extension ZIP and source ZIP under `dist/`. The extension itself loads straight from `extension/` without a build. After changing it, reload the extension and reopen DevTools. For changes to the scanner, include a small synthetic raw JSON fixture with the expected original and parsed values.

[MIT license](LICENSE)
