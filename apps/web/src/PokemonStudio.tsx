import { removeFrameFrom } from '@crystal-map-studio/animation';
import {
  addFrame,
  countExtraTiles,
  countFrames,
  maxExtraTiles,
  removeFrame,
  type IndexedImage,
} from '@crystal-map-studio/assets';
import type { Cell, Color, Project } from '@crystal-map-studio/core';
import type { Asset, Look, ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { useMemo, useState } from 'react';

import { Frame } from './Animation';
import { Thumbnail } from './Assets';
import { ColorInput } from './ColorInput';
import { readable } from './format';
import { editImage, knownImage, recolorImages } from './imageEdits';
import { editAnimation, editPalette, editSpeciesIcon, type Edits } from './mapEdits';
import type { LookTargets } from './looks';
import { LooksPanel } from './LooksPanel';
import { usePaletteFile } from './PaletteView';
import { isPokemonEdited, type Pokemon } from './pokemon';
import { GRAYS, useImages } from './spriteImages';
import { Timeline, useAnimation } from './Timeline';
import type { MapEdits } from './useMapEdits';

const TILE = 8;
const SCALE = 2;
/** Where battles put pictures, in pixels: see `engine/battle/core.asm`. */
const FRONT = { x: 12 * TILE, y: 0, tiles: 7 };
const BACK = { x: 2 * TILE, y: 6 * TILE };
const MIN_FRAMES = 2;
const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];

interface StudioProps {
  /** With the edits. */
  readonly project: Project;
  /** As the files have it. */
  readonly source: Project;
  readonly files: ProjectFiles;
  readonly assets: readonly Asset[];
  readonly pokemon: readonly Pokemon[];
  readonly edits: MapEdits;
  readonly onSelect: (folder: string | undefined) => void;
  readonly onOpenAsset: (path: string) => void;
}

