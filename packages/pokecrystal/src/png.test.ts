// @vitest-environment node
import { encodePng } from '@crystal-map-studio/assets';
import { describe, expect, it } from 'vitest';

import { decodeGrayscalePng, splitTiles } from './png';

describe('decodeGrayscalePng', () => {
  it('numbers colors from lightest to darkest', async () => {
    const pixels = Uint8Array.of(0, 1, 2, 3);
    const png = await encodePng({ width: 4, height: 1, pixels });
    expect((await decodeGrayscalePng(png)).pixels).toEqual(pixels);
  });

  it('refuses color', async () => {
    const pixels = Uint8Array.of(0, 1);
    const palette = [
      [0, 0, 0],
      [255, 0, 0],
    ] as const;
    const png = await encodePng({ width: 2, height: 1, pixels, palette });
    await expect(decodeGrayscalePng(png)).rejects.toThrow('grayscale');
  });
});

describe('splitTiles', () => {
  it('orders tiles left to right, then top to bottom', () => {
    const image = Uint8Array.from(
      { length: 16 * 16 },
      (_, i) => Math.floor(i / 128) * 2 + (Math.floor(i / 8) % 2),
    );
    const tiles = splitTiles({ width: 16, height: 16, pixels: image });
    expect(tiles.map((tile) => [...new Set(tile)])).toEqual([[0], [1], [2], [3]]);
  });
});
