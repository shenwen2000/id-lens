#!/usr/bin/env node
'use strict';
const { createReadStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { analyze, diff, quoteUnsafe, validateScope, limits, ScanError } = require('../extension/analyzer.js');
const { parseLanguages, ComparisonError } = require('../compat/runner.cjs');

const usage = [
  'Usage: id-lens [--scope SELECTOR] [--json] [--strict] [FILE | -]',
  '       id-lens --quote [--scope SELECTOR] [FILE | -]',
  '       id-lens --diff BEFORE AFTER [--json] [--scope SELECTOR]',
  '       id-lens --compare LANGUAGES [--scope SELECTOR | --path POINTER ...] [--json | --html] [FILE | -]',
  '       id-lens --jsonl [--scope SELECTOR] [--json] [--strict] [FILE | -]',
  '',
  'Read UTF-8 JSON. Omit FILE or use - for standard input (at most once).',
  "  --scope     Match one selector, e.g. '$.orders[*].id'. An empty match is an error.",
  '              Scan and quote match numbers. Diff and compare include integer strings.',
  '  --jsonl     Stream one JSON value per line. Check collisions within and across records.',
  '  --json      Print a machine-readable report. With --jsonl, emit one NDJSON record',
  '              for each line with findings or crossings, then a summary if scanning completes.',
  '  --html      Write an offline --compare report. Selected paths and IDs are included.',
  '  --quote     Write a copy with unsafe integer tokens quoted.',
  '  --strict    Fail for every unsafe integer, even an exactly represented one.',
  '  --diff      Compare integers and integer strings by path. Match arrays by index.',
  '  --compare   Run local parsers. Use all or a comma-separated list of js,python,go,java,rust.',
  '              Go runs both default and UseNumber. See compat/README.md for setup.',
  '  --path      Select an integer or digit string with a JSON Pointer, e.g. /orders/0/id.',
  '              Repeat for multiple fields. Cannot be used with --scope. Limit: 256 fields.',
  '  -h, --help  Show this help.',
  '  -v, --version  Show the installed ID Lens version.',
  '',
  'Exit 0: clean scan, matching values and key counts, or successful --quote.',
  '     1: loss, cross-line collision, unsafe integer with --strict, any --diff change,',
  '        or --compare stored value change, native key count change or parser rejection.',
  '     2: input, output, usage, NO_SCOPE_MATCH or runtime setup error.'
].join('\n');

function usageError(message) {
  console.error('ID Lens: %s\n%s', message, usage);
  return 2;
}

function inputStream(path) {
  return path === undefined || path === '-' ? process.stdin : createReadStream(path);
}

async function readInput(path, side, compare = false) {
  try {
    const stream = inputStream(path);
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

function terminalLabel(text) {
  return text.replace(/[\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,
    c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function formatFinding({ kind, value, stored, entries }) {
  const lines = [kind.toUpperCase() + '  →  ' + value];
  if (stored && stored !== value) lines.push('  Stored integer: ' + stored);
  for (const entry of entries) {
    lines.push('  ' + entry.line + ':' + entry.column + '  ' + terminalLabel(entry.path) +
      '  ' + entry.raw + ' (' + entry.change + ')');
  }
  return lines.join('\n');
}

function shouldFail(findings, strict) {
  return findings.some(f => strict || f.kind !== 'unsafe');
}

function formatRecord({ line, findings, crossings }) {
  const parts = ['Line ' + line, ...findings.map(formatFinding)];
  for (const { value, stored, first, second } of crossings) {
    parts.push(formatFinding({ kind: 'cross-line collision', value, stored, entries: [first, second] }));
  }
  return parts.join('\n') + '\n';
}

function formatSummary(s) {
  return [
    'Summary  |  Lines: ' + s.lines + '  Records: ' + s.records + '  Blank: ' + s.blank,
    'Numbers: ' + s.numbers + '  Integers: ' + s.integers + '  Unsafe: ' + s.unsafe +
      '  Rounded: ' + s.rounded + '  Overflow: ' + s.overflow,
    'Collision groups: ' + s.collisions + '  Cross-line collisions: ' + s.crossings
  ].join('\n');
}

async function scanLines(path, { scope, json, strict }) {
  const { readLines } = require('./read-lines.cjs');
  const lines = require('../extension/jsonl.js').create({ scope });
  let failed = false;
  // Yield one record at a time so a slow stdout also slows the input reader.
  await pipeline(inputStream(path), async function* (input) {
    for await (const text of readLines(input)) {
      const row = lines.push(text);
      if (!row || (!row.findings.length && !row.crossings.length)) continue;
      if (row.crossings.length || shouldFail(row.findings, strict)) failed = true;
      const output = json ? JSON.stringify({ type: 'record', ...row }) : formatRecord(row);
      yield output + '\n';
    }
    const summary = lines.finish();
    const output = json ? JSON.stringify({ type: 'summary', ...summary }) : formatSummary(summary);
    yield output + '\n';
  }, process.stdout, { end: false });
  return failed ? 1 : 0;
}

function printDiff({ stats, changes }) {
  console.log('ID Lens diff  |  Compared: %d  Changes: %d', stats.compared, stats.changes);
  console.log('Only integers and integer strings are compared. Arrays are matched by index.');
  if (stats.rounded || stats.overflow) {
    console.log('JavaScript JSON round-trip matches  |  Rounded: %d  Overflow: %d', stats.rounded, stats.overflow);
  }
  for (const [i, change] of changes.entries()) {
    console.log('\n%s%s  (%s)', i === 0 ? 'First change: ' : '', terminalLabel(change.path), change.kind.toUpperCase());
    console.log('  before %s  →  after %s', describe(change.before), describe(change.after));
  }
}

function printComparison({ fields, sourceKeys, parsers }) {
  console.log('ID Lens  |  Fields: %d  Exact source keys: %d', fields.length, sourceKeys);
  for (const [i, { path, literal }] of fields.entries()) {
    const pointer = path.map(k => '/' + String(k).replaceAll('~', '~0').replaceAll('/', '~1')).join('');
    const label = terminalLabel(JSON.stringify(pointer));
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
  if (args.length === 1 && ['--version','-v'].includes(args[0])) {
    console.log(require('../package.json').version);
    return 0;
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  const options = new Set(), paths = [], pointers = [];
  let languages, scope;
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
    else if (arg === '--scope') {
      if (scope !== undefined || args[i+1] === undefined || args[i+1].startsWith('-')) {
        return usageError('Specify --scope SELECTOR once.');
      }
      scope = args[++i];
    }
    else if (!['--json','--html','--quote','--strict','--diff','--jsonl'].includes(arg)) return usageError('Unsupported option.');
    else if (options.has(arg)) return usageError('Repeated option.');
    else options.add(arg);
  }
  const json = options.has('--json');
  const html = options.has('--html');
  const quote = options.has('--quote');
  const strict = options.has('--strict');
  const difference = options.has('--diff');
  const jsonl = options.has('--jsonl');
  if (jsonl && (languages || difference || quote || html || pointers.length)) {
    return usageError('--jsonl only accepts --scope, --json and --strict.');
  }
  if (languages && (difference || quote || strict)) return usageError('--compare cannot be combined with --diff, --quote or --strict.');
  if (html && (!languages || json)) return usageError('--html requires --compare and cannot be combined with --json.');
  if (pointers.length && scope !== undefined) return usageError('--scope and --path cannot be combined.');
  if (pointers.length && !languages) return usageError('--path requires --compare.');
  if (difference && (quote || strict)) return usageError('--diff cannot be combined with --quote or --strict.');
  if (quote && (json || strict)) return usageError('--quote cannot be combined with --json or --strict.');
  if (difference && paths.length !== 2) return usageError('--diff requires BEFORE and AFTER.');
  if (!difference && paths.length > 1) return usageError('Use --diff to compare two inputs.');
  if (paths[0] === '-' && paths[1] === '-') return usageError('Use - for only one input.');
  if (scope !== undefined) validateScope(scope);
  if ((!paths.length || paths.includes('-')) && process.stdin.isTTY) {
    return usageError('Provide a file or pipe JSON to standard input.');
  }
  if (jsonl) return scanLines(paths[0], { scope, json, strict });
  if (difference) {
    const before = await readInput(paths[0], 'before');
    const after = await readInput(paths[1], 'after');
    const report = diff(before, after, { scope });
    if (scope !== undefined && !report.stats.compared) throw new ScanError('NO_SCOPE_MATCH', '', 0);
    if (json) console.log(JSON.stringify(report, null, 2));
    else printDiff(report);
    return report.changes.length ? 1 : 0;
  }
  const text = await readInput(paths[0], undefined, Boolean(languages));
  if (languages) {
    const { compare, differs } = require('../compat/report.cjs');
    const report = compare(text, languages, pointers, { scope });
    if (json) console.log(JSON.stringify(report, null, 2));
    else if (html) process.stdout.write(require('../compat/html.cjs').standalone(report));
    else printComparison(report);
    return differs(report) ? 1 : 0;
  }
  if (quote) {
    process.stdout.write(quoteUnsafe(text, { scope, requireMatch: true }));
    return 0;
  }
  const report = analyze(text, { scope });
  const { stats, findings } = report;
  if (scope !== undefined && !stats.numbers) throw new ScanError('NO_SCOPE_MATCH', '', 0);
  if (json) console.log(JSON.stringify(report,null,2));
  else {
    console.log('ID Lens  |  Integers: %d  Unsafe: %d  Collision groups: %d',
      stats.integers,stats.unsafe,stats.collisions);
    for (const f of findings) console.log('\n%s', formatFinding(f));
  }
  return shouldFail(findings, strict) ? 1 : 0;
}

function safeMessage(error) {
  if (error instanceof ComparisonError) return error.message;
  if (error instanceof ScanError) {
    if (error.code === 'FIELD_LIMIT') return 'FIELD_LIMIT (select up to 256 fields with --path or --scope)';
    if (error.code === 'INVALID_SCOPE') return 'INVALID_SCOPE (column ' + error.column + ')';
    return error.message;
  }
  if (error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') return 'Invalid UTF-8';
  return error.code ? 'Cannot read input (' + error.code + ')' : 'Cannot read input';
}

function fail(message) {
  if (process.exitCode === 2) return;
  process.exitCode = 2;
  console.error('ID Lens: %s', message);
}

// A write can fail after run() resolves. A pipeline may also reject for the
// same error, so keep the failure status and print only one diagnostic.
process.stdout.on('error', error => {
  const closed = error.code === 'EPIPE' || error.code === 'ECONNRESET';
  fail(closed ? 'Output pipe closed' : 'Cannot write output');
});
run(process.argv.slice(2)).then(code => { process.exitCode ??= code; }).catch(error => {
  fail((error.side ? error.side + ': ' : '') + safeMessage(error));
});
