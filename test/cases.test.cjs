'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { analyze, quoteUnsafe, format } = require('../extension/analyzer.js');
const catalog = require('../cases/catalog.json');
const dir = join(__dirname, '..', 'cases');
const generated = fs.readFileSync(join(__dirname,'../extension/cases.js'),'utf8');
const bundled = JSON.parse(generated.slice(generated.indexOf('['),generated.lastIndexOf(']')+1));

test('each slug has a single raw fixture and a bundled example', () => {
  const names = catalog.map(item=>item.slug+'.json');
  assert.deepEqual(names.sort(), fs.readdirSync(dir).filter(name=>name.endsWith('.json') && name!=='catalog.json').sort());
  assert.equal(bundled.length, catalog.length);
  assert.equal(new Set(names).size, names.length);
});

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
