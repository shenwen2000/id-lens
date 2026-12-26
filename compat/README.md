# What counts as one ID?

[Compare the parsers](https://shenwen2000.github.io/id-lens/compare/#repeat) · [View recorded results](results.json) · [Inspect raw JSON](https://shenwen2000.github.io/id-lens/)

If two orders use neighboring 64-bit IDs, they can overwrite each other in a JavaScript `Map`. The reverse failure is easy to miss. A single ID can turn into **two different dictionary keys** in Python.

Take the three numeric tokens in [repeat.json](../cases/repeat.json). They represent exactly the same integer.

| Original token | JavaScript stored integer | Python stored integer | Python type |
| --- | --- | --- | --- |
| `9007199254740993` | `9007199254740992` | `9007199254740993` | `int` |
| `9007199254740993.00` | `9007199254740992` | `9007199254740992` | `float` |
| `9.007199254740993e15` | `9007199254740992` | `9007199254740992` | `float` |

Python's [default JSON decoder](https://docs.python.org/3.12/library/json.html#json.JSONDecoder) uses `int` for integer literals and `float` for literals with a decimal point or exponent. [JavaScript's default parser](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse) reads all three into a `Number`. The JavaScript key count in this case is one, but the key has already lost a digit.

## Count the distinct keys

We read the [same files](../cases/) independently with [Node.js](javascript.cjs) and [CPython](python.py), selected the fields in [probes.json](probes.json), and let each runtime create a set of its own values. These are observations from Node.js 24.14.0 and CPython 3.12.16 with default settings.

| Open a comparison | Fields | JS keys | Python keys | Observation |
| --- | ---: | ---: | ---: | --- |
| [Two orders](https://shenwen2000.github.io/id-lens/compare/#orders) | 2 | 1 | 2 | Neighboring IDs collide in JavaScript. |
| [One ID, three forms](https://shenwen2000.github.io/id-lens/compare/#repeat) | 3 | 1 | 2 | One integer becomes two keys in Python. |
| [String IDs](https://shenwen2000.github.io/id-lens/compare/#strings) | 2 | 2 | 2 | Both preserve every digit. |
| [Timestamps](https://shenwen2000.github.io/id-lens/compare/#timestamp) | 2 | 1 | 2 | A one-nanosecond difference disappears in JavaScript. |
| [Unsigned 64-bit](https://shenwen2000.github.io/id-lens/compare/#uint64) | 2 | 1 | 2 | JavaScript rounds both values up to 2⁶⁴. |
| [Safe range](https://shenwen2000.github.io/id-lens/compare/#boundary) | 3 | 3 | 3 | Same stored integers, different printed digits. |
| [Exponents](https://shenwen2000.github.io/id-lens/compare/#scientific) | 3 | 2 | 2 | Both merge the first pair and overflow on the last value. |

Matching key counts alone cannot establish correctness. Check the stored values and the raw tokens too. Custom decoders and other runtime versions can differ. For opaque identifiers shared across languages, agree on a canonical string format. See [RFC 8259 §6](https://www.rfc-editor.org/rfc/rfc8259#section-6) for numeric interoperability.

## Reproduce the results

From the repository root, run the following with Node.js 22.2+ and Python 3.9+. No packages are required. Substitute the path to your Python executable for `python3` if needed.

```sh
node compat/check.cjs --check python3
```

The command replays both parsers against the raw files and compares their values, types and key counts with the recorded results. It reports the versions you ran. Run adapters separately to inspect their output.

```sh
node compat/javascript.cjs
python3 -I -B compat/python.py
```

The web comparison displays a saved snapshot. The regular inspector analyzes your own input locally using the JavaScript scanner. Python is optional for development. A normal build and test run verifies the JavaScript results and the recorded data without invoking Python.

## Add a comparison

1. Choose an existing [fixture](../cases/) or [add a synthetic one](../CONTRIBUTING.md#add-a-regression-case). Extend [probes.json](probes.json) with an ordered list of paths. Use strings for object keys and integers for array indexes. Select only string IDs or mathematically integral numbers.
2. Run `node compat/check.cjs --record python3` locally. Review every changed field and the runtime versions. Confirm the cause with a smaller example before accepting a changed expectation.
3. Add a short explanation in both languages to [page.html](page.html) and an assertion to [the tests](../test/compat.test.cjs). Update the table above, run `npm run build`, `npm test` and the replay command, then include the generated page and results in your pull request.

To propose another parser, load the fixture bytes directly in that language and count distinct values with its native set or map. Return a runtime name and version, the distinct key count and one result per selected field. Record the native type, exact stored integer or string as text, and an optional differing display form. Report non-finite numbers as text. Include the decoder options and a one-command reproduction. Please use invented identifiers only.
