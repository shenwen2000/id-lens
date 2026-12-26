'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { limits } = require('../extension/analyzer.js');
const run = (input,...args) => spawnSync(process.execPath,
  [path.join(__dirname,'../bin/id-lens.cjs'),...args], { input,encoding:'utf8' });
const fixture = name => path.join(__dirname,'../cases',name + '.json');
const orders = fixture('orders');
const roundTrip = file => JSON.stringify(JSON.parse(readFileSync(file,'utf8')));

test('JSON report uses strings even for 64-bit values',()=>{
  const result = run('[9007199254740992,9007199254740993]','--json','-');
  assert.equal(result.status,1);
  assert.equal(JSON.parse(result.stdout).findings[0].entries[1].raw,'9007199254740993');
  assert.equal(result.stderr,'');
});
test('default and strict exit policies',()=>{
  assert.equal(run('{"id":"9007199254740993"}').status,0);
  assert.equal(run('9007199254740992').status,0);
  assert.equal(run('9007199254740992','--strict').status,1);
  assert.equal(run('1e400').status,1);
  assert.equal(run('1000000000000000128').status,1);
  assert.equal(run('',path.join(__dirname,'../package.json')).status,0);
});
test('quote sends only corrected JSON to stdout',()=>{
  const result = run('{"id":9007199254740993,"x": 0.50}\r\n','--quote');
  assert.equal(result.stdout,'{"id":"9007199254740993","x": 0.50}\r\n');
  assert.equal(result.status,0);
});
test('malformed input and usage errors return code 2 without echoing input',()=>{
  for (const result of [run('{"password":"SAMPLE",}'),run('{}','--invalid'),
    run('[]','--json','--quote'),run(Buffer.from([0xff,0x01])),run('','missing-file-id-lens.json')]) {
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert(!result.stderr.includes('SAMPLE'));
  }
});

test('--diff shows the first changed path, source positions and both raw integers',()=>{
  const after = roundTrip(orders);
  const result = run(after,'--diff',orders,'-');
  assert.equal(result.status,1);
  assert.equal(result.stderr,'');
  assert.match(result.stdout,/Changes: 2/);
  assert.match(result.stdout,/Rounded: 2\s+Overflow: 0/);
  assert.match(result.stdout,/First change: \$\.orders\[1\]\.id\s+\(ROUNDED\)/);
  assert.match(result.stdout,/before 4:13\s+9007199254740993 \(number\)\s+→\s+after 1:\d+\s+9007199254740992 \(number\)/);
  assert.match(result.stdout,/\$\.next_cursor\s+\(ROUNDED\)/);
  assert.match(result.stdout,/730027840032501799.*730027840032501800/);
  assert.match(result.stdout,/integers and integer strings/i);
  assert.match(result.stdout,/arrays.*by index/i);
  assert.doesNotMatch(result.stdout,/paid|pending|\.status|\.total/);
});

test('--diff --json accepts stdin as BEFORE and preserves types, quotes and offsets',()=>{
  const before = '{"orders":[{"id":"9007199254740992"},{"id":9007199254740993}],"count":2}';
  const result = run(before,'--json','--diff','-',fixture('strings'));
  assert.equal(result.status,1);
  assert.equal(result.stderr,'');
  const { stats, changes } = JSON.parse(result.stdout);
  assert.equal(stats.changes,1);
  assert.equal(stats.type,1);
  assert.equal(changes.length,1);
  const change = changes[0];
  assert.equal(change.path,'$.orders[1].id');
  assert.equal(change.kind,'type');
  assert.equal(change.before.type,'number');
  assert.equal(change.before.raw,'9007199254740993');
  assert.equal(change.before.raw,before.slice(change.before.start,change.before.end));
  assert.equal(change.after.type,'string');
  assert.equal(change.after.raw,'"9007199254740993"');
});

