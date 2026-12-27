'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  analyze, diff, format, integerFields, integerIdentity, limits, quoteUnsafe,
  ScanError, scopeForPath, validateScope
} = require('../extension/analyzer.js');

const orders = '\ufeff{\r\n  "orders":[{"id":9007199254740992,"other":9007199254740993},\r\n' +
  '            {"id":9007199254740993}],"cursor":1e400}';
const ids = { scope: '$.orders[*].id' };
const values = (text, scope) => integerFields(text, [], { scope }).map(f => f.literal);

test('scoped collisions and token highlights use original coordinates and exclude unrelated IDs', () => {
  const all = analyze(orders, { tokens: true });
  const { stats, findings, tokens } = analyze(orders, { ...ids, tokens: true });
  assert.deepEqual(stats, { numbers: 2, integers: 2, unsafe: 2, rounded: 1, overflow: 0, collisions: 1 });
  assert.equal(findings.length, 1);
  const [{ kind, entries, second }] = findings;
  assert.equal(kind, 'collision');
  assert.equal(second, 1);
  assert.deepEqual(entries.map(e => e.path), ['$.orders[0].id', '$.orders[1].id']);
  assert.deepEqual(entries.map(e => e.line), [2, 3]);
  for (const e of entries) assert.equal(orders.slice(e.start, e.end), e.raw);
  const spans = list => list.map(({ type, start, end }) => [type, start, end]);
  assert.deepEqual(spans(tokens), spans(all.tokens));
  assert.deepEqual(tokens.filter(t => t.change).map(t => t.start), entries.map(e => e.start));
  const one = analyze(orders, { scope: '$.orders[1].id' });
  assert.equal(one.stats.collisions, 0);
  assert.equal(one.findings[0].kind, 'rounded');
});

test('root, array wildcard, exact index and numeric object key have different meanings', () => {
  const raw = '{"rows":[{"0":1},[2,3],{"*":4},[[5]],6],"other":[[7]]}';
  assert.deepEqual(values('42', '$'), ['42']);
  assert.deepEqual(values(raw, '$'), []);
  assert.deepEqual(values(raw, '$.rows[*]'), ['6']);
  assert.deepEqual(values(raw, '$.rows[*][*]'), ['2', '3']);
  assert.deepEqual(values(raw, '$.rows[*][*][0]'), ['5']);
  assert.deepEqual(values(raw, '$["rows"][1][0]'), ['2']);
  assert.deepEqual(values(raw, '$.rows[*]["0"]'), ['1']);
  assert.deepEqual(values(raw, '$.rows[*]["*"]'), ['4']);
  assert.deepEqual(values(raw, '$.rows[0][0]'), []);
});

test('generalizes only real indexes in paths containing quotes, escapes, bidi and brackets', () => {
  const name = 'a[3]["b"][*].雪\n\u202e';
  const raw = '{"__proto__":[{' + JSON.stringify(name) + ':[[9007199254740993]]}]}';
  const path = analyze(raw).findings[0].entries[0].path;
  const scope = scopeForPath(path);
  assert.equal(scope, '$.__proto__[*]["a[3][\\"b\\"][*].雪\\n\\u202e"][*][*]');
  assert.equal(validateScope(scope), undefined);
  assert.deepEqual(integerFields(raw, [], { scope })[0].path, ['__proto__', 0, name, 0, 0]);
  assert.deepEqual(values('{"":{"\\u0069d":7}}', '$[""]["\\u0069d"]'), ['7']);
  assert.deepEqual(values('{"é":9,"e\\u0301":10}', '$["é"]'), ['9']);
  assert.equal(scopeForPath('$["items"][12]["\\u0069d"]'), '$["items"][*]["\\u0069d"]');
  assert.equal(scopeForPath('$'), '$');
});

test('rejects unsupported syntax with a selector location and no partial matches', () => {
  for (const scope of [undefined, false, null, 0, [], {}, '', 'id', ' $.id', '$.id ', '$.0', '$.',
    '$..id', '$.*', '$[-1]', '$[+1]', '$[01]', '$[1.0]', '$[1e2]', '$[9007199254740992]',
    '$[0:1]', '$[0,1]', '$[]', '$[ * ]', "$['id']", '$["\\x41"]', '$["a\nb"]', '$["id"]()',
    '$[?(@.id)]', '$.constructor.constructor("x")()', '$[globalThis.name]']) {
    assert.throws(() => validateScope(scope), { name: 'ScanError', code: 'INVALID_SCOPE' });
  }
  const scope = '$.items[01]';
  for (const run of [
    () => analyze('{}', { scope }), () => quoteUnsafe('{}', { scope }),
    () => diff('{}', '{}', { scope }), () => integerFields('{}', [], { scope }), () => scopeForPath(scope)
  ]) {
    assert.throws(run, error => error instanceof ScanError && error.code === 'INVALID_SCOPE' &&
      error.offset === 9 && error.line === 1 && error.column === 10 && !error.side);
  }
  assert.throws(() => validateScope('$' + '[*]'.repeat(limits.depth + 1)), { code: 'INVALID_SCOPE' });
  assert.throws(() => validateScope('$.' + 'a'.repeat(limits.pathLength)), { code: 'INVALID_SCOPE' });
  assert.equal(validateScope('$' + '[0]'.repeat(limits.depth)), undefined);
});

