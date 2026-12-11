import {
  describeImage,
  findPaletteProblem,
  isSameColor,
  prepareImage,
  readImages,
  type IndexedImage,
} from '@crystal-map-studio/assets';
import type { Cell, Color, Project, TimeOfDay } from '@crystal-map-studio/core';
import type {
  ArtworkLoader,
  Asset,
  ProjectFiles,
  SpritePalettes,
} from '@crystal-map-studio/pokecrystal';
import { Panel } from '@crystal-map-studio/ui';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { ColorInput, cssColor } from './ColorInput';
import { BouncePlayer, WalkPlayer } from './Animation';
import { Timeline } from './Timeline';
import { editImage, knownImage, rememberImage } from './imageEdits';
import {
  allMaps,
  editAnimation,
  editPalette,
  replaceImage,
  type Edits,
} from './mapEdits';
import { PixelEditor } from './PixelEditor';
import { download } from './platform/download';
import { usePaletteFile } from './PaletteView';
import type { MapEdits } from './useMapEdits';

const GRAYS: readonly Color[] = [
  [255, 255, 255],
  [170, 170, 170],
  [85, 85, 85],
  [0, 0, 0],
];
const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];
const TILE = 8;
const NO_BLOCKS = new Uint8Array();
/** Roof images replace tiles from this one on. */
const FIRST_ROOF_TILE = 0x0a;
/** Tilesets have this many tiles in each VRAM bank. */
const TILES_PER_BANK = 0x60;

const TIMES: readonly (readonly [TimeOfDay, string])[] = [
  ['morning', 'Morning'],
  ['day', 'Day'],
  ['night', 'Night'],
];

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
function useImages(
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

/** Finds whether an image still suits those it shares a palette with. */
function usePaletteProblem(
  asset: Asset,
  files: ProjectFiles,
  images: MapEdits['images'],
  assets: readonly Asset[],
) {
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    const { paletteGroup } = asset;
    if (paletteGroup === undefined) return;
    let current = true;
    const check = async () => {
      const found = new Map<string, Uint8Array>();
      for (const { path } of assets.filter((one) => one.paletteGroup === paletteGroup)) {
        const bytes = images.get(path)?.current ?? (await files.read(path));
        if (bytes) found.set(path, bytes);
      }
      return findPaletteProblem(found);
    };
    check().then(
      (result) => {
        if (current) setProblem(result);
      },
      () => undefined, // An image that cannot be read is reported on its own.
    );
    return () => {
      current = false;
    };
  }, [asset, files, images, assets]);
  return problem;
}

type ColorsAt = (cell: Cell) => readonly Color[];

