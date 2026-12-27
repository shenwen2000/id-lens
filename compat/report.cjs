'use strict';

const { integerFields } = require('../extension/analyzer.js');
const { capture, profiles, ComparisonError } = require('./runner.cjs');

const types = {
  javascript: ['string', 'number'],
  python: ['str', 'int', 'float'],
  go: ['string', 'float64'],
  goNumber: ['string', 'json.Number'],
  java: ['String', 'Integer', 'Long', 'BigInteger', 'Double'],
  rust: ['String', 'i64', 'u64', 'f64']
};
const errors = ['number_out_of_range', 'invalid_json', 'unsupported_value', 'missing_path'];

function requireResult(valid) {
  if (!valid) throw new ComparisonError('An adapter returned an invalid result.');
}

// Assess both precision and native key equality. A parser may preserve every
// digit and still split one mathematical value into multiple keys.
function assess(fields, reports, slug = 'custom') {
  const keys = fields.map(f => f.key ?? integerFields(f.literal)[0].key);
  const sourceKeys = new Set(keys).size;
  const parsers = {};
  for (const id of profiles) {
    if (!Object.hasOwn(reports, id)) continue;
    const { runtime, cases } = reports[id];
    requireResult(typeof runtime === 'string' && runtime.length > 0 && runtime.length <= 150 &&
      !/[\x00-\x1f\x7f-\x9f]/.test(runtime));
    const row = cases[slug];
    requireResult(row && typeof row === 'object');
    if (Object.hasOwn(row, 'error')) {
      requireResult(Object.keys(row).length === 1 && errors.includes(row.error));
      parsers[id] = { runtime, error: row.error };
      continue;
    }
    requireResult(Number.isInteger(row.keys) && row.keys > 0 && row.keys <= fields.length &&
      Array.isArray(row.values) && row.values.length === fields.length);
    const changed = [];
    const values = row.values.map(({ type, stored, display }, i) => {
      const string = keys[i].startsWith('s:');
      requireResult(typeof stored === 'string' && types[id].includes(type) && (types[id][0] === type) === string);
      if (string) {
        requireResult(/^-?[0-9]+$/.test(stored));
        if ('s:' + stored !== keys[i]) changed.push(i);
      } else if (type === 'json.Number') {
        // UseNumber stores the original token. It never converts it to a float.
        requireResult(stored === fields[i].literal);
      } else if (type === 'f64' && /^-?[0-9]+\.[0-9]+$/.test(stored)) {
        // A float parser can turn a mathematically integral token into a fraction.
        changed.push(i);
      } else {
        requireResult(/^-?(?:0|[1-9][0-9]*|Infinity)$/.test(stored));
        if (stored.endsWith('Infinity') || integerFields(stored)[0].key !== keys[i]) changed.push(i);
      }
      if (display === undefined) return { type, stored };
      requireResult(typeof display === 'string' && /^-?(?:[0-9]+(?:\.[0-9]+)?(?:[eE][-+]?[0-9]+)?|inf)$/.test(display));
      return { type, stored, display };
    });
    parsers[id] = { runtime, keys: row.keys, changed, values };
  }
  return { fields: fields.map(({ path, literal }) => ({ path, literal })), sourceKeys, parsers };
}

function compare(text, languages, pointers = [], { scope } = {}) {
  const raw = text.replace(/^\uFEFF/, '');
  if (Buffer.byteLength(raw) > 2 * 1024 * 1024) throw new ComparisonError('Compare accepts up to 2 MiB of UTF-8 JSON.');
  if (raw.startsWith('\uFEFF')) throw new ComparisonError('Only one leading UTF-8 BOM is allowed.');
  const fields = integerFields(raw, pointers, { scope });
  if (!fields.length && scope !== undefined) throw new ComparisonError('NO_SCOPE_MATCH (expected an integer or integer string)');
  if (!fields.length) throw new ComparisonError('No integers or integer strings to compare.');
  const reports = capture(languages, { raw, paths: fields.map(f => f.path) });
  return assess(fields, reports);
}

function differs({ sourceKeys, parsers }) {
  return Object.values(parsers).some(row => row.error || row.keys !== sourceKeys || row.changed.length);
}

module.exports = { assess, compare, differs };
