// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { classNameProblem, shownText, shownWidth, tooWide } from './trainers';

const GLYPHS = [...Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ '♂"), "'S"];

describe('text', () => {
  it('is as the game shows it', () => {
    expect(shownText('#MANIAC')).toBe('POKéMANIAC');
    expect(shownText('<PKMN> TRAINER')).toBe('PKMN TRAINER');
  });

  it.each([
    ['HIKER', 5],
    ['#FAN', 7],
    ['<PKMN> TRAINER', 10],
    ["OAK'S", 4],
  ])('measures %s', (text, width) => {
    expect(shownWidth(text, GLYPHS)).toBe(width);
  });
});

describe('classNameProblem', () => {
  it.each([
    ['SWIMMER♂', undefined],
    ['<PKMN> TRAINER', undefined],
    ['ABCDEFGHIJKL', undefined],
    ['ABCDEFGHIJKLM', 'at most 12 letters, but it has 13'],
    [' ', 'empty'],
    ['HIKER@', 'cannot show @'],
    ['HI"KER', 'cannot show "'],
    ['ÑANDU', 'cannot show Ñ'],
    ['<WAT>', 'cannot show <'],
  ])('checks %s', (name, message) => {
    const problem = classNameProblem(name, GLYPHS);
    if (message === undefined) expect(problem).toBeUndefined();
    else expect(problem).toContain(message);
  });

  it('allows letters it knows nothing of', () => {
    expect(classNameProblem('ÑANDU', [])).toBeUndefined();
  });
});

describe('tooWide', () => {
  it('finds trainers whose names do not fit', () => {
    const hiker = {
      id: '',
      number: 1,
      name: 'MOUNTAINEER',
      picture: '',
      imagePath: undefined,
      paletteLabel: undefined,
      trainers: ['ANTHON', 'ANTHONY'],
    };
    expect(tooWide(hiker, GLYPHS)).toEqual(['ANTHONY']);
  });
});
