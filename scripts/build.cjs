'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { crc32, deflateRawSync } = require('node:zlib');
const { version } = require('../package.json');

const root = path.resolve(__dirname,'..');
const target = path.join(root,'dist');
const read = name => fs.readFileSync(path.join(root,name));
const ext = name => read('extension/'+name).toString('utf8');
const write = (name,data) => {
  fs.writeFileSync(path.join(target,name),data);
  console.log('dist/'+name);
};
function snapshot(name,body) {
  if (process.argv.includes('--check')) {
    if (read(name).toString('utf8') !== body) throw Error(name+' is stale. Run npm run build.');
  } else {
    fs.mkdirSync(path.dirname(path.join(root,name)),{recursive:true});
    fs.writeFileSync(path.join(root,name),body);
  }
}
fs.mkdirSync(target,{recursive:true});
if (JSON.parse(ext('manifest.json')).version !== version) throw Error('Manifest version does not match package.json');

// Read fixtures as text. Parsing their numbers here would destroy the evidence.
const catalog = JSON.parse(read('cases/catalog.json'));
const samples = catalog.map(({slug,en,zh})=>{
  if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid case slug');
  return {slug,en,zh,raw:read('cases/'+slug+'.json').toString('utf8').trim()};
});
const pairs = JSON.parse(read('cases/after/catalog.json'));
const diffSamples = pairs.map(({slug,en,zh,fromInspector})=>{
  if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid comparison slug');
  const file = slug + '.json';
  const before = read((fromInspector ? 'cases/' : 'cases/before/')+file).toString('utf8').trim();
  const after = read('cases/after/'+file).toString('utf8').trim();
  return {slug,en,zh,before,after};
});
const logs = JSON.parse(read('cases/lines/catalog.json'));
const lineSamples = logs.map(({slug,en,zh})=>{
  if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid JSON Lines slug');
  return {slug,en,zh,raw:read('cases/lines/'+slug+'.jsonl').toString('utf8').trimEnd()};
});
const embed = value => JSON.stringify(value,null,2).replaceAll('<','\\u003c');
snapshot('extension/cases.js','// Generated from cases/ by npm run build.\n' +
  'globalThis.IDCases = '+embed(samples)+';\n' +
  'globalThis.IDLineCases = '+embed(lineSamples)+';\n' +
  'globalThis.IDDiffCases = '+embed(diffSamples)+';\n');
if (process.argv.includes('--examples')) process.exit(0);

// The offline file is the same panel with its local resources embedded.
const logo = 'data:image/svg+xml;base64,'+read('extension/icons/lens.svg').toString('base64');
const scripts = [];
const scriptNames = [];
const offline = ext('panel.html')
  .replaceAll('icons/lens.svg',logo)
  .replace('<link rel="stylesheet" href="panel.css">',()=>'<style>\n'+ext('panel.css')+'\n</style>')
  .replace(/^  <script defer src="([\w.-]+)"><\/script>\r?\n/gm,(_,file)=>{
    scriptNames.push(file);
    const source = ext(file);
    if (/<\/script/i.test(source)) throw Error('Unexpected closing script tag in '+file);
    scripts.push(source);
    return '';
  })
  .replace('</body>',()=>'<script>\n'+scripts.join('\n')+'\n</script>\n</body>');
const requiredScripts = ['analyzer.js','jsonl.js','line-report.js','network.js','strings.js',
  'cases.js','scope-ui.js','diff-ui.js','panel.js'];
if (scripts.length !== requiredScripts.length || !requiredScripts.every((s,i)=>scriptNames[i] === s) ||
    /<script[^>]*src=/.test(offline)) throw Error('Incomplete offline build');
const results = JSON.parse(read('compat/results.json'));
const summary = require('../compat/check.cjs').verify(results);
const { integerFields } = require('../extension/analyzer.js');
for (const [slug, fields] of Object.entries(results.fields)) {
  const raw = samples.find(s => s.slug === slug).raw;
  const selected = fields.map(f => f.path);
  const all = integerFields(raw).map(f => f.path);
  let command = 'node bin/id-lens.cjs --compare all cases/' + slug + '.json';
  if (JSON.stringify(selected) !== JSON.stringify(all)) {
    for (const parts of selected) {
      const pointer = parts.map(k => '/' + String(k).replaceAll('~','~0').replaceAll('/','~1')).join('');
      if (!/^\/[a-zA-Z0-9_~./-]*$/.test(pointer)) throw Error('Unsafe command argument for ' + slug);
      command += ' --path ' + pointer;
    }
  }
  summary[slug].command = command;
}
const paired = Object.keys(results.fields).join(' ');
const demo = offline
  .replace('<title>', [
    '<meta name="description" content="Find 64-bit ID collisions across JSON Lines, filter by field path and compare raw JSON. Inspect locally in your browser.">',
    '<meta name="referrer" content="no-referrer">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">',
    '<title>'
  ].join('\n  '))
  .replace('<span class="local">','<a id="demo-repo" href="https://github.com/shenwen2000/id-lens" target="_blank" rel="noopener noreferrer">GitHub ↗</a>\n      <span class="local">')
  .replace('          <div id="sample-menu" class="menu" hidden></div>\n        </div>',
    '$&\n        <a id="demo-compare" data-paired="'+paired+'" data-t="compare" hidden></a>');
