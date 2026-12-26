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
fs.mkdirSync(target,{recursive:true});
if (JSON.parse(ext('manifest.json')).version !== version) throw Error('Manifest version does not match package.json');

// The offline file is the same panel with its local resources embedded.
const logo = 'data:image/svg+xml;base64,'+read('extension/icons/lens.svg').toString('base64');
const scripts = [];
const offline = ext('panel.html')
  .replaceAll('icons/lens.svg',logo)
  .replace('<link rel="stylesheet" href="panel.css">',()=>'<style>\n'+ext('panel.css')+'\n</style>')
  .replace(/<script defer src="([\w.-]+)"><\/script>/g,(_,file)=>{
    const source = ext(file);
    if (/<\/script/i.test(source)) throw Error('Unexpected closing script tag in '+file);
    scripts.push(source);
    return '';
  })
  .replace('</body>',()=>'<script>\n'+scripts.join('\n')+'\n</script>\n</body>');
if (scripts.length !== 4 || /<script[^>]*src=/.test(offline)) throw Error('Incomplete offline build');
write('ID-Lens.html',offline);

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
  'analyzer.js','network.js','strings.js','panel.html','panel.css','panel.js',
  'icons/lens.svg','icons/16.png','icons/32.png','icons/48.png','icons/128.png'];
write('id-lens-extension-v'+version+'.zip',archive(files.map(f=>[f,read('extension/'+f)])));

const source = ['package.json','scripts/build.cjs','bin/id-lens.cjs',
  'test/analyzer.test.cjs','test/network.test.cjs','test/cli.test.cjs',
  'README.md','README.zh-CN.md','LICENSE','.gitignore','docs/preview.png',
  ...files.map(f=>'extension/'+f)];
write('id-lens-source-v'+version+'.zip',archive(source.map(f=>['id-lens/'+f,read(f)])));
