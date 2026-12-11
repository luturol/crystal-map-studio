import type { Cell, Size } from '@crystal-map-studio/core';

/** A rectangle of color numbers. */
export interface PixelBlock extends Size {
  readonly pixels: Uint8Array;
}

export interface Rectangle extends Cell, Size {}

export function rectangleBetween(a: Cell, b: Cell): Rectangle {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

export const contains = ({ x, y, width, height }: Rectangle, cell: Cell): boolean =>
  cell.x >= x && cell.y >= y && cell.x < x + width && cell.y < y + height;

/** Gives some cells a color. */
export function withColor(
  image: PixelBlock,
  cells: readonly Cell[],
  color: number,
): Uint8Array {
  const pixels = image.pixels.slice();
  for (const cell of cells) {
    const inside = contains({ x: 0, y: 0, ...image }, cell);
    if (inside) pixels[cell.y * image.width + cell.x] = color;
  }
  return pixels;
}

export function copyBlock(
  image: PixelBlock,
  { x, y, width, height }: Rectangle,
): PixelBlock {
  return {
    width,
    height,
    pixels: Uint8Array.from({ length: width * height }, (_, index) => {
      const cell = { x: x + (index % width), y: y + Math.floor(index / width) };
      return contains({ x: 0, y: 0, ...image }, cell)
        ? (image.pixels[cell.y * image.width + cell.x] ?? 0)
        : 0;
    }),
  };
}

/** Puts a block on an image. Whatever is outside it is left out. */
export function placeBlock(
  image: PixelBlock,
  block: PixelBlock,
  { x, y }: Cell,
): Uint8Array {
  const pixels = image.pixels.slice();
  block.pixels.forEach((color, index) => {
    const cell = {
      x: x + (index % block.width),
      y: y + Math.floor(index / block.width),
    };
    const inside = contains({ x: 0, y: 0, ...image }, cell);
    if (inside) pixels[cell.y * image.width + cell.x] = color;
  });
  return pixels;
}

export function clearBlock(image: PixelBlock, area: Rectangle): Uint8Array {
  const { width, height } = area;
  return placeBlock(
    image,
    { width, height, pixels: new Uint8Array(width * height) },
    area,
  );
}

export function flipBlock(block: PixelBlock, direction: 'sideways' | 'over'): PixelBlock {
  const { width, height, pixels } = block;
  return {
    ...block,
    pixels: Uint8Array.from(pixels, (_, index) => {
      const x = index % width;
      const y = Math.floor(index / width);
      return direction === 'sideways'
        ? (pixels[y * width + (width - 1 - x)] ?? 0)
        : (pixels[(height - 1 - y) * width + x] ?? 0);
    }),
  };
}
