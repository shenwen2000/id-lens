'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { diff, analyze, format, quoteUnsafe, ScanError, limits } = require('../extension/analyzer.js');

const kinds = (a, b) => diff(a, b).changes.map(row => [row.path, row.kind]);

test('counts the union of integer paths in source order, then new paths in after order', () => {
  const a = '{"z":true,"a":9007199254740993,"9":1,"2":2,"large":1e400,"ok":0,"note":"old"}';
  const b = '{"added":"0008","2":3,"ok":0.0,"large":null,"a":9007199254740992,"z":4,"n":8,"note":"new"}';
  const { stats, changes } = diff(a, b);
  assert.deepEqual(stats, {
    compared: 8, changes: 7, rounded: 1, overflow: 1, type: 1, changed: 1, removed: 1, added: 2
  });
  assert.deepEqual(changes.map(e => [e.path, e.kind]), [
    ['$.z', 'type'], ['$.a', 'rounded'], ['$["9"]', 'removed'], ['$["2"]', 'changed'],
    ['$.large', 'overflow'], ['$.added', 'added'], ['$.n', 'added']
  ]);
  assert.deepEqual(changes[0].before, { type: 'boolean', raw: 'true', line: 1, column: 6, start: 5, end: 9 });
  assert.equal(changes[2].after, null);
  assert.equal(changes[4].after.type, 'null');
  assert.equal(changes[4].after.raw, 'null');
  assert.equal(changes[5].before, null);
  assert.equal(changes[5].after.raw, '"0008"');
});

test('ignores JSON layout, decoded key spelling, numeric notation and non-integer fields', () => {
  const a = '{"id":9.007199254740993e15,"n":-0,"a":[10.00,"\\u0030\\u0031"],"secret":"A","f":0.5}';
  const b = '{"f":1.2,"n":0e-320,"a":[100e-1,"01"],"secret":"B","\\u0069d":9007199254740993}';
  assert.deepEqual(diff(a, format(b)), {
    stats: { compared: 4, changes: 0, rounded: 0, overflow: 0, type: 0, changed: 0, removed: 0, added: 0 },
    changes: []
  });
  const noIds = diff('[null,"+1",true,1.1," 42","1e2","3.0"]', '["abc",0.1,false,2.2,[],{},null]');
  assert.equal(noIds.stats.compared, 0);
  assert.deepEqual(noIds.changes, []);
});

test('rounding requires the actual reserialized decimal and cannot be inferred from nearby digits', () => {
  const a = '[730027840032501799,730027840032501799,1000000000000000128,-9007199254740993,7,1e23]';
  const b = '[730027840032501760,730027840032501800,1000000000000000100,-900719925474099200e-2,8,1.0e23]';
  assert.deepEqual(kinds(a, b), [
    ['$[0]', 'changed'], ['$[1]', 'rounded'], ['$[2]', 'rounded'], ['$[3]', 'rounded'], ['$[4]', 'changed']
  ]);
  assert.deepEqual(kinds('9007199254740992', '9007199254740993'), [['$', 'changed']]);
  assert.deepEqual(kinds('9007199254740993', '"9007199254740992"'), [['$', 'type']]);
  assert.deepEqual(kinds('9007199254740993', '9.007199254740993e15'), []);
});

test('fractions becoming integers are changes even when JS already rounded them to integers', () => {
  const a = '[1.00000000000000001,1e-99999,0.1,1,9007199254740992.5]';
  const b = '[1,0,0.2,1.00000000000000001,9007199254740992]';
  assert.deepEqual(kinds(a, b), [
    ['$[0]', 'changed'], ['$[1]', 'changed'], ['$[3]', 'changed'], ['$[4]', 'changed']
  ]);
});

