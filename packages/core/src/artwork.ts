/** Red, green and blue, each 0–255. */
export type Color = readonly [number, number, number];

export interface TileArtwork {
  /** 8×8 color numbers, 0–3, row by row. */
  readonly pixels: Uint8Array;
  /** Index into {@link TilesetArtwork.palettes}. */
  readonly palette: number;
}

export interface TilesetArtwork {
  /** By tile number. Absent where the tileset has no such tile. */
  readonly tiles: readonly (TileArtwork | undefined)[];
  /** 16 tile numbers for each metatile: 4 rows of 4. */
  readonly metatiles: Uint8Array;
  /** Four colors each. */
  readonly palettes: readonly (readonly Color[])[];
}

/** Everything needed to draw one map. */
export interface MapArtwork {
  /** In blocks. */
  readonly width: number;
  readonly height: number;
  /** Block numbers, row by row. The whole file, so it may be shorter or longer than the map. */
  readonly blocks: Uint8Array;
  /** Drawn wherever `blocks` has 0. */
  readonly borderBlock: number | undefined;
  readonly tileset: TilesetArtwork;
  /** For the user: what may look different from the game. */
  readonly notices: readonly string[];
}
