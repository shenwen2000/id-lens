'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { createInterface } = require('node:readline');

const cli = join(__dirname, '../bin/id-lens.cjs');
const sample = slug => join(__dirname, '../cases/lines', slug + '.jsonl');
const run = (input, ...args) => spawnSync(process.execPath, [cli, '--jsonl', ...args], {
  input, encoding: 'utf8', windowsHide: true
});
const rows = result => result.stdout.trimEnd().split('\n').map(line => JSON.parse(line));

test('NDJSON includes only affected records, both witnesses and a final summary', () => {
  const result = run('', '--json', sample('orders'), '--scope', '$.id');
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.doesNotMatch(result.stdout, /cursor|730027840032501799|created|refunded/);
  const output = rows(result);
  assert.deepEqual(output.map(item => item.type), ['record', 'record', 'summary']);
  const [first, last, summary] = output;
  assert.deepEqual([first.line, last.line], [2, 8]);
  assert.deepEqual(first.crossings, []);
  assert.equal(first.findings[0].kind, 'unsafe');
  assert.equal(last.findings[0].kind, 'rounded');
  assert.deepEqual(last.crossings, [{
    value: '9007199254740992', stored: '9007199254740992',
    first: first.findings[0].entries[0], second: last.findings[0].entries[0]
  }]);
  assert.deepEqual(summary, {
    type: 'summary', lines: 8, records: 8, blank: 0, numbers: 8, integers: 8,
    unsafe: 2, rounded: 1, overflow: 0, collisions: 1, crossings: 1
  });
});

test('human output identifies the two physical lines and neutralizes terminal controls', () => {
  const result = run('', '--scope', '$.items[*].id', sample('batches'));
  assert.equal(result.status, 1);
  assert.match(result.stdout, /CROSS-LINE COLLISION[\s\S]+1:\d+  \$\.items\[0\]\.id  -9007199254740993/);
  assert.match(result.stdout, /3:\d+  \$\.items\[1\]\.id  -9007199254740992/);
  assert.match(result.stdout, /Summary.*Records: 3[\s\S]*Collision groups: 1  Cross-line collisions: 1/);
  const controls = run('{"a\\u001b\\u009b\\u202e":9007199254740993,"note":"PRIVATE"}');
  assert.doesNotMatch(controls.stdout, /[\x1b\x9b\u202e]|PRIVATE/);
  assert.match(controls.stdout, /\\u001b\\u009b\\u202e/);
});

test('strict mode changes the exit status for an exactly represented unsafe integer', () => {
  const args = ['--scope', '$.order_id', '--json', sample('mixed')];
  const normal = run('', ...args);
  const strict = run('', '--strict', ...args);
  assert.equal(normal.status, 0);
  assert.equal(strict.status, 1);
  assert.equal(normal.stdout, strict.stdout);
  assert.equal(rows(normal).at(-1).crossings, 0);
  assert.doesNotMatch(normal.stdout, /user_id/);
  assert.equal(run('', sample('mixed')).status, 1);
  assert.equal(run('1000000000000000128\n').status, 1);
  assert.equal(run('1e400\n').status, 1);
});

test('stdin supports BOM, blank lines, CRLF, unmatched records and no final LF', () => {
  const result = run('\ufeff{"other":1}\r\n \t\r\n{"id":9007199254740993}', '--json', '--scope', '$.id', '-');
  assert.equal(result.status, 1);
  const [record, summary] = rows(result);
  assert.equal(record.line, 3);
  assert.equal(record.findings[0].entries[0].line, 3);
  assert.deepEqual([summary.lines, summary.blank, summary.records, summary.integers], [3, 1, 2, 1]);
  const clean = run('', '--json', sample('strings'));
  assert.equal(clean.status, 0);
  assert.deepEqual(rows(clean).map(row => row.type), ['summary']);
  assert.equal(rows(clean)[0].numbers, 0);
});

test('malformed lines stop the scan, identify the physical line and never print a success summary', () => {
  const prefix = '{"id":9007199254740993,"note":"PRIVATE"}\n\n';
  for (const [input, error] of [
    [prefix + '{"PRIVATE":true,}\n', 'TRAILING_COMMA'],
    [prefix + '\ufeff42', 'UNEXPECTED_BOM'],
    [Buffer.concat([Buffer.from(prefix), Buffer.from([0xc2])]), 'INVALID_UTF8'],
    [prefix + ' '.repeat(2 * 1024 * 1024 + 1), 'LINE_LIMIT']
  ]) {
    const result = run(input, '--json');
    assert.equal(result.status, 2);
    assert.match(result.stderr, new RegExp(error + ' .*line 3, column '));
    assert.doesNotMatch(result.stderr + result.stdout, /PRIVATE|summary/);
    assert.deepEqual(rows(result).map(row => row.type), ['record']);
  }
});

test('empty input, zero matching numbers and invalid option combinations return 2', () => {
  for (const [input, args, error] of [
    ['', [], /EMPTY_JSONL/], [' \n\t\n', [], /EMPTY_JSONL/],
    ['{"id":"42"}\n{"n":1}', ['--scope', '$.id'], /NO_SCOPE_MATCH/],
    ['1', ['--scope', '$..PRIVATE'], /INVALID_SCOPE/]
  ]) {
    const result = run(input, '--json', ...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, error);
    assert.doesNotMatch(result.stderr, /PRIVATE/);
  }
  for (const args of [['--quote'], ['--diff', '-', sample('orders')], ['--compare', 'js'],
    ['--html'], ['--path', '/id'], ['--jsonl'], ['-', '-']]) {
    const result = run('1', ...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Usage: id-lens/);
  }
});

test('the input limit applies to individual lines, not the entire stream', () => {
  const line = '1' + ' '.repeat(2 * 1024 * 1024 - 1);
  const result = run(line + '\r\n' + line, '--json');
  assert.equal(result.status, 0);
  assert.equal(rows(result)[0].records, 2);
});

test('the first finding reaches the reader before stdin closes', { timeout: 30000 }, async t => {
  const child = spawn(process.execPath, [cli, '--jsonl', '--json', '-'], { windowsHide: true });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  child.stdin.write('9007199254740993\n');
  const first = JSON.parse((await lines.next()).value);
  assert.equal(first.type, 'record');
  assert.equal(first.line, 1);
  child.stdin.end('42\n');
  const last = JSON.parse((await lines.next()).value);
  assert.equal(last.type, 'summary');
  assert.equal(last.records, 2);
  assert.equal((await closed)[0], 1);
});
