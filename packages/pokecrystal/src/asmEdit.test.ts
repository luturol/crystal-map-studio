// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AsmDocument } from './asm';
import { alignLists, AsmEditor, editStatements } from './asmEdit';

const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));
const text = (editor: AsmEditor) => new TextDecoder().decode(editor.toBytes());

describe('AsmEditor', () => {
  const SOURCE = '; top\n\twarp 1,  2 ; a, b\n  warp $3, 4\n\tend ; last';

  it('changes nothing unless asked', () => {
    expect(text(new AsmEditor(parse(SOURCE)))).toBe(SOURCE);
  });

  it('changes arguments, keeping spacing and comments', () => {
    const editor = new AsmEditor(parse(SOURCE));
    const [first, second] = editor.document.statements;
    if (!first || !second) throw new Error('No statements');
    editor.replaceArgument(second, 0, '99');
    editor.replaceArgument(first, 1, 'X + 1');
    expect(text(editor)).toBe(
      SOURCE.replace('1,  2 ;', '1,  X + 1 ;').replace('$3', '99'),
    );
  });

  it('keeps numbers in line with others', () => {
    const editor = new AsmEditor(parse('\twarp  6, 13, 5, $9\n'));
    const [statement] = editor.document.statements;
    if (!statement) throw new Error('No statements');
    ['17', '7', '12', '10'].forEach((number, index) => {
      editor.replaceArgument(statement, index, number);
    });
    expect(text(editor)).toBe('\twarp 17,  7, 12, 10\n');
  });

  it('removes and inserts whole lines', () => {
    const editor = new AsmEditor(parse(SOURCE));
    const [first, second, last] = editor.document.statements;
    if (!first || !second || !last) throw new Error('No statements');
    editor.removeLine(second);
    editor.insertAfter(first, '\tnew 1');
    editor.insertAfter(first, '\tnew 2');
    editor.insertAfter(last, '\tnew 3');
    expect(text(editor)).toBe(
      '; top\n\twarp 1,  2 ; a, b\n\tnew 1\n\tnew 2\n\tend ; last\n\tnew 3',
    );
  });

  it('appends lines, with the newlines the file uses', () => {
    const unix = new AsmEditor(parse('a'));
    unix.append(['b', 'c']);
    expect(text(unix)).toBe('a\nb\nc\n');
    const dos = new AsmEditor(parse('\ta 1\r\n\tb 2\r\n'));
    const [first] = dos.document.statements;
    if (!first) throw new Error('No statements');
    dos.insertAfter(first, '\tx');
    dos.append(['c']);
    expect(text(dos)).toBe('\ta 1\r\n\tx\r\n\tb 2\r\nc\r\n');
    const removed = new AsmEditor(parse('\ta 1\r\n\tb 2\r\n'));
    removed.removeLine(first);
    expect(text(removed)).toBe('\tb 2\r\n');
  });

  it('refuses edits that overlap', () => {
    const editor = new AsmEditor(parse(SOURCE));
    const [first] = editor.document.statements;
    if (!first) throw new Error('No statements');
    editor.removeLine(first);
    editor.replaceArgument(first, 0, '9');
    expect(() => editor.toBytes()).toThrow('overlap');
  });
});

describe('alignLists', () => {
  const types = (before: string, after: string) =>
    alignLists(Array.from(before), Array.from(after))
      .map(({ type }) => type.charAt(0))
      .join('');

  it.each([
    ['abc', 'abc', 'kkk'],
    ['abc', 'ac', 'krk'],
    ['abc', 'abcd', 'kkka'],
    ['abc', 'axc', 'kck'],
    ['abcd', 'acd', 'krkk'],
    ['', 'ab', 'aa'],
    ['ab', '', 'rr'],
  ])('from "%s" to "%s"', (before, after, expected) => {
    expect(types(before, after)).toBe(expected);
  });
});

describe('editStatements', () => {
  const edit = (after: [string, string][]) => {
    const editor = new AsmEditor(
      parse('\tdef_list\n\titem 1, $2 ; one\n\titem 3, 4 ; two\n\n\tother 9\n'),
    );
    const { statements } = editor.document;
    const [anchor] = statements;
    if (!anchor) throw new Error('No statements');
    const before: [string, string][] = [
      ['1', '2'],
      ['3', '4'],
    ];
    editStatements(editor, {
      anchor,
      statements: statements.filter(({ name }) => name === 'item'),
      before,
      after,
      steps: alignLists(before, after),
      toArguments: (item) => item,
      toLine: ([a, b]) => `\titem ${a}, ${b}`,
    });
    return text(editor);
  };

  it.each<[string, [string, string][], string]>([
    [
      'changes only arguments that differ',
      [
        ['7', '2'],
        ['3', '4'],
      ],
      '\tdef_list\n\titem 7, $2 ; one\n\titem 3, 4 ; two\n\n\tother 9\n',
    ],
    [
      'removes the right line, with its comment',
      [['3', '4']],
      '\tdef_list\n\titem 3, 4 ; two\n\n\tother 9\n',
    ],
    [
      'adds after the last one',
      [
        ['1', '2'],
        ['3', '4'],
        ['5', '6'],
      ],
      '\tdef_list\n\titem 1, $2 ; one\n\titem 3, 4 ; two\n\titem 5, 6\n\n\tother 9\n',
    ],
    ['can remove all', [], '\tdef_list\n\n\tother 9\n'],
  ])('%s', (_, after, expected) => {
    expect(edit(after)).toBe(expected);
  });
});
