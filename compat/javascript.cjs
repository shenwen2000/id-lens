'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const probes = require('./probes.json');

function atPath(value, path) {
  for (const key of path) {
    if (!Object.hasOwn(value, key)) throw Error('Missing path ' + JSON.stringify(path));
    value = value[key];
  }
  return value;
}

function describe(value) {
  if (typeof value === 'string') return { type: 'string', stored: value };
  if (typeof value !== 'number' || (Number.isFinite(value) && !Number.isInteger(value))) {
    throw Error('Choose an integer or string field');
  }
  const stored = Number.isFinite(value) ? BigInt(value).toString() : String(value);
  const result = { type: 'number', stored };
  if (stored !== String(value)) result.display = String(value);
  return result;
}

function run() {
  const cases = {};
  for (const [slug, paths] of Object.entries(probes)) {
    if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid slug');
    const raw = readFileSync(join(__dirname, '..', 'cases', slug + '.json'), 'utf8');
    const doc = JSON.parse(raw);
    const selected = paths.map(path => atPath(doc, path));
    cases[slug] = { keys: new Set(selected).size, values: selected.map(describe) };
  }
  return { runtime: 'Node.js ' + process.versions.node, cases };
}

if (require.main === module) console.log(JSON.stringify(run(), null, 2));
module.exports = { run, atPath };
