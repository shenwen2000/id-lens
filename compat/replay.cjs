'use strict';

// Optional end-to-end checks. All native tools and dependencies must already be installed.
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { isDeepStrictEqual: same } = require('node:util');
const { assess, differs } = require('./report.cjs');
const { profiles } = require('./runner.cjs');
const probes = require('./probes.json');
const results = require('./results.json');

const pointer = path => path.map(part => '/' + String(part).replaceAll('~', '~0').replaceAll('/', '~1')).join('');
const canary = 'PRIVATE_IGNORED';

function check(ok, message) {
  if (!ok) throw Error(message);
}

function cli(label, status, { input = '', paths = [], scope, file = '-', expectedError }) {
  const args = ['bin/id-lens.cjs', '--compare', 'all', '--json',
    ...(scope === undefined ? [] : ['--scope', scope]),
    ...paths.flatMap(path => ['--path', pointer(path)]), file];
  const run = spawnSync(process.execPath, args, {
    cwd: join(__dirname, '..'), input, encoding: 'utf8', windowsHide: true, timeout: 300000
  });
  check(!run.error && !run.signal, label + ' could not run the CLI');
  check(!run.stdout.includes(canary) && !run.stderr.includes(canary), label + ' exposed an unselected field');
  const tool = run.stderr.match(/Could not run (python|go|java|rust)\./)?.[1];
  check(run.status === status, label + ' expected exit ' + status + ', got ' + run.status + (tool ? ' (' + tool + ')' : ''));
  if (status === 2) {
    check(!run.stdout && expectedError && run.stderr.includes(expectedError), label + ' expected ' + expectedError);
    return;
  }
  check(!run.stderr, label + ' produced unexpected diagnostics');
  let report;
  try { report = JSON.parse(run.stdout); }
  catch { throw Error(label + ' did not return a single JSON report'); }
  check(same(Object.keys(report.parsers), profiles), label + ' changed the parser list');
  for (const row of Object.values(report.parsers)) {
    check(typeof row.runtime === 'string' && row.runtime.length, label + ' lacks a runtime name');
    delete row.runtime;
  }
  return report;
}

function replayFixture(slug, selection) {
  const label = slug + (selection.scope ? ' --scope' : ' --path');
  const expected = assess(results.fields[slug], results, slug);
  const actual = cli(label, differs(expected) ? 1 : 0, { ...selection, file: 'cases/' + slug + '.json' });
  for (const id of profiles) {
    delete expected.parsers[id].runtime;
    check(same(actual.parsers[id], expected.parsers[id]), label + ' differs for ' + id);
  }
  check(same(actual, expected), label + ' changed field order, source literals or key count');
}

function replayScopes() {
  // Reuse the recorded native results for precision loss and distinct spellings of 42.
  replayFixture('orders', { scope: '$.orders[*].id' });
  replayFixture('forms', { scope: '$.ids[*]' });

  // Selecting just the second ID removes the collision, but it still rounds at report index 0.
  const file = 'cases/orders.json';
  const single = cli('fixed index', 1, { file, scope: '$.orders[1].id' });
  check(single.sourceKeys === 1 && same(single.fields, [results.fields.orders[1]]), 'Fixed index selected other fields');
  for (const [id, row] of Object.entries(single.parsers)) {
    const loses = id === 'javascript' || id === 'go';
    check(row.keys === 1 && same(row.changed, loses ? [0] : []) &&
      same(row.values, [results[id].cases.orders.values[1]]), id + ' changed precision for a single selected ID');
  }

  // A dotted key is literal, "0" is an object key, and only integer-like elements count.
  const dotted = cli('quoted scope keys', 0, {
    input: '{"a.b":{"0":["0042",1.5,"' + canary + '",42]},"a":{"b":{"0":[9007199254740993]}}}',
    scope: '$["a.b"]["0"][*]'
  });
  check(dotted.sourceKeys === 2 && same(dotted.fields, [
    { path: ['a.b', '0', 0], literal: '"0042"' }, { path: ['a.b', '0', 3], literal: '42' }
  ]), 'Quoted scope keys lost path types, array positions or literals');
  for (const [id, row] of Object.entries(dotted.parsers)) {
    check(row.keys === 2 && same(row.changed, []) && same(row.values.map(v => v.stored), ['0042', '42']),
      id + ' lost digits or reordered scoped fields');
  }

  cli('missing index', 2, { file, scope: '$.orders[2].id', expectedError: 'NO_SCOPE_MATCH' });
  cli('no integer IDs', 2, { file, scope: '$.orders[*].status', expectedError: 'NO_SCOPE_MATCH' });
  cli('invalid scope', 2, { file, scope: '$..id', expectedError: 'INVALID_SCOPE' });
  cli('mixed selection', 2, { file, scope: '$.orders[*].id', paths: probes.orders, expectedError: 'cannot be combined' });
  cli('too many matches', 2, { input: JSON.stringify(Array(257).fill(42)), scope: '$[*]', expectedError: 'FIELD_LIMIT' });
}

