import type { IndexedImage } from './png';

const TILE = 8;

/** Frames are squares, one below the other. */
export const countFrames = ({ width, height }: Pick<IndexedImage, 'width' | 'height'>) =>
  Math.floor(height / width);

/** How many tiles of an animation the game has room for, besides its first frame. */
export const maxExtraTiles = (width: number): number => (width / TILE) ** 2;

/** The different tiles of an image, as text. Those of the first frame come first. */
function* readTiles({ width, height, pixels }: IndexedImage): Generator<string> {
  for (let top = 0; top < height; top += TILE) {
    for (let left = 0; left < width; left += TILE) {
      let tile = '';
      for (let y = top; y < top + TILE; y++) {
        tile += pixels.subarray(y * width + left, y * width + left + TILE).join('');
      }
      yield tile;
    }
  }
}

/**
 * Counts an animation's tiles as `tools/pokemon_animation_graphics` does: those of the
 * first frame, and one of each that differs from all before it.
 */
export function countExtraTiles(image: IndexedImage): number {
  const first = maxExtraTiles(image.width);
  const known = new Set<string>();
  let place = 0;
  let extra = 0;
  for (const tile of readTiles(image)) {
    if (place++ >= first && !known.has(tile)) extra++;
    known.add(tile);
  }
  return extra;
}

/** Adds a copy of a frame at the end. */
export function addFrame(image: IndexedImage, copied: number): IndexedImage {
  const size = image.width ** 2;
  const pixels = new Uint8Array(image.pixels.length + size);
  pixels.set(image.pixels);
  pixels.set(
    image.pixels.subarray(copied * size, (copied + 1) * size),
    image.pixels.length,
  );
  return { ...image, height: image.height + image.width, pixels };
}

export function removeFrame(image: IndexedImage, frame: number): IndexedImage {
  const size = image.width ** 2;
  const pixels = new Uint8Array(image.pixels.length - size);
  pixels.set(image.pixels.subarray(0, frame * size));
  pixels.set(image.pixels.subarray((frame + 1) * size), frame * size);
  return { ...image, height: image.height - image.width, pixels };
}

/** Moves a frame to another place. Those between shift by one. */
export function moveFrame(image: IndexedImage, from: number, to: number): IndexedImage {
  const size = image.width ** 2;
  const count = countFrames(image);
  if (from === to || from < 0 || to < 0 || from >= count || to >= count) return image;
  const order = Array.from({ length: count }, (_, frame) => frame);
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved ?? from);
  const pixels = new Uint8Array(image.pixels.length);
  order.forEach((frame, place) => {
    pixels.set(image.pixels.subarray(frame * size, (frame + 1) * size), place * size);
  });
  return { ...image, pixels };
}

/** Adds a copy of a frame right after it. */
export function duplicateFrame(image: IndexedImage, frame: number): IndexedImage {
  const last = countFrames(image);
  return moveFrame(addFrame(image, frame), last, frame + 1);
}
