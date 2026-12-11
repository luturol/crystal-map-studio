// @vitest-environment node
import type { MapArtwork } from '@crystal-map-studio/core';
import { describe, expect, it } from 'vitest';

import { countIncompleteBlocks, renderMap } from './renderMap';

const solid = (color: number) => new Uint8Array(64).fill(color);

const ARTWORK: MapArtwork = {
  width: 2,
  height: 1,
  blocks: Uint8Array.from([1, 0]),
  borderBlock: 2,
  notices: [],
  tileset: {
    tiles: [
      { pixels: Uint8Array.from({ length: 64 }, (_, i) => (i % 8) >> 1), palette: 1 },
      { pixels: solid(3), palette: 0 },
    ],
    metatiles: Uint8Array.from([
      ...Array<number>(16).fill(1),
      ...Array.from({ length: 16 }, (_, i) => (i === 6 ? 0 : 1)),
      ...Array<number>(16).fill(0),
    ]),
    palettes: [
      [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [9, 8, 7],
      ],
      [
        [10, 0, 0],
        [20, 0, 0],
        [30, 0, 0],
        [40, 0, 0],
      ],
    ],
  },
};
const pixel = (artwork: MapArtwork, x: number, y: number) => {
  const { data, width } = renderMap(artwork);
  return [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];
};

describe('renderMap', () => {
  it('is 32 pixels per block', () => {
    const { width, height, data } = renderMap(ARTWORK);
    expect([width, height, data.length]).toEqual([64, 32, 64 * 32 * 4]);
  });

  it('places each tile with its own palette', () => {
    expect(pixel(ARTWORK, 0, 0)).toEqual([9, 8, 7, 255]);
    // Tile 6 of the block is the third in the second row.
    expect(pixel(ARTWORK, 15, 8)).toEqual([9, 8, 7, 255]);
    expect(pixel(ARTWORK, 16, 8)).toEqual([10, 0, 0, 255]);
    expect(pixel(ARTWORK, 23, 15)).toEqual([40, 0, 0, 255]);
    expect(pixel(ARTWORK, 16, 16)).toEqual([9, 8, 7, 255]);
  });

  it('draws the border block in place of block 0, as the game does', () => {
    expect(pixel(ARTWORK, 32, 0)).toEqual([10, 0, 0, 255]);
  });

  it.each([
    ['blocks the file is too short for', { ...ARTWORK, blocks: Uint8Array.from([1]) }],
    ['blocks the tileset lacks', { ...ARTWORK, blocks: Uint8Array.from([1, 99]) }],
    [
      'tiles the tileset lacks',
      {
        ...ARTWORK,
        tileset: { ...ARTWORK.tileset, tiles: [undefined, ARTWORK.tileset.tiles[1]] },
        blocks: Uint8Array.from([2, 2]),
      },
    ],
  ])('leaves %s transparent and counts them', (_, artwork) => {
    expect(pixel(artwork, 32, 0)).toEqual([0, 0, 0, 0]);
    expect(countIncompleteBlocks(artwork)).toBeGreaterThan(0);
  });

  it('counts nothing when all is present', () => {
    expect(countIncompleteBlocks(ARTWORK)).toBe(0);
  });
});