test('--diff compares two files and does not fail for unchanged unsafe integers',()=>{
  const same = run('','--diff',orders,orders,'--json');
  assert.equal(same.status,0);
  assert.equal(same.stderr,'');
  const report = JSON.parse(same.stdout);
  assert.equal(report.stats.changes,0);
  assert.deepEqual(report.changes,[]);
  const different = run('','--diff',orders,fixture('strings'));
  assert.equal(different.status,1);
  assert.match(different.stdout,/\$\.orders\[0\]\.id\s+\(TYPE\)/);
  assert.match(different.stdout,/\$\.next_cursor\s+\(REMOVED\)/);
  assert.match(different.stdout,/\$\.count\s+\(ADDED\)/);
  assert.match(different.stdout,/before <missing>/);
  assert.match(different.stdout,/after <missing>/);
});

test('--diff distinguishes overflow from missing fields',()=>{
  const file = fixture('scientific');
  const result = run(roundTrip(file),'--diff',file,'-','--json');
  assert.equal(result.status,1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.stats.overflow,1);
  const overflow = report.changes.find(c=>c.kind==='overflow');
  assert.equal(overflow.before.raw,'1e400');
  assert.equal(overflow.after.type,'null');
  assert.equal(overflow.after.raw,'null');
});

test('--diff ignores unrelated changes and prints no false first change',()=>{
  const source = readFileSync(orders,'utf8').replace('"paid"','"SAMPLE"').replace('"total": 48','"total": 48.00');
  const result = run(source,'--diff',orders,'-');
  assert.equal(result.status,0);
  assert.equal(result.stderr,'');
  assert.match(result.stdout,/Changes: 0/);
  assert.doesNotMatch(result.stdout,/First change|SAMPLE|paid/);
});

test('--diff hides non-integer strings in both report formats',()=>{
  const after = '{"orders":[{"id":"PRIVATE","total":50}],"note":"DO_NOT_SHARE"}';
  const text = run(after,'--diff',orders,'-');
  const json = run(after,'--diff',orders,'-','--json');
  for (const result of [text,json]) {
    assert.equal(result.status,1);
    assert.equal(result.stderr,'');
    assert.doesNotMatch(result.stdout,/PRIVATE|DO_NOT_SHARE|paid|pending/);
  }
  assert.match(text.stdout,/\$\.orders\[0\]\.total\s+\(CHANGED\)/);
  assert.match(text.stdout,/<string>/);
  const change = JSON.parse(json.stdout).changes.find(c=>c.path==='$.orders[0].id');
  assert.equal(change.after.raw,null);
});

test('--diff identifies the failing side for file, JSON, encoding and limit errors',()=>{
  const missing = fixture('missing-file-id-lens');
  const invalid = '{\n"note":"PRIVATE",}';
  for (const [input,left,right,message] of [
    ['',missing,orders,/before: .*ENOENT/],
    ['',orders,missing,/after: .*ENOENT/],
    [invalid,'-',orders,/before: TRAILING_COMMA \(line 2, column \d+\)/],
    [invalid,orders,'-',/after: TRAILING_COMMA \(line 2, column \d+\)/],
    [Buffer.from([0xc2]),orders,'-',/after: Invalid UTF-8/],
    [' '.repeat(limits.chars+1),'-',orders,/before: INPUT_LIMIT/]
  ]) {
    const result = run(input,'--diff',left,right,'--json');
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,message);
    assert.doesNotMatch(result.stderr,/PRIVATE|missing-file-id-lens|paid|pending/);
  }
});

test('--diff requires exactly two inputs, allows one stdin and rejects conflicting flags',()=>{
  for (const args of [[],[orders],[orders,orders,orders],['-','-'],[orders,orders,'--strict'],
    ['--quote',orders,orders],[orders,'--diff',orders],[orders,'--unknown']]) {
    const result = run('','--diff',...args);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,/Usage: id-lens/);
  }
  const help = run('','--help');
  assert.equal(help.status,0);
  assert.match(help.stdout,/--diff BEFORE AFTER \[--json\]/);
  assert.equal(help.stderr,'');
});
