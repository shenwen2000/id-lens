/** CommonJS entry point and the global exposed by extension/analyzer.js. */
export = IDLens;
export as namespace IDLens;

declare namespace IDLens {
  const limits: Readonly<{
    chars: number;
    tokens: number;
    depth: number;
    unsafe: number;
    changes: number;
    fields: number;
    numberLength: number;
    pathLength: number;
    totalPaths: number;
  }>;

  class ScanError extends Error {
    constructor(code: string, source: string, offset: number);
    code: string;
    offset: number;
    line: number;
    column: number;
    side?: 'before' | 'after';
  }

  /** Zero-based, half-open UTF-16 offsets. Line and column start at one. */
  interface Location {
    line: number;
    column: number;
    start: number;
    end: number;
  }

  type IntegerChange = 'unsafe' | 'rounded' | 'display' | 'overflow';

  interface Entry extends Location {
    path: string;
    raw: string;
    change: IntegerChange;
  }

  interface Finding {
    kind: IntegerChange | 'collision';
    value: string;
    stored: string | null;
    distinct: number;
    /** Index of the first entry with a different exact integer. */
    second?: number;
    entries: Entry[];
  }

  interface Token {
    type: 'open' | 'close' | 'comma' | 'colon' | 'key' | 'string' | 'number' | 'literal';
    start: number;
    end: number;
    change?: IntegerChange;
  }

  interface Analysis {
    stats: {
      numbers: number;
      integers: number;
      unsafe: number;
      rounded: number;
      overflow: number;
      collisions: number;
    };
    findings: Finding[];
    tokens?: Token[];
  }

  function analyze(text: string, options: { tokens: true }): Analysis & { tokens: Token[] };
  function analyze(text: string, options?: { tokens?: boolean }): Analysis;
  function format(text: string): string;
  function quoteUnsafe(text: string): string;

  interface IntegerField {
    path: (string | number)[];
    /** Original token including any JSON quotes or escapes. */
    literal: string;
    /** Equality key for the exact source value. Numeric strings stay distinct from numbers. */
    key: string;
  }

  /** Up to 256 integer leaves in source order or the given JSON Pointer order. */
  function integerFields(text: string, pointers?: string[]): IntegerField[];

  /** A present value. Non-integer strings and containers omit their contents. */
  type DiffValue = Location & (
    | { type: 'number' | 'null' | 'boolean'; raw: string }
    | { type: 'string'; raw: string | null }
    | { type: 'array' | 'object'; raw: null }
  );

  type Change = { path: string } & (
    | { kind: 'added'; before: null; after: DiffValue }
    | { kind: 'removed'; before: DiffValue; after: null }
    | { kind: 'rounded' | 'overflow' | 'type' | 'changed'; before: DiffValue; after: DiffValue }
  );

  interface DiffReport {
    stats: Record<Change['kind'] | 'compared' | 'changes', number>;
    /** Before-document order, then newly added paths in after-document order. */
    changes: Change[];
  }

  /** Compare raw JSON documents. Arrays match by index. Throws ScanError for invalid data. */
  function diff(before: string, after: string): DiffReport;
}
