import { readImages } from '@crystal-map-studio/assets';
import type { Cell, Color, Project, TimeOfDay } from '@crystal-map-studio/core';
import type {
  ArtworkLoader,
  Asset,
  ProjectFiles,
  SpritePalettes,
} from '@crystal-map-studio/pokecrystal';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { knownImage, rememberImage } from './imageEdits';
import type { Edits } from './mapEdits';
import type { MapEdits } from './useMapEdits';

export const GRAYS: readonly Color[] = [
  [255, 255, 255],
  [170, 170, 170],
  [85, 85, 85],
  [0, 0, 0],
];
const TILE = 8;
const NO_BLOCKS = new Uint8Array();
/** Roof images replace tiles from this one on. */
const FIRST_ROOF_TILE = 0x0a;
/** Tilesets have this many tiles in each VRAM bank. */
const TILES_PER_BANK = 0x60;

/** Reads several files. Absent until all are known, and `null` for those missing. */
function useFiles(files: ProjectFiles, paths: readonly string[]) {
  const [read, setRead] = useState<ReadonlyMap<string, Uint8Array | null>>();
  const list = paths.join('\n');
  useEffect(() => {
    let current = true;
    const load = async () => {
      const entries = await Promise.all(
        list
          .split('\n')
          .map(async (path) => [path, (await files.read(path)) ?? null] as const),
      );
      return new Map(entries);
    };
    load().then(
      (loaded) => {
        if (current) setRead(loaded);
      },
      () => {
        if (current) setRead(new Map());
      },
    );
    return () => {
      current = false;
    };
  }, [files, list]);
  return read;
}

/** An image to draw on, with those that share its palette. */
export function useImages(
  asset: Asset,
  assets: readonly Asset[],
  files: ProjectFiles,
  edits: Edits,
) {
  const { path, paletteGroup } = asset;
  const paths =
    paletteGroup === undefined
      ? [path]
      : assets.filter((one) => one.paletteGroup === paletteGroup).map((one) => one.path);
  const originals = useFiles(files, paths);
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const [error, setError] = useState<{ for: string; message: string }>();

  const pngs = paths.flatMap((one) => {
    const bytes = edits.images.get(one)?.current ?? originals?.get(one);
    return bytes ? [bytes] : [];
  });
  const unknown = pngs.find((png) => !knownImage(png));
  const latest = useRef(pngs);
  useEffect(() => {
    latest.current = pngs;
  });
  const kind = asset.colors === 'gray' ? 'gray' : 'color';
  useEffect(() => {
    const list = latest.current;
    if (!unknown) return;
    let current = true;
    readImages(list, kind).then(
      (images) => {
        images.forEach((image, index) => {
          const png = list[index];
          if (png) rememberImage(png, image);
        });
        if (current) {
          setError(undefined);
          refresh();
        }
      },
      (reason: unknown) => {
        const message = reason instanceof Error ? reason.message : String(reason);
        if (current) setError({ for: path, message });
      },
    );
    return () => {
      current = false;
    };
  }, [unknown, kind, path]);

  const original = originals?.get(path);
  const png = edits.images.get(path)?.current ?? original;
  return {
    original: original ?? undefined,
    originals,
    png: png ?? undefined,
    isMissing: originals !== undefined && !png,
    image: png ? knownImage(png) : undefined,
    error: error?.for === path ? error.message : undefined,
  };
}

export type ColorsAt = (cell: Cell) => readonly Color[];

/** The colors that the game gives a gray image, as far as they are known. */
export function useGameColors(
  asset: Asset,
  project: Project,
  loader: ArtworkLoader,
  overrides: MapEdits['colorOverrides'],
  time: TimeOfDay,
  paletteName: string | undefined,
) {
  const [sprites, setSprites] = useState<SpritePalettes>();
  const [tiles, setTiles] = useState<{ for: string; colorsAt: ColorsAt }>();
  const isSprite = asset.category === 'characters' || asset.category === 'icons';

  useEffect(() => {
    if (!isSprite) return;
    let current = true;
    loader.loadSpritePalettes(time, overrides).then(
      (loaded) => {
        if (current) setSprites(loaded);
      },
      () => undefined, // It stays gray.
    );
    return () => {
      current = false;
    };
  }, [isSprite, loader, time, overrides]);

  const { path, category } = asset;
  const [firstMap] = asset.mapIds;
  const [firstUser] = asset.users;
  useEffect(() => {
    if (category !== 'tilesets' && category !== 'roofs') return;
    const index = project.mapGroups.findIndex(({ id, maps }) =>
      category === 'roofs' ? id === firstUser : maps.some((map) => map.id === firstMap),
    );
    const map = project.mapGroups[index]?.maps.find(({ id, environment }) =>
      category === 'roofs' ? /^(TOWN|ROUTE)$/.test(environment) : id === firstMap,
    );
    if (!map) return;
    let current = true;
    loader.loadMap(map, index + 1, time, NO_BLOCKS, overrides).then(
      ({ tileset }) => {
        if (!current) return;
        const colorsAt: ColorsAt = ({ x, y }) => {
          const tile = Math.floor(y / TILE) * 16 + Math.floor(x / TILE);
          const number =
            category === 'roofs'
              ? FIRST_ROOF_TILE
              : tile < TILES_PER_BANK
                ? tile
                : 0x80 + tile - TILES_PER_BANK;
          const palette = tileset.tiles[number]?.palette;
          return (palette === undefined ? undefined : tileset.palettes[palette]) ?? GRAYS;
        };
        setTiles({ for: path, colorsAt });
      },
      () => undefined, // It stays gray.
    );
    return () => {
      current = false;
    };
  }, [category, path, firstMap, firstUser, project, loader, time, overrides]);

  const spriteColors =
    sprites?.palettes[sprites.names.indexOf(paletteName ?? asset.palette ?? '')];
  const spriteAt = useCallback(() => spriteColors ?? GRAYS, [spriteColors]);
  return {
    names: isSprite ? (sprites?.names ?? []) : [],
    colorsAt: isSprite
      ? spriteColors && spriteAt
      : tiles?.for === path
        ? tiles.colorsAt
        : undefined,
  };
}
