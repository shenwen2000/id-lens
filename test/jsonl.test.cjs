'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const lens = require('../extension/analyzer.js');
const lines = require('../extension/jsonl.js');
const { readLines } = require('../bin/read-lines.cjs');

const a = '9007199254740992', b = '9007199254740993';
const maxBytes = 2 * 1024 * 1024;
const collect = chunks => Array.fromAsync(readLines(chunks));

test('the browser global and CommonJS API agree on crossings and summaries', () => {
  const browser = vm.createContext({});
  for (const file of ['analyzer', 'jsonl']) {
    vm.runInContext(readFileSync(require.resolve('../extension/' + file + '.js'), 'utf8'), browser);
  }
  function run(api) {
    const scan = api.create({ scope: '$.id' });
    scan.push('{"id":' + a + '}');
    const record = scan.push('{"id":' + b + '}');
    return JSON.stringify([record, scan.finish()]);
  }
  assert.equal(run(browser.IDLines), run(lines));
});

test('physical locations, original tokens and exact storage survive blank records and a BOM', () => {
  const scan = lines.create();
  const first = '\ufeff {"\u{1f9ea}":730027840032501760}';
  const report = scan.push(first, { tokens: true });
  assert.deepEqual(report.tokens, lens.analyze(first, { tokens: true }).tokens);
  assert.equal(scan.push(' \t\r'), null);
  assert.equal(scan.push(''), null);
  const next = scan.push(' 730027840032501799');
  assert.equal('tokens' in next, false);
  assert.equal(next.line, 4);
  const [hit] = next.crossings;
  assert.equal(hit.stored, '730027840032501760');
  assert.equal(hit.value, '730027840032501800');
  assert.deepEqual(hit.first, report.findings[0].entries[0]);
  assert.equal(hit.first.change, 'display');
  assert.equal(hit.first.column, first.indexOf('730') + 1);
  assert.deepEqual(hit.second, { path: '$', raw: '730027840032501799', change: 'rounded',
    start: 1, end: 19, line: 4, column: 2 });
  assert.deepEqual(scan.finish(), { lines: 4, records: 2, blank: 2, numbers: 2, integers: 2,
    unsafe: 2, rounded: 1, overflow: 0, collisions: 1, crossings: 1 });
});

test('exact repeats in different spellings and non-integer source values never collide', () => {
  const scan = lines.create();
  for (const text of [b, b + '.00', '9.007199254740993e+015', b + '00e-2', '9007199254740993.1',
    '["9007199254740992",false,null,2.5,-0,2]', 'null']) {
    assert.deepEqual(scan.push(text).crossings, []);
  }
  assert.deepEqual(scan.finish(), { lines: 7, records: 7, blank: 0, numbers: 8, integers: 6,
    unsafe: 4, rounded: 4, overflow: 0, collisions: 0, crossings: 0 });
});

test('the first record may already contain a collision, even if its first value repeats later', () => {
  const scan = lines.create();
  const original = scan.push('[' + [a, a + '.0', b].join() + ']');
  assert.equal(original.stats.collisions, 1);
  assert.equal(original.crossings.length, 0);
  // Mutating a returned finding cannot change the witnesses held by the scanner.
  original.findings[0].entries[2].raw = a;
  const [pair] = scan.push(a).crossings;
  assert.equal(pair.first.raw, b);
  assert.equal(pair.first.path, '$[2]');
  assert.equal(pair.first.line, 1);
  assert.equal(pair.second.line, 2);
  const repeat = scan.push('[' + [a, b, '-' + a, '-' + b].join() + ']');
  assert.equal(repeat.stats.collisions, 2);
  assert.deepEqual(repeat.crossings, []);
  const summary = scan.finish();
  assert.equal(summary.collisions, 2);
  assert.equal(summary.crossings, 1);
  assert.deepEqual(scan.finish(), summary);
  assert.throws(() => scan.push('0'), /finish/);
});

