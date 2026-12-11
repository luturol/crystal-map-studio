import type { Tileset } from '@crystal-map-studio/core';
import type { ArtworkOverrides } from '@crystal-map-studio/pokecrystal';

interface FileEdit<T> {
  readonly original: T;
  readonly current: T;
}

/** What each kind of tileset file holds. See `TilesetSource`. */
interface Contents {
  /** Tile numbers, 16 for each block. */
  readonly metatiles: Uint8Array;
  /** Collision constants, 4 for each block. */
  readonly collisions: readonly string[];
  /** Palettes, by tile number. */
  readonly paletteMaps: readonly number[];
}

export type TilesetFileKind = keyof Contents;

/** Edits to tileset files, by path, because tilesets can share them. */
export type TilesetEdits = {
  readonly [K in TilesetFileKind]: ReadonlyMap<string, FileEdit<Contents[K]>>;
};

export const NO_TILESET_EDITS: TilesetEdits = {
  metatiles: new Map(),
  collisions: new Map(),
  paletteMaps: new Map(),
};

const KINDS = Object.keys(NO_TILESET_EDITS) as TilesetFileKind[];

/** A file, and what to use if this is its first edit. */
export interface TilesetFile<K extends TilesetFileKind> {
  readonly kind: K;
  readonly path: string;
  readonly original: Contents[K];
}

export function editTilesetFile<K extends TilesetFileKind>(
  edits: TilesetEdits,
  { kind, path, original }: TilesetFile<K>,
  edit: (current: Contents[K]) => Contents[K],
): TilesetEdits {
  const files: ReadonlyMap<string, FileEdit<Contents[K]>> = edits[kind];
  const file = files.get(path) ?? { original, current: original };
  const current = edit(file.current);
  if (current === file.current) return edits;
  return { ...edits, [kind]: new Map(files).set(path, { ...file, current }) };
}

/** Changes one value, or gives the same list if it already has it. */
export function withValue<T>(list: readonly T[], index: number, value: T): readonly T[] {
  return list[index] === value ? list : list.with(index, value);
}

export function withTile(metatiles: Uint8Array, index: number, tile: number): Uint8Array {
  return metatiles[index] === tile ? metatiles : metatiles.with(index, tile);
}

/** Adds a block at the end that looks like another. */
export const withNewBlock = (metatiles: Uint8Array, copyOf: number): Uint8Array =>
  Uint8Array.from([...metatiles, ...metatiles.subarray(copyOf * 16, copyOf * 16 + 16)]);

/** Gives a new block the collision of another. Some tilesets already have more than enough. */
export const withNewCollision = (
  collision: readonly string[],
  block: number,
  copyOf: number,
): readonly string[] =>
  collision.length > block * 4
    ? collision
    : [...collision, ...collision.slice(copyOf * 4, copyOf * 4 + 4)];

/** Gives a copy of a tileset the edits of the one it is a copy of. */
export function copyTilesetEdits(
  edits: TilesetEdits,
  from: Tileset,
  to: Tileset,
): TilesetEdits {
  const copy = <T>(
    files: ReadonlyMap<string, FileEdit<T>>,
    old: string | undefined,
    path: string | undefined,
  ): ReadonlyMap<string, FileEdit<T>> => {
    const file = files.get(old ?? '');
    return file && path !== undefined ? new Map(files).set(path, file) : files;
  };
  return {
    metatiles: copy(edits.metatiles, from.metatilesPath, to.metatilesPath),
    collisions: copy(edits.collisions, from.collisionPath, to.collisionPath),
    paletteMaps: copy(edits.paletteMaps, from.paletteMapPath, to.paletteMapPath),
  };
}

/** Forgets the edits of files. */
export function dropTilesetEdits(
  edits: TilesetEdits,
  paths: ReadonlySet<string>,
): TilesetEdits {
  const drop = <T>(files: ReadonlyMap<string, T>) =>
    new Map([...files].filter(([path]) => !paths.has(path)));
  return {
    metatiles: drop(edits.metatiles),
    collisions: drop(edits.collisions),
    paletteMaps: drop(edits.paletteMaps),
  };
}

const isSame = (a: ArrayLike<unknown>, b: ArrayLike<unknown>) =>
  a.length === b.length && Array.from(a).every((value, index) => value === b[index]);

/** The paths of files that differ from the project's. */
export function changedTilesetFiles(edits: TilesetEdits): string[] {
  return KINDS.flatMap((kind) => {
    const files: ReadonlyMap<string, FileEdit<ArrayLike<unknown>>> = edits[kind];
    return Array.from(files)
      .filter(([, { original, current }]) => !isSame(original, current))
      .map(([path]) => path);
  });
}

export function tilesetOverrides(
  edits: TilesetEdits,
): Omit<ArtworkOverrides, 'images' | 'palettes'> {
  const current = <T>(files: ReadonlyMap<string, FileEdit<T>>) =>
    new Map(Array.from(files, ([path, file]) => [path, file.current] as const));
  return {
    metatiles: current(edits.metatiles),
    collisions: current(edits.collisions),
    paletteMaps: current(edits.paletteMaps),
  };
}
