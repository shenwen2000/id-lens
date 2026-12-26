/* A lossless walk over JSON source. Shared by DevTools, the offline page and Node. */
(function (root) {
  'use strict';

  const limits = Object.freeze({
    chars: 2 * 1024 * 1024, tokens: 250000, depth: 128,
    unsafe: 10000, numberLength: 1024, pathLength: 8192, totalPaths: 4 * 1024 * 1024
  });

  class ScanError extends Error {
    constructor(code, source, offset) {
      const rows = source.slice(0, offset).split(/\r\n?|\n/);
      const line = rows.length, column = rows[line - 1].length + 1;
      super(code + ' (line ' + line + ', column ' + column + ')');
      this.name = 'ScanError';
      Object.assign(this, { code, offset, line, column });
    }
  }

  // An exact integer key without ever expanding an untrusted exponent.
  // 100, 1e2 and 100.00 all have the key "1e2". Fractions are out of scope.
  function integerKey(raw) {
    const [mantissa, exp] = raw.split(/[eE]/);
    const point = mantissa.indexOf('.');
    const scale = point < 0 ? 0 : mantissa.length - point - 1;
    const digits = mantissa.replace('-', '').replace('.', '').replace(/^0+/, '');
    if (!digits) return '0';
    let end = digits.length;
    while (digits[end - 1] === '0') end--;
    const power = BigInt(exp || '0') + BigInt(digits.length - end - scale);
    if (power < 0n) return null;
    return (raw[0] === '-' ? '-' : '') + digits.slice(0, end) + 'e' + power;
  }

  function property(key) {
    if (/^[A-Za-z_$][\w$]*$/.test(key)) return '.' + key;
    const quoted = JSON.stringify(key).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
      c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    return '[' + quoted + ']';
  }

  function analyze(text, options = {}) {
    if (typeof text !== 'string') throw new TypeError('Expected raw JSON text');
    if (text.length > limits.chars) throw new ScanError('INPUT_LIMIT', text, 0);
    const tokens = options.tokens ? [] : null;
    const groups = new Map();
    const stats = { numbers: 0, integers: 0, unsafe: 0, rounded: 0, overflow: 0, collisions: 0 };
    const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?/y;
    const string = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"/y;
    let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    let line = 1, lineStart = 0, count = 0, pathChars = 0;

    function error(code, at = pos) { throw new ScanError(code, text, at); }
    function space() {
      while (pos < text.length) {
        const char = text[pos];
        if (char === ' ' || char === '\t') pos++;
        else if (char === '\n' || char === '\r') {
          pos += char === '\r' && text[pos + 1] === '\n' ? 2 : 1;
          lineStart = pos;
          line++;
        } else break;
      }
    }
    function take(type, length = 1) {
      if (++count > limits.tokens) error('TOKEN_LIMIT');
      if (tokens) tokens.push({ type, start: pos, end: pos + length });
      pos += length;
    }
    function readString(isKey) {
      string.lastIndex = pos;
      const matched = string.exec(text);
      if (!matched) error(isKey ? 'EXPECTED_KEY' : 'BAD_STRING');
      take(isKey ? 'key' : 'string', matched[0].length);
      if (isKey) return JSON.parse(matched[0]);
    }
    function readNumber(path) {
      number.lastIndex = pos;
      const raw = number.exec(text)?.[0];
      if (!raw) error('BAD_NUMBER');
      if (raw.length > limits.numberLength) error('NUMBER_LIMIT');
      const start = pos;
      take('number', raw.length);
      if (/[.0-9eE]/.test(text[pos] || '')) error('BAD_NUMBER');
      stats.numbers++;
      const value = Number(raw);
      if (Number.isSafeInteger(value) && !/[.eE]/.test(raw)) {
        stats.integers++;
        return;
      }
      const key = integerKey(raw);
      if (key === null) return;
      stats.integers++;
      if (Number.isSafeInteger(value)) return;
      if (++stats.unsafe > limits.unsafe) error('UNSAFE_LIMIT', start);
      pathChars += path.length;
      if (pathChars > limits.totalPaths) error('PATH_LIMIT', start);
      let group = groups.get(value);
      if (!group) {
        const finite = Number.isFinite(value);
        const stored = finite ? BigInt(value).toString() : null;
        group = {
          value: String(value), stored, storedKey: finite ? integerKey(stored) : null,
          displayKey: finite ? integerKey(String(value)) : null,
          distinct: new Set(), entries: []
        };
        groups.set(value, group);
      }
      const change = !group.stored ? 'overflow' : group.storedKey !== key ? 'rounded'
        : group.displayKey !== key ? 'display' : 'unsafe';
      if (change === 'rounded' || change === 'overflow') stats[change]++;
      const entry = { raw, path, line, column: start - lineStart + 1, start, end: pos, change };
      if (group.distinct.size === 1 && !group.distinct.has(key)) group.second = group.entries.length;
      group.distinct.add(key);
      group.entries.push(entry);
      if (tokens) tokens[tokens.length - 1].change = change;
    }

    function readValue(path, depth) {
      if (depth > limits.depth) error('DEPTH_LIMIT');
      if (path.length > limits.pathLength) error('PATH_LIMIT');
      space();
      const ch = text[pos];
      if (ch === '"') { readString(false); return; }
      if (ch === '-' || (ch >= '0' && ch <= '9')) { readNumber(path); return; }
      if (ch !== '[' && ch !== '{') {
        const literal = ch === 't' ? 'true' : ch === 'f' ? 'false' : ch === 'n' ? 'null' : '';
        if (!literal || !text.startsWith(literal, pos)) error('EXPECTED_VALUE');
        take('literal', literal.length);
        return;
      }
      const object = ch === '{', close = object ? '}' : ']';
      const seen = object ? new Set() : null;
      take('open');
      space();
      if (text[pos] === close) { take('close'); return; }
      for (let i = 0; ; i++) {
        let segment;
        if (object) {
          const keyStart = pos, key = readString(true);
          if (seen.has(key)) error('DUPLICATE_KEY', keyStart);
          seen.add(key);
          space();
          if (text[pos] !== ':') error('EXPECTED_COLON');
          take('colon');
          segment = property(key);
        } else segment = '[' + i + ']';
        readValue(path + segment, depth + 1);
        space();
        if (text[pos] === close) { take('close'); return; }
        if (text[pos] !== ',') error('EXPECTED_COMMA');
        take('comma');
        space();
        if (text[pos] === close) error('TRAILING_COMMA');
      }
    }
    readValue('$', 0);
    space();
    if (pos !== text.length) error('EXTRA_TEXT');

    const findings = [];
    for (const group of groups.values()) {
      const { value, stored, entries, distinct } = group;
      const kind = distinct.size > 1 ? 'collision' : entries[0].change;
      if (kind === 'collision') stats.collisions++;
      findings.push({ kind, value, stored, distinct: distinct.size, second: group.second, entries });
    }
    const order = { collision: 0, overflow: 1, rounded: 2, display: 3, unsafe: 4 };
    findings.sort((a, b) => order[a.kind] - order[b.kind]);
    return tokens ? { stats, findings, tokens } : { stats, findings };
  }

  // Only insert quotes. No parse/stringify round trip that could alter adjacent fields.
  function quoteUnsafe(text) {
    const { findings } = analyze(text);
    const entries = findings.flatMap(group => group.entries).sort((a, b) => a.start - b.start);
    let cursor = 0;
    const output = [];
    for (const entry of entries) {
      output.push(text.slice(cursor, entry.start), '"', entry.raw, '"');
      cursor = entry.end;
    }
    output.push(text.slice(cursor));
    return output.join('');
  }

  function format(text) {
    const { tokens } = analyze(text, { tokens: true });
    const out = [];
    let indent = 0, size = 0;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i], previous = tokens[i - 1]?.type;
      if (t.type === 'close') indent--;
      let gap = '';
      if (previous === 'colon') gap = ' ';
      else if (previous === 'comma' || (previous === 'open' && t.type !== 'close') ||
        (t.type === 'close' && previous !== 'open')) gap = '\n' + '  '.repeat(indent);
      size += gap.length + t.end - t.start;
      if (size > limits.chars) throw new ScanError('INPUT_LIMIT', text, 0);
      out.push(gap, text.slice(t.start, t.end));
      if (t.type === 'open') indent++;
    }
    return out.join('');
  }

  const api = Object.freeze({ limits, analyze, quoteUnsafe, format, ScanError });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IDLens = api;
})(globalThis);