test('look past equivalent values on the second line and keep positive and negative overflow separate', () => {
  const scan = lines.create();
  scan.push('[' + a + ',1e400,-1e400]');
  const { crossings } = scan.push('[' + a + '.0,' + a + ',' + b + ',10e399,-2e400]');
  assert.deepEqual(crossings.map(pair => [pair.value, pair.second.raw]), [[a, b], ['-Infinity', '-2e400']]);
  const [positive] = scan.push('1e401').crossings;
  assert.equal(positive.value, 'Infinity');
  assert.equal(positive.stored, null);
  assert.equal(positive.first.line, 1);
  assert.equal(positive.second.line, 3);
  assert.deepEqual(scan.finish(), { lines: 3, records: 3, blank: 0, numbers: 9, integers: 9,
    unsafe: 9, rounded: 1, overflow: 5, collisions: 3, crossings: 3 });
});

test('scope counts only selected numbers and matches anywhere in the file', () => {
  assert.throws(() => lines.create({ scope: '' }), { code: 'INVALID_SCOPE' });
  const scan = lines.create({ scope: '$.items[*].id' });
  assert.deepEqual(scan.push('{"id":' + a + '}').findings, []);
  assert.deepEqual(scan.push('{"items":[{"id":' + b + '}]}').crossings, []);
  scan.push('{"items":[{"id":0.5},{"id":"' + a + '"}]}');
  assert.equal(scan.push('{"items":[{},{"id":' + a + '}]}').crossings[0].second.path, '$.items[1].id');
  assert.deepEqual(scan.finish(), { lines: 4, records: 4, blank: 0, numbers: 3, integers: 2,
    unsafe: 2, rounded: 1, overflow: 0, collisions: 1, crossings: 1 });
  const missing = lines.create({ scope: '$.id' });
  missing.push('{"id":"123","ignored":45}');
  missing.push(' ');
  assert.throws(() => missing.finish(), { code: 'NO_SCOPE_MATCH', line: 2, column: 1 });
  const fraction = lines.create({ scope: '$' });
  fraction.push('1.5');
  assert.equal(fraction.finish().integers, 0);
});

test('blank files, embedded newlines, stray BOMs and non-JSON whitespace fail explicitly', () => {
  assert.throws(() => lines.create().finish(), { code: 'EMPTY_JSONL', line: 1 });
  const empty = lines.create({ scope: '$.id' });
  assert.equal(empty.push('\ufeff \r'), null);
  assert.equal(empty.push(''), null);
  assert.throws(() => empty.finish(), { code: 'EMPTY_JSONL', line: 2 });
  assert.throws(() => lines.create().push('\ufeff\ufeff1'), { code: 'UNEXPECTED_BOM', column: 2 });
  assert.throws(() => lines.create().push('\u00a0'), { code: 'EXPECTED_VALUE' });
  assert.throws(() => lines.create().push('[]\n[]'), { code: 'JSONL_MULTILINE', column: 3 });
  const scan = lines.create();
  scan.push('"\ufeff"');
  assert.throws(() => scan.push('\ufeff{}'), { code: 'UNEXPECTED_BOM', line: 2, column: 1 });
});

test('validate full records outside scope, fail closed and keep error output free of input', () => {
  const malformed = '{"private":"hidden","id":1,"id":2}';
  for (const [text, code, offset] of [
    [malformed, 'DUPLICATE_KEY', malformed.lastIndexOf('"id"')],
    [' '.repeat(lens.limits.chars + 1), 'INPUT_LIMIT', 0],
    ['[' + '9'.repeat(lens.limits.numberLength + 1) + ']', 'NUMBER_LIMIT', 1],
    ['[\r1,]', 'TRAILING_COMMA', 4]
  ]) {
    const scan = lines.create({ scope: '$.missing' });
    scan.push('[]');
    scan.push('');
    assert.throws(() => scan.push(text), error => {
      assert.ok(error instanceof lens.ScanError);
      assert.deepEqual([error.code, error.line, error.column, error.offset], [code, 3, offset + 1, offset]);
      assert.doesNotMatch(error.message + JSON.stringify(error), /hidden|private/);
      return true;
    });
    assert.throws(() => scan.finish(), { code });
    assert.throws(() => scan.push('null'), { code });
  }
});

test('the distinct-number cap includes previously reported groups, not repeated occurrences', () => {
  const scan = lines.create();
  const ids = Array.from({ length: lines.limits.buckets }, (_, i) => BigInt(a) + BigInt(i * 2));
  scan.push('[' + ids.join() + ']');
  assert.equal(scan.push(b).crossings.length, 1);
  assert.equal(scan.push(b).crossings.length, 0);
  assert.throws(() => scan.push('-' + b), { code: 'JSONL_BUCKET_LIMIT', line: 4, column: 1 });
});