function Gallery({ pokemon, files, edits, onSelect }: StudioProps) {
  return (
    <div className="gallery" role="group" aria-label="Pokémon" tabIndex={0}>
      <ul className="gallery-list">
        {pokemon.map((one) => {
          const { folder, name, front, back } = one;
          const asset = front ?? back;
          return (
            <li key={folder}>
              {asset && (
                <Thumbnail
                  name={name}
                  asset={asset}
                  files={files}
                  replaced={edits.images.get(asset.path)?.current}
                  isEdited={isPokemonEdited(one, edits)}
                  onOpen={() => {
                    onSelect(folder);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type ColorsAt = (cell: Cell) => readonly Color[];

interface PictureProps {
  readonly image: IndexedImage | undefined;
  readonly frame?: number;
  readonly x: number;
  readonly y: number;
  readonly colorsAt: ColorsAt;
  readonly label: string;
}

function Placed({ image, frame = 0, x, y, colorsAt, label }: PictureProps) {
  if (!image) return null;
  return (
    <div className="placed" style={{ left: x * SCALE, top: y * SCALE }}>
      <Frame
        image={image}
        frame={frame}
        colorsAt={colorsAt}
        isTransparent={false}
        scale={SCALE}
        label={label}
      />
    </div>
  );
}

/** Where a front picture is within its box: at the bottom, and one tile in if small. */
function frontPlace({ width }: IndexedImage) {
  const tiles = width / TILE;
  return {
    x: FRONT.x + (tiles < FRONT.tiles ? TILE : 0),
    y: FRONT.y + (FRONT.tiles - tiles) * TILE,
  };
}

interface FramesProps {
  readonly image: IndexedImage;
  readonly colorsAt: ColorsAt;
  readonly onAdd: (copied: number) => void;
  /** Absent while it cannot be done. */
  readonly onRemove: ((frame: number) => void) | undefined;
}

function Frames({ image, colorsAt, onAdd, onRemove }: FramesProps) {
  const [chosen, setChosen] = useState(0);
  const count = countFrames(image);
  const selected = Math.min(chosen, count - 1);
  const extra = countExtraTiles(image);
  const most = maxExtraTiles(image.width);
  return (
    <section aria-label="Frames">
      <h3>Frames</h3>
      <ul className="frame-list" aria-label="Frames">
        {Array.from({ length: count }, (_, frame) => (
          <li key={frame}>
            <button
              type="button"
              aria-pressed={frame === selected}
              onClick={() => {
                setChosen(frame);
              }}
            >
              <Frame
                image={image}
                frame={frame}
                colorsAt={colorsAt}
                isTransparent={false}
                scale={1}
              />
              <span>{frame}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className={extra > most ? 'severity-error' : ''} aria-live="polite">
        Tiles that differ from frame 0: {extra} of {most}.
        {extra > most &&
          ' The game has no room for more, so make frames more alike, or remove some.'}
      </p>
      <div className="trainer-actions">
        <button
          type="button"
          className="cms-link"
          onClick={() => {
            onAdd(selected);
            setChosen(count);
          }}
        >
          Add a copy of frame {selected}
        </button>
        <button
          type="button"
          className="cms-link"
          disabled={!onRemove || selected === 0 || count <= MIN_FRAMES}
          onClick={() => {
            onRemove?.(selected);
            setChosen(selected - 1);
          }}
        >
          Remove frame {selected}
        </button>
      </div>
    </section>
  );
}

function IconFields(
  props: StudioProps & { readonly species: string; readonly folder: string },
) {
  const { project, source, files, assets, edits, species, folder, onOpenAsset } = props;
  const icon = project.species.find(({ id }) => id === species)?.icon;
  if (icon === undefined) return null;
  const path = project.icons.find(({ id }) => id === icon)?.imagePath;
  const asset = assets.find((one) => one.path === path);
  return (
    <>
      <h3>Icon</h3>
      <div className="icon-fields">
        {asset && (
          <div className="gallery-list">
            <Thumbnail
              key={asset.path}
              name="Draw icon"
              asset={asset}
              files={files}
              replaced={edits.images.get(asset.path)?.current}
              isEdited={false}
              onOpen={() => {
                onOpenAsset(asset.path);
              }}
            />
          </div>
        )}
        <div className="cms-form">
          <label>
            In the party and on maps
            <select
              className="cms-input"
              value={icon}
              onChange={({ target }) => {
                edits.dispatch({
                  type: 'change',
                  place: { kind: 'pokemon', id: folder },
                  change: (before) =>
                    editSpeciesIcon(before, source, species, target.value),
                });
              }}
            >
              {project.icons.map(({ id }) => (
                <option key={id} value={id}>
                  {readable(id.replace(/^ICON_/, ''))}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </>
  );
}

function Details(props: StudioProps & { readonly one: Pokemon; readonly front: Asset }) {
  const { files, assets, edits, one, front, onOpenAsset } = props;
  const { folder, name, species, back } = one;
  const { image, png, original, originals, error, isMissing } = useImages(
    front,
    assets,
    files,
    edits.edits,
  );
  const [isShiny, setShiny] = useState(false);
  const [frame, setFrame] = useState(0);
  const paths = front.animationPaths;
  const entrance = useAnimation(files, paths?.entrance);
  const idle = useAnimation(files, paths?.idle);

  const shinyPath = front.palettePath;
  const shinyFile = usePaletteFile(files, shinyPath);
  const [light, dark] =
    (shinyPath === undefined ? undefined : edits.palettes.get(shinyPath)?.current) ??
    shinyFile?.colors ??
    [];
  const own = image?.palette;
  const isShownShiny = isShiny && light !== undefined && dark !== undefined;
  const key = JSON.stringify(isShownShiny ? [WHITE, light, dark, BLACK] : (own ?? GRAYS));
  const colorsAt = useMemo((): ColorsAt => {
    const list = JSON.parse(key) as readonly Color[];
    return () => list;
  }, [key]);

  const backPng =
    back && (edits.images.get(back.path)?.current ?? originals?.get(back.path));
  const backImage = backPng ? knownImage(backPng) : undefined;

  const shinyColors =
    (shinyPath === undefined ? undefined : edits.palettes.get(shinyPath)?.current) ??
    shinyFile?.colors;
  const entranceNow =
    (paths && edits.animations.get(paths.entrance)?.current) ?? entrance ?? undefined;
  const idleNow =
    (paths && edits.animations.get(paths.idle)?.current) ?? idle ?? undefined;
  const isKnown =
    originals !== undefined &&
    (shinyPath === undefined || shinyFile !== undefined) &&
    (!paths || (entrance !== undefined && idle !== undefined));
  const look = useMemo(
    (): Look | undefined =>
      png && isKnown
        ? {
            front: png,
            ...(backPng && { back: backPng }),
            ...(shinyColors && { shiny: shinyColors }),
            ...(entranceNow && { entrance: entranceNow }),
            ...(idleNow && { idle: idleNow }),
          }
        : undefined,
    [png, backPng, shinyColors, entranceNow, idleNow, isKnown],
  );
  const backOriginal = back && originals?.get(back.path);
  const targets: LookTargets | undefined =
    original && isKnown
      ? {
          front: { path: front.path, original },
          back:
            back && backOriginal
              ? { path: back.path, original: backOriginal }
              : undefined,
          shiny:
            shinyPath !== undefined && shinyFile
              ? { path: shinyPath, original: shinyFile.colors }
              : undefined,
          entrance:
            paths && entrance ? { path: paths.entrance, original: entrance } : undefined,
          idle: paths && idle ? { path: paths.idle, original: idle } : undefined,
        }
      : undefined;
  const variants = useMemo(
    () => props.project.variants?.filter((one) => one.folder === folder),
    [props.project.variants, folder],
  );

  const dispatch = (change: (before: Edits) => Edits, stroke?: number) => {
    edits.dispatch({
      type: 'change',
      place: { kind: 'pokemon', id: folder },
      ...(stroke !== undefined && { stroke }),
      change,
    });
  };
  const recolor = (index: number, color: Color, stroke: number) => {
    if (!own || !originals) return;
    dispatch((before) => recolorImages(before, originals, own, index, color), stroke);
  };
  const recolorShiny = (index: number, color: Color, stroke: number) => {
    if (shinyPath === undefined || !shinyFile) return;
    dispatch(
      (before) => editPalette(before, shinyPath, shinyFile.colors, index, color),
      stroke,
    );
  };
  const addCopy = (copied: number) => {
    if (!original) return;
    dispatch((before) =>
      editImage(before, front.path, original, (current) => addFrame(current, copied)),
    );
  };
  const canRemove = original && paths && entrance && idle;
  const remove = (removed: number) => {
    if (!canRemove) return;
    dispatch((before) =>
      [[paths.entrance, entrance] as const, [paths.idle, idle] as const].reduce(
        (current, [path, commands]) =>
          editAnimation(current, path, commands, (list) =>
            removeFrameFrom(list, removed),
          ),
        editImage(before, front.path, original, (current) =>
          removeFrame(current, removed),
        ),
      ),
    );
  };

  return (
    <>
      <div className="character-details">
        <div className="trainer-preview">
          <div className="battle-screen">
            {image && (
              <Placed
                image={image}
                frame={Math.min(frame, countFrames(image) - 1)}
                {...frontPlace(image)}
                colorsAt={colorsAt}
                label={`${name} in battle`}
              />
            )}
            <Placed
              image={backImage}
              {...BACK}
              colorsAt={colorsAt}
              label={`${name} from behind`}
            />
          </div>
          <p>
            Where battles show it, as yours and as your opponent’s. Wild ones move a
            little slower than here.
          </p>
          <label>
            <input
              type="checkbox"
              checked={isShiny}
              onChange={({ target }) => {
                setShiny(target.checked);
              }}
            />
            Show shiny
          </label>
        </div>
        <div className="character-facts">
          {(error !== undefined || isMissing) && (
            <p className="severity-error">{error ?? `${front.path} is missing.`}</p>
          )}
          <div className="trainer-actions">
            <button
              type="button"
              className="cms-button"
              onClick={() => {
                onOpenAsset(front.path);
              }}
            >
              Draw front
            </button>
            {back && (
              <button
                type="button"
                className="cms-button"
                onClick={() => {
                  onOpenAsset(back.path);
                }}
              >
                Draw back
              </button>
            )}
          </div>
          {image && (
            <Frames
              image={image}
              colorsAt={colorsAt}
              onAdd={addCopy}
              onRemove={canRemove ? remove : undefined}
            />
          )}
          <LooksPanel
            folder={folder}
            variants={variants}
            files={files}
            edits={edits.edits}
            look={look}
            targets={targets}
            isOriginal={!isPokemonEdited(one, edits.edits)}
            dispatch={dispatch}
          />
          <h3>Colors</h3>
          <div className="pokemon-colors">
            {own?.[1] && own[2] && (
              <>
                <ColorInput
                  label="Color 2"
                  color={own[1]}
                  onChange={(color, stroke) => {
                    recolor(1, color, stroke);
                  }}
                />
                <ColorInput
                  label="Color 3"
                  color={own[2]}
                  onChange={(color, stroke) => {
                    recolor(2, color, stroke);
                  }}
                />
              </>
            )}
            {light && dark && (
              <>
                <ColorInput
                  label="Shiny color 2"
                  color={light}
                  onChange={(color, stroke) => {
                    recolorShiny(0, color, stroke);
                  }}
                />
                <ColorInput
                  label="Shiny color 3"
                  color={dark}
                  onChange={(color, stroke) => {
                    recolorShiny(1, color, stroke);
                  }}
                />
              </>
            )}
          </div>
          {species !== undefined && (
            <IconFields {...props} species={species} folder={folder} />
          )}
        </div>
      </div>
      {image && paths && (
        <Timeline
          image={image}
          colorsAt={colorsAt}
          isTransparent={false}
          paths={paths}
          files={files}
          edited={edits.animations}
          onFrame={setFrame}
          onEdit={(path, before, edit) => {
            dispatch((current) => editAnimation(current, path, before, edit));
          }}
        />
      )}
    </>
  );
}

/** A Pokémon's pictures, colors, icon and animations. */
export function PokemonStudio({
  selectedFolder,
  ...props
}: StudioProps & { readonly selectedFolder: string | undefined }) {
  const { pokemon, onSelect } = props;
  const one = pokemon.find(({ folder }) => folder === selectedFolder);
  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>{one?.name ?? 'Pokémon'}</h2>
        {one && (
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              onSelect(undefined);
            }}
          >
            All Pokémon
          </button>
        )}
      </div>
      {one?.front ? (
        <Details key={one.folder} {...props} one={one} front={one.front} />
      ) : one ? (
        <p className="map-notice severity-warning">
          Its front picture was not found in gfx/pics.asm.
        </p>
      ) : pokemon.length === 0 ? (
        <p className="map-notice severity-warning">
          No pictures of Pokémon could be read from gfx/pics.asm.
        </p>
      ) : (
        <Gallery {...props} />
      )}
    </div>
  );
}
