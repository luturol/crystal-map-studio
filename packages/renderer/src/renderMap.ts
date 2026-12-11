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
  /** How many blocks are partly or wholly missing. */
  readonly incompleteBlocks: number;
}

/** Draws one block into `data`. Returns whether all of it exists. */
function drawBlock(
  data: Uint8ClampedArray,
  stride: number,
  left: number,
  top: number,
  block: number,
  { metatiles, tiles, palettes }: TilesetArtwork,
): boolean {
  let complete = true;
  for (let index = 0; index < METATILE_BYTES; index++) {
    const number = metatiles[block * METATILE_BYTES + index];
    const tile = number === undefined ? undefined : tiles[number];
    if (!tile) {
      complete = false;
      continue;
    }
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
  return complete;
}

export function renderMap(artwork: MapArtwork): RenderedMap {
  const width = artwork.width * BLOCK_PIXELS;
  const height = artwork.height * BLOCK_PIXELS;
  const data = new Uint8ClampedArray(width * height * 4);
  let incompleteBlocks = 0;
  for (let index = 0; index < artwork.width * artwork.height; index++) {
    // The game reads past the end of a short file, so what it shows is unknown.
    const stored = artwork.blocks[index];
    const block = stored === 0 ? artwork.borderBlock : stored;
    const left = (index % artwork.width) * BLOCK_PIXELS;
    const top = Math.floor(index / artwork.width) * BLOCK_PIXELS;
    const complete =
      block !== undefined && drawBlock(data, width, left, top, block, artwork.tileset);
    if (!complete) incompleteBlocks++;
  }
  return { width, height, data, incompleteBlocks };
}
