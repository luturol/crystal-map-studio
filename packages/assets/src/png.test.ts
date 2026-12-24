// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { decodePng, encodePng, encodePngNow } from './png';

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
/** Grays as color numbers: 0 is white and 3 is black. */
const pixels = async (bytes: Uint8Array) =>
  Array.from((await decodePng(bytes)).data)
    .filter((_, index) => index % 4 === 0)
    .map((gray) => 3 - Math.round(gray / 85));
const rgba = async (bytes: Uint8Array) => [...(await decodePng(bytes)).data];

describe('decodePng', () => {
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
    ['16 bits for each color', png(1, 1, [[0, 0, 0]], { depth: 16 }), '8 bits'],
    ['interlacing', png(4, 1, [[0, 0]], { interlace: 1 }), 'interlaced'],
    ['missing rows', png(4, 2, [[0, 0]]), 'incomplete'],
    ['an unknown filter', png(4, 1, [[9, 0]]), 'damaged'],
    ['damaged data', png(4, 1, [[0, 0]]).subarray(0, 46), 'damaged'],
  ])('refuses %s', async (_, bytes, message) => {
    await expect(decodePng(bytes)).rejects.toThrow(message);
  });
});

describe('image data larger than the image', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is not read to its end', async () => {
    let chunks = 0;
    const cancel = vi.fn(() => Promise.resolve());
    const read = () =>
      Promise.resolve(
        ++chunks > 500 ? { done: true } : { done: false, value: new Uint8Array(0x10000) },
      );
    vi.stubGlobal(
      'Response',
      class {
        body = { pipeThrough: () => ({ getReader: () => ({ read, cancel }) }) };
      },
    );
    const image = await decodePng(png(1, 1, [[0, 0]], { depth: 8 }));
    expect([image.width, image.height]).toEqual([1, 1]);
    expect(chunks).toBe(1);
    expect(cancel).toHaveBeenCalled();
  });
});

describe('color types', () => {
  it('reads colors, with and without transparency', async () => {
    const opaque = png(2, 1, [[0, 1, 2, 3, 4, 5, 6]], { depth: 8, color: 2 });
    expect(await rgba(opaque)).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
    const clear = png(2, 1, [[0, 1, 2, 3, 0, 4, 5, 6, 255]], { depth: 8, color: 6 });
    expect(await rgba(clear)).toEqual([1, 2, 3, 0, 4, 5, 6, 255]);
    const gray = png(2, 1, [[0, 9, 0, 7, 255]], { depth: 8, color: 4 });
    expect(await rgba(gray)).toEqual([9, 9, 9, 0, 7, 7, 7, 255]);
  });

  it('looks back one whole pixel when filtering', async () => {
    const image = png(2, 1, [[1, 10, 20, 30, 1, 1, 1]], { depth: 8, color: 2 });
    expect(await rgba(image)).toEqual([10, 20, 30, 255, 11, 21, 31, 255]);
  });

  it('refuses a palette without every color', async () => {
    await expect(decodePng(png(4, 1, [[0, 0]], { color: 3 }))).rejects.toThrow('palette');
  });
});

describe('encodePng', () => {
  it('can be read again, in gray and in color', async () => {
    const pixels = Uint8Array.of(0, 1, 2, 3, 3);
    expect(await rgba(await encodePng({ width: 5, height: 1, pixels }))).toEqual(
      [255, 170, 85, 0, 0].flatMap((gray) => [gray, gray, gray, 255]),
    );
    const palette = [
      [255, 255, 255],
      [10, 20, 30],
      [40, 50, 60],
      [0, 0, 0],
    ] as const;
    const color = await encodePng({ width: 1, height: 5, pixels, palette });
    expect((await decodePng(color)).height).toBe(5);
    expect((await rgba(color)).slice(4, 12)).toEqual([10, 20, 30, 255, 40, 50, 60, 255]);
  });
});

describe('encodePngNow', () => {
  it('gives the same image as encodePng, whatever its size', async () => {
    for (const [width, height] of [
      [5, 3],
      [128, 96],
      [1000, 400], // More than one block.
    ] as const) {
      const pixels = Uint8Array.from({ length: width * height }, (_, i) => (i * 7) % 4);
      const image = { width, height, pixels };
      expect(await decodePng(encodePngNow(image))).toEqual(
        await decodePng(await encodePng(image)),
      );
    }
  });
});
