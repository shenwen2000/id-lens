'use strict';
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { integerFields } = require('../extension/analyzer.js');

// Find the first changed digit against the source's mathematical value, even
// when the source uses an exponent. Never expand an arbitrary power of ten.
function exactDecimal({ literal }) {
  if (literal.startsWith('"')) return null;
  const [digits, exponent = '0'] = integerFields(literal)[0].key.slice(2).split('e');
  return BigInt(exponent) <= 308n ? digits + '0'.repeat(Number(exponent)) : null;
}

function render(results, summary) {
  const icon = readFileSync(join(__dirname, '../extension/icons/lens.svg')).toString('base64');
  const embed = obj => JSON.stringify(obj).replaceAll('<','\\u003c');
  const details = Object.fromEntries(Object.entries(results.fields).map(([slug, fields]) =>
    [slug, { ...summary[slug], decimals: fields.map(exactDecimal) }]));
  return readFileSync(join(__dirname, 'page.html'), 'utf8')
    .replaceAll('__ID_LENS_ICON__','data:image/svg+xml;base64,' + icon)
    .replace('/* SUMMARY */ null', () => embed(details))
    .replace('/* RESULTS */ null', () => embed(results));
}

// Include only the strings and measurements in the public CLI report. Do not
// embed an input filename, a copy of the document or executable shell commands.
function standalone({ fields, sourceKeys, parsers }) {
  const results = { fields: { custom: fields } };
  const changed = {};
  for (const [id, { runtime, changed: indexes, ...row }] of Object.entries(parsers)) {
    results[id] = { runtime, cases: { custom: row } };
    if (indexes) changed[id] = indexes;
  }
  return render(results, { custom: { sourceKeys, changed } });
}
module.exports = { render, standalone };
