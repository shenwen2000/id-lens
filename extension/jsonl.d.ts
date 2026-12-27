/** CommonJS entry point and the global exposed by extension/jsonl.js. */
import IDLens = require('./analyzer');
export = IDLines;
export as namespace IDLines;

declare namespace IDLines {
  /** Distinct unsafe JS Numbers, and UTF-16 units of retained path + raw text. */
  const limits: Readonly<{ buckets: number; text: number }>;

  interface Crossing {
    value: string;
    stored: string | null;
    first: IDLens.Entry;
    second: IDLens.Entry;
  }

  interface RecordResult extends IDLens.Analysis {
    /** Entries have physical line numbers and UTF-16 offsets within this line. */
    line: number;
    /** Only the first cross-line collision for each JavaScript Number. */
    crossings: Crossing[];
  }

  interface Summary {
    lines: number;
    records: number;
    blank: number;
    numbers: number;
    integers: number;
    unsafe: number;
    rounded: number;
    overflow: number;
    /** Distinct collision groups across the entire file, including within-line groups. */
    collisions: number;
    /** Subset of collisions with two different exact integers on different lines. */
    crossings: number;
  }

  interface Scanner {
    /** Pass a single line without its LF or CRLF terminator. Blank lines return null. */
    push(text: string, options: { tokens: true }): (RecordResult & { tokens: IDLens.Token[] }) | null;
    push(text: string, options?: { tokens?: boolean }): RecordResult | null;
    /** Close the scan. Throws ScanError for empty input or a scope matching no numbers. */
    finish(): Summary;
  }

  /** An input error stops the scan. Create a new scanner for each file. */
  function create(options?: IDLens.ScopeOptions): Scanner;
}
