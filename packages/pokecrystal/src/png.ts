export interface ColorNumbers {
  readonly width: number;
  readonly height: number;
  /** 0–3 for each pixel, row by row. 0 is the lightest. */
  readonly pixels: Uint8Array;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const { body } = new Response(data);
  if (!body) throw new Error('it has no image data');
  const inflated = new Response(body.pipeThrough(new DecompressionStream('deflate')));
  return new Uint8Array(await inflated.arrayBuffer());
}

function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toCorner = Math.abs(estimate - corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

/**
 * Decodes a grayscale PNG to Game Boy color numbers. Browsers can decode PNGs, but only
 * through a canvas, which some of them deliberately make inexact for privacy.
 *
 * @throws Error with a message that completes "The image cannot be read: …".
 */
export async function decodeGrayscalePng(bytes: Uint8Array): Promise<ColorNumbers> {
  if (SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
    throw new Error('it is not a PNG');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Uint8Array[] = [];
  let header: DataView | undefined;
  for (let at = SIGNATURE.length; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const type = view.getUint32(at + 4);
    if (at + 12 + length > bytes.length) break;
    if (type === 0x49484452 && length === 13)
      header = new DataView(bytes.buffer, bytes.byteOffset + at + 8, length);
    else if (type === 0x49444154) chunks.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  if (!header) throw new Error('it has no header');

  const width = header.getUint32(0);
  const height = header.getUint32(4);
  const depth = header.getUint8(8);
  if (header.getUint8(9) !== 0 || depth > 8) {
    throw new Error('it must be grayscale, with 8 bits per pixel or fewer');
  }
  if (header.getUint8(12) !== 0) throw new Error('it must not be interlaced');

  const compressed = new Uint8Array(chunks.reduce((sum, { length }) => sum + length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    compressed.set(chunk, offset);
    offset += chunk.length;
  }
  const data = await inflate(compressed).catch(() => {
    throw new Error('its image data is damaged');
  });
  const stride = Math.ceil((width * depth) / 8);
  if (data.length < (stride + 1) * height)
    throw new Error('its image data is incomplete');

  const pixels = new Uint8Array(width * height);
  const brightest = 2 ** depth - 1;
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = data[start] ?? 0;
    const row = data.slice(start + 1, start + 1 + stride);
    for (let x = 0; x < stride; x++) {
      // At 8 bits per pixel or fewer, filters look back exactly one byte.
      const left = x > 0 ? (row[x - 1] ?? 0) : 0;
      const up = previous[x] ?? 0;
      const corner = x > 0 ? (previous[x - 1] ?? 0) : 0;
      const predicted =
        filter === 0
          ? 0
          : filter === 1
            ? left
            : filter === 2
              ? up
              : filter === 3
                ? (left + up) >> 1
                : filter === 4
                  ? paeth(left, up, corner)
                  : undefined;
      if (predicted === undefined) throw new Error('its image data is damaged');
      row[x] = (row[x] ?? 0) + predicted;
    }
    for (let x = 0; x < width; x++) {
      const bit = x * depth;
      const sample = ((row[bit >> 3] ?? 0) >> (8 - depth - (bit & 7))) & brightest;
      pixels[y * width + x] = 3 - Math.round((sample * 3) / brightest);
    }
    previous = row;
  }
  return { width, height, pixels };
}

/** Splits an image into 8×8 tiles, left to right and top to bottom. */
export function splitTiles({ width, height, pixels }: ColorNumbers): Uint8Array[] {
  const tiles: Uint8Array[] = [];
  for (let top = 0; top + 8 <= height; top += 8) {
    for (let left = 0; left + 8 <= width; left += 8) {
      const tile = new Uint8Array(64);
      for (let y = 0; y < 8; y++) {
        const start = (top + y) * width + left;
        tile.set(pixels.subarray(start, start + 8), y * 8);
      }
      tiles.push(tile);
    }
  }
  return tiles;
}
