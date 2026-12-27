'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { analyze, quote } = require('../extension/line-report.js');
const lines = require('../extension/jsonl.js');
const { limits, quoteUnsafe, ScanError } = require('../extension/analyzer.js');
const catalog = require('../cases/lines/catalog.json');
require('../extension/cases.js');

const dir = join(__dirname, '../cases/lines');
const a = '9007199254740992', b = '9007199254740993';
const counts = s => [s.integers, s.unsafe, s.collisions, s.crossings];

test('quote rejects stale sources even if the number remains at the same offset', async () => {
  const raw = '{"id":' + b + ',"memo":"private field"}';
  const view = await analyze(raw, { scope:'$.id' });
  assert.throws(() => quote(raw.replace('id','xx'), view), /Source changed/);
  assert.throws(() => quote(raw.replace(b,b+'0'), view), /Source changed/);
  assert.throws(() => quote(raw, { ...view }), /Source changed/);
  assert(!JSON.stringify(view).includes('private field'));
  view.findings[0].entries[0].start = 0;
  assert.equal(quote(raw, view), raw.replace(b,'"'+b+'"'));
});

test('editor samples include every raw JSONL file with the catalog labels', () => {
  const files = readdirSync(dir).filter(name => name.endsWith('.jsonl')).sort();
  assert.deepEqual(files, catalog.map(item => item.slug + '.jsonl').sort());
  assert.deepEqual(globalThis.IDLineCases, catalog.map(({ slug, en, zh }) => ({
    slug, en, zh, raw: readFileSync(join(dir, slug + '.jsonl'), 'utf8').trimEnd()
  })));
});

for (const [i, sample] of catalog.entries()) {
  test('editor and streaming scanner agree on ' + sample.slug, async () => {
    const { raw } = globalThis.IDLineCases[i];
    for (const scope of sample.scope ? [undefined, sample.scope] : [undefined]) {
      const stream = lines.create({ scope });
      for (const line of raw.split(/\r?\n/)) stream.push(line);
      const report = await analyze(raw, { scope, tokens: true });
      const { stats, findings } = report;
      assert.deepEqual(stats, stream.finish());
      const expected = raw.replace(/[^\n]+/g, line => line.trim() ? quoteUnsafe(line, { scope }) : line);
      assert.equal(quote(raw, report), expected);
      assert.equal(stats.records, sample.records);
      assert.deepEqual(counts(stats), scope ? sample.scoped : counts(sample));
      assert.equal(findings.filter(group => group.crossing).length, stats.crossings);
      assert.equal(findings.filter(group => group.kind === 'collision').length, stats.collisions);
      const entries = findings.flatMap(group => group.entries);
      assert.equal(entries.length, stats.unsafe);
      for (const entry of entries) assert.equal(raw.slice(entry.start, entry.end), entry.raw);
    }
  });
}

test('editor locations use UTF-16 offsets across BOM, CRLF, blank lines and astral text', async () => {
  const first = '\ufeff{"note":"PRIVATE 🧪","id":' + a + ',"cursor":730027840032501799}';
  const last = '  {"id":' + b + ',"copy":"' + b + '"}';
  const text = [first, ' \t', '{"id":"0001"}', last, ''].join('\r\n');
  const report = await analyze(text, { scope: '$.id', tokens: true });
  const { stats, findings: [group], tokens } = report;
  assert.deepEqual([stats.lines, stats.records, stats.blank, stats.integers], [4, 3, 1, 2]);
  assert.deepEqual(group.crossing, group.entries);
  assert.deepEqual(group.entries.map(e => [e.line, e.column, e.start, e.end]), [
    [1, first.indexOf(a) + 1, text.indexOf(a), text.indexOf(a) + a.length],
    [4, last.indexOf(b) + 1, text.indexOf(b), text.indexOf(b) + b.length]
  ]);
  assert.deepEqual(tokens.filter(t => t.change).map(t => text.slice(t.start, t.end)), [a, b]);
  assert.deepEqual(tokens.filter(t => t.type === 'string').map(t => text.slice(t.start, t.end)),
    ['"PRIVATE 🧪"', '"0001"', '"' + b + '"']);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE|cursor|730027840032501799/);
  assert.equal(quote(text, report), text.replace(a, '"' + a + '"').replace(b, '"' + b + '"'));
  assert.throws(() => quote(text.replace(a, b), report), /Source changed/);
});

