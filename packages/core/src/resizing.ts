import type { Cell, Size } from './blockEditing';

/** Blocks to add on each side. Negative numbers remove them. */
export interface Margins {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const resizedSize = (size: Size, margins: Margins): Size => ({
  width: size.width + margins.left + margins.right,
  height: size.height + margins.top + margins.bottom,
});

/** Bytes after the end of the map, if any, stay after it. */
export function resizeBlocks(
  blocks: Uint8Array,
  size: Size,
  margins: Margins,
  fill: number,
): Uint8Array {
  const { width, height } = resizedSize(size, margins);
  const resized = Uint8Array.from({ length: width * height }, (_, index) => {
    const x = (index % width) - margins.left;
    const y = Math.floor(index / width) - margins.top;
    const inside = x >= 0 && y >= 0 && x < size.width && y < size.height;
    return inside ? (blocks[y * size.width + x] ?? fill) : fill;
  });
  return Uint8Array.from([...resized, ...blocks.subarray(size.width * size.height)]);
}

export function countRemovedBlocks(size: Size, margins: Margins): number {
  const cut = (margin: number) => Math.min(0, margin);
  const kept =
    (size.width + cut(margins.left) + cut(margins.right)) *
    (size.height + cut(margins.top) + cut(margins.bottom));
  return size.width * size.height - kept;
}

/** Steps are what the player and everything placed on a map move by. */
export const STEPS_PER_BLOCK = 2;

/** Positions, in steps, that are on the map now but would not be after resizing. */
export function leftOutside<T extends { readonly position: Cell }>(
  items: readonly T[],
  size: Size,
  margins: Margins,
): T[] {
  const on = ({ width, height }: Size, x: number, y: number) =>
    x >= 0 && y >= 0 && x < width * STEPS_PER_BLOCK && y < height * STEPS_PER_BLOCK;
  const next = resizedSize(size, margins);
  return items.filter(
    ({ position: { x, y } }) =>
      on(size, x, y) &&
      !on(next, x + margins.left * STEPS_PER_BLOCK, y + margins.top * STEPS_PER_BLOCK),
  );
}
