'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { integerFields, limits } = require('../extension/analyzer.js');

test('collects integer leaves in source order with original tokens and separate string keys', () => {
  const raw = '{"z":-0,"2":[42,42.0,4.2e1,"42","\\u003042"],"a":"-01"}';
  assert.deepEqual(integerFields(raw), [
    { path: ['z'], literal: '-0', key: 'n:0' },
    { path: ['2', 0], literal: '42', key: 'n:42e0' },
    { path: ['2', 1], literal: '42.0', key: 'n:42e0' },
    { path: ['2', 2], literal: '4.2e1', key: 'n:42e0' },
    { path: ['2', 3], literal: '"42"', key: 's:42' },
    { path: ['2', 4], literal: '"\\u003042"', key: 's:042' },
    { path: ['a'], literal: '"-01"', key: 's:-01' }
  ]);
  assert.deepEqual(integerFields('[true,null,{},0.1,"+1","1e2","３","7\\n","private"]'), []);
});

test('decides integrality before float conversion and never expands huge exponents', () => {
  const huge = '9'.repeat(1000);
  const next = '1' + '0'.repeat(1000);
  const raw = '[9007199254740993,9.007199254740993e15,9007199254740992,1.00000000000000001,' +
    '1e-' + huge + ',-10e' + huge + ',-1e' + next + ',0e-' + huge + ']';
  const fields = integerFields(raw);
  assert.deepEqual(fields.map(f => f.path[0]), [0, 1, 2, 5, 6, 7]);
  assert.equal(fields[0].key, fields[1].key);
  assert.notEqual(fields[0].key, fields[2].key);
  assert.equal(fields[3].key, fields[4].key);
  assert.equal(fields[5].key, 'n:0');
});

test('decodes JSON Pointer escapes exactly once and preserves requested order and path types', () => {
  const raw = '{"":1,"~1":2,"/":3,"0":4,"a":[5],"a/0":6,"__proto__":7,"unrelated":123}';
  const fields = integerFields(raw, ['/~01', '/~1', '/0', '/a/0', '/a~10', '/__proto__', '/']);
  assert.deepEqual(fields.map(f => f.path), [['~1'], ['/'], ['0'], ['a', 0], ['a/0'], ['__proto__'], ['']]);
  assert.deepEqual(fields.map(f => f.literal), ['2', '3', '4', '5', '6', '7', '1']);
  assert.deepEqual(integerFields('7', ['']), [{ path: [], literal: '7', key: 'n:7e0' }]);
});

test('matches Unicode keys without normalization and rejects ambiguous unpaired surrogates', () => {
  const raw = '{"\\ud83d\\ude80":1,"e\\u0301":2,"\\u00e9":3}';
  assert.deepEqual(integerFields(raw, ['/é', '/🚀', '/e\u0301']).map(f => f.literal), ['3', '1', '2']);
  assert.throws(() => integerFields('{"id":1,"\\ud800":2}', ['/id']), { code: 'INVALID_PATH_UNICODE' });
  assert.throws(() => integerFields('1', ['/\udfff']), { code: 'INVALID_POINTER' });
});

test('rejects invalid or unresolved selectors without returning partial matches', () => {
  for (const bad of [null, '/x', [1], new Array(1), ['#/x'], ['x'], ['/~'], ['/~2']]) {
    assert.throws(() => integerFields('1', bad), { code: 'INVALID_POINTER' });
  }
  assert.throws(() => integerFields('1', ['', '']), { code: 'DUPLICATE_POINTER' });
  const raw = '{"id":1,"a":[2,0.5,"private"]}';
  for (const p of ['', '/a', '/a/1', '/a/2', '/a/00', '/a/-', '/a/%30', '/id/x', '/toString']) {
    assert.throws(() => integerFields(raw, ['/id', p]), { code: 'EXPECTED_INTEGER_AT_POINTER' });
  }
});

test('validates the entire document even after every requested field has matched', () => {
  assert.throws(() => integerFields('{"id":1,\n"x":2,\n"\\u0078":3}', ['/id']),
    { code: 'DUPLICATE_KEY', line: 3, column: 1 });
  assert.throws(() => integerFields('{"id":1} {}', ['/id']), { code: 'EXTRA_TEXT' });
  const raw = '{"id":1,"extra":[' + '1e400,'.repeat(limits.unsafe) + '1e400]}';
  assert.throws(() => integerFields(raw, ['/id']), { code: 'UNSAFE_LIMIT' });
});

test('bounds the selected fields while allowing a narrow query under a long shared key', () => {
  const prefix = '~'.repeat(4000);
  const rows = Array.from({ length: 2048 }, (_, id) => ({ id, other: 0 }));
  const raw = JSON.stringify({ [prefix]: rows });
  const pointers = Array.from({ length: limits.fields }, (_, i) =>
    '/' + '~0'.repeat(prefix.length) + '/' + (rows.length - i - 1) + '/id');
  const selected = integerFields(raw, pointers);
  assert.equal(selected.length, limits.fields);
  selected.forEach(({ path, literal }, i) => {
    const index = rows.length - i - 1;
    assert.deepEqual(path, [prefix, index, 'id']);
    assert.equal(literal, String(index));
  });
  assert.equal(integerFields(JSON.stringify(rows.slice(0, limits.fields / 2))).length, limits.fields);
  assert.throws(() => integerFields(raw), { code: 'FIELD_LIMIT' });
  assert.throws(() => integerFields(raw, [...pointers, '/extra']), { code: 'FIELD_LIMIT' });
});

test('bounds selector depth and length independently of the source document', () => {
  const nested = '['.repeat(limits.depth) + '1' + ']'.repeat(limits.depth);
  assert.equal(integerFields(nested, ['/0'.repeat(limits.depth)])[0].path.length, limits.depth);
  assert.throws(() => integerFields('1', ['/'.repeat(limits.depth + 1)]), { code: 'DEPTH_LIMIT' });
  assert.throws(() => integerFields('1', ['/' + '~0'.repeat(limits.pathLength)]), { code: 'PATH_LIMIT' });
});
