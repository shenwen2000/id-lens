'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { analyze, quoteUnsafe, format, diff } = require('../extension/analyzer.js');
const catalog = require('../cases/catalog.json');
const dir = join(__dirname, '..', 'cases');
const pairs = require('../cases/after/catalog.json');
require('../extension/cases.js');
const { IDCases: bundled, IDDiffCases: comparisons } = globalThis;

test('each slug has a single raw fixture and a bundled example', () => {
  const names = catalog.map(item=>item.slug+'.json');
  assert.deepEqual(names.sort(), fs.readdirSync(dir).filter(name=>name.endsWith('.json') && name!=='catalog.json').sort());
  assert.equal(bundled.length, catalog.length);
  assert.equal(new Set(names).size, names.length);
});

test('every comparison is linked to reviewed source files and all change kinds are covered', () => {
  const names = pairs.map(p => p.slug);
  assert.equal(new Set(names).size, pairs.length);
  assert.deepEqual(comparisons.map(p => p.slug), names);
  const fixtures = subdir => fs.readdirSync(join(dir,subdir))
    .filter(name => name.endsWith('.json') && name !== 'catalog.json').sort();
  assert.deepEqual(fixtures('after'), names.map(slug => slug+'.json').sort());
  assert.deepEqual(fixtures('before'), pairs.filter(p=>!p.fromInspector).map(p=>p.slug+'.json').sort());
  assert.deepEqual([...new Set(pairs.flatMap(p => p.expected.map(x => x[1])))].sort(),
    ['added','changed','overflow','removed','rounded','type']);
});

for (const [index, pair] of pairs.entries()) {
  test('before and after / '+pair.slug, () => {
    const { slug,en,zh,fromInspector,roundTrip,compared,expected } = pair;
    const before = fs.readFileSync(join(dir,fromInspector ? '' : 'before',slug+'.json'),'utf8').trim();
    const after = fs.readFileSync(join(dir,'after',slug+'.json'),'utf8').trim();
    assert.deepEqual(comparisons[index], {slug,en,zh,before,after});
    if (roundTrip) assert.equal(after, JSON.stringify(JSON.parse(before),null,2));
    const { stats,changes } = diff(before,after);
    assert.equal(stats.compared,compared);
    assert.equal(stats.changes,expected.length);
    assert.deepEqual(changes.map(c => [c.path,c.kind]),expected);
    for (const item of changes) {
      for (const [side,text] of [['before',before],['after',after]]) {
        const token = item[side];
        if (token?.raw != null) assert.equal(text.slice(token.start,token.end),token.raw);
      }
    }
  });
}

for (const [index, sample] of catalog.entries()) {
  test('case / '+sample.slug, () => {
    const {slug,en,zh,unsafe,collisions,kinds} = sample;
    const raw = fs.readFileSync(join(dir,slug+'.json'),'utf8').trim();
    assert.deepEqual(bundled[index], {slug,en,zh,raw});
    for (const text of [raw,format(raw)]) {
      const {stats,findings} = analyze(text);
      assert.equal(stats.unsafe,unsafe);
      assert.equal(stats.collisions,collisions);
      assert.deepEqual(findings.map(g=>g.kind),kinds);
      for (const group of findings) {
        for (const value of group.entries) {
          assert.equal(String(JSON.parse(text.slice(value.start,value.end))),group.value);
        }
      }
      assert.equal(analyze(quoteUnsafe(text)).stats.unsafe,0);
    }
  });
}