/** The colors that the game gives a gray image, as far as they are known. */
function useGameColors(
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

/** The frames of an image that is animated, and which is drawn over which. */
function framesOf(asset: Asset, image: IndexedImage | undefined) {
  if (!image) return undefined;
  const { width, height } = image;
  const count = height / width;
  // Characters walk with three frames for standing, and then three for steps.
  const isWalking = asset.category === 'characters' && count === 6;
  const isBouncing = asset.category === 'icons' && count === 2;
  if (!isWalking && !isBouncing && !asset.animationPaths) return undefined;
  return { isWalking, isBouncing, back: width * (isWalking ? 3 : 1) };
}

const grayAt: ColorsAt = () => GRAYS;

export interface AssetViewProps {
  readonly asset: Asset;
  readonly assets: readonly Asset[];
  readonly project: Project;
  readonly loader: ArtworkLoader;
  readonly files: ProjectFiles;
  readonly edits: MapEdits;
  readonly onOpenMap: (id: string) => void;
  readonly onOpenAsset: (path: string) => void;
  readonly onBack: () => void;
}

/** One image, which can be drawn on, replaced or exported. */
export function AssetView({
  asset,
  assets,
  project,
  loader,
  files,
  edits,
  onOpenMap,
  onOpenAsset,
  onBack,
}: AssetViewProps) {
  const { path, name, colors: kind } = asset;
  const { original, originals, png, isMissing, image, error } = useImages(
    asset,
    assets,
    files,
    edits.edits,
  );
  const [problem, setProblem] = useState<string>();
  const [color, setColor] = useState(3);
  const [time, setTime] = useState<TimeOfDay>('day');
  const [paletteName, setPaletteName] = useState<string>();
  const [inColor, setInColor] = useState(true);
  const [showShiny, setShowShiny] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const paletteProblem = usePaletteProblem(asset, files, edits.images, assets);
  const game = useGameColors(
    asset,
    project,
    loader,
    edits.colorOverrides,
    time,
    paletteName,
  );

  const shinyPath = asset.category === 'pokemon' ? asset.palettePath : undefined;
  const shinyFile = usePaletteFile(files, shinyPath);
  const shiny =
    shinyPath === undefined
      ? undefined
      : (edits.palettes.get(shinyPath)?.current ?? shinyFile?.colors);
  const [firstShiny, secondShiny] = shiny ?? [];

  const own = image?.palette;
  const fullColors =
    showShiny && firstShiny && secondShiny
      ? [WHITE, firstShiny, secondShiny, BLACK]
      : (own ?? GRAYS);
  // As text, so that it is the same from one render to the next.
  const key = JSON.stringify(fullColors);
  const ownAt = useMemo((): ColorsAt => {
    const list = JSON.parse(key) as readonly Color[];
    return () => list;
  }, [key]);
  const colorsAt =
    kind === 'color' ? ownAt : inColor ? (game.colorsAt ?? grayAt) : grayAt;
  // Where colors vary from tile to tile, the choice is among the grays.
  const swatches =
    kind === 'color'
      ? fullColors
      : asset.category === 'tilesets'
        ? GRAYS
        : colorsAt({ x: 0, y: 0 });

  const dispatch = (change: (before: Edits) => Edits, stroke?: number) => {
    edits.dispatch({
      type: 'change',
      place: { kind: 'asset', id: path },
      ...(stroke !== undefined && { stroke }),
      change,
    });
  };
  const apply = (current: Uint8Array) => {
    if (original) dispatch((before) => replaceImage(before, path, original, current));
  };
  const replace = async (chosen: File) => {
    if (!original || kind === 'palette') return;
    try {
      const { width, height } = await describeImage(original);
      const rules = { width, height, colors: kind };
      apply(await prepareImage(new Uint8Array(await chosen.arrayBuffer()), rules));
      setProblem(undefined);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    }
  };
  /** Changes a color in every image that shares the palette. */
  const recolor = (index: number, next: Color, stroke: number) => {
    if (!own || !originals) return;
    const changed = own.with(index, next);
    // Two that look the same could not be told apart again.
    if (changed.some((one, at) => at !== index && isSameColor(one, next))) return;
    dispatch(
      (before) =>
        [...originals].reduce(
          (current, [one, bytes]) =>
            bytes
              ? editImage(current, one, bytes, (old: IndexedImage) => ({
                  ...old,
                  palette: changed,
                }))
              : current,
          before,
        ),
      stroke,
    );
  };
  const recolorShiny = (index: number, next: Color, stroke: number) => {
    if (shinyPath === undefined || !shinyFile) return;
    dispatch(
      (before) => editPalette(before, shinyPath, shinyFile.colors, index, next),
      stroke,
    );
  };

  const isTransparent = asset.category === 'characters' || asset.category === 'icons';
  const frames = framesOf(asset, image);
  const back = frames?.back;
  const rowBefore = useMemo(
    () => back && ((y: number) => (y >= back ? y - back : undefined)),
    [back],
  );
  const look = image && { image, colorsAt, isTransparent };

  const maps = allMaps(project).filter(({ id }) => asset.mapIds.includes(id));
  const [, light, dark] = own ?? [];
  const paletteAsset = assets.find((one) => one.path === asset.palettePath);

  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>{name}</h2>
        <button type="button" className="cms-link" onClick={onBack}>
          All images
        </button>
        <button
          type="button"
          className="cms-button"
          disabled={!original}
          onClick={() => input.current?.click()}
        >
          Replace…
        </button>
        <button
          type="button"
          className="cms-link"
          disabled={!png}
          onClick={() => {
            if (png) download(`${name.replaceAll(' ', '_')}.png`, png, 'image/png');
          }}
        >
          Export PNG
        </button>
        {edits.images.has(path) && (
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              if (original) apply(original);
              setProblem(undefined);
            }}
          >
            Restore original
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,.png"
          aria-label="Replacement image"
          hidden
          onChange={({ target }) => {
            const chosen = target.files?.[0];
            // So that choosing the same file again counts as a change.
            target.value = '';
            if (chosen) void replace(chosen);
          }}
        />
      </div>
      <div aria-live="polite">
        {problem !== undefined && (
          <p className="map-notice severity-error">
            The image was not replaced. {problem}
          </p>
        )}
        {paletteProblem !== undefined && (
          <p className="map-notice severity-warning">{paletteProblem}</p>
        )}
        {error !== undefined && (
          <p className="map-notice severity-error">
            This image cannot be drawn on. {error}
          </p>
        )}
        {isMissing && (
          <p className="map-notice severity-error">
            {path} is missing or could not be read.
          </p>
        )}
      </div>
      <div className="map-area">
        {image ? (
          <PixelEditor
            name={name}
            image={image}
            colorsAt={colorsAt}
            isTransparent={isTransparent}
            {...(rowBefore && { rowBefore })}
            color={color}
            onColorChange={setColor}
            onEdit={(edit, stroke) => {
              if (!original) return;
              dispatch(
                (before) =>
                  editImage(before, path, original, (current) => ({
                    ...current,
                    pixels: edit(current.pixels),
                  })),
                stroke,
              );
            }}
          />
        ) : (
          <div className="map-viewport" />
        )}
        <Panel title="Colors" width={280}>
          {look && frames?.isWalking && <WalkPlayer {...look} scale={4} />}
          {look && frames?.isBouncing && <BouncePlayer {...look} scale={4} />}
          <div className="palette-row" role="group" aria-label="Draw with">
            {swatches.map((swatch, index) => (
              <button
                key={index}
                type="button"
                className="swatch"
                aria-label={`Color ${index + 1}`}
                title={`Color ${index + 1} (${index + 1})`}
                aria-pressed={index === color}
                style={{ background: cssColor(swatch) }}
                onClick={() => {
                  setColor(index);
                }}
              />
            ))}
          </div>
          {kind === 'color' && light && dark && (
            <>
              <ColorInput
                label="Color 2"
                color={light}
                onChange={(next, stroke) => {
                  recolor(1, next, stroke);
                }}
              />
              <ColorInput
                label="Color 3"
                color={dark}
                onChange={(next, stroke) => {
                  recolor(2, next, stroke);
                }}
              />
              {asset.paletteGroup !== undefined && (
                <p>These colors change in all the images that share them.</p>
              )}
            </>
          )}
          {kind === 'color' && (
            <p>
              The game has little room for these pictures. If building says that a “Pics”
              section grew too big, move this picture’s line in gfx/pics.asm to “Pics 20”.
            </p>
          )}
          {firstShiny && secondShiny && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={showShiny}
                  onChange={({ target }) => {
                    setShowShiny(target.checked);
                  }}
                />
                Show shiny
              </label>
              <ColorInput
                label="Shiny color 2"
                color={firstShiny}
                onChange={(next, stroke) => {
                  recolorShiny(0, next, stroke);
                }}
              />
              <ColorInput
                label="Shiny color 3"
                color={secondShiny}
                onChange={(next, stroke) => {
                  recolorShiny(1, next, stroke);
                }}
              />
            </>
          )}
          {kind === 'gray' && (
            <div className="cms-form">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={inColor}
                  onChange={({ target }) => {
                    setInColor(target.checked);
                  }}
                />
                Show the game’s colors
              </label>
              {inColor && (
                <label>
                  Time
                  <select
                    className="cms-input"
                    value={time}
                    onChange={({ target }) => {
                      setTime(target.value as TimeOfDay);
                    }}
                  >
                    {TIMES.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {inColor && game.names.length > 0 && (
                <label>
                  Palette
                  <select
                    className="cms-input"
                    value={paletteName ?? asset.palette}
                    onChange={({ target }) => {
                      setPaletteName(target.value);
                    }}
                  >
                    {game.names.map((id) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                </label>
              )}
              {inColor && !game.colorsAt && <p>Its colors are not known.</p>}
              {paletteAsset && (
                <button
                  type="button"
                  className="cms-link"
                  onClick={() => {
                    onOpenAsset(paletteAsset.path);
                  }}
                >
                  Edit {paletteAsset.name}
                </button>
              )}
            </div>
          )}
          {maps.length > 0 && (
            <>
              <h3>{maps.length === 1 ? 'On 1 map' : `On ${maps.length} maps`}</h3>
              <ul className="asset-maps">
                {maps.map((map) => (
                  <li key={map.id}>
                    <button
                      type="button"
                      className="cms-link"
                      onClick={() => {
                        onOpenMap(map.id);
                      }}
                    >
                      {map.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
      {look && asset.animationPaths && (
        <Timeline
          {...look}
          paths={asset.animationPaths}
          files={files}
          edited={edits.animations}
          onEdit={(animation, before, edit) => {
            dispatch((current) => editAnimation(current, animation, before, edit));
          }}
        />
      )}
    </div>
  );
}
