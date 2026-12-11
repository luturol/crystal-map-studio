import { describe, expect, it } from 'vitest';

import { diffLines } from './diff';

const show = (before: string, after: string) =>
  diffLines(before, after).map(
    ({ type, number, text }) => `${type === 'added' ? '+' : '-'}${number} ${text}`,
  );

describe('diffLines', () => {
  it.each([
    ['a\nb\nc', 'a\nb\nc', []],
    ['a\nb\nc', 'a\nx\nc', ['-2 b', '+2 x']],
    ['a\nb\nc', 'a\nc', ['-2 b']],
    ['a\nc\n', 'a\nb\nc\nd\n', ['+2 b', '+4 d']],
    ['', 'a\nb', ['+1 a', '+2 b']],
    ['a\r\nb', 'a\r\nc', ['-2 b', '+2 c']],
  ])('compares %j with %j', (before, after, expected) => {
    expect(show(before, after)).toEqual(expected);
  });

  it('does not compare enormous changes line by line', () => {
    const lines = (letter: string) => Array<string>(3000).fill(letter).join('\n');
    expect(diffLines(lines('a'), lines('b'))).toHaveLength(6000);
  });
});
