/* One physical line per push. The caller owns the record, never the scanner. */
(function (root) {
  'use strict';

  const commonJS = typeof module === 'object' && module.exports;
  const lens = commonJS ? require('./analyzer.js') : root.IDLens;
  // Count every unsafe Number, even after its collision has been reported.
  // Only outstanding witnesses consume the UTF-16 path + raw text budget.
  const limits = Object.freeze({ buckets: 10000, text: 4 * 1024 * 1024 });

  function failure(code, line, offset = 0) {
    const error = new lens.ScanError(code, '', 0);
    const column = offset + 1;
    error.message = code + ' (line ' + line + ', column ' + column + ')';
    return Object.assign(error, { line, offset, column });
  }

  // A short substring (including a property name) can pin the entire record.
  // Copy code units exactly, including escaped or unpaired surrogates. Both
  // fields are individually bounded by the analyzer (at most 8192 units).
  function detach(text) {
    const units = new Uint16Array(text.length);
    for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
    return String.fromCharCode(...units);
  }

  function witness(entry) {
    return { ...entry, raw: detach(entry.raw), path: detach(entry.path) };
  }

  function size(entry) {
    return entry ? entry.raw.length + entry.path.length : 0;
  }

  function create({ scope } = {}) {
    if (scope !== undefined) lens.validateScope(scope);
    const buckets = new Map();
    const totals = { lines: 0, records: 0, blank: 0, numbers: 0, integers: 0,
      unsafe: 0, rounded: 0, overflow: 0, collisions: 0, crossings: 0 };
    let retained = 0, finished = false, failed;

    function scan(text, tokens) {
      const line = ++totals.lines;
      if (typeof text !== 'string') throw new TypeError('Expected a JSON line');
      if (text.length > lens.limits.chars) throw failure('INPUT_LIMIT', line);
      const lf = text.indexOf('\n');
      if (lf !== -1) throw failure('JSONL_MULTILINE', line, lf);
      let start = line === 1 && text.charCodeAt(0) === 0xfeff ? 1 : 0;
      while (text[start] === ' ' || text[start] === '\t' || text[start] === '\r') start++;
      if (text.charCodeAt(start) === 0xfeff) throw failure('UNEXPECTED_BOM', line, start);
      if (start === text.length) {
        totals.blank++;
        return null;
      }

      const report = lens.analyze(text, { scope, tokens });
      totals.records++;
      for (const field of ['numbers', 'integers', 'unsafe', 'rounded', 'overflow']) {
        totals[field] += report.stats[field];
      }

      const crossings = [], fresh = [];
      for (const group of report.findings) {
        for (const entry of group.entries) {
          entry.line = line;
          entry.column = entry.start + 1;
        }
        const current = group.entries[0];
        // Key by the actual JS Number, including signed infinities. The
        // display text and the exact stored integer may differ.
        const key = Number(current.raw);
        const prior = buckets.get(key);
        if (prior === undefined) {
          fresh.push(group);
          continue;
        }
        if (prior === null) continue; // Already reported across lines.

        // Until a crossing, all distinct values are on the first line.
        // Two witnesses suffice even if a later record repeats one of them.
        let first = prior.first, second = current;
        if (first.raw === current.raw || lens.integerIdentity(first.raw) === lens.integerIdentity(current.raw)) {
          if (prior.other) first = prior.other;
          else if (group.second !== undefined) second = group.entries[group.second];
          else continue;
        }
        crossings.push({ value: group.value, stored: group.stored, first, second: witness(second) });
        totals.crossings++;
        if (!prior.other) totals.collisions++;
        retained -= prior.size;
        buckets.set(key, null);
      }

      // Release completed witnesses before measuring what survives this line.
      for (const group of fresh) {
        const first = group.entries[0];
        const other = group.second === undefined ? undefined : group.entries[group.second];
        if (buckets.size >= limits.buckets) throw failure('JSONL_BUCKET_LIMIT', line, first.start);
        const units = size(first) + size(other);
        retained += units;
        if (retained > limits.text) throw failure('JSONL_TEXT_LIMIT', line, first.start);
        if (other) totals.collisions++;
        buckets.set(Number(first.raw), {
          first: witness(first), other: other && witness(other), size: units
        });
      }
      return { line, ...report, crossings };
    }

    function push(text, { tokens = false } = {}) {
      if (failed) throw failed;
      if (finished) throw new Error('Cannot push after finish()');
      try {
        return scan(text, tokens);
      } catch (error) {
        buckets.clear();
        failed = error instanceof lens.ScanError
          ? failure(error.code, totals.lines, error.offset) : error;
        throw failed;
      }
    }

    function finish() {
      if (failed) throw failed;
      buckets.clear();
      if (!totals.records) failed = failure('EMPTY_JSONL', totals.lines || 1);
      else if (scope !== undefined && !totals.numbers) failed = failure('NO_SCOPE_MATCH', totals.lines);
      if (failed) throw failed;
      finished = true;
      return { ...totals };
    }

    return { push, finish };
  }

  const api = Object.freeze({ create, limits });
  if (commonJS) module.exports = api;
  else root.IDLines = api;
})(globalThis);
