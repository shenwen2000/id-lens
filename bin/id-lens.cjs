#!/usr/bin/env node
'use strict';
const { createReadStream } = require('node:fs');
const { analyze, diff, quoteUnsafe, limits, ScanError } = require('../extension/analyzer.js');
const { parseLanguages, ComparisonError } = require('../compat/runner.cjs');

const usage = [
  'Usage: id-lens [--json] [--strict] [FILE | -]',
  '       id-lens --quote [FILE | -]',
  '       id-lens --diff BEFORE AFTER [--json]',
  '       id-lens --compare LANGUAGES [--path POINTER]... [--json | --html] [FILE | -]',
  '',
  'Read UTF-8 JSON. Omit FILE or use - for standard input (at most once).',
  '  --json      Print a machine-readable report.',
  '  --html      Write an offline --compare report. Selected paths and IDs are included.',
  '  --quote     Write a copy with unsafe integer tokens quoted.',
  '  --strict    Fail for every unsafe integer, even an exactly represented one.',
  '  --diff      Compare integers and integer strings by path. Match arrays by index.',
  '  --compare   Run local parsers. Use all or a comma-separated list of js,python,go,java,rust.',
  '              Go runs both default and UseNumber. See compat/README.md for setup.',
  '  --path      Select an integer or digit string with a JSON Pointer, e.g. /orders/0/id.',
  '              Repeat for multiple fields. The default selects all, up to 256.',
  '  -h, --help  Show this help.',
  '',
  'Exit 0: clean scan, matching values and key counts, or successful --quote.',
  '     1: loss, unsafe integer with --strict, any --diff change, or --compare',
  '        stored value change, native key count change or parser rejection.',
  '     2: input, usage or runtime setup error.'
].join('\n');

function usageError(message) {
  console.error('ID Lens: %s\n%s', message, usage);
  return 2;
}

async function readInput(path, side, compare = false) {
  try {
    const stream = path === undefined || path === '-' ? process.stdin : createReadStream(path);
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    let text = '';
    for await (const chunk of stream) {
      text += decoder.decode(chunk, { stream: true });
      const allowance = compare && text.startsWith('\uFEFF') ? 1 : 0;
      if (text.length > limits.chars + allowance) throw new ScanError('INPUT_LIMIT','',0);
    }
    return text + decoder.decode();
  } catch (error) {
    if (side) error.side = side;
    throw error;
  }
}

function describe(entry) {
  if (!entry) return '<missing>';
  const value = entry.raw === null ? '<' + entry.type + '>' : entry.raw + ' (' + entry.type + ')';
  return entry.line + ':' + entry.column + '  ' + value;
}

function printDiff({ stats, changes }) {
  console.log('ID Lens diff  |  Compared: %d  Changes: %d', stats.compared, stats.changes);
  console.log('Only integers and integer strings are compared. Arrays are matched by index.');
  if (stats.rounded || stats.overflow) {
    console.log('JavaScript JSON round-trip matches  |  Rounded: %d  Overflow: %d', stats.rounded, stats.overflow);
  }
  for (const [i, change] of changes.entries()) {
    console.log('\n%s%s  (%s)', i === 0 ? 'First change: ' : '', change.path, change.kind.toUpperCase());
    console.log('  before %s  →  after %s', describe(change.before), describe(change.after));
  }
}

