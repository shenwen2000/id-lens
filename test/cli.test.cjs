'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const run = (input,...args) => spawnSync(process.execPath,
  [path.join(__dirname,'../bin/id-lens.cjs'),...args], { input,encoding:'utf8' });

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
