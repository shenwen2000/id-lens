'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { run, atPath } = require('../compat/javascript.cjs');
const { verify, originals } = require('../compat/check.cjs');
const results = require('../compat/results.json');

test('the comparison matches raw tokens and the current JavaScript parser', () => {
  verify(results, run());
  assert.throws(() => atPath({}, ['constructor']), /Missing path/);
  const stale = structuredClone(results);
  stale.fields.orders[1].literal = '9007199254740992';
  assert.throws(() => verify(stale), /source tokens changed/);
});

test('equivalent spellings and distinct values can fail in opposite ways', () => {
  const { fields, javascript: js, python: py } = results;
  assert.deepEqual(fields.repeat.map(f => f.literal),
    ['9007199254740993', '9007199254740993.00', '9.007199254740993e15']);
  assert.equal(js.cases.orders.keys, 1);
  assert.equal(py.cases.orders.keys, 2);
  assert.equal(js.cases.repeat.keys, 1);
  assert.equal(py.cases.repeat.keys, 2);
  assert.deepEqual(py.cases.repeat.values.map(v => v.type), ['int', 'float', 'float']);
  assert.deepEqual(py.cases.repeat.values.map(v => v.stored),
    ['9007199254740993', '9007199254740992', '9007199254740992']);
});

test('string identifiers remain distinct across both recorded parsers', () => {
  const strings = originals().strings.map(f => JSON.parse(f.literal));
  assert.deepEqual(strings, ['9007199254740992', '9007199254740993']);
  for (const adapter of [results.javascript, results.python]) {
    assert.equal(adapter.cases.strings.keys, 2);
    assert.deepEqual(adapter.cases.strings.values.map(v => v.stored), strings);
  }
});

test('the comparison preserves exact stored integers, printed values and overflow', () => {
  const js = results.javascript.cases;
  assert.equal(js.uint64.values[1].stored, String(2n ** 64n));
  assert.equal(js.uint64.values[1].display, '18446744073709552000');
  assert.equal(js.boundary.values[2].stored, '1000000000000000128');
  assert.equal(js.boundary.values[2].display, '1000000000000000100');
  for (const adapter of [results.javascript, results.python]) {
    assert.equal(adapter.cases.scientific.values[2].stored, 'Infinity');
  }
});

test('the static comparison includes the exact recorded results', () => {
  const page = fs.readFileSync(join(__dirname, '../docs/compare/index.html'), 'utf8');
  const line = page.split('\n').find(s => s.includes('const results = '));
  assert.deepEqual(JSON.parse(line.trim().slice('const results = '.length, -1)), results);
  assert(!page.includes('__ID_LENS_ICON__'));
  assert(page.includes("connect-src 'none'"));
});
