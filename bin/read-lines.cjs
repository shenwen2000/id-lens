'use strict';

const { ScanError } = require('../extension/analyzer.js');
const maxBytes = 2 * 1024 * 1024;

function failure(code, line) {
  const error = new ScanError(code, '', 0);
  error.line = line;
  error.message = code + ' (line ' + line + ', column 1)';
  return error;
}

// Read raw byte chunks. LF is never part of a multibyte UTF-8 character, so
// decoding complete lines preserves chunk-split characters and error locations.
// Keep the BOM for IDLines to validate and include in first-line offsets.
async function* readLines(readable) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let line = 1, length = 0;
  let pending = Buffer.allocUnsafe(4096);

  function decode(bytes) {
    try {
      return decoder.decode(bytes);
    } catch {
      throw failure('INVALID_UTF8', line);
    }
  }

  for await (const chunk of readable) {
    if (!(chunk instanceof Uint8Array)) throw new TypeError('Expected UTF-8 byte chunks');
    let start = 0;
    while (start < chunk.length) {
      const lf = chunk.indexOf(10, start);
      const end = lf === -1 ? chunk.length : lf;
      const next = length + end - start;
      // One extra CR is provisional until LF arrives, possibly next chunk.
      const cr = (end > start ? chunk[end - 1] : pending[length - 1]) === 13;
      if (next > maxBytes + (cr ? 1 : 0)) throw failure('LINE_LIMIT', line);

      if (!length && lf !== -1) {
        yield decode(chunk.subarray(start, end - (cr ? 1 : 0)));
      } else {
        if (next > pending.length) {
          const grown = Buffer.allocUnsafe(Math.min(maxBytes + 1, Math.max(pending.length * 2, next)));
          pending.copy(grown, 0, 0, length);
          pending = grown;
        }
        pending.set(chunk.subarray(start, end), length);
        length = next;
        if (lf === -1) break;
        yield decode(pending.subarray(0, length - (cr ? 1 : 0)));
        length = 0;
      }
      line++;
      start = lf + 1;
    }
  }
  // A bare CR at EOF belongs to the data. A final LF starts no extra line.
  if (length > maxBytes) throw failure('LINE_LIMIT', line);
  if (length) yield decode(pending.subarray(0, length));
}

module.exports = { readLines };
