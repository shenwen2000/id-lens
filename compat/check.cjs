'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { join } = require('node:path');
const { run, atPath } = require('./javascript.cjs');
const probes = require('./probes.json');
const catalog = require('../cases/catalog.json');

const snapshot = join(__dirname, 'results.json');

// Keep source tokens separate from either adapter. The reviver receives each
// literal as text, so a rounded numeric value can never enter this column.
function originals() {
  const fields = {};
  for (const [slug, paths] of Object.entries(probes)) {
    assert(/^[a-z0-9-]+$/.test(slug) && catalog.some(item => item.slug === slug));
    assert(paths.length > 0 && new Set(paths.map(p => JSON.stringify(p))).size === paths.length);
    const raw = fs.readFileSync(join(__dirname, '..', 'cases', slug + '.json'), 'utf8');
    const tree = JSON.parse(raw, (_, value, context) => {
      if (typeof value === 'number' || typeof value === 'string') return context.source;
      return value;
    });
    fields[slug] = paths.map(path => {
      assert(Array.isArray(path) && path.every(key =>
        typeof key === 'string' || (Number.isSafeInteger(key) && key >= 0)));
      const literal = atPath(tree, path);
      assert.equal(typeof literal, 'string');
      return { path, literal };
    });
  }
  return fields;
}

function verify(results, current = run()) {
  assert.deepEqual(results.fields, originals(), 'Selected source tokens changed');
  assert.deepEqual(results.javascript.cases, current.cases, 'JavaScript results changed');
  for (const adapter of [results.javascript, results.python]) {
    assert.equal(typeof adapter.runtime, 'string');
    assert.deepEqual(Object.keys(adapter.cases), Object.keys(probes));
    for (const [slug, paths] of Object.entries(probes)) {
      const { keys, values } = adapter.cases[slug];
      assert(Number.isInteger(keys) && keys > 0 && keys <= paths.length);
      assert.equal(values.length, paths.length);
      for (const { type, stored, display } of values) {
        assert.equal(typeof type, 'string');
        assert.equal(typeof stored, 'string');
        if (display !== undefined) assert.equal(typeof display, 'string');
      }
    }
  }
}

function main([action, executable, ...extra]) {
  if (!['--check', '--record'].includes(action) || extra.length) {
    throw Error('Usage: node compat/check.cjs (--check | --record) [python-executable]');
  }
  const javascript = run();
  const python = JSON.parse(execFileSync(executable || 'python3',
    ['-I', '-B', join(__dirname, 'python.py')], { encoding: 'utf8', timeout: 30000 }));
  if (action === '--record') {
    const results = { fields: originals(), javascript, python };
    verify(results, javascript);
    fs.writeFileSync(snapshot, JSON.stringify(results, null, 2) + '\n');
    console.log('Recorded compat/results.json. Review the diff and run npm run build.');
  } else {
    const results = JSON.parse(fs.readFileSync(snapshot, 'utf8'));
    verify(results, javascript);
    assert.deepEqual(results.python.cases, python.cases, 'Python results changed');
    console.log('All cases match the recorded values and key counts.');
  }
  console.log(javascript.runtime, '/', python.runtime, '/', Object.keys(probes).length, 'fixtures');
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { verify, originals };
