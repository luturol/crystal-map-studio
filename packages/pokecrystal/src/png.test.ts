// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { decodeGrayscalePng, splitTiles } from './png';

/** Wraps data as zlib does, without compressing it. */
function deflate(data: number[]): Uint8Array {
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const [low, high] = [data.length & 255, data.length >> 8];
  const checksum = [b >> 8, b & 255, a >> 8, a & 255];
  const start = [0x78, 0x01, 1, low, high, low ^ 255, high ^ 255];
  return Uint8Array.from([...start, ...data, ...checksum]);
}

function png(
  width: number,
  height: number,
  rows: number[][],
  { depth = 2, color = 0, interlace = 0 } = {},
): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const bytes = new Uint8Array(12 + data.length); // The checksum is left at zero.
    new DataView(bytes.buffer).setUint32(0, data.length);
    bytes.set(new TextEncoder().encode(type), 4);
    bytes.set(data, 8);
    return bytes;
  };
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([depth, color, 0, 0, interlace], 8);
  const data = deflate(rows.flat());
  return Uint8Array.from([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', header),
    // Split, as a PNG may be.
    ...chunk('IDAT', data.subarray(0, 3)),
    ...chunk('IDAT', data.subarray(3)),
    ...chunk('IEND', new Uint8Array()),
  ]);
}
const pixels = async (bytes: Uint8Array) => [...(await decodeGrayscalePng(bytes)).pixels];

describe('decodeGrayscalePng', () => {
  it('numbers colors from lightest to darkest', async () => {
    expect(await pixels(png(4, 1, [[0, 0b11_10_01_00]]))).toEqual([0, 1, 2, 3]);
  });

  it.each([
    ['1 bit', 1, [0b10_000000]],
    ['4 bits', 4, [0xf0]],
    ['8 bits', 8, [0xff, 0x00]],
  ])('reads %s per pixel', async (_, depth, data) => {
    expect(await pixels(png(2, 1, [[0, ...data]], { depth }))).toEqual([0, 3]);
  });

  it('undoes every row filter', async () => {
    // Every row decodes to 255, 170, 85.
    const rows = [
      [0, 255, 170, 85],
      [1, 255, 171, 171],
      [2, 0, 0, 0],
      // Predicts 127, 212 and 127: the averages of the pixels to the left and above.
      [3, 128, 214, 214],
      [4, 0, 0, 0],
    ];
    expect(await pixels(png(3, 5, rows, { depth: 8 }))).toEqual(
      Array.from({ length: 5 }, () => [0, 1, 2]).flat(),
    );
  });

  it.each([
    ['another kind of file', new Uint8Array([1, 2, 3]), 'not a PNG'],
    ['color', png(1, 1, [[0, 0, 0, 0]], { depth: 8, color: 2 }), 'grayscale'],
    ['interlacing', png(4, 1, [[0, 0]], { interlace: 1 }), 'interlaced'],
    ['missing rows', png(4, 2, [[0, 0]]), 'incomplete'],
    ['an unknown filter', png(4, 1, [[9, 0]]), 'damaged'],
    ['damaged data', png(4, 1, [[0, 0]]).subarray(0, 46), 'damaged'],
  ])('refuses %s', async (_, bytes, message) => {
    await expect(decodeGrayscalePng(bytes)).rejects.toThrow(message);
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