test('a repeated first ID must use the other ID on the original line as its witness', async () => {
  const text = ['{}', '[' + a + ',' + a + '.0,' + b + ']', '', '9.007199254740992e15', b].join('\n');
  const { findings: [group], stats } = await analyze(text);
  assert.equal(stats.crossings, 1);
  assert.equal(stats.collisions, 1);
  assert.equal(group.distinct, 2);
  assert.equal(group.second, 2);
  assert.equal(group.entries.length, 5);
  assert.deepEqual(group.crossing, group.entries.slice(2, 4));
  assert.deepEqual(group.crossing.map(e => [e.line, e.path, text.slice(e.start, e.end)]), [
    [2, '$[2]', b], [4, '$', '9.007199254740992e15']
  ]);
});

test('crossings rank first but quoting still follows original source order', async () => {
  const text = '[1e400,-' + a + ',-' + b + ']\n' + a + '\n' + b;
  const report = await analyze(text);
  assert.deepEqual(report.findings.map(group => group.value), [a, '-' + a, 'Infinity']);
  assert.equal(report.findings[1].crossing, undefined);
  assert.equal(quote(text, report), '["1e400","-' + a + '","-' + b + '"]\n"' + a + '"\n"' + b + '"');
  const browser = vm.createContext({});
  for (const file of ['analyzer', 'jsonl', 'line-report']) {
    vm.runInContext(readFileSync(join(__dirname, '../extension', file + '.js'), 'utf8'), browser);
  }
  const other = await browser.IDLineReport.analyze(text);
  assert.equal(JSON.stringify(other), JSON.stringify(report));
  assert.equal(browser.IDLineReport.quote(text, other), quote(text, report));
});

test('editor errors locate the original source without retaining unselected content', async () => {
  const prefix = '{"note":"PRIVATE 🧪","id":1}\r\n\r\n';
  const bad = '{"id":2,"hidden":[1,]}';
  await assert.rejects(analyze(prefix + bad, { scope: '$.id' }), error => {
    assert.ok(error instanceof ScanError);
    assert.deepEqual([error.code, error.line, error.column, error.offset],
      ['TRAILING_COMMA', 3, bad.indexOf(']') + 1, prefix.length + bad.indexOf(']')]);
    assert.doesNotMatch(error.message + JSON.stringify(error), /PRIVATE|hidden/);
    return true;
  });
  await assert.rejects(analyze(prefix + '\ufeff42'), { code: 'UNEXPECTED_BOM', line: 3, offset: prefix.length });
  await assert.rejects(analyze('1', { scope: '$..id' }), { code: 'INVALID_SCOPE' });
  await assert.rejects(analyze('{}\n{}\n', { scope: '$.id' }), { code: 'NO_SCOPE_MATCH', line: 2, offset: 3 });
  await assert.rejects(analyze(' \r\n\t'), { code: 'EMPTY_JSONL', line: 2, offset: 3 });
});

test('the editor drops dense highlighting without losing findings or the quoted preview', async () => {
  const text = '[' + '0,'.repeat(9000) + '0]\n' + b;
  const report = await analyze(text, { tokens: true });
  assert.equal(report.tokens, undefined);
  assert.equal(report.stats.integers, 9002);
  assert.equal(report.findings[0].entries[0].start, text.indexOf(b));
  assert.equal(quote(text, report), text.replace(b, '"' + b + '"'));
});

test('editor limits cover the whole paste, even when each individual record fits', async () => {
  await assert.rejects(analyze(' '.repeat(limits.chars + 1)), { code: 'INPUT_LIMIT' });
  const ids = '[' + Array(limits.unsafe).fill(a).join(',') + ']\r\n';
  // A bare CR is whitespace within the physical line, even in a limit error.
  await assert.rejects(analyze(ids + '\r ' + a), {
    code: 'UNSAFE_LIMIT', line: 2, column: 3, offset: ids.length + 2
  });
  const longPaths = '{"' + 'k'.repeat(2048) + '":[' + Array(1024).fill(a).join(',') + ']}';
  await assert.rejects(analyze(longPaths + '\n' + longPaths), { code: 'PATH_LIMIT', line: 2 });
});

test('cancellation discards a stale partial scan before the invalid final record', async t => {
  let clock = 0, checks = 0;
  t.mock.method(Date, 'now', () => (clock += 25));
  const text = '42\n'.repeat(2048);
  const cancelled = await analyze(text + '{', { active: () => { checks++; return false; } });
  assert.equal(cancelled, null);
  assert.ok(checks > 0);
  const complete = await analyze(text, { active: () => true });
  assert.equal(complete.stats.records, 2048);
});