function printComparison({ fields, sourceKeys, parsers }) {
  console.log('ID Lens  |  Fields: %d  Exact source keys: %d', fields.length, sourceKeys);
  for (const [i, { path, literal }] of fields.entries()) {
    const pointer = path.map(k => '/' + String(k).replaceAll('~', '~0').replaceAll('/', '~1')).join('');
    const label = JSON.stringify(pointer).replace(/[\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,
      c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    console.log('  [%d] %s  %s', i, label, literal);
  }
  for (const row of Object.values(parsers)) {
    if (row.error) {
      console.log('\n%s  |  No result: %s', row.runtime, row.error);
      continue;
    }
    console.log('\n%s  |  Keys: %d%s', row.runtime, row.keys, row.keys === sourceKeys ? '' : ' (different)');
    for (const [i, value] of row.values.entries()) {
      const extra = value.display === undefined ? '' : '  prints ' + value.display;
      console.log('  [%d] %s  %s%s%s', i, value.type, value.stored, extra,
        row.changed.includes(i) ? '  CHANGED' : '');
    }
  }
}

async function run(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  const options = new Set(), paths = [], pointers = [];
  let languages;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-' || !arg.startsWith('-')) paths.push(arg);
    else if (arg === '--compare') {
      if (languages || !args[i+1] || args[i+1].startsWith('-')) return usageError('Specify --compare LANGUAGES once.');
      languages = parseLanguages(args[++i]);
    }
    else if (arg === '--path') {
      if (args[i+1] === undefined || args[i+1].startsWith('-')) return usageError('--path requires a JSON Pointer.');
      pointers.push(args[++i]);
    }
    else if (!['--json','--html','--quote','--strict','--diff'].includes(arg)) return usageError('Unsupported option.');
    else if (options.has(arg)) return usageError('Repeated option.');
    else options.add(arg);
  }
  const json = options.has('--json');
  const html = options.has('--html');
  const quote = options.has('--quote');
  const strict = options.has('--strict');
  const difference = options.has('--diff');
  if (languages && (difference || quote || strict)) return usageError('--compare only accepts --path, --json or --html.');
  if (html && (!languages || json)) return usageError('--html requires --compare and cannot be combined with --json.');
  if (pointers.length && !languages) return usageError('--path requires --compare.');
  if (difference && (quote || strict)) return usageError('--diff cannot be combined with --quote or --strict.');
  if (quote && (json || strict)) return usageError('--quote cannot be combined with --json or --strict.');
  if (difference && paths.length !== 2) return usageError('--diff requires BEFORE and AFTER.');
  if (!difference && paths.length > 1) return usageError('Use --diff to compare two inputs.');
  if (paths[0] === '-' && paths[1] === '-') return usageError('Use - for only one input.');
  if ((!paths.length || paths.includes('-')) && process.stdin.isTTY) {
    return usageError('Provide a file or pipe JSON to standard input.');
  }
  if (difference) {
    const before = await readInput(paths[0], 'before');
    const after = await readInput(paths[1], 'after');
    const report = diff(before, after);
    if (json) console.log(JSON.stringify(report, null, 2));
    else printDiff(report);
    return report.changes.length ? 1 : 0;
  }
  const text = await readInput(paths[0], undefined, Boolean(languages));
  if (languages) {
    const { compare, differs } = require('../compat/report.cjs');
    const report = compare(text, languages, pointers);
    if (json) console.log(JSON.stringify(report, null, 2));
    else if (html) process.stdout.write(require('../compat/html.cjs').standalone(report));
    else printComparison(report);
    return differs(report) ? 1 : 0;
  }
  if (quote) {
    process.stdout.write(quoteUnsafe(text));
    return 0;
  }
  const report = analyze(text);
  const { stats, findings } = report;
  if (json) console.log(JSON.stringify(report,null,2));
  else {
    console.log('ID Lens  |  Integers: %d  Unsafe: %d  Collision groups: %d',
      stats.integers,stats.unsafe,stats.collisions);
    for (const f of findings) {
      console.log('\n%s  →  %s', f.kind.toUpperCase(), f.value);
      if (f.stored && f.stored !== f.value) console.log('  Stored integer: %s',f.stored);
      for (const entry of f.entries) {
        console.log('  %d:%d  %s  %s (%s)',entry.line,entry.column,entry.path,entry.raw,entry.change);
      }
    }
  }
  return findings.some(f => strict || f.kind !== 'unsafe') ? 1 : 0;
}

run(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(error => {
  const message = error instanceof ComparisonError ? error.message
    : error instanceof ScanError && error.code === 'FIELD_LIMIT' ? 'FIELD_LIMIT (select up to 256 fields with --path)'
    : error instanceof ScanError ? error.message
    : error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 'Invalid UTF-8'
    : error.code ? 'Cannot read input (' + error.code + ')' : 'Cannot read input';
  console.error('ID Lens: %s%s', error.side ? error.side + ': ' : '', message);
  process.exitCode = 2;
});