test('huge exponents are compared exactly without expansion, overflow only matches null', () => {
  const huge = '9'.repeat(1000);
  const next = '1' + '0'.repeat(1000);
  assert.deepEqual(kinds('10e' + huge, '1e' + next), []);
  assert.deepEqual(kinds('1e' + huge, '2e' + huge), [['$', 'changed']]);
  assert.deepEqual(kinds('-1e' + huge, 'null'), [['$', 'overflow']]);
  assert.deepEqual(kinds('1e-' + huge, 'null'), []);
  assert.deepEqual(kinds('1e400', '"null"'), [['$', 'type']]);
  assert.deepEqual(kinds('1e400', '0'), [['$', 'changed']]);
  assert.deepEqual(kinds('null', '1e400'), [['$', 'type']]);
  assert.deepEqual(kinds('0e' + huge, 'null'), [['$', 'type']]);
});

test('strings keep leading zeros and signs, decode escapes and expose the exact source token', () => {
  const a = '["-0","001","-007","007","\\u0031","\\u002d\\u0030\\u0031","999999999999999999999999"]';
  const b = '["0","1","007",7,"1","-02","999999999999999999999998"]';
  assert.deepEqual(kinds(a, b), [
    ['$[0]', 'changed'], ['$[1]', 'changed'], ['$[2]', 'changed'],
    ['$[3]', 'type'], ['$[5]', 'changed'], ['$[6]', 'changed']
  ]);
  assert.equal(diff(a,b).changes[4].before.raw, '"\\u002d\\u0030\\u0031"');
  assert.deepEqual(kinds('"1"', '1'), [['$', 'type']]);
  assert.deepEqual(kinds('1', '"1"'), [['$', 'type']]);
});

test('redacts strings and containers, preserves complete spans and compares their children separately', () => {
  const a = '{"a":{"id":3,"label":"private"},"b":1,"c":"private","d":"42","e":"private"}';
  const b = '{"a":4,"b":["private",5],"c":0,"d":"private","e":"00"}';
  const report = diff(a, b);
  assert.deepEqual(report.changes.map(row => [row.path, row.kind]), [
    ['$.a','type'], ['$.a.id','removed'], ['$.b','type'], ['$.c','type'],
    ['$.d','changed'], ['$.e','changed'], ['$.b[1]','added']
  ]);
  const { changes } = report;
  for (const span of [changes[0].before, changes[2].after, changes[3].before, changes[4].after, changes[5].before]) {
    assert.equal(span.raw, null);
  }
  assert.equal(changes[0].before.type, 'object');
  assert.equal(changes[2].after.type, 'array');
  assert.equal(a.slice(changes[0].before.start, changes[0].before.end), '{"id":3,"label":"private"}');
  assert.equal(b.slice(changes[2].after.start, changes[2].after.end), '["private",5]');
  assert(!JSON.stringify(report).includes('private'));
});

test('array positions, numeric keys, escaped names, bidi controls and prototype names cannot alias', () => {
  const a = '{"a.b":[1,2],"a":{"b":{"0":9}},"__proto__":1,"constructor":2,"\\u202E":7,"":2}';
  const b = '{"\\u0061.b":[2,1],"a":{"b":[9]},"__proto__":2,"constructor":3,"\\u202E":8,"":4}';
  assert.deepEqual(kinds(a, b), [
    ['$["a.b"][0]', 'changed'], ['$["a.b"][1]', 'changed'], ['$.a.b["0"]', 'removed'],
    ['$.__proto__', 'changed'], ['$.constructor', 'changed'], ['$["\\u202e"]', 'changed'],
    ['$[""]', 'changed'], ['$.a.b[0]', 'added']
  ]);
});

test('positions use UTF-16 offsets for BOM, Unicode, tabs and mixed newline sequences', () => {
  const a = '\ufeff{\r\n\t"🌊": 123,\r"x":\n"12"}';
  const b = '{"x":1,"🌊": "123"}';
  const { changes } = diff(a,b);
  assert.deepEqual(changes.map(e => [e.before.line, e.before.column, e.after.line, e.after.column]),
    [[2, 8, 1, 14], [4, 1, 1, 6]]);
  for (const { before, after } of changes) {
    assert.equal(a.slice(before.start, before.end), before.raw);
    assert.equal(b.slice(after.start, after.end), after.raw);
  }
});

