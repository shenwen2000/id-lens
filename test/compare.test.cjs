'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { limits } = require('../extension/analyzer.js');
const { compare, assess, differs } = require('../compat/report.cjs');
const { parseLanguages, profiles, languages } = require('../compat/runner.cjs');
const { verify } = require('../compat/check.cjs');
const results = require('../compat/results.json');
const cli = join(__dirname, '../bin/id-lens.cjs');

function run(input, ...args) {
  return spawnSync(process.execPath, [cli, '--compare', ...args], {
    input, encoding: 'utf8', env: { ...process.env, IDLENS_PYTHON: join(__dirname, 'missing-runtime') }
  });
}

test('all recorded parsers count keys in native sets using the same paths', () => {
  const cases = {
    // Exact source, JS, Python, Go, Go UseNumber, Java, Rust.
    orders:     [2, 1, 2, 1, 2, 2, 2],
    repeat:     [1, 1, 2, 1, 3, 2, 3],
    forms:      [1, 1, 1, 1, 3, 2, 2],
    strings:    [2, 2, 2, 2, 2, 2, 2],
    timestamp:  [2, 1, 2, 1, 2, 2, 2],
    uint64:     [2, 1, 2, 1, 2, 2, 2],
    boundary:   [3, 3, 3, 3, 3, 3, 3],
    scientific: [3, 2, 2, undefined, 3, 2, undefined]
  };
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(results.fields).sort());
  for (const [slug, expected] of Object.entries(cases)) {
    const report = assess(results.fields[slug], results, slug);
    assert.deepEqual([report.sourceKeys, ...profiles.map(id => report.parsers[id].keys)], expected, slug);
    assert.equal(differs(report), !['strings', 'boundary'].includes(slug));
  }
});

test('distinguishes loss from changes to key equality or printed spelling', () => {
  const { repeat, forms, boundary } = verify(results);
  assert.deepEqual(repeat.changed.javascript, [0, 1, 2]);
  assert.deepEqual(repeat.changed.rust, [1, 2]);
  assert.deepEqual(repeat.changed.goNumber, []);
  assert.deepEqual(results.rust.cases.repeat.values.map(v => v.stored),
    ['9007199254740993', '9007199254740994', '9007199254740992']);
  assert.deepEqual(results.java.cases.forms.values.map(v => v.type), ['Integer', 'Double', 'Double']);
  for (const id of profiles) {
    assert.deepEqual(forms.changed[id], []);
    assert.deepEqual(boundary.changed[id], []);
  }
  assert.equal(results.goNumber.cases.forms.values[2].stored, '4.2e1');
  assert.equal(results.go.cases.uint64.values[0].stored, '18446744073709551616');
  assert.equal(results.java.cases.uint64.values[0].type, 'BigInteger');
  assert.equal(results.rust.cases.uint64.values[0].type, 'u64');
});

test('an overflow may reject the entire document, keep the token or store infinity', () => {
  for (const id of ['go', 'rust']) {
    assert.deepEqual(results[id].cases.scientific, { error: 'number_out_of_range' });
  }
  assert.equal(results.goNumber.cases.scientific.values[2].stored, '1e400');
  assert.equal(results.java.cases.scientific.values[2].stored, 'Infinity');
  const fraction = assess([{ literal: '900719925474090.00', path: [] }], {
    rust: { runtime: results.rust.runtime, cases: { custom: {
      keys: 1, values: [{ type: 'f64', stored: '900719925474089.875', display: '900719925474089.9' }]
    } } }
  });
  assert.deepEqual(fraction.parsers.rust.changed, [0]);
});

test('the static build refuses missing profiles, incomplete cases and invalid native results', () => {
  for (const change of [
    r => delete r.rust,
    r => delete r.java.cases.forms,
    r => { r.go.cases.orders.values.pop(); },
    r => { r.goNumber.cases.forms.values[1].stored = '42'; },
    r => { r.python.cases.forms.keys = 0; },
    r => { r.rust.cases.scientific.keys = 1; },
    r => { r.go.cases.scientific.error = 'PRIVATE'; },
    r => { r.java.cases.orders.values[0].type = 'string'; }
  ]) {
    const stale = structuredClone(results);
    change(stale);
    assert.throws(() => verify(stale));
  }
});

test('--compare selects only requested languages and normalizes names and ordering', () => {
  assert.deepEqual(parseLanguages('all'), languages);
  assert.deepEqual(parseLanguages('rust,js,java,go'), ['javascript','go','java','rust']);
  assert.deepEqual(parseLanguages('python'), ['python']);
  for (const invalid of ['js,javascript', 'go,go', 'go,', 'ALL', 'ruby', '__proto__', 'goNumber', 'js,all']) {
    assert.throws(() => parseLanguages(invalid), /comma-separated/);
  }
});

