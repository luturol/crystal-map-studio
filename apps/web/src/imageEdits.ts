import { encodePngNow, isSameColor, type IndexedImage } from '@crystal-map-studio/assets';
import type { Color } from '@crystal-map-studio/core';

import { replaceImage, type Edits } from './mapEdits';

/** What PNGs hold. Decoding takes time, so each is decoded only once. */
const known = new WeakMap<Uint8Array, IndexedImage>();

export const knownImage = (png: Uint8Array): IndexedImage | undefined => known.get(png);

export function rememberImage(png: Uint8Array, image: IndexedImage): void {
  known.set(png, image);
}

const isSame = (a: IndexedImage, b: IndexedImage) =>
  a.height === b.height &&
  a.pixels.every((color, index) => color === b.pixels[index]) &&
  JSON.stringify(a.palette) === JSON.stringify(b.palette);

/** Changes an image that has been decoded before. */
export function editImage(
  edits: Edits,
  path: string,
  original: Uint8Array,
  edit: (image: IndexedImage) => IndexedImage,
): Edits {
  const before = edits.images.get(path)?.current ?? original;
  const image = known.get(before);
  if (!image) return edits;
  const next = edit(image);
  if (isSame(image, next)) return edits;
  const first = known.get(original);
  if (first && isSame(first, next)) return replaceImage(edits, path, original, original);
  const png = encodePngNow(next);
  known.set(png, next);
  return replaceImage(edits, path, original, png);
}

/**
 * Changes a color in every image that shares a palette.
 *
 * @param originals By path, the images that share it.
 */
export function recolorImages(
  edits: Edits,
  originals: ReadonlyMap<string, Uint8Array | null>,
  palette: readonly Color[],
  index: number,
  color: Color,
): Edits {
  const changed = palette.with(index, color);
  // Two that look the same could not be told apart again.
  if (changed.some((one, at) => at !== index && isSameColor(one, color))) return edits;
  let next = edits;
  for (const [path, original] of originals) {
    if (!original) continue;
    next = editImage(next, path, original, (image) => ({ ...image, palette: changed }));
  }
  return next;
}
