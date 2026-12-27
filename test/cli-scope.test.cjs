'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');

const cli = join(__dirname, '../bin/id-lens.cjs');
const orders = join(__dirname, '../cases/orders.json');
const after = join(__dirname, '../cases/after/orders.json');
const ids = '$.orders[*].id';
const run = (input, ...args) => spawnSync(process.execPath, [cli, ...args], {
  input, encoding: 'utf8', windowsHide: true
});

test('version matches the installed package without reading stdin', () => {
  for (const flag of ['-v','--version']) {
    const result = run('{broken',flag);
    assert.equal(result.status,0);
    assert.equal(result.stdout.trim(),require('../package.json').version);
    assert.equal(result.stderr,'');
  }
});

test('a wildcard selects only the order IDs, including their original locations', () => {
  const result = run('', '--scope', ids, '--json', orders);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const { stats, findings } = JSON.parse(result.stdout);
  assert.deepEqual(stats, { numbers: 2, integers: 2, unsafe: 2, rounded: 1, overflow: 0, collisions: 1 });
  assert.deepEqual(findings[0].entries.map(e => [e.path, e.line, e.column]), [
    ['$.orders[0].id', 3, 13], ['$.orders[1].id', 4, 13]
  ]);
  assert.doesNotMatch(result.stdout, /next_cursor|730027840032501799|paid|pending/);
  const one = '$.orders[0].id';
  assert.equal(run('', orders, '--scope', one).status, 0);
  assert.equal(run('', '--scope', one, '--strict', orders).status, 1);
});

test('scoped quoting respects quoted keys, preserves untouched bytes and accepts safe numbers', () => {
  const input = '\ufeff{\r\n "a.b": [{"雪":9007199254740993}], "cursor": 730027840032501799, "n":0.50\r\n}\r\n';
  const result = run(input, '--quote', '--scope', '$["a.b"][*]["雪"]', '-');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, input.replace('9007199254740993', '"9007199254740993"'));
  const fraction = run(input, '--scope', '$.n', '--quote');
  assert.equal(fraction.status, 0);
  assert.equal(fraction.stdout, input);
  assert.equal(run('42', '--scope', '$').status, 0);
});

test('diff compares only scoped fields and preserves one-sided changes', () => {
  const result = run('', '--diff', orders, after, '--scope', ids, '--json');
  assert.equal(result.status, 1);
  const { stats, changes } = JSON.parse(result.stdout);
  assert.equal(stats.compared, 2);
  assert.deepEqual(changes.map(c => [c.path, c.kind]), [['$.orders[1].id', 'rounded']]);
  assert.doesNotMatch(result.stdout, /next_cursor|730027840032501799/);
  assert.equal(run('', '--diff', orders, after, '--scope', '$.orders[*].total').status, 0);
  const added = run('{}', '--diff', '-', orders, '--scope', ids, '--json');
  assert.equal(added.status, 1);
  assert.equal(JSON.parse(added.stdout).stats.added, 2);
});

test('compare selects integer strings, numbers and only the requested fields in JSON and HTML', () => {
  const input = '{"orders":[{"id":"0042"},{"id":9007199254740993}],"note":"PRIVATE","skip":987654321}';
  const result = run(input, '--compare', 'js', '--scope', ids, '--json');
  assert.equal(result.status, 1);
  const { fields, parsers } = JSON.parse(result.stdout);
  assert.deepEqual(fields, [
    { path: ['orders', 0, 'id'], literal: '"0042"' },
    { path: ['orders', 1, 'id'], literal: '9007199254740993' }
  ]);
  assert.deepEqual(parsers.javascript.changed, [1]);
  const html = run(input, '--scope', ids, '--compare', 'js', '--html');
  assert.equal(html.status, 1);
  assert.deepEqual(JSON.parse(html.stdout.match(/const results = (.*);/)[1]).fields.custom, fields);
  for (const out of [result, html]) {
    assert.equal(out.stderr, '');
    assert.doesNotMatch(out.stdout, /PRIVATE|987654321/);
  }
});

test('a scope with no comparable values fails closed in every single-document workflow', () => {
  const input = '{"note":"PRIVATE","other":9007199254740993}';
  for (const args of [[], ['--quote'], ['--json'], ['--diff', '-', orders], ['--compare', 'js']]) {
    const result = run(input, ...args, '--scope', '$.note');
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /NO_SCOPE_MATCH/);
    assert.doesNotMatch(result.stderr, /PRIVATE|9007199254740993/);
  }
  assert.equal(run('{"id":"123"}', '--scope', '$.id').status, 2);
  assert.equal(run('{"id":"123"}', '--scope', '$.id', '--compare', 'js').status, 0);
  assert.equal(run('{"note":"PRIVATE"}').status, 0);
});

test('invalid, repeated and conflicting selectors never expose inputs or generate a report', () => {
  for (const args of [
    ['--scope'], ['--scope', ''], ['--scope', '$..PRIVATE'], ['--scope', ids, '--scope', ids],
    ['--compare', 'js', '--path', '/id', '--scope', '$.id']
  ]) {
    const result = run('{"id":1,"note":"PRIVATE"}', ...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Usage: id-lens|INVALID_SCOPE/);
    assert.doesNotMatch(result.stderr, /PRIVATE/);
  }
  const outside = run('{"id":42,"PRIVATE":[1,]}', '--scope', '$.id', '--quote');
  assert.equal(outside.status, 2);
  assert.match(outside.stderr, /TRAILING_COMMA/);
  assert.doesNotMatch(outside.stderr, /PRIVATE/);
  assert.equal(outside.stdout, '');
});

test('a closed output pipe fails once, including after a streamed record', { timeout: 30000 }, async t => {
  for (const args of [
    [], ['--json'], ['--quote'], ['--diff', '-', orders], ['--diff', '-', orders, '--json'],
    ['--compare', 'js'], ['--compare', 'js', '--json'], ['--compare', 'js', '--html'],
    ['--jsonl'], ['--jsonl', '--json']
  ]) {
    const child = spawn(process.execPath, [cli, '--scope', '$.id', ...args], { windowsHide: true });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    const closed = once(child, 'close');
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    if (args.includes('--jsonl')) {
      const first = once(child.stdout, 'data');
      child.stdin.write('{"id":9007199254740993}\n');
      await first;
    }
    const disconnected = once(child.stdout, 'close');
    child.stdout.destroy();
    await disconnected;
    child.stdin.end('{"id":42,"note":"PRIVATE"}');
    const [status] = await closed;
    assert.equal(status, 2, args.join(' '));
    assert.equal(stderr, 'ID Lens: Output pipe closed\n', args.join(' '));
  }
});
