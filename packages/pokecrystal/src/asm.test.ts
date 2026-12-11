import { describe, expect, it } from 'vitest';

import { AsmDocument, parseNumber } from './asm';

const bytes = (text: string) => new TextEncoder().encode(text);
const parse = (text: string) => AsmDocument.fromBytes(bytes(text));
const summarize = (text: string) =>
  parse(text).statements.map(({ labels, name, args, line }) => ({
    labels,
    name,
    args: args.map((arg) => arg.text),
    line,
  }));

describe('AsmDocument', () => {
  it.each([
    ['LF', 'A:\n\tdb 1 ; one\n'],
    ['CRLF', 'A:\r\n\tdb 1\r\n'],
    ['mixed line endings and no final newline', 'a\r\nb\nc\rd'],
    ['a byte order mark', '\uFEFF\tdb 1\n'],
    ['non-ASCII text', 'db "Pokémon 金"\n'],
    ['unknown syntax', '%%% ???\n\t{weird} "unclosed\n/* open'],
    ['nothing', ''],
  ])('restores %s byte for byte', (_, text) => {
    expect(parse(text).toBytes()).toEqual(bytes(text));
  });

  it('rejects text it could not restore', () => {
    expect(() => AsmDocument.fromBytes(new Uint8Array([0x64, 0xff]))).toThrow(TypeError);
  });

  it('reads macros with arguments and line numbers', () => {
    expect(summarize('; note\n\n\tmap A, $05,  f(1, 2) ; end\r\n\tmap B\n')).toEqual([
      { labels: [], name: 'map', args: ['A', '$05', 'f(1, 2)'], line: 3 },
      { labels: [], name: 'map', args: ['B'], line: 4 },
    ]);
  });

  it('points arguments at their exact place in the text', () => {
    const document = parse('/* é */ X:: map  One , \\\r\n\tTwo ; c\n');
    const args = document.statements[0]?.args ?? [];
    expect(args.map(({ start, end }) => document.text.slice(start, end))).toEqual([
      'One',
      'Two',
    ]);
  });

  it('attaches every preceding label', () => {
    expect(summarize('A_Blocks:\nB_Blocks:: ; x\n\tINCBIN "a;b.blk"\n')).toEqual([
      { labels: ['A_Blocks', 'B_Blocks'], name: 'INCBIN', args: ['"a;b.blk"'], line: 3 },
    ]);
  });

  it('ignores comments and macro definitions', () => {
    const text = '/* map A\n map B */\nMACRO map\n\tmap C\nENDM\n; map D\n\tmap E\n';
    expect(summarize(text)).toEqual([{ labels: [], name: 'map', args: ['E'], line: 7 }]);
  });

  it('reads local labels without a colon, and loops', () => {
    const { statements } = parse('.loop\n\tcp 1\n.data\nrept 2\n\tdb 1\nendr\n');
    expect(statements.map(({ name, labels }) => [name, labels])).toEqual([
      ['cp', ['.loop']],
      ['rept', []],
      ['db', ['.data']],
      ['endr', []],
    ]);
  });

  it('marks statements inside conditions', () => {
    const text = 'IF X\n map A\nELSE\n map B\nENDC\n map C\n';
    expect(parse(text).statements.map(({ conditional }) => conditional)).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe('parseNumber', () => {
  it.each([
    ['10', 10],
    ['$1f', 31],
    ['%101', 5],
    ['1_000', 1000],
    ['WIDTH', undefined],
    ['2 + 2', undefined],
    ['', undefined],
  ])('%j is %j', (text, expected) => {
    expect(parseNumber(text)).toBe(expected);
  });
});