test('malformed documents and limits fail with the correct side, code and location', () => {
  const duplicate = '{\n"id":1,\n"\\u0069d":2}';
  for (const [input, code] of [
    [duplicate, 'DUPLICATE_KEY'], ['[1,]', 'TRAILING_COMMA'], ['01', 'BAD_NUMBER'],
    [' '.repeat(limits.chars + 1), 'INPUT_LIMIT'], ['9'.repeat(limits.numberLength + 1), 'NUMBER_LIMIT'],
    ['['.repeat(limits.depth + 1) + '1' + ']'.repeat(limits.depth + 1), 'DEPTH_LIMIT'],
    ['{"' + 'x'.repeat(limits.pathLength) + '":true}', 'PATH_LIMIT'],
    ['[' + '9007199254740993,'.repeat(limits.unsafe) + '9007199254740993]', 'UNSAFE_LIMIT']
  ]) {
    for (const side of ['before', 'after']) {
      assert.throws(() => side === 'before' ? diff(input, '{}') : diff('{}', input), error => {
        assert(error instanceof ScanError);
        assert.equal(error.side, side);
        assert.equal(error.code, code);
        if (input === duplicate) assert.deepEqual([error.line, error.column], [3, 1]);
        return true;
      });
    }
  }
  assert.throws(() => diff(duplicate, '[}'), { code: 'DUPLICATE_KEY', side: 'before' });
  assert.throws(() => diff({}, '0'), TypeError);
  assert.throws(() => diff('0', null), TypeError);
});

test('bounds the union of indexed path lengths even for unrelated strings', () => {
  const payload = name => '{"' + name.repeat(4096) + '":[' + '"x",'.repeat(699) + 'null]}';
  const a = payload('x'), b = payload('y');
  assert.equal(diff(a,a).stats.compared, 0);
  assert.throws(() => diff(a,b), { code: 'PATH_LIMIT', side: 'after' });
  assert.throws(() => diff(a.replace('null', '"x",'.repeat(700) + 'null'), '{}'),
    { code: 'PATH_LIMIT', side: 'before' });
});

test('caps returned changes without limiting the number of unchanged comparisons', () => {
  const atLimit = '[' + '0,'.repeat(limits.changes - 1) + '0]';
  const over = '[0,' + atLimit.slice(1);
  assert.equal(diff('[]', atLimit).changes.length, limits.changes);
  assert.equal(diff(over, over).stats.compared, limits.changes + 1);
  assert.throws(() => diff('[]', over), { code: 'CHANGE_LIMIT', side: 'after' });
  assert.throws(() => diff(over, '[]'), { code: 'CHANGE_LIMIT', side: 'before' });
});

test('compares native JSON round trips and quoting across signed 64-bit boundaries', () => {
  const values = [];
  for (let power = 52n; power <= 64n; power++) {
    for (let delta = -12n; delta <= 12n; delta++) {
      const n = (1n << power) + delta;
      values.push(n, -n);
    }
  }
  const raw = '[' + values.join(',') + ']';
  const written = JSON.stringify(JSON.parse(raw));
  const expected = values.flatMap((n, i) => String(n) === String(Number(n)) ? [] : ['$[' + i + ']']);
  const report = diff(raw, written);
  assert.equal(report.stats.compared, values.length);
  assert.deepEqual(report.changes.map(row => row.path), expected);
  assert.equal(report.stats.rounded, expected.length);
  assert.equal(diff(written, written).stats.changes, 0);
  assert.equal(diff(raw, quoteUnsafe(raw)).stats.type, analyze(raw).stats.unsafe);
});
