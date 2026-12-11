import { decodePng } from '@crystal-map-studio/assets';

export interface ColorNumbers {
  readonly width: number;
  readonly height: number;
  /** 0–3 for each pixel, row by row. 0 is the lightest. */
  readonly pixels: Uint8Array;
}

/**
 * Decodes a grayscale PNG to Game Boy color numbers.
 *
 * @throws Error with a message that completes "The image cannot be read: …".
 */
export async function decodeGrayscalePng(bytes: Uint8Array): Promise<ColorNumbers> {
  const { width, height, data } = await decodePng(bytes);
  const pixels = Uint8Array.from({ length: width * height }, (_, pixel) => {
    const [red = 0, green = 0, blue = 0] = data.subarray(pixel * 4, pixel * 4 + 3);
    if (red !== green || green !== blue) throw new Error('it must be grayscale');
    return 3 - Math.round(red / 85);
  });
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
