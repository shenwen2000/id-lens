'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { run, atPath } = require('./javascript.cjs');
const { capture, languages, profiles } = require('./runner.cjs');
const { assess } = require('./report.cjs');
const probes = require('./probes.json');
const catalog = require('../cases/catalog.json');

const snapshot = join(__dirname, 'results.json');

// Keep source tokens separate from the adapters. The reviver receives each
// literal as text, so a rounded numeric value can never enter this column.
function originals() {
  const fields = {};
  for (const [slug, paths] of Object.entries(probes)) {
    assert(slug !== 'custom' && /^[a-z0-9-]+$/.test(slug) && catalog.some(item => item.slug === slug));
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
  assert.deepEqual(Object.keys(results), ['fields', ...profiles], 'Expected all parser profiles');
  assert.deepEqual(results.fields, originals(), 'Selected source tokens changed');
  assert.deepEqual(results.javascript.cases, current.cases, 'JavaScript results changed');
  for (const id of profiles) {
    assert.deepEqual(Object.keys(results[id].cases), Object.keys(probes), id + ' cases changed');
  }
  const summary = {};
  for (const [slug, fields] of Object.entries(results.fields)) {
    const { sourceKeys, parsers } = assess(fields, results, slug);
    summary[slug] = { sourceKeys, changed: {} };
    for (const [id, { changed, runtime, ...data }] of Object.entries(parsers)) {
      assert.deepEqual(data, results[id].cases[slug], id + ' invalid case ' + slug);
      if (changed) summary[slug].changed[id] = changed;
    }
  }
  return summary;
}

function main([action, ...args]) {
  const all = action === '--record' || args[0] === '--all';
  if (args[0] === '--all') args.shift();
  if (!['--check', '--record'].includes(action) || args.length > 1 || args[0]?.startsWith('-')) {
    throw Error('Usage: node compat/check.cjs (--check [--all] | --record) [python-executable]');
  }
  const reports = capture(all ? languages : ['javascript', 'python'], undefined, args[0]);
  for (const [id, report] of Object.entries(reports)) {
    assert.deepEqual(Object.keys(report.cases).sort(), Object.keys(probes).sort(), id + ' case list changed');
    report.cases = Object.fromEntries(Object.keys(probes).map(slug => [slug, report.cases[slug]]));
  }
  if (action === '--record') {
    const results = { fields: originals(), ...reports };
    verify(results);
    fs.writeFileSync(snapshot, JSON.stringify(results, null, 2) + '\n');
    console.log('Recorded compat/results.json. Review the diff and run npm run build.');
  } else {
    const results = JSON.parse(fs.readFileSync(snapshot, 'utf8'));
    verify(results, reports.javascript);
    for (const [id, report] of Object.entries(reports)) {
      assert.deepEqual(results[id].cases, report.cases, id + ' results changed');
    }
    console.log('All cases match the recorded values and key counts.');
  }
  console.log(Object.values(reports).map(r => r.runtime).join(' / '), '/', Object.keys(probes).length, 'fixtures');
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { verify, originals };
