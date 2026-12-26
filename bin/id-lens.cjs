#!/usr/bin/env node
'use strict';
const { createReadStream } = require('node:fs');
const { analyze, quoteUnsafe, limits, ScanError } = require('../extension/analyzer.js');

const usage = 'Usage: id-lens [--json | --quote] [--strict] [FILE | -]\n' +
  '  Read UTF-8 JSON from FILE or standard input.\n' +
  '  --json    Print a machine-readable report.\n' +
  '  --quote   Write JSON with unsafe integer tokens quoted. Keeps the original file intact.\n' +
  '  --strict  Fail for every unsafe integer, even an exactly represented one.\n' +
  '  Exit 0: clean or successful --quote. 1: detected loss. 2: input or usage error.';

async function run(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  const json = args.includes('--json');
  const quote = args.includes('--quote');
  const strict = args.includes('--strict');
  const paths = args.filter(a => !['--json','--quote','--strict'].includes(a));
  if ((quote && (json || strict)) || paths.length > 1 || (paths[0]?.startsWith('-') && paths[0] !== '-')) {
    console.error(usage);
    return 2;
  }
  const stream = paths.length && paths[0] !== '-' ? createReadStream(paths[0]) : process.stdin;
  if (stream === process.stdin && stream.isTTY) { console.error(usage); return 2; }
  let text = '';
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for await (const chunk of stream) {
    text += decoder.decode(chunk,{stream:true});
    if (text.length > limits.chars) throw new ScanError('INPUT_LIMIT','',0);
  }
  text += decoder.decode();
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
  console.error('ID Lens: %s',error instanceof ScanError ? error.message : error.code || 'Cannot read input');
  process.exitCode = 2;
});
