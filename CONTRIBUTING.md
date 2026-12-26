# Contributing to ID Lens

The best first contribution is a small example of data changing on its way from an API to JavaScript. [Open a case proposal](https://github.com/shenwen2000/id-lens/issues/new?template=case.md) with synthetic data or submit a patch. Please leave production payloads, private URLs and credentials out of public issues.

## Add a regression case

1. Write a small **raw UTF-8 JSON** file under `cases/`. Pick a short lowercase slug such as `uint64`. Use the original numeric literals. A JavaScript formatter that parses and writes numbers may silently change the case.
2. Add an entry to [the catalog](cases/catalog.json). The keys are `slug`, `en`, `zh`, `collisions`, `unsafe` and `kinds`. Label it in one language if needed and ask for translation help. Count distinct collision groups separately from unsafe occurrences.
3. Check your expectation independently. For example, compare the raw integer using `BigInt("9007199254740993")` with `BigInt(JSON.parse("9007199254740993"))`. Include the two outputs in the pull request.
4. Run the commands below with Node.js 22.2 or newer. There are no dependencies to install.

```sh
npm run build
npm test
node scripts/build.cjs --check
node bin/id-lens.cjs --json cases/uint64.json
```

The last command should exit with status 1 for the provided uint64 example. This is the expected finding. Commit the generated `extension/cases.js` and `docs/index.html` with changes to the fixtures or panel. Keep the release archives under `dist/` out of Git.

## Add a before-and-after example

1. Start with a file in `cases/` or add a new one under `cases/before/`. Save the matching second document in `cases/after/` using the same filename.
2. Register the pair in [the diff catalog](cases/after/catalog.json). Use `fromInspector: true` for a shared single-file example. Use `roundTrip: true` only if After is the output of `JSON.stringify(JSON.parse(before), null, 2)`.
3. Specify the expected number of integer-related paths and the ordered list of changed paths with their [kinds](docs/diff.md#comparison-rules). Verify the raw source digits independently. Cases such as object reordering that should produce zero changes are welcome.
4. Run `npm run build`, `npm test` and `node scripts/build.cjs --check`. Open Compare JSON in the browser. Check both jump targets and that a non-numeric string does not appear in the report. Include the generated files in the patch.

## Compare parsers

The [compatibility suite](compat/) measures the same fields in JavaScript, Python, Go, Java and Rust. The default tests and build use Node.js and the recorded results. You can reproduce JavaScript and Python with `node compat/check.cjs --check python3`.

For a parser change, follow [the setup guide](compat/#setup) and run `npm run test:parsers`. It compares six configurations with the recorded results and exercises the CLI with file and stdin input. Each adapter directory has native test instructions. Keep toolchains, JARs, compilation caches and user data out of Git.

To add a parser fixture, follow [Add a comparison](compat/#add-a-comparison). Use all languages for `node compat/check.cjs --record`, check the changed values and add the English and Chinese captions. Run `node scripts/build.cjs --site` to refresh the public pages and examples. Commit `docs/compare/index.html` with the source. For HTML report changes, include an untrusted property name and test offline, on a narrow screen, in both languages.

## Work on the inspector

| Path | Role |
| --- | --- |
| [extension/analyzer.js](extension/analyzer.js) | Token positions, pair comparison, exact integers, quoting and formatting |
| [extension/network.js](extension/network.js) | DevTools metadata and on-demand response reads |
| [extension/panel.js](extension/panel.js) | Browser UI and navigation to source positions |
| [extension/diff-ui.js](extension/diff-ui.js) | Before and After editors, filters and change locations |
| [extension/analyzer.d.ts](extension/analyzer.d.ts) | Node and browser type definitions |
| [bin/id-lens.cjs](bin/id-lens.cjs) | Terminal output and process exit status |
| [scripts/build.cjs](scripts/build.cjs) | Local packaging and the public demo |
| [compat/](compat/) | Parser adapters, observed values and the bilingual comparison page |

Open `extension/panel.html` locally during UI work. For network changes, load `extension/` as an unpacked Chrome extension and reopen DevTools after reloading it. Inspect a synthetic response and confirm that navigation clears the request list. For CLI changes, exercise both stdin and file input.

## Review checklist

- Explain which workflow improves, how to reproduce the old behavior, and what a correct result looks like.
- Include a regression test for an analyzer change or screenshots for a UI change.
- Preserve the exact source text when quoting values and keep report numbers as strings.
- Keep payloads local. A new permission, persistent data store or network dependency needs a design discussion first.

The [roadmap](ROADMAP.md) lists small entry points and larger design questions. Contributions are released under the [MIT license](LICENSE).
