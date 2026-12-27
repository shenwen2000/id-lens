/* Bounded editor view of a JSON Lines file. The CLI consumes IDLines directly. */
(function (root) {
  'use strict';
  const commonJS = typeof module === 'object' && module.exports;
  const lens = commonJS ? require('./analyzer.js') : root.IDLens;
  const lines = commonJS ? require('./jsonl.js') : root.IDLines;
  // Private source identity and offsets guard against stale or mutated views.
  // They disappear with the report and never appear in serialized output.
  const previews = new WeakMap();

  // The stream only retains witnesses. The editor needs every source offset
  // for jumps, highlighting and the quoted preview, within the usual limits.
  async function analyze(text, { scope, tokens: highlight, active } = {}) {
    if (text.length > lens.limits.chars) throw new lens.ScanError('INPUT_LIMIT', '', 0);
    const stream = lines.create({ scope });
    const groups = new Map(), starts = new Map();
    let tokens = highlight ? [] : null;
    let offset = 0, lastStart = 0, line = 0, unsafe = 0, paths = 0, yielded = Date.now();
    function limit(code, entry) {
      const e = new lens.ScanError(code, '', 0);
      const { line, column } = entry;
      e.message = code + ' (line ' + line + ', column ' + column + ')';
      return Object.assign(e, { line, column, offset: offset + entry.start });
    }
    function location(entry) {
      const base = starts.get(entry.line);
      return { ...entry, start: base + entry.start, end: base + entry.end };
    }
    while (offset < text.length) {
      lastStart = offset;
      const lf = text.indexOf('\n', offset);
      const end = lf < 0 ? text.length : lf > offset && text[lf-1] === '\r' ? lf-1 : lf;
      let row;
      try {
        row = stream.push(text.slice(offset,end), { tokens: Boolean(tokens) });
      } catch (e) {
        if (e instanceof lens.ScanError) e.offset += offset;
        throw e;
      }
      if (row) {
        if (tokens && tokens.length + row.tokens.length > 18000) tokens = null;
        if (tokens) {
          for (const token of row.tokens) {
            token.start += offset;
            token.end += offset;
            tokens.push(token);
          }
        }
        if (row.findings.length) starts.set(row.line,offset);
        for (const finding of row.findings) {
          const { value, stored, kind } = finding;
          let group = groups.get(value);
          if (!group) {
            group = { value, stored, kind, keys: new Set(), entries: [] };
            groups.set(value, group);
          }
          for (const e of finding.entries) {
            if (++unsafe > lens.limits.unsafe) throw limit('UNSAFE_LIMIT',e);
            paths += e.path.length;
            if (paths > lens.limits.totalPaths) throw limit('PATH_LIMIT',e);
            const key = lens.integerIdentity(e.raw);
            if (group.keys.size === 1 && !group.keys.has(key)) group.second = group.entries.length;
            group.keys.add(key);
            group.entries.push(location(e));
          }
        }
        for (const { value, first, second } of row.crossings) {
          groups.get(value).crossing = [location(first),location(second)];
        }
      }
      offset = lf < 0 ? text.length : lf + 1;
      // Let editing and tab switches interrupt very long pasted logs.
      if (++line % 512 === 0 && active && Date.now() - yielded > 16) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!active()) return null;
        yielded = Date.now();
      }
    }
    let stats;
    try { stats = stream.finish(); }
    catch (e) {
      if (e instanceof lens.ScanError) e.offset += lastStart;
      throw e;
    }
    const findings = [];
    for (const { keys, ...group } of groups.values()) {
      group.distinct = keys.size;
      if (keys.size > 1) group.kind = 'collision';
      findings.push(group);
    }
    const rank = f => f.crossing ? -1 : { collision:0, overflow:1, rounded:2, display:3, unsafe:4 }[f.kind];
    findings.sort((a,b) => rank(a) - rank(b));
    const report = tokens ? { stats, findings, tokens } : { stats, findings };
    const ranges = findings.flatMap(g => g.entries.map(e => [e.start,e.end]));
    previews.set(report, { text, ranges: ranges.sort((a,b) => a[0] - b[0]) });
    return report;
  }

  function quote(text, report) {
    const preview = previews.get(report);
    if (!preview || preview.text !== text) throw new Error('Source changed');
    const output = [];
    let last = 0;
    for (const [start,end] of preview.ranges) {
      output.push(text.slice(last,start), '"', text.slice(start,end), '"');
      last = end;
    }
    output.push(text.slice(last));
    return output.join('');
  }

  const api = Object.freeze({ analyze, quote });
  if (commonJS) module.exports = api;
  else root.IDLineReport = api;
})(globalThis);
