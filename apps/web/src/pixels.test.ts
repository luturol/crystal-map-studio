import { describe, expect, it } from 'vitest';

import {
  clearBlock,
  contains,
  copyBlock,
  flipBlock,
  placeBlock,
  rectangleBetween,
  withColor,
} from './pixels';

const image = { width: 3, height: 2, pixels: Uint8Array.of(0, 1, 2, 3, 2, 1) };

describe('pixels', () => {
  it('finds the rectangle between any corners', () => {
    const area = rectangleBetween({ x: 2, y: 0 }, { x: 1, y: 1 });
    expect(area).toEqual({ x: 1, y: 0, width: 2, height: 2 });
    expect(contains(area, { x: 2, y: 1 })).toBe(true);
    expect(contains(area, { x: 0, y: 1 })).toBe(false);
  });

  it('colors cells, ignoring those outside', () => {
    const cells = [
      { x: 1, y: 1 },
      { x: 3, y: 0 },
      { x: 0, y: -1 },
    ];
    expect([...withColor(image, cells, 0)]).toEqual([0, 1, 2, 3, 0, 1]);
    expect(image.pixels[4]).toBe(2);
  });

  it('copies, clears and places blocks, even partly outside', () => {
    const block = copyBlock(image, { x: 1, y: 0, width: 2, height: 2 });
    expect([...block.pixels]).toEqual([1, 2, 2, 1]);
    expect([...clearBlock(image, { x: 1, y: 0, width: 2, height: 2 })]).toEqual([
      0, 0, 0, 3, 0, 0,
    ]);
    expect([...placeBlock(image, block, { x: 2, y: -1 })]).toEqual([0, 1, 2, 3, 2, 1]);
    expect([...placeBlock(image, block, { x: -1, y: 1 })]).toEqual([0, 1, 2, 2, 2, 1]);
    const outside = copyBlock(image, { x: 2, y: 1, width: 2, height: 1 });
    expect([...outside.pixels]).toEqual([1, 0]);
  });

  it('flips blocks', () => {
    expect([...flipBlock(image, 'sideways').pixels]).toEqual([2, 1, 0, 1, 2, 3]);
    expect([...flipBlock(image, 'over').pixels]).toEqual([3, 2, 1, 0, 1, 2]);
  });
});