test('quoteUnsafe inserts quotes only around selected tokens and can require a numeric match', () => {
  const out = orders.replace(/"id":(\d+)/g, '"id":"$1"');
  assert.equal(quoteUnsafe(orders, ids), out);
  assert.equal(quoteUnsafe(out, ids), out);
  assert.equal(quoteUnsafe(out, { requireMatch: true }), quoteUnsafe(out));
  assert.throws(() => quoteUnsafe(out, { ...ids, requireMatch: true }), { code: 'NO_SCOPE_MATCH' });
  const fractional = '{"orders":[{"id":1.2},{"id":"007"}]}';
  const { stats } = analyze(fractional, ids);
  assert.equal(stats.numbers, 1);
  assert.equal(stats.integers, 0);
  assert.equal(quoteUnsafe(fractional, { ...ids, requireMatch: true }), fractional);
  assert.equal(analyze('{"id":2}', ids).stats.numbers, 0);
});

test('scoped diff matches complete paths in both directions while keeping values redacted', () => {
  const before = '{"orders":[{"id":9007199254740993},{"id":7},{"id":"007"},{}],"cursor":99}';
  const after = '{"cursor":100,"orders":[{"id":9007199254740992},{"id":"private"},{},{"id":1}]}';
  const { stats, changes } = diff(before, after, ids);
  assert.equal(stats.compared, 4);
  assert.deepEqual(changes.map(c => c.kind), ['rounded', 'type', 'removed', 'added']);
  assert.equal(changes[1].after.raw, null);
  assert.equal(changes[2].before.raw, '"007"');
  assert.equal(changes[3].path, '$.orders[3].id');
  assert.deepEqual(diff(before, after, { scope: '$.orders[*]' }).changes, []);
  assert.equal(diff(before, after, { scope: '$.unknown' }).stats.compared, 0);
  assert.equal(diff('{"0":3}', '[4]', { scope: '$[0]' }).changes[0].kind, 'added');
  assert.equal(diff('{"0":3}', '[4]', { scope: '$["0"]' }).changes[0].kind, 'removed');
});

test('scope bounds field and change results separately from unselected inputs', () => {
  const raw = '{"orders":[' + '{"id":"001","other":123},'.repeat(limits.fields - 1) + '{"id":2}]}';
  const fields = integerFields(raw, [], ids);
  assert.equal(fields.length, limits.fields);
  assert.equal(fields[0].key, 's:001');
  assert.equal(fields.at(-1).key, 'n:2e0');
  assert.throws(() => integerFields(raw.replace(']}', ',{"id":3}]}'), [], ids), { code: 'FIELD_LIMIT' });
  assert.throws(() => integerFields(raw, ['/orders/0/id'], ids), { code: 'INVALID_SCOPE' });
  const array = n => '[' + (n + ',').repeat(limits.changes) + n + ']';
  assert.equal(diff(array(1), array(2), { scope: '$[42]' }).changes.length, 1);
  assert.throws(() => diff(array(1), array(2), { scope: '$[*]' }), { code: 'CHANGE_LIMIT' });
});

test('unmatched branches still undergo syntax, duplicate, unsafe and path budget checks', () => {
  for (const [raw, code] of [
    ['{"orders":[],"x":1,"\\u0078":2}', 'DUPLICATE_KEY'],
    ['{"orders":[],"x":[1,]}', 'TRAILING_COMMA'],
    ['{"x":' + '9'.repeat(limits.numberLength + 1) + '}', 'NUMBER_LIMIT'],
    ['[' + '1e400,'.repeat(limits.unsafe) + '1e400]', 'UNSAFE_LIMIT']
  ]) {
    assert.throws(() => analyze(raw, ids), { code });
    assert.throws(() => quoteUnsafe(raw, ids), { code });
    assert.throws(() => integerFields(raw, [], ids), { code });
    assert.throws(() => diff('{}', raw, ids), { code, side: 'after' });
  }
  const long = '{"' + 'x'.repeat(4096) + '":[' + '1e400,'.repeat(1024) + '0]}';
  assert.throws(() => analyze(long, ids), { code: 'PATH_LIMIT' });
  assert.throws(() => diff(long, '{}', ids), e => e.code === 'PATH_LIMIT' && e.side === 'before' && e.offset > 0);
});

test('integerIdentity validates a single exact integer token without a Number round trip', () => {
  assert.equal(integerIdentity('-0.0e+50'), '0');
  assert.equal(integerIdentity('9.007199254740993e15'), integerIdentity('9007199254740993'));
  assert.notEqual(integerIdentity('9007199254740992'), integerIdentity('9007199254740993'));
  const exp = '9'.repeat(1000);
  assert.equal(integerIdentity('-10e' + exp), '-1e1' + '0'.repeat(1000));
  for (const raw of [null, 42, '', '01', '42 ', '42\n', '+1', '2e', '1.0.0', '1e-999', '0.1',
    '9007199254740992.01', '"7"', '[4]', 'Infinity']) {
    assert.throws(() => integerIdentity(raw), { code: 'BAD_NUMBER' });
  }
  assert.throws(() => integerIdentity('9'.repeat(limits.numberLength + 1)), { code: 'NUMBER_LIMIT' });
});

test('an omitted scope preserves every existing public operation', () => {
  const options = { scope: undefined };
  assert.deepEqual(analyze(orders, options), analyze(orders));
  assert.equal(quoteUnsafe(orders, options), quoteUnsafe(orders));
  assert.deepEqual(diff(orders, format(orders), options), diff(orders, format(orders)));
  assert.deepEqual(integerFields(orders, ['/cursor'], options), integerFields(orders, ['/cursor']));
});
