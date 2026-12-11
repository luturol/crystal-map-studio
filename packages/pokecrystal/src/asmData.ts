import { parseNumber, type AsmDocument, type AsmStatement } from './asm';

/** Maps each label to the file included directly after it. */
export function findIncludedFiles(document: AsmDocument): Map<string, string> {
  const files = new Map<string, string>();
  for (const statement of document.statements) {
    const path = includedPath(statement);
    if (path === undefined) continue;
    for (const label of statement.labels) files.set(label, path);
  }
  return files;
}

export function includedPath({ name, args }: AsmStatement): string | undefined {
  // With more arguments, INCBIN reads only part of the file.
  if (args.length !== 1 || !/^(INCBIN|INCLUDE)$/i.test(name)) return undefined;
  return /^"(.+)"$/.exec(args[0]?.text ?? '')?.[1];
}

/** Reads the first `const_def` list that has names starting with `prefix`. */
export function readConstants(
  document: AsmDocument,
  prefix: string,
): Map<string, number> {
  const ids = new Map<string, number>();
  let value = 0;
  for (const { name, args } of document.statements) {
    const argument = args[0]?.text ?? '';
    const number = parseNumber(argument);
    if (name === 'const_def') {
      if (ids.size > 0) break;
      value = number ?? 0;
    } else if (name === 'const_skip') value += number ?? 1;
    else if (name === 'const_next') value = number ?? value;
    else if (name === 'const') {
      if (argument.startsWith(prefix)) ids.set(argument, value);
      value++;
    }
  }
  return ids;
}

/** The statements from a label up to the next one that is not local to it. */
export function statementsAfter(
  document: AsmDocument,
  label: string,
): readonly AsmStatement[] {
  const { statements } = document;
  const start = statements.findIndex(({ labels }) => labels.includes(label));
  if (start < 0) return [];
  const isLocal = (name: string) => name.startsWith('.');
  const end = statements.findIndex(
    ({ labels }, index) =>
      index > start && labels.some((name) => isLocal(label) || !isLocal(name)),
  );
  return statements.slice(start, end < 0 ? undefined : end);
}
