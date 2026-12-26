'use strict';
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { run: javascript } = require('./javascript.cjs');

const root = join(__dirname, '..');
const languages = ['javascript', 'python', 'go', 'java', 'rust'];
const profiles = ['javascript', 'python', 'go', 'goNumber', 'java', 'rust'];
const hints = {
  python: 'Install Python 3.9+ or set IDLENS_PYTHON to its executable.',
  go: 'Install Go 1.18+ and put go on PATH.',
  java: 'Use a JDK 17+ and run node compat/java/setup.cjs.',
  rust: 'Install Rust and run cargo fetch --locked --manifest-path compat/rust/Cargo.toml.'
};

class ComparisonError extends Error {}

function parseLanguages(option) {
  if (option === 'all') return languages;
  const items = option.split(',').map(name => name === 'js' ? 'javascript' : name);
  if (items.some(name => !languages.includes(name)) || new Set(items).size !== items.length) {
    throw new ComparisonError('Choose all or a comma-separated list of js,python,go,java,rust without repeats.');
  }
  return languages.filter(name => items.includes(name));
}

function command(name, python) {
  switch (name) {
    case 'python':
      return [python || process.env.IDLENS_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
        ['-I', '-B', 'compat/python.py']];
    case 'go':
      return ['go', ['run', './compat/go/main.go']];
    case 'java':
      return ['java', ['-cp', require('./java/setup.cjs').classpath(), 'compat/java/Main.java']];
    case 'rust':
      return ['cargo', ['run', '--quiet', '--frozen', '--manifest-path', 'compat/rust/Cargo.toml', '--']];
  }
}

// Only the selected local parsers receive the original document, over stdin.
// Never include the source in argv, temporary files or a native error message.
function capture(selected, request, python) {
  const input = request && JSON.stringify(request);
  const reports = {};
  for (const name of selected) {
    if (name === 'javascript') {
      reports.javascript = javascript(request);
      continue;
    }
    try {
      const [executable, args] = command(name, python);
      if (request) args.push('--stdin');
      const result = spawnSync(executable, args, {
        cwd: root, input, encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024,
        env: name === 'go' ? {
          ...process.env, GOPROXY: 'off', GOTOOLCHAIN: 'local', GOWORK: 'off', GO111MODULE: 'off', GOTELEMETRY: 'off'
        } : process.env
      });
      if (result.error || result.status !== 0) throw Error();
      const output = JSON.parse(result.stdout);
      for (const id of name === 'go' ? ['go', 'goNumber'] : [name]) {
        reports[id] = name === 'python' ? output : output[id];
        if (!reports[id]?.runtime || !reports[id].cases) throw Error();
      }
    } catch {
      throw new ComparisonError('Could not run ' + name + '. ' + hints[name]);
    }
  }
  return reports;
}

module.exports = { capture, parseLanguages, languages, profiles, ComparisonError };
