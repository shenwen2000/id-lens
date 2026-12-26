/* A lossless walk over JSON source. Shared by DevTools, the offline page and Node. */
(function (root) {
  'use strict';

  const limits = Object.freeze({
    chars: 2 * 1024 * 1024, tokens: 250000, depth: 128,
    unsafe: 10000, changes: 10000, fields: 256, numberLength: 1024, pathLength: 8192, totalPaths: 4 * 1024 * 1024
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
    return scan(text, options);
  }

  // In comparison mode, index the original values in source order instead of
  // building collision groups. Both modes share validation and token limits.
  function scan(text, options, index, visit) {
    if (typeof text !== 'string') throw new TypeError('Expected raw JSON text');
    if (text.length > limits.chars) throw new ScanError('INPUT_LIMIT', text, 0);
    const tokens = options.tokens ? [] : null;
    const groups = new Map();
    const parts = visit ? [] : null;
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
      if (isKey || index || visit) return JSON.parse(matched[0]);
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
      if (!index && !visit && Number.isSafeInteger(value) && !/[.eE]/.test(raw)) {
        stats.integers++;
        return;
      }
      const key = integerKey(raw);
      if (key === null) return null;
      stats.integers++;
      if (Number.isSafeInteger(value)) return key;
      if (++stats.unsafe > limits.unsafe) error('UNSAFE_LIMIT', start);
      if (index || visit) return key;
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
      const entry = (index || visit) && { line, column: pos - lineStart + 1, start: pos, key: null };
      if (index) index(path, entry);
      if (ch === '"') {
        const value = readString(false);
        if (entry) {
          entry.type = 'string';
          if (/^-?[0-9]+$/.test(value)) entry.key = value;
        }
      } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
        const key = readNumber(path);
        if (entry) { entry.type = 'number'; entry.key = key; }
      } else if (ch === '[' || ch === '{') {
        if (entry) entry.type = ch === '[' ? 'array' : 'object';
        readContainer(path, depth, ch);
      } else {
        const literal = ch === 't' ? 'true' : ch === 'f' ? 'false' : ch === 'n' ? 'null' : '';
        if (!literal || !text.startsWith(literal, pos)) error('EXPECTED_VALUE');
        if (entry) entry.type = ch === 'n' ? 'null' : 'boolean';
        take('literal', literal.length);
      }
      if (entry) entry.end = pos;
      if (visit && entry.key !== null) visit(parts, entry);
    }
    function readContainer(path, depth, ch) {
      const object = ch === '{', close = object ? '}' : ']';
      const seen = object ? new Set() : null;
      take('open');
      space();
      if (text[pos] === close) { take('close'); return; }
      for (let i = 0; ; i++) {
        let segment, part = i;
        if (object) {
          const keyStart = pos, key = readString(true);
          // Some parsers replace lone surrogates, potentially selecting a different key.
          if (visit && /[\ud800-\udfff]/u.test(key)) error('INVALID_PATH_UNICODE', keyStart);
          if (seen.has(key)) error('DUPLICATE_KEY', keyStart);
          seen.add(key);
          space();
          if (text[pos] !== ':') error('EXPECTED_COLON');
          take('colon');
          segment = property(key);
          part = key;
        } else segment = '[' + i + ']';
        if (parts) parts.push(part);
        readValue(path + segment, depth + 1);
        if (parts) parts.pop();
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
    if (index || visit) return;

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

  // Select integer leaves by RFC 6901 JSON Pointer. Keep array indexes typed
  // so a native adapter never has to guess whether "0" is an object key.
  function integerFields(text, pointers = []) {
    if (!Array.isArray(pointers)) throw new ScanError('INVALID_POINTER', '', 0);
    if (pointers.length > limits.fields) throw new ScanError('FIELD_LIMIT', '', 0);
    // Decode each selector once. Re-encoding a long ancestor key for every
    // array element can otherwise dwarf the work of scanning the document.
    const root = new Map(), match = Symbol();
    for (const [index, pointer] of pointers.entries()) {
      if (typeof pointer !== 'string' || (pointer !== '' && !pointer.startsWith('/')) ||
          /~(?![01])|[\ud800-\udfff]/u.test(pointer)) {
        throw new ScanError('INVALID_POINTER', '', 0);
      }
      if (pointer.length > limits.pathLength * 2) throw new ScanError('PATH_LIMIT', '', 0);
      const segments = pointer.split('/', limits.depth + 2).slice(1);
      if (segments.length > limits.depth) throw new ScanError('DEPTH_LIMIT', '', 0);
      let current = root;
      for (const part of segments) {
        const name = part.replaceAll('~1', '/').replaceAll('~0', '~');
        if (!current.has(name)) current.set(name, new Map());
        current = current.get(name);
      }
      if (current.has(match)) throw new ScanError('DUPLICATE_POINTER', '', 0);
      current.set(match, index);
    }
    const fields = [];
    let found = 0;
    scan(text, {}, null, (parts, entry) => {
      let i = found;
      if (pointers.length) {
        let current = root;
        for (const part of parts) {
          current = current.get(String(part));
          if (!current) return;
        }
        i = current.get(match);
        if (i === undefined) return;
      }
      if (++found > limits.fields) throw new ScanError('FIELD_LIMIT', text, entry.start);
      fields[i] = {
        path: parts.slice(),
        literal: text.slice(entry.start, entry.end),
        key: (entry.type === 'number' ? 'n:' : 's:') + entry.key
      };
    });
    if (pointers.length && found !== pointers.length) throw new ScanError('EXPECTED_INTEGER_AT_POINTER', text, 0);
    return fields;
  }

  // Never copy a container or an unrelated string into the comparison report.
  function snapshot(text, entry) {
    if (!entry) return null;
    const { type, key, line, column, start, end } = entry;
    const hide = type === 'object' || type === 'array' || (type === 'string' && key === null);
    return { type, raw: hide ? null : text.slice(start, end), line, column, start, end };
  }

  function changeKind(beforeText, before, after) {
    if (!before) return 'added';
    if (!after) return 'removed';
    if (before.type === after.type && before.key === after.key) return null;
    // Compare to the shortest decimal JSON would write, not the full binary64
    // integer. Both may differ from the original, and from one another.
    if (before.type === 'number' && before.key !== null) {
      const number = Number(beforeText.slice(before.start, before.end));
      if (!Number.isFinite(number) && after.type === 'null') return 'overflow';
      if (Number.isFinite(number) && after.type === 'number' &&
          integerKey(String(number)) === after.key) return 'rounded';
    }
    return before.type === after.type ? 'changed' : 'type';
  }

  function diff(beforeText, afterText) {
    // Map insertion order preserves the original paths (including containers)
    // followed by new paths. A replaced container can also lose integer children.
    const pairs = new Map();
    let pathChars = 0;
    function collect(text, side) {
      try {
        scan(text, {}, (path, entry) => {
          let pair = pairs.get(path);
          if (!pair) {
            pathChars += path.length;
            if (pathChars > limits.totalPaths) throw new ScanError('PATH_LIMIT', text, entry.start);
            pair = { before: null, after: null };
            pairs.set(path, pair);
          }
          pair[side] = entry;
        });
      } catch (error) {
        if (error instanceof ScanError) error.side = side;
        throw error;
      }
    }
    collect(beforeText, 'before');
    collect(afterText, 'after');
    const stats = { compared: 0, changes: 0, rounded: 0, overflow: 0, type: 0, changed: 0, removed: 0, added: 0 };
    const changes = [];
    for (const [path, { before, after }] of pairs) {
      if (before?.key == null && after?.key == null) continue;
      stats.compared++;
      const kind = changeKind(beforeText, before, after);
      if (!kind) continue;
      if (changes.length >= limits.changes) {
        const error = new ScanError('CHANGE_LIMIT', after ? afterText : beforeText, (after || before).start);
        error.side = after ? 'after' : 'before';
        throw error;
      }
      stats[kind]++;
      stats.changes++;
      changes.push({ path, kind, before: snapshot(beforeText, before), after: snapshot(afterText, after) });
    }
    return { stats, changes };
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

  const api = Object.freeze({ limits, analyze, diff, integerFields, quoteUnsafe, format, ScanError });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IDLens = api;
})(globalThis);