if (!demo.includes('id="demo-compare"')) throw Error('Inspector comparison link missing');
snapshot('docs/index.html',demo);

// Replay recorded results. Building the demo needs only Node.js.
const comparison = require('../compat/html.cjs').render(results, summary);
snapshot('docs/compare/index.html',comparison);
if (process.argv.includes('--check') || process.argv.includes('--site')) {
  console.log('Generated examples, inspector and parser comparison are current.');
  process.exit(0);
}
write('ID-Lens.html',offline);
write('ID-Lens-Parsers.html',comparison);

// Small, deterministic ZIP32 archives. Fixed 1980-01-01 timestamp, UTF-8, no file extras.
function archive(entries) {
  const parts = [], directory = [];
  let offset = 0;
  for (const [filename,bytes] of entries) {
    const name = Buffer.from(filename);
    const compressed = deflateRawSync(bytes,{level:9});
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50,0);
    header.writeUInt16LE(20,4);
    header.writeUInt16LE(0x0800,6);
    header.writeUInt16LE(8,8);
    header.writeUInt16LE(33,12);
    header.writeUInt32LE(crc32(bytes),14);
    header.writeUInt32LE(compressed.length,18);
    header.writeUInt32LE(bytes.length,22);
    header.writeUInt16LE(name.length,26);
    parts.push(header,name,compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50,0);
    central.writeUInt16LE(20,4);
    header.copy(central,6,4,30);
    central.writeUInt32LE(offset,42);
    directory.push(central,name);
    offset += header.length+name.length+compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length,8);
  end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(directory.reduce((n,b)=>n+b.length,0),12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,...directory,end]);
}

const files = ['manifest.json','action.js','devtools.html','devtools.js',
  ...requiredScripts,'panel.html','panel.css',
  'icons/lens.svg','icons/16.png','icons/32.png','icons/48.png','icons/128.png'];
write('id-lens-extension-v'+version+'.zip',archive([
  ...files.map(f=>[f,read('extension/'+f)]), ['LICENSE',read('LICENSE')]
]));

const source = ['package.json','scripts/build.cjs','scripts/smoke.cjs','bin/id-lens.cjs','bin/read-lines.cjs',
  'test/scope.test.cjs','test/jsonl.test.cjs','test/cli-scope.test.cjs','test/cli-jsonl.test.cjs','test/line-report.test.cjs',
  'test/analyzer.test.cjs','test/network.test.cjs','test/cli.test.cjs','test/cases.test.cjs','test/compat.test.cjs',
  'test/diff.test.cjs','test/fields.test.cjs','test/compare.test.cjs',
  'compat/README.md','compat/check.cjs','compat/javascript.cjs','compat/python.py',
  'compat/runner.cjs','compat/report.cjs','compat/html.cjs','compat/replay.cjs',
  'compat/go/README.md','compat/go/main.go','compat/go/main_test.go',
  'compat/java/README.md','compat/java/.gitignore','compat/java/Main.java','compat/java/MainTest.java','compat/java/setup.cjs',
  'compat/rust/README.md','compat/rust/.gitignore','compat/rust/Cargo.toml','compat/rust/Cargo.lock',
  'compat/rust/build.rs','compat/rust/src/main.rs','compat/rust/tests/probe.rs',
  'compat/page.html','compat/probes.json','compat/results.json','docs/compare/index.html',
  'README.md','README.zh-CN.md','LICENSE','.gitignore','.gitattributes','docs/preview.png',
  'docs/diff.png','docs/parsers.png','docs/parsers.zh-CN.png','docs/diff.md','CHANGELOG.md','extension/analyzer.d.ts',
  'docs/lines.md','docs/lines.png','docs/lines.zh-CN.png','extension/jsonl.d.ts',
  'CONTRIBUTING.md','ROADMAP.md','docs/index.html','docs/cover.svg','docs/.nojekyll',
  '.github/ISSUE_TEMPLATE/bug_report.md','.github/ISSUE_TEMPLATE/case.md',
  'cases/catalog.json',...samples.map(s=>'cases/'+s.slug+'.json'),
  'cases/lines/catalog.json',...lineSamples.map(s=>'cases/lines/'+s.slug+'.jsonl'),
  'cases/after/catalog.json',...pairs.map(s=>'cases/after/'+s.slug+'.json'),
  ...pairs.filter(s=>!s.fromInspector).map(s=>'cases/before/'+s.slug+'.json'),
  ...files.map(f=>'extension/'+f)];
write('id-lens-source-v'+version+'.zip',archive(source.map(f=>['id-lens/'+f,read(f)])));
