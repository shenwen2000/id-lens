'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const maxRawBytes = 2 * 1024 * 1024, maxPaths = 256;

function atPath(value, path) {
  if (!Array.isArray(path)) throw Error('Invalid path');
  for (const key of path) {
    // Do not coerce e.g. a boolean into an object key or index a string.
    const valid = Array.isArray(value)
      ? Number.isSafeInteger(key) && key >= 0 && key < value.length
      : value !== null && typeof value === 'object' && typeof key === 'string';
    if (!valid || !Object.hasOwn(value, key)) throw Error('Missing path');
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

function measure(raw, paths) {
  const doc = JSON.parse(raw);
  const selected = paths.map(path => atPath(doc, path));
  return { keys: new Set(selected).size, values: selected.map(describe) };
}

function run(request) {
  const runtime = 'Node.js ' + process.versions.node;
  if (request !== undefined) {
    if (!request || typeof request.raw !== 'string' || !Array.isArray(request.paths) ||
        !request.paths.length || request.paths.length > maxPaths) throw Error('Invalid request');
    const raw = request.raw.replace(/^\uFEFF/, '');
    if (Buffer.byteLength(raw) > maxRawBytes) throw Error('Input too large');
    return { runtime, cases: { custom: measure(raw, request.paths) } };
  }
  const cases = {};
  for (const [slug, paths] of Object.entries(require('./probes.json'))) {
    if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid slug');
    const raw = readFileSync(join(__dirname, '..', 'cases', slug + '.json'), 'utf8');
    cases[slug] = measure(raw, paths);
  }
  return { runtime, cases };
}

function readRequest() {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(0));
  // A fractional index such as 1e-999 can become zero before atPath sees it.
  // Only the envelope has this restriction. Parse the original JSON normally.
  return JSON.parse(text, (_, value, context) => {
    if (typeof value === 'number' && !/^(?:0|[1-9][0-9]*)$/.test(context.source)) {
      throw Error('Invalid index');
    }
    return value;
  });
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== '--stdin')) throw Error();
    console.log(JSON.stringify(args.length ? run(readRequest()) : run(), null, 2));
  } catch {
    console.error('adapter_error');
    process.exitCode = 1;
  }
}
module.exports = { run, atPath };
