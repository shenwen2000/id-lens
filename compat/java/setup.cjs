'use strict';

// Pinned versions from jackson-bom 3.3.1. Digests come from the corresponding
// .jar.sha256 files on Maven Central, never from a response at install time.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '.deps');
const artifacts = [
  ['com/fasterxml/jackson/core', 'jackson-annotations', '2.23',
    'e5b60c3088e0887b290ff9226394354589a1dad583743944b7f5538661056b4c'],
  ['tools/jackson/core', 'jackson-core', '3.3.1',
    '8a5fb3771f8ead7123bde52b5cf8d704e2e528547f0a67a1cf12b459971226eb'],
  ['tools/jackson/core', 'jackson-databind', '3.3.1',
    'da2c7a89502cec02cbfaa725a27ea7fe7b3668f01040f1fd8be0de739b7994a0']
];
const jars = artifacts.map(([group, name, version, sha256]) => {
  const file = name + '-' + version + '.jar';
  return { file, sha256, url: ['https://repo.maven.apache.org/maven2', group, name, version, file].join('/') };
});

function checkDirectory() {
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw Error('Missing or invalid compat/java/.deps/ directory. Run node compat/java/setup.cjs first.');
  }
  // The Java wildcard classpath loads every JAR in this directory.
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/\.jar$/i.test(entry.name) && (!entry.isFile() || !jars.some(jar => jar.file === entry.name))) {
      throw Error('Unexpected JAR in compat/java/.deps/. Keep only the pinned dependencies.');
    }
  }
}

function verify({ file, sha256 }, data) {
  if (createHash('sha256').update(data).digest('hex') !== sha256) {
    throw Error('SHA-256 mismatch for ' + file + '. No file was overwritten.');
  }
}

// Importing the adapter or resolving the classpath never installs anything.
function classpath() {
  checkDirectory();
  return jars.map(jar => {
    const target = path.join(dir, jar.file);
    if (!fs.existsSync(target)) throw Error('Missing ' + jar.file + '. Run node compat/java/setup.cjs first.');
    verify(jar, fs.readFileSync(target));
    return target;
  }).join(path.delimiter);
}

async function setup(checkOnly) {
  if (!checkOnly) {
    fs.mkdirSync(dir, { recursive: true });
    checkDirectory();
    for (const jar of jars) {
      const target = path.join(dir, jar.file);
      if (fs.existsSync(target)) continue;
      const response = await fetch(jar.url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error('Maven Central returned HTTP ' + response.status + ' for ' + jar.file);
      const data = Buffer.from(await response.arrayBuffer());
      verify(jar, data);
      fs.writeFileSync(target, data, { flag: 'wx' });
    }
  }
  classpath();
}

module.exports = { classpath };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--check')) {
    console.error('Usage: node compat/java/setup.cjs [--check]');
    process.exitCode = 2;
  } else {
    setup(args[0] === '--check').then(() => {
      console.log('Verified SHA-256 for all three Jackson JARs.');
    }).catch(error => {
      console.error('Jackson setup: %s', error.message);
      process.exitCode = 1;
    });
  }
}
