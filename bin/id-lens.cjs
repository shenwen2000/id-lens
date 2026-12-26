#!/usr/bin/env node
'use strict';
const { createReadStream } = require('node:fs');
const { analyze, diff, quoteUnsafe, limits, ScanError } = require('../extension/analyzer.js');

const usage = [
  'Usage: id-lens [--json] [--strict] [FILE | -]',
  '       id-lens --quote [FILE | -]',
  '       id-lens --diff BEFORE AFTER [--json]',
  '',
  'Read UTF-8 JSON. Omit FILE or use - for standard input (at most once).',
  '  --json      Print a machine-readable report.',
  '  --quote     Write a copy with unsafe integer tokens quoted.',
  '  --strict    Fail for every unsafe integer, even an exactly represented one.',
  '  --diff      Compare integers and integer strings by path. Match arrays by index.',
  '  -h, --help  Show this help.',
  '',
  'Exit 0: clean scan, no integer changes, or successful --quote.',
  '     1: detected loss, unsafe integer with --strict, or any --diff change.',
  '     2: input or usage error.'
].join('\n');

function usageError(message) {
  console.error('ID Lens: %s\n%s', message, usage);
  return 2;
}

async function readInput(path, side) {
  try {
    const stream = path === undefined || path === '-' ? process.stdin : createReadStream(path);
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    let text = '';
    for await (const chunk of stream) {
      text += decoder.decode(chunk, { stream: true });
      if (text.length > limits.chars) throw new ScanError('INPUT_LIMIT','',0);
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

async function run(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  const options = new Set(), paths = [];
  for (const arg of args) {
    if (arg === '-' || !arg.startsWith('-')) paths.push(arg);
    else if (!['--json','--quote','--strict','--diff'].includes(arg)) return usageError('Unsupported option.');
    else if (options.has(arg)) return usageError('Repeated option.');
    else options.add(arg);
  }
  const json = options.has('--json');
  const quote = options.has('--quote');
  const strict = options.has('--strict');
  const compare = options.has('--diff');
  if (compare && (quote || strict)) return usageError('--diff cannot be combined with --quote or --strict.');
  if (quote && (json || strict)) return usageError('--quote cannot be combined with --json or --strict.');
  if (compare && paths.length !== 2) return usageError('--diff requires BEFORE and AFTER.');
  if (!compare && paths.length > 1) return usageError('Use --diff to compare two inputs.');
  if (paths[0] === '-' && paths[1] === '-') return usageError('Use - for only one input.');
  if ((!paths.length || paths.includes('-')) && process.stdin.isTTY) {
    return usageError('Provide a file or pipe JSON to standard input.');
  }
  if (compare) {
    const before = await readInput(paths[0], 'before');
    const after = await readInput(paths[1], 'after');
    const report = diff(before, after);
    if (json) console.log(JSON.stringify(report, null, 2));
    else printDiff(report);
    return report.changes.length ? 1 : 0;
  }
  const text = await readInput(paths[0]);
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
  const message = error instanceof ScanError ? error.message
    : error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 'Invalid UTF-8'
    : error.code ? 'Cannot read input (' + error.code + ')' : 'Cannot read input';
  console.error('ID Lens: %s%s', error.side ? error.side + ': ' : '', message);
  process.exitCode = 2;
});
