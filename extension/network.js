/* DevTools only. List metadata, read a single response on explicit selection. */
(function (root) {
  'use strict';
  function invoke(owner, method) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('NO_BODY')), 10000);
      const done = (data, encoding) => {
        clearTimeout(timeout);
        if (root.chrome?.runtime?.lastError) reject(new Error('NO_BODY'));
        else resolve([data, encoding]);
      };
      try {
        const result = owner[method](done);
        if (result?.then) result.then(v => Array.isArray(v) ? done(...v) : done(v),
          () => { clearTimeout(timeout); reject(new Error('NO_BODY')); });
      } catch {
        clearTimeout(timeout);
        reject(new Error('NO_BODY'));
      }
    });
  }

  function describe(entry) {
    const request = entry.request;
    const mime = entry.response?.content?.mimeType || '';
    let url;
    try { url = new URL(request.url); } catch { return null; }
    if (!['http:', 'https:'].includes(url.protocol) || request.method === 'OPTIONS') return null;
    const jsonl = /\.(?:jsonl|ndjson)$/i.test(url.pathname) || /\/(?:x-)?(?:ndjson|jsonl|jsonlines)(?:\s*;|$)/i.test(mime);
    if (!jsonl && !/json/i.test(mime) && !/\.json$/i.test(url.pathname) &&
      !['fetch', 'xhr'].includes(entry._resourceType)) return null;
    const name = url.host + url.pathname;
    const status = entry.response?.status || 0;
    // Do not retain a searchable copy of query strings or credentials.
    const read = entry.getContent?.bind(entry);
    return {
      name, status, jsonl, method: request.method, time: entry.startedDateTime,
      size: entry.response?.content?.size,
      async content(limit) {
        if (!read) throw new Error('NO_BODY');
        if (this.size > limit * 4) throw new Error('INPUT_LIMIT');
        const [source, encoding] = await invoke({ read }, 'read');
        if (typeof source !== 'string' || !source.length) throw new Error('NO_BODY');
        let body = source;
        if (encoding === 'base64') {
          if (source.length > limit * 6) throw new Error('INPUT_LIMIT');
          try {
            const bytes = Uint8Array.from(atob(source), c => c.charCodeAt(0));
            body = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
          } catch { throw new Error('NO_BODY'); }
        }
        if (body.length > limit) throw new Error('INPUT_LIMIT');
        return body;
      }
    };
  }

  function createFeed(api, update) {
    const cap = 100;
    let rows = [], generation = 0;
    function clear() {
      generation++;
      rows = [];
      update(rows);
    }
    api.onNavigated.addListener(clear);
    api.onRequestFinished.addListener(entry => {
      const row = describe(entry);
      if (!row) return;
      rows = [row, ...rows.slice(0, cap - 1)];
      update(rows);
    });
    async function refresh() {
      const start = ++generation;
      const previous = new Set(rows);
      const [har] = await invoke(api, 'getHAR');
      if (start !== generation) return;
      const live = rows.filter(r => !previous.has(r));
      const historical = [];
      for (let i = har.entries.length - 1; i >= 0 && historical.length < cap; i--) {
        const row = describe(har.entries[i]);
        if (!row) continue;
        const exists = live.some(other => other.time === row.time && other.method === row.method &&
          other.name === row.name && other.status === row.status && other.size === row.size);
        if (!exists) historical.push(row);
      }
      rows = [...live, ...historical].slice(0, cap);
      update(rows);
    }
    return { refresh, clear };
  }
  const api = { createFeed, describe };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IDNetwork = api;
})(globalThis);
