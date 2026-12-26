'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze, format, quoteUnsafe, limits, ScanError } = require('../extension/analyzer.js');

test('collision points to both unmodified ID tokens', () => {
  const text = '{\r\n  "items": [{"id":9007199254740992},\r\n            {"id":9007199254740993}]}';
  const { stats, findings: [group] } = analyze(text);
  assert.deepEqual(stats, {numbers:2,integers:2,unsafe:2,rounded:1,overflow:0,collisions:1});
  assert.equal(group.value,'9007199254740992');
  assert.equal(group.kind,'collision');
  assert.equal(group.distinct,2);
  assert.deepEqual(group.entries.map(e=>e.change),['unsafe','rounded']);
  assert.deepEqual(group.entries.map(e=>e.path),['$.items[0].id','$.items[1].id']);
  assert.deepEqual(group.entries.map(e=>e.line),[2,3]);
  for (const e of group.entries) {
    assert.equal(e.raw,text.slice(e.start,e.end));
    assert.equal(e.column,text.split('\r\n')[e.line-1].indexOf(e.raw)+1);
  }
});

test('duplicate IDs and equivalent spellings do not create collisions', () => {
  const text = '[9007199254740993,9007199254740993.00,9.007199254740993e+015,900719925474099300e-2]';
  const group = analyze(text).findings[0];
  assert.equal(group.distinct,1);
  assert.equal(group.entries.length,4);
  assert.equal(group.kind,'rounded');
  const mix = analyze(text.slice(0,-1)+',9007199254740992]').findings[0];
  assert.equal(mix.second,4);
  assert.equal(mix.distinct,2);
});

test('quoted numbers, safe boundaries, zero and non-integral decimals are excluded', () => {
  const text = '[-9007199254740991,9007199254740991,-0,1.000,1e-1,1e-700,0e500,9007199254740993.1,"9007199254740993",false,null]';
  const {stats,findings} = analyze(text);
  assert.equal(stats.numbers,8);
  assert.equal(stats.integers,5);
  assert.equal(findings.length,0);
  assert.equal(quoteUnsafe(text),text);
});

test('stored integer and shortest decimal output can both differ from the input', () => {
  const rounded = analyze('730027840032501799').findings[0];
  assert.equal(rounded.kind,'rounded');
  assert.equal(rounded.stored,'730027840032501760');
  assert.equal(rounded.value,'730027840032501800');
  assert.equal(analyze('1000000000000000128').findings[0].kind,'display');
  assert.equal(analyze('-9007199254740992').findings[0].kind,'unsafe');
});

test('negative IDs and overflow keep their sign and are grouped separately', () => {
  const {findings,stats}=analyze('[-9007199254740993,-9007199254740992,1e400,-1e400,2e400,9e999999999999999999999]');
  assert.equal(stats.collisions,2);
  assert.equal(stats.overflow,4);
  assert.deepEqual(findings.map(f=>f.value),['-9007199254740992','Infinity','-Infinity']);
  assert.equal(findings[1].stored,null);
  assert.equal(findings[1].distinct,3);
  assert.equal(findings[2].kind,'overflow');
});

test('escaped keys, punctuation, prototype names and strings containing JSON', () => {
  const text = String.raw`{"a.b":[{"\u0069d":9007199254740992}],"__proto__":{"\"":9007199254740993},"txt":"\"id\":730027840032501799","雪":-9007199254740993}`;
  const {findings} = analyze(text);
  assert.deepEqual(findings.flatMap(f=>f.entries.map(e=>e.path)),
    ['$["a.b"][0].id','$.__proto__["\\""]','$["雪"]']);
  assert(!quoteUnsafe(text).includes('"730027840032501799"'));
});

test('format changes whitespace only and quoting preserves all other tokens', () => {
  const text = '\ufeff{ "a": [1.000, -0,9007199254740993],\r\n "id":"\\u0030","x":9.99e25,"empty":{} }';
  const expected = text.replace('9007199254740993','"9007199254740993"').replace('9.99e25','"9.99e25"');
  assert.equal(quoteUnsafe(text),expected);
  const pretty = format(text);
  assert.equal(format(pretty),pretty);
  assert.equal(quoteUnsafe(pretty),format(expected));
  assert(pretty.includes('1.000'));
  assert(pretty.includes('\\u0030'));
  assert(pretty.includes('9007199254740993'));
  assert.equal(quoteUnsafe(quoteUnsafe(text)),expected);
});

test('invalid JSON and duplicate keys fail without partial results', () => {
  for (const source of ['','01','1.','1e+','[1 2]','{"a" 1}','{"b":1,}','[true,]','true false',
    'undefined','-','NaN','[}','"a\nb"','"\\"','"\\u999q"','[1,/*x*/2]','"\\z"','1 2','{','[','{"foo":']) {
    assert.throws(()=>JSON.parse(source));
    assert.throws(()=>analyze(source),ScanError,source);
  }
  assert.throws(()=>analyze('{\n "id":1,\n "\\u0069d":2}'),{code:'DUPLICATE_KEY',line:3,column:2});
  assert.throws(()=>analyze({id:1}),TypeError);
});

test('size, token, path, numeric, depth and finding limits fail explicitly', () => {
  for (const [source,code] of [
    [' '.repeat(limits.chars+1),'INPUT_LIMIT'],
    ['9'.repeat(limits.numberLength+1),'NUMBER_LIMIT'],
    ['['.repeat(limits.depth+1)+'0'+']'.repeat(limits.depth+1),'DEPTH_LIMIT'],
    ['['+'0,'.repeat(limits.tokens/2)+'0]','TOKEN_LIMIT'],
    ['{"'+'x'.repeat(limits.pathLength)+'":2}','PATH_LIMIT'],
    ['['+'9007199254740992,'.repeat(limits.unsafe)+'0,9007199254740993]','UNSAFE_LIMIT']
  ]) assert.throws(()=>analyze(source),{code});
});

test('generated signed values agree with independent BigInt checks around powers of two', () => {
  for (const power of [51,52,53,54,55,57,61,62,63,64,100]) {
    for (const sign of [-1n,1n]) {
      const values=Array.from({length:101},(_,i)=>sign*((1n<<BigInt(power))+BigInt(i-50)));
      const raw='['+values.join(',')+']';
      const report=analyze(raw);
      const unsafe=values.filter(v=>!Number.isSafeInteger(Number(v)));
      const outputs=new Map();
      for(const v of unsafe) outputs.set(Number(v),(outputs.get(Number(v))||0)+1);
      assert.equal(report.stats.unsafe,unsafe.length);
      assert.equal(report.stats.rounded,unsafe.filter(v=>BigInt(Number(v))!==v).length);
      assert.equal(report.stats.collisions,[...outputs.values()].filter(n=>n>1).length);
      assert.deepEqual(JSON.parse(quoteUnsafe(raw)).map(BigInt),values);
    }
  }
});
