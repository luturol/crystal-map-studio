// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { addFrame, countExtraTiles, countFrames, removeFrame } from './frames';

/** Frames of 16 × 16, each with four tiles of one color. */
const image = (...tiles: number[]) => ({
  width: 16,
  height: (tiles.length / 4) * 16,
  pixels: Uint8Array.from({ length: tiles.length * 64 }, (_, index) => {
    const x = Math.floor((index % 16) / 8);
    const y = Math.floor(index / 16 / 8);
    return tiles[y * 2 + x] ?? 0;
  }),
});

describe('countExtraTiles', () => {
  it.each([
    [[0, 0, 0, 0], 0],
    [[0, 1, 2, 3, 0, 1, 2, 3], 0],
    [[0, 0, 0, 0, 1, 2, 0, 0], 2],
    // One that is there already, wherever that is.
    [[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], 1],
  ])('counts those of %j', (tiles, count) => {
    expect(countExtraTiles(image(...tiles))).toBe(count);
  });
});

describe('frames', () => {
  const two = image(0, 0, 0, 0, 1, 2, 3, 0);

  it('can be added', () => {
    const three = addFrame(two, 1);
    expect(countFrames(three)).toBe(3);
    expect(three).toEqual(image(0, 0, 0, 0, 1, 2, 3, 0, 1, 2, 3, 0));
  });

  it('can be removed', () => {
    expect(removeFrame(two, 1)).toEqual(image(0, 0, 0, 0));
    expect(removeFrame(two, 0)).toEqual(image(1, 2, 3, 0));
  });
});
