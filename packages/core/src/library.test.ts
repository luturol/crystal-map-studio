// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { librarySizeProblem } from './library';

describe('librarySizeProblem', () => {
  it.each([
    ['character-walking', 16, 96, undefined],
    ['character-walking', 16, 48, 'must be 16 × 96'],
    ['pokemon-front', 40, 120, undefined],
    ['pokemon-front', 48, 48, undefined],
    ['pokemon-front', 64, 64, '40, 48 or 56'],
    ['pokemon-front', 56, 60, '40, 48 or 56'],
    ['icon', 16, 32, undefined],
    ['other', 24, 8, undefined],
    ['other', 20, 8, 'whole tiles'],
    ['other', 168, 8, 'at most 160'],
  ] as const)('checks a %s of %d × %d', (kind, width, height, message) => {
    const problem = librarySizeProblem(kind, width, height);
    if (message === undefined) expect(problem).toBeUndefined();
    else expect(problem).toContain(message);
  });
});
