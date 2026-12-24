import type { Color } from '@crystal-map-studio/core';

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and alpha for each pixel, row by row. */
  readonly data: Uint8Array;
}

/** An image of up to 4 colors, as the game uses. */
export interface IndexedImage {
  readonly width: number;
  readonly height: number;
  /** Color numbers, row by row. */
  readonly pixels: Uint8Array;
  /** Absent for the four grays, from white to black. */
  readonly palette?: readonly Color[];
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Larger than anything in a project, and small enough not to run out of memory. */
const MAX_LENGTH = 4096;

/** Samples for each pixel, by PNG color type. */
const SAMPLES: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

async function transform(
  data: Uint8Array,
  stream: CompressionStream,
): Promise<Uint8Array> {
  const { body } = new Response(new Uint8Array(data));
  if (!body) throw new Error('it has no image data');
  return new Uint8Array(await new Response(body.pipeThrough(stream)).arrayBuffer());
}

/**
 * Decompresses no more than `length` bytes, since a small file can hold far more than
 * there is memory for. The result is shorter if there are fewer.
 */
async function inflate(data: Uint8Array, length: number): Promise<Uint8Array> {
  const { body } = new Response(new Uint8Array(data));
  if (!body) throw new Error('it has no image data');
  const reader = body.pipeThrough(new DecompressionStream('deflate')).getReader();
  const result = new Uint8Array(length);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) return result.subarray(0, at);
    result.set(value.subarray(0, length - at), at);
    if (at + value.length > length) {
      // Not waited for, since the image is already complete.
      reader.cancel().catch(() => undefined);
      return result;
    }
    at += value.length;
  }
}

function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toCorner = Math.abs(estimate - corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

/** What a row filter predicts. `undefined` if there is no such filter. */
function predict(filter: number, left: number, up: number, corner: number) {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return (left + up) >> 1;
    case 4:
      return paeth(left, up, corner);
    default:
      return undefined;
  }
}

/**
 * Decodes a PNG. Browsers can too, but give its pixels only through a canvas, which some
 * of them deliberately make inexact for privacy.
 *
 * @throws Error with a message that completes "The image cannot be read: …".
 */
