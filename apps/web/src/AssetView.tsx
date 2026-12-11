import {
  describeImage,
  findPaletteProblem,
  prepareImage,
  type IndexedImage,
} from '@crystal-map-studio/assets';
import type { Color, Project, TimeOfDay } from '@crystal-map-studio/core';
import type { ArtworkLoader, Asset, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { Panel } from '@crystal-map-studio/ui';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ColorInput, cssColor } from './ColorInput';
import { BouncePlayer, WalkPlayer } from './Animation';
import { FacingPreview, TileFrames } from './AssetPreviews';
import { FramesPanel } from './FramesPanel';
import { Timeline } from './Timeline';
import { GRAYS, useGameColors, useImages, type ColorsAt } from './spriteImages';
import { editImage, recolorImages } from './imageEdits';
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

const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];
const TIMES: readonly (readonly [TimeOfDay, string])[] = [
  ['morning', 'Morning'],
  ['day', 'Day'],
  ['night', 'Night'],
];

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

/** The frames of an image that is animated, and which is drawn over which. */
function framesOf(asset: Asset, image: IndexedImage | undefined) {
  if (!image) return undefined;
  const { width, height } = image;
  const count = height / width;
  // Characters walk with three frames for standing, and then three for steps.
  const isWalking = asset.category === 'characters' && count === 6;
  const isBouncing = asset.category === 'icons' && count === 2;
  const isTurning = asset.category === 'characters' && count === 3;
  if (!isWalking && !isBouncing && !isTurning && !asset.animationPaths) return undefined;
  return { isWalking, isBouncing, isTurning, back: width * (isWalking ? 3 : 1) };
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
      const bytes = new Uint8Array(await chosen.arrayBuffer());
      // An animation can have any number of frames.
      const given =
        asset.animationPaths && (await describeImage(bytes).catch(() => null));
      const isOtherLength =
        given?.width === width && given.height % width === 0 && given.height > width;
      const rules = {
        width,
        height: isOtherLength ? given.height : height,
        colors: kind,
      };
      apply(await prepareImage(bytes, rules));
      setProblem(undefined);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    }
  };
  /** Changes a color in every image that shares the palette. */
  const recolor = (index: number, next: Color, stroke: number) => {
    if (!own || !originals) return;
    dispatch((before) => recolorImages(before, originals, own, index, next), stroke);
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
              Saving moves a picture that was redrawn to where the game has room for it.
              There is room for about 20. If building says that a “Pics” section grew too
              big, undo some.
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
        <div className="asset-frames">
          <FramesPanel
            image={look.image}
            colorsAt={colorsAt}
            path={path}
            original={original}
            animations={asset.animationPaths}
            files={files}
            dispatch={dispatch}
          />
        </div>
      )}
      {look && frames?.isTurning && <FacingPreview {...look} />}
      {asset.category === 'animations' && (
        <TileFrames
          asset={asset}
          assets={assets}
          files={files}
          edits={edits}
          onOpen={onOpenAsset}
        />
      )}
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
