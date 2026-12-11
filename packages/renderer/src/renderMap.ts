import type { MapArtwork, TilesetArtwork } from '@crystal-map-studio/core';

const TILE_PIXELS = 8;
const BLOCK_TILES = 4;
const METATILE_BYTES = BLOCK_TILES * BLOCK_TILES;
/** The width and height of one block. */
export const BLOCK_PIXELS = TILE_PIXELS * BLOCK_TILES;

export interface RenderedMap {
  readonly width: number;
  readonly height: number;
  /** RGBA. Transparent where the block or tile does not exist. */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/** Draws one block into `data`, as far as it exists. */
function drawBlock(
  data: Uint8ClampedArray,
  stride: number,
  left: number,
  top: number,
  block: number,
  { metatiles, tiles, palettes }: TilesetArtwork,
): void {
  for (let index = 0; index < METATILE_BYTES; index++) {
    const number = metatiles[block * METATILE_BYTES + index];
    const tile = number === undefined ? undefined : tiles[number];
    if (!tile) continue;
    const palette = palettes[tile.palette] ?? [];
    const tileLeft = left + (index % BLOCK_TILES) * TILE_PIXELS;
    const tileTop = top + Math.floor(index / BLOCK_TILES) * TILE_PIXELS;
    tile.pixels.forEach((color, pixel) => {
      const x = tileLeft + (pixel % TILE_PIXELS);
      const y = tileTop + Math.floor(pixel / TILE_PIXELS);
      const [red, green, blue] = palette[color] ?? [0, 0, 0];
      const at = (y * stride + x) * 4;
      data[at] = red;
      data[at + 1] = green;
      data[at + 2] = blue;
      data[at + 3] = 255;
    });
  }
}

/** The block the game shows at a position, if any. */
function shownBlock({ blocks, borderBlock }: MapArtwork, index: number) {
  // The game reads past the end of a short file, so what it shows is unknown.
  const stored = blocks[index];
  return stored === 0 ? borderBlock : stored;
}

/** Counts blocks that are partly or wholly missing, without drawing. */
export function countIncompleteBlocks(artwork: MapArtwork): number {
  const { metatiles, tiles } = artwork.tileset;
  const isComplete = (block: number) =>
    (block + 1) * METATILE_BYTES <= metatiles.length &&
    metatiles
      .subarray(block * METATILE_BYTES, (block + 1) * METATILE_BYTES)
      .every((tile) => tiles[tile] !== undefined);
  let count = 0;
  for (let index = 0; index < artwork.width * artwork.height; index++) {
    const block = shownBlock(artwork, index);
    if (block === undefined || !isComplete(block)) count++;
  }
  return count;
}

export function renderMap(artwork: MapArtwork): RenderedMap {
  const width = artwork.width * BLOCK_PIXELS;
  const height = artwork.height * BLOCK_PIXELS;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < artwork.width * artwork.height; index++) {
    const block = shownBlock(artwork, index);
    if (block === undefined) continue;
    const left = (index % artwork.width) * BLOCK_PIXELS;
    const top = Math.floor(index / artwork.width) * BLOCK_PIXELS;
    drawBlock(data, width, left, top, block, artwork.tileset);
  }
  return { width, height, data };
}
