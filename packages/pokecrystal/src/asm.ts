export interface AsmArgument {
  readonly text: string;
  /** Offsets into {@link AsmDocument.text}. */
  readonly start: number;
  readonly end: number;
}

export interface AsmStatement {
  /** Labels directly before this statement, without colons. */
  readonly labels: readonly string[];
  /** Instruction, directive or macro name. Empty for trailing labels. */
  readonly name: string;
  readonly args: readonly AsmArgument[];
  /** Offsets into the text, from the name to the end of the line. */
  readonly start: number;
  readonly end: number;
  /** 1-based. */
  readonly line: number;
  /** Inside IF or REPT/FOR, so it may not be assembled exactly once. */
  readonly conditional: boolean;
}

const MACRO_START = /^\s*MACRO\b/i;
const MACRO_END = /^\s*ENDM\b/i;
const BLOCK_START = /^(IF|REPT|FOR)$/i;
const BLOCK_END = /^(ENDC|ENDR)$/i;
const BLOCK_MIDDLE = /^(ELIF|ELSE)$/i;

/**
 * Replaces comments and line continuations with spaces, keeping every offset and
 * newline. Strings are kept, since they can contain comment characters.
 */
function blankComments(text: string): string {
  const pattern =
    /"""[\s\S]*?"""|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])+'|;[^\r\n]*|\/\*[\s\S]*?\*\//g;
  const blank = (match: string) => match.replace(/[^\r\n]/g, ' ');
  return text.replace(pattern, (match) =>
    match.startsWith(';') || match.startsWith('/*') ? blank(match) : match,
  );
}

function splitArguments(code: string, offset: number): AsmArgument[] {
  const args: AsmArgument[] = [];
  const add = (from: number, to: number) => {
    const raw = code.slice(from, to);
    const text = raw.trim();
    const start = offset + from + (raw.length - raw.trimStart().length);
    args.push({ text, start, end: start + text.length });
  };
  let depth = 0;
  let from = 0;
  for (const { 0: token, index } of code.matchAll(
    /"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])+'|[()[\],]/g,
  )) {
    if (token === '(' || token === '[') depth++;
    else if (token === ')' || token === ']') depth--;
    else if (token === ',' && depth === 0) {
      add(from, index);
      from = index + 1;
    }
  }
  if (from > 0 || code.trim() !== '') add(from, code.length);
  return args;
}

function parse(text: string): AsmStatement[] {
  const statements: AsmStatement[] = [];
  let labels: string[] = [];
  let inMacro = false;
  let depth = 0;

  // A line ending in a backslash continues on the next.
  const logicalLine = /(?:\\[ \t]*\r?\n|[^\r\n])+/g;
  const code = blankComments(text);
  let line = 1;
  let counted = 0;
  for (const { 0: raw, index } of code.matchAll(logicalLine)) {
    for (; counted < index; counted++) if (code[counted] === '\n') line++;

    if (inMacro || MACRO_START.test(raw)) {
      inMacro = !MACRO_END.test(raw);
      continue;
    }

    // A local label may omit its colon.
    const label = /^\s*(?:([A-Za-z_.][\w.#$@]*)::?|(\.[A-Za-z_]\w*))(?=\s|$)/.exec(raw);
    const labelName = label?.[1] ?? label?.[2];
    if (labelName) labels.push(labelName);
    const from = label?.[0].length ?? 0;
    const rest = /^(\s*)([A-Za-z_]\w*)/.exec(raw.slice(from));
    if (!rest?.[2]) continue;

    const name = rest[2];
    if (BLOCK_START.test(name)) depth++;
    else if (BLOCK_END.test(name)) depth = Math.max(0, depth - 1);
    if (/^(IF|ENDC)$/i.test(name) || BLOCK_MIDDLE.test(name)) continue;
    // Loops are statements, since their count decides how much data there is.
    const block = BLOCK_START.test(name) || BLOCK_END.test(name);
    const argsFrom = from + rest[0].length;
    const args = raw.slice(argsFrom).replace(/\\([ \t]*\r?\n)/g, ' $1');
    statements.push({
      // Labels before a block belong to the first statement inside it.
      labels: block ? [] : labels,
      name,
      args: splitArguments(args, index + argsFrom),
      start: index + argsFrom - name.length,
      end: index + raw.length,
      line,
      conditional: depth > 0,
    });
    if (!block) labels = [];
  }
  if (labels.length > 0) {
    statements.push({
      labels,
      name: '',
      args: [],
      start: text.length,
      end: text.length,
      line,
      conditional: depth > 0,
    });
  }
  return statements;
}

/**
 * An assembly file. `text` is the source of truth and is never normalized: statements
 * only point into it, so whatever is not understood is still preserved exactly.
 */
export class AsmDocument {
  readonly text: string;
  readonly statements: readonly AsmStatement[];

  private constructor(text: string) {
    this.text = text;
    this.statements = parse(text);
  }

  /** @throws TypeError if the bytes are not UTF-8, since they could not be restored. */
  static fromBytes(bytes: Uint8Array): AsmDocument {
    return new AsmDocument(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
    );
  }

  toBytes(): Uint8Array {
    return new TextEncoder().encode(this.text);
  }
}

/** Evaluates a number literal. Expressions and constants give `undefined`. */
export function parseNumber(text: string): number | undefined {
  const digits = text.replaceAll('_', '');
  if (/^\d+$/.test(digits)) return parseInt(digits, 10);
  if (/^\$[\da-f]+$/i.test(digits)) return parseInt(digits.slice(1), 16);
  if (/^%[01]+$/.test(digits)) return parseInt(digits.slice(1), 2);
  return undefined;
}