export async function decodePng(bytes: Uint8Array): Promise<RgbaImage> {
  if (SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
    throw new Error('it is not a PNG');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Uint8Array[] = [];
  let header: DataView | undefined;
  let palette = new Uint8Array();
  let transparency = new Uint8Array();
  for (let at = SIGNATURE.length; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at + 12 + length > bytes.length) break;
    const data = bytes.slice(at + 8, at + 8 + length);
    if (type === 'IHDR' && length === 13) header = new DataView(data.buffer);
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') chunks.push(data);
    at += 12 + length;
  }
  if (!header) throw new Error('it has no header');

  const width = header.getUint32(0);
  const height = header.getUint32(4);
  const depth = header.getUint8(8);
  const type = header.getUint8(9);
  const samples = SAMPLES[type];
  if (samples === undefined || ![1, 2, 4, 8].includes(depth)) {
    throw new Error('it must have 8 bits for each color, or fewer');
  }
  if (header.getUint8(12) !== 0) throw new Error('it must not be interlaced');
  if (width < 1 || height < 1 || width > MAX_LENGTH || height > MAX_LENGTH) {
    throw new Error(`it must be at most ${MAX_LENGTH} pixels wide and tall`);
  }

  const compressed = new Uint8Array(chunks.reduce((sum, { length }) => sum + length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    compressed.set(chunk, offset);
    offset += chunk.length;
  }
  const stride = Math.ceil((width * depth * samples) / 8);
  const size = (stride + 1) * height;
  const data = await inflate(compressed, size).catch(() => {
    throw new Error('its image data is damaged');
  });
  if (data.length < size) throw new Error('its image data is incomplete');

  const result = new Uint8Array(width * height * 4);
  const brightest = 2 ** depth - 1;
  // Filters look back one pixel, or one byte if pixels are smaller.
  const back = Math.max(1, (samples * depth) >> 3);
  // One gray or color can be marked as transparent.
  const clear = Array.from({ length: samples }, (_, index) =>
    transparency.length >= samples * 2 ? transparency[index * 2 + 1] : undefined,
  );
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = data[start] ?? 0;
    const row = data.slice(start + 1, start + 1 + stride);
    for (let x = 0; x < stride; x++) {
      const left = x >= back ? (row[x - back] ?? 0) : 0;
      const corner = x >= back ? (previous[x - back] ?? 0) : 0;
      const predicted = predict(filter, left, previous[x] ?? 0, corner);
      if (predicted === undefined) throw new Error('its image data is damaged');
      row[x] = (row[x] ?? 0) + predicted;
    }
    for (let x = 0; x < width; x++) {
      const sample = (index: number): number => {
        const bit = (x * samples + index) * depth;
        return ((row[bit >> 3] ?? 0) >> (8 - depth - (bit & 7))) & brightest;
      };
      const first = sample(0);
      let color: readonly [number, number, number, number];
      if (type === 3) {
        const [red, green, blue] = palette.subarray(first * 3, first * 3 + 3);
        if (red === undefined || green === undefined || blue === undefined) {
          throw new Error('its palette is incomplete');
        }
        color = [red, green, blue, transparency[first] ?? 255];
      } else if (type === 0 || type === 4) {
        const gray = Math.round((first * 255) / brightest);
        const alpha = type === 4 ? sample(1) : first === clear[0] ? 0 : 255;
        color = [gray, gray, gray, alpha];
      } else {
        const rgb = [first, sample(1), sample(2)] as const;
        const isClear = rgb.every((value, index) => value === clear[index]);
        color = [...rgb, type === 6 ? sample(3) : isClear ? 0 : 255];
      }
      result.set(color, (y * width + x) * 4);
    }
    previous = row;
  }
  return { width, height, data: result };
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return value >>> 0;
});

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of bytes.subarray(4, 8 + data.length)) {
    crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0);
  }
  view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return bytes;
}

/** The rows of an image with 2 bits for each pixel, each after its filter. */
function packRows({ width, height, pixels, palette }: IndexedImage): Uint8Array {
  const stride = Math.ceil(width / 4);
  const rows = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = (pixels[y * width + x] ?? 0) & 3;
      const at = y * (stride + 1) + 1 + (x >> 2);
      // In grayscale 0 is black, but for the game it is the lightest.
      const sample = palette ? color : 3 - color;
      rows[at] = (rows[at] ?? 0) | (sample << (6 - (x & 3) * 2));
    }
  }
  return rows;
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

function assemble({ width, height, palette }: IndexedImage, data: Uint8Array) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([2, palette ? 3 : 0, 0, 0, 0], 8);
  return join([
    Uint8Array.from(SIGNATURE),
    chunk('IHDR', header),
    ...(palette ? [chunk('PLTE', Uint8Array.from(palette.flat()))] : []),
    chunk('IDAT', data),
    chunk('IEND', new Uint8Array()),
  ]);
}

/** Encodes an image with 2 bits for each pixel. */
export async function encodePng(image: IndexedImage): Promise<Uint8Array> {
  return assemble(
    image,
    await transform(packRows(image), new CompressionStream('deflate')),
  );
}

/** Like `encodePng`, but at once, and without compression. */
export function encodePngNow(image: IndexedImage): Uint8Array {
  const rows = packRows(image);
  // The format of zlib, whose blocks hold at most 65535 bytes.
  const parts: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  for (let at = 0; at < rows.length || at === 0; at += 0xffff) {
    const block = rows.subarray(at, at + 0xffff);
    const { length } = block;
    const last = at + 0xffff >= rows.length ? 1 : 0;
    parts.push(
      Uint8Array.of(last, length & 255, length >> 8, ~length & 255, (~length >> 8) & 255),
      block,
    );
  }
  let a = 1;
  let b = 0;
  for (const byte of rows) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  parts.push(Uint8Array.of(b >> 8, b & 255, a >> 8, a & 255));
  return assemble(image, join(parts));
}