function replay() {
  for (const [slug, paths] of Object.entries(probes)) replayFixture(slug, { paths });
  replayScopes();

  // A "0" property and array index 0 must retain different types. Reverse selection order.
  const paths = [['雪/~', '0', 1], ['雪/~', '0', 0]];
  const escaped = cli('escaped pointers', 0, {
    input: '{"雪/~":{"0":[42,"0042"]},"other":987654321,"note":"' + canary + '"}', paths
  });
  check(same(escaped.fields, [{ path: paths[0], literal: '"0042"' }, { path: paths[1], literal: '42' }]),
    'JSON Pointer escaping or selection order changed');
  for (const row of Object.values(escaped.parsers)) {
    check(row.keys === 2 && same(row.values.map(v => v.stored), ['0042', '42']), 'Lost string digits or field order');
  }

  const signed = cli('negative IDs', 1, { input: '[-9007199254740993,-9007199254740992,"-9007199254740993"]' });
  check(signed.sourceKeys === 3, 'Quoted IDs must remain distinct from numbers');
  for (const [id, row] of Object.entries(signed.parsers)) {
    const loses = id === 'javascript' || id === 'go';
    check(row.keys === (loses ? 2 : 3) && same(row.changed, loses ? [0] : []), id + ' changed signed ID behavior');
  }

  // Keep the character count below the limit even when the byte count exceeds it.
  const body = '{"id":42,"note":"雪' + canary + '"}';
  const input = body + ' '.repeat(2 * 1024 * 1024 - Buffer.byteLength(body));
  const full = cli('2 MiB stdin', 0, { input });
  check(same(full.fields, [{ path: ['id'], literal: '42' }]), 'Unexpected fields at the byte limit');
  cli('oversize stdin', 2, { input: input + ' ', expectedError: '2 MiB' });

  const overflow = cli('unselected overflow', 1, { input: '{"id":42,"other":1e400}', paths: [['id']] });
  for (const [id, row] of Object.entries(overflow.parsers)) {
    const rejects = id === 'go' || id === 'rust';
    check(rejects ? row.error === 'number_out_of_range' : row.keys === 1 && row.values[0].stored === '42',
      id + ' changed whole-document overflow behavior');
  }
  const fractional = cli('integral token yielding a fraction', 1, { input: '900719925474090.00' });
  for (const [id, row] of Object.entries(fractional.parsers)) {
    check(same(row.changed, id === 'rust' ? [0] : []), id + ' changed fractional behavior');
  }
  check(fractional.parsers.rust.values[0].stored === '900719925474089.875', 'Rust lost fractional digits');
  console.log('CLI replay passed for %d fixtures and %d parser profiles, including scopes and stdin.',
    Object.keys(probes).length, profiles.length);
}

try { replay(); }
catch (error) {
  // Avoid printing native stderr, input text or local paths.
  console.error('Replay failed. %s', error.message);
  process.exitCode = 1;
}
