import type { AsmDocument, AsmStatement } from './asm';

interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/**
 * Changes parts of an assembly file. Everything else, such as comments and spacing, stays
 * exactly as it is.
 */
export class AsmEditor {
  readonly document: AsmDocument;
  readonly #edits: TextEdit[] = [];
  readonly #newline: string;
  #appended = '';

  constructor(document: AsmDocument) {
    this.document = document;
    this.#newline = document.text.includes('\r\n') ? '\r\n' : '\n';
  }

  replaceArgument(statement: AsmStatement, index: number, text: string): void {
    const argument = statement.args[index];
    if (!argument) throw new Error(`${statement.name} has no argument ${index}`);
    if (argument.text === text) return;
    const { start, end } = argument;
    const isNumber = (value: string) => /^-?\d+$/.test(value);
    if (!isNumber(argument.text) || !isNumber(text)) {
      this.#edits.push({ start, end, text });
      return;
    }
    // Keeps numbers in line with those above and below, as far as there is room.
    const spaces = / *$/.exec(this.document.text.slice(0, start))?.[0].length ?? 0;
    const room = Math.max(0, spaces - 1);
    const growth = Math.min(room, Math.max(0, text.length - argument.text.length));
    const padded = spaces > 0 ? text.padStart(argument.text.length) : text;
    this.#edits.push({ start: start - growth, end, text: padded });
  }

  /** Removes a statement's whole line, with its comment. */
  removeLine({ start, end }: AsmStatement): void {
    const { text } = this.document;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const newline = /^\r?\n/.exec(text.slice(end, end + 2))?.[0].length ?? 0;
    this.#edits.push({ start: lineStart, end: end + newline, text: '' });
  }

  insertAfter({ end }: AsmStatement, line: string): void {
    this.#edits.push({ start: end, end, text: this.#newline + line });
  }

  insertBefore({ start }: AsmStatement, line: string): void {
    const at = this.document.text.lastIndexOf('\n', start - 1) + 1;
    this.#edits.push({ start: at, end: at, text: line + this.#newline });
  }

  /** Adds lines at the end of the file. */
  append(lines: readonly string[]): void {
    this.#appended += lines.map((line) => line + this.#newline).join('');
  }

  toBytes(): Uint8Array {
    const { text } = this.document;
    // Stable, so that insertions in one place keep their order.
    const edits = this.#edits.toSorted((a, b) => a.start - b.start || a.end - b.end);
    let result = '';
    let at = 0;
    for (const edit of edits) {
      if (edit.start < at) throw new Error('Edits to a file overlap');
      result += text.slice(at, edit.start) + edit.text;
      at = edit.end;
    }
    result += text.slice(at);
    if (this.#appended !== '') {
      if (result !== '' && !result.endsWith('\n')) result += this.#newline;
      result += this.#appended;
    }
    return new TextEncoder().encode(result);
  }
}

export type ListStep =
  | { readonly type: 'keep' | 'change'; readonly before: number; readonly after: number }
  | { readonly type: 'remove'; readonly before: number }
  | { readonly type: 'add'; readonly after: number };

/** The fewest steps that turn one list into another. */
export function alignLists(
  before: readonly unknown[],
  after: readonly unknown[],
): ListStep[] {
  const left = before.map((item) => JSON.stringify(item));
  const right = after.map((item) => JSON.stringify(item));
  // cost[i][j] is for what comes from i and j on.
  const cost = Array.from({ length: left.length + 1 }, () =>
    Array<number>(right.length + 1).fill(0),
  );
  const at = (i: number, j: number) => cost[i]?.[j] ?? Infinity;
  for (let i = left.length; i >= 0; i--) {
    for (let j = right.length; j >= 0; j--) {
      const row = cost[i];
      if (!row || (i === left.length && j === right.length)) continue;
      const same = i < left.length && left[i] === right[j];
      row[j] = Math.min(
        same ? at(i + 1, j + 1) : Infinity,
        i < left.length && j < right.length ? at(i + 1, j + 1) + 1 : Infinity,
        i < left.length ? at(i + 1, j) + 1 : Infinity,
        j < right.length ? at(i, j + 1) + 1 : Infinity,
      );
    }
  }
  const steps: ListStep[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    const here = at(i, j);
    if (i < left.length && j < right.length) {
      const same = left[i] === right[j];
      if (here === at(i + 1, j + 1) + (same ? 0 : 1)) {
        steps.push({ type: same ? 'keep' : 'change', before: i++, after: j++ });
        continue;
      }
    }
    if (i < left.length && here === at(i + 1, j) + 1) {
      steps.push({ type: 'remove', before: i++ });
    } else {
      steps.push({ type: 'add', after: j++ });
    }
  }
  return steps;
}

/** Turns a list of statements into another, changing only the arguments that differ. */
export function editStatements<T>(
  editor: AsmEditor,
  options: {
    /** New statements go after this if there is none before them. */
    readonly anchor?: AsmStatement;
    /** Without an anchor, what comes after all the statements. */
    readonly end?: AsmStatement;
    readonly statements: readonly AsmStatement[];
    readonly before: readonly T[];
    readonly after: readonly T[];
    readonly steps: readonly ListStep[];
    readonly toArguments: (item: T) => readonly string[];
    readonly toLine: (item: T, index: number) => string;
  },
): void {
  const { statements, before, after, steps, toArguments, toLine } = options;
  if (statements.length !== before.length) {
    throw new Error('A list does not match its file');
  }
  let { anchor } = options;
  // Where in the old list it has come to.
  let place = 0;
  for (const step of steps) {
    if (step.type === 'add') {
      const item = after[step.after];
      if (item === undefined) continue;
      const next = statements[place] ?? options.end;
      if (anchor) editor.insertAfter(anchor, toLine(item, step.after));
      else if (next) editor.insertBefore(next, toLine(item, step.after));
      continue;
    }
    place = step.before + 1;
    const statement = statements[step.before];
    const old = before[step.before];
    if (!statement || old === undefined) continue;
    if (step.type === 'remove') {
      editor.removeLine(statement);
      continue;
    }
    anchor = statement;
    const item = after[step.after];
    if (step.type === 'keep' || item === undefined) continue;
    const oldArguments = toArguments(old);
    toArguments(item).forEach((text, index) => {
      if (text !== oldArguments[index]) editor.replaceArgument(statement, index, text);
    });
  }
}