test('--compare --json selects paths in argument order and preserves original spellings', () => {
  const raw = '\uFEFF{"a/b":{"~":[9007199254740992,9.007199254740993e15]},"skip":123,"note":"PRIVATE"}';
  const result = run(raw, 'js', '--path', '/a~1b/~0/1', '--json', '--path', '/a~1b/~0/0', '-');
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.doesNotMatch(result.stdout, /skip|PRIVATE/);
  const report = JSON.parse(result.stdout);
  assert.equal(report.sourceKeys, 2);
  assert.deepEqual(report.fields, [
    { path: ['a/b', '~', 1], literal: '9.007199254740993e15' },
    { path: ['a/b', '~', 0], literal: '9007199254740992' }
  ]);
  assert.deepEqual(Object.keys(report.parsers), ['javascript']);
  assert.equal(report.parsers.javascript.keys, 1);
  assert.deepEqual(report.parsers.javascript.changed, [0]);
});

test('exact input values and printed differences alone exit cleanly', () => {
  const result = run('["0001", "1", 1, 1.00, 1e0, 1000000000000000128, 0.01]', 'javascript');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Fields: 6  Exact source keys: 4/);
  assert.match(result.stdout, /1000000000000000128  prints 1000000000000000100/);
  assert.doesNotMatch(result.stdout, /CHANGED/);
  assert.equal(run('1e400', 'js').status, 1);
  assert.equal(run('9007199254740993', 'js').status, 1);
  assert.equal(run('1e' + '9'.repeat(1022), 'js', '--html').status, 1);
});

test('enforces a UTF-8 byte limit after one BOM, even for a narrow selection', () => {
  const max = '\ufeff1' + ' '.repeat(limits.chars - 1);
  assert.equal(run(max, 'js').status, 0);
  assert.throws(() => compare(max + ' ', ['javascript']), /2 MiB/);
  assert.throws(() => compare('\ufeff\ufeff1', ['javascript']), /one leading/);
  assert.throws(() => compare('{"id":1,"note":"' + '雪'.repeat(700000) + '"}', ['javascript'], ['/id']), /2 MiB/);
});

test('invalid requests and unavailable tools fail without emitting a report or input text', () => {
  for (const args of [[], ['js', '--diff'], ['js','--quote'], ['js','--strict'], ['js','--compare','go'],
    ['js','--html','--json'], ['js','--path'], ['js','--path','/note'], ['js','--path','/x'],
    ['js','--path','/id','--path','/id'], ['js,PRIVATE'], ['js,python']]) {
    const result = run('{"id":1,"note":"PRIVATE"}', ...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /PRIVATE|missing-runtime/);
  }
  for (const raw of ['{"id":3,"id":4}', '{"id":1,}', 'null', '["PRIVATE",true,0.1]', Buffer.from([255])]) {
    assert.equal(run(raw, 'js').status, 2);
  }
  const tooMany = JSON.stringify(Array(limits.fields + 1).fill(42));
  assert.match(run(tooMany, 'js').stderr, /FIELD_LIMIT.*--path/);
  assert.equal(run(tooMany, 'js', '--path', '/256').status, 0);
});

test('HTML reports escape script boundaries, carry only selected fields and require no external scripts', () => {
  const key = '</script><script>bad()</script>\u202e';
  const raw = JSON.stringify({ [key]: '0001', note: 'PRIVATE_DO_NOT_EMBED', other: 789123 });
  const file = run(raw, 'js', '--path', '/' + key.replaceAll('/', '~1'), '--html');
  assert.equal(file.status, 0);
  assert.equal(file.stderr, '');
  assert.doesNotMatch(file.stdout, /PRIVATE_DO_NOT_EMBED|789123|<script[^>]+src=/i);
  assert.equal(file.stdout.match(/<\/script>/gi).length, 1);
  assert.match(file.stdout, /connect-src 'none'/);
  const data = JSON.parse(file.stdout.match(/const results = (.*);/)[1]);
  assert.deepEqual(data.fields.custom, [{ path: [key], literal: '"0001"' }]);
  assert.deepEqual(Object.keys(data), ['fields','javascript']);
  assert.equal(data.javascript.cases.custom.values[0].stored, '0001');
});

test('text output neutralizes terminal controls in untrusted keys', () => {
  const result = run('{"a\\u001b\\u009b\\u202e":42}', 'js');
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.stdout, /[\x1b\x9b\u202e]/u);
  assert.match(result.stdout, /\\u001b\\u009b\\u202e/);
});