test('retained witnesses fit the text budget exactly and closing a group frees its text', () => {
  const scan = lines.create();
  const prefix = '{"' + 'x'.repeat(8192 - a.length - 2) + '":';
  const count = lines.limits.text / 8192;
  for (let i = 0; i < count; i++) scan.push(prefix + (BigInt(a) + BigInt(i * 2)) + '}');
  // A new group appears before an old group is closed on the same line.
  assert.equal(scan.push('[-' + b + ',' + b + ']').crossings.length, 1);
  assert.throws(() => scan.push(prefix + '-9007199254740996}'), { code: 'JSONL_TEXT_LIMIT', line: count + 2 });
});

test('short witnesses do not retain 64 MiB of unrelated record contents', () => {
  // Isolate heap accounting from other tests and keep the scanner live until
  // after measurement. A sliced ID that still references its source fails this.
  function measure() {
    const scan = require(process.argv[1]).create();
    const pad = 'x'.repeat(256 * 1024);
    global.gc();
    const start = process.memoryUsage().heapUsed;
    for (let i = 0; i < 256; i++) {
      const id = 9007199254740992n + BigInt(2 * i);
      scan.push('{"a_long_property_name":' + id + ',"private":"' + pad + '"}');
    }
    global.gc();
    const retained = process.memoryUsage().heapUsed - start;
    console.log(JSON.stringify({ retained, unsafe: scan.finish().unsafe }));
  }
  const stdout = execFileSync(process.execPath, [
    '--expose-gc', '-e', '(' + measure.toString() + ')()', require.resolve('../extension/jsonl.js')
  ], { encoding: 'utf8', windowsHide: true });
  const { retained, unsafe } = JSON.parse(stdout);
  assert.equal(unsafe, 256);
  assert.ok(retained < 16 * 1024 * 1024, 'retained heap grew by ' + retained + ' bytes');
});

test('the byte reader handles split UTF-8, CRLF, BOMs, blank lines and a final unterminated line', async () => {
  const text = '\ufeff"\u{1f9ea}\u96ea"\r\n\r\n\n\ufeff2\n3';
  const chunks = [...Buffer.from(text)].map(byte => Uint8Array.of(byte));
  assert.deepEqual(await collect(chunks), ['\ufeff"\u{1f9ea}\u96ea"', '', '', '\ufeff2', '3']);
  assert.deepEqual(await collect([]), []);
  assert.deepEqual(await collect([Buffer.from('\n1\n\n')]), ['', '1', '']);
  assert.deepEqual(await collect([Buffer.from('1\r')]), ['1\r']);
});

test('fatal UTF-8 errors include the physical line, even across chunks and at EOF', async () => {
  for (const tail of [[0xff], [0xf0, 0x80, 0x80, 0x80], [0xe2, 10], [0xe2, 0x82]]) {
    const chunks = [Buffer.from('0\n\r\n'), ...tail.map(n => Buffer.of(n))];
    await assert.rejects(collect(chunks), { name: 'ScanError', code: 'INVALID_UTF8', line: 3 });
  }
});

test('stream more than 2 MiB, accept an exact-size line before split CRLF and reject giant lines early', async () => {
  const full = Buffer.alloc(maxBytes, 32);
  const chunks = [full, Buffer.from('\r'), Buffer.from('\n1\n'), full];
  const scan = lines.create();
  for await (const line of readLines(chunks)) scan.push(line);
  assert.equal(scan.finish().lines, 3);
  await assert.rejects(collect([full, Buffer.from('\r')]), { code: 'LINE_LIMIT', line: 1 });
  const multibyte = Buffer.from('\u00e9'.repeat(maxBytes / 2) + 'x\n');
  await assert.rejects(collect([multibyte]), { code: 'LINE_LIMIT', line: 1 });
  async function* oversized() {
    yield Buffer.from('0\n');
    yield full;
    yield Buffer.from('x');
    assert.fail('should not read another chunk after exceeding the limit');
  }
  await assert.rejects(collect(oversized()), { code: 'LINE_LIMIT', line: 2 });
});
