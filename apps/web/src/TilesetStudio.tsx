import type { Color, MapArtwork, Project, Tileset } from '@crystal-map-studio/core';
import type {
  ArtworkLoader,
  ProjectFiles,
  TilesetSource,
} from '@crystal-map-studio/pokecrystal';
import { Panel } from '@crystal-map-studio/ui';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { ArtworkCanvas } from './ArtworkCanvas';
import { BlockPalette } from './BlockPalette';
import { CollisionCanvas } from './CollisionCanvas';
import {
  describeError,
  shownTime,
  TimeControl,
  useCollision,
  useDrawing,
} from './drawing';
import { formatBlock } from './format';
import { allMaps, removeTileset } from './mapEdits';
import { NewTilesetDialog } from './NewTilesetDialog';
import type { MapViewOptions } from './mapViewOptions';
import {
  editTilesetFile,
  withNewBlock,
  withNewCollision,
  withTile,
  withValue,
  type TilesetEdits,
} from './tilesetEdits';
import { nextStroke } from './stroke';
import type { MapEdits } from './useMapEdits';

const NO_BLOCKS = new Uint8Array();
const QUARTERS = ['Top left', 'Top right', 'Bottom left', 'Bottom right'] as const;

/** Tiles are shown 16 to a row, as in the tileset's image. */
const SHEET_COLUMNS = 16;
/** Tile numbers that are the tileset's own: 96 in each VRAM bank. */
const SHEET_TILES = [0x00, 0x80].flatMap((first) =>
  Array.from({ length: 0x60 }, (_, index) => first + index),
);
const SHEET_ROWS = SHEET_TILES.length / SHEET_COLUMNS;

function useSource(loader: ArtworkLoader, tilesetId: string) {
  const [state, setState] = useState<{ source?: TilesetSource; error?: string }>({});
  useEffect(() => {
    let current = true;
    loader.loadTilesetSource(tilesetId).then(
      (source) => {
        if (current) setState({ source });
      },
      (error: unknown) => {
        if (current) setState({ error: describeError(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [loader, tilesetId]);
  return state;
}

/** Every tile of a tileset, arranged as a map whose blocks are made for it. */
function tileSheet(artwork: MapArtwork): MapArtwork {
  const width = SHEET_COLUMNS / 4;
  const height = SHEET_ROWS / 4;
  const metatiles = Uint8Array.from({ length: SHEET_TILES.length }, (_, index) => {
    const block = Math.floor(index / 16);
    const x = (block % width) * 4 + (index % 4);
    const y = Math.floor(block / width) * 4 + (Math.floor(index / 4) % 4);
    return SHEET_TILES[y * SHEET_COLUMNS + x] ?? 0;
  });
  return {
    width,
    height,
    blocks: Uint8Array.from({ length: width * height }, (_, block) => block),
    borderBlock: 0,
    tileset: { ...artwork.tileset, metatiles },
    notices: [],
  };
}

interface TilePickerProps {
  readonly artwork: MapArtwork;
  readonly selected: number;
  readonly onSelect: (tile: number) => void;
}

function TilePicker({ artwork, selected, onSelect }: TilePickerProps) {
  const id = useId();
  const sheet = useMemo(() => tileSheet(artwork), [artwork]);
  const { tiles } = artwork.tileset;
  return (
    <div
      className="palette tiles"
      role="listbox"
      aria-label="Tiles"
      tabIndex={0}
      aria-activedescendant={`${id}-${selected}`}
      onKeyDown={(event) => {
        const steps: Partial<Record<string, number>> = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -SHEET_COLUMNS,
          ArrowDown: SHEET_COLUMNS,
        };
        const step = steps[event.key];
        if (step === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        const next = SHEET_TILES[SHEET_TILES.indexOf(selected) + step];
        if (next !== undefined && tiles[next]) onSelect(next);
      }}
    >
      <ArtworkCanvas artwork={sheet} />
      {SHEET_TILES.map((tile, index) =>
        tiles[tile] ? (
          <div
            key={tile}
            id={`${id}-${tile}`}
            role="option"
            aria-label={`Tile ${formatBlock(tile)}`}
            title={formatBlock(tile)}
            aria-selected={tile === selected}
            style={{
              left: `${((index % SHEET_COLUMNS) * 100) / SHEET_COLUMNS}%`,
              top: `${(Math.floor(index / SHEET_COLUMNS) * 100) / SHEET_ROWS}%`,
              width: `${100 / SHEET_COLUMNS}%`,
              height: `${100 / SHEET_ROWS}%`,
            }}
            onClick={() => {
              onSelect(tile);
            }}
          />
        ) : null,
      )}
    </div>
  );
}

const css = ([red, green, blue]: Color) => `rgb(${red} ${green} ${blue})`;

export interface TilesetStudioProps {
  readonly tileset: Tileset;
  readonly project: Project;
  readonly loader: ArtworkLoader;
  readonly edits: MapEdits;
  readonly view: MapViewOptions;
  readonly onViewChange: (view: MapViewOptions) => void;
  readonly files: ProjectFiles;
  readonly onOpenMap: (id: string) => void;
  readonly onOpenAsset: (path: string) => void;
  readonly onOpenTileset: (id: string | undefined) => void;
}

/** Edits a tileset's blocks: their tiles, their collision, and the tiles' palettes. */
export function TilesetStudio({
  tileset,
  project,
  loader,
  edits,
  view,
  onViewChange,
  files,
  onOpenMap,
  onOpenAsset,
  onOpenTileset,
}: TilesetStudioProps) {
  const users = allMaps(project).filter((map) => map.tilesetId === tileset.id);
  const [sampleId, setSampleId] = useState<string>();
  const [selectedBlock, setBlock] = useState(1);
  const [tile, setTile] = useState(0);
  const [isCopying, setCopying] = useState(false);
  const stroke = useRef<number>(undefined);

  // Colors depend on where a tileset is used. If it is nowhere, any map has to do.
  const sample =
    users.find(({ id }) => id === sampleId) ?? users[0] ?? allMaps(project)[0];
  const sampleMap = useMemo(
    () => sample && { ...sample, tilesetId: tileset.id },
    // Only what affects its colors, since edits make new objects of the same map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sample?.id, tileset.id],
  );
  if (!sampleMap) throw new Error('A project always has maps');
  const group =
    project.mapGroups.findIndex(({ maps }) =>
      maps.some(({ id }) => id === sampleMap.id),
    ) + 1;
  const time = shownTime(sampleMap, view);

  const { source, error: sourceError } = useSource(loader, tileset.id);
  const { artwork: loaded, error: drawError } = useDrawing(
    loader,
    sampleMap,
    group,
    time,
    NO_BLOCKS,
    edits.overrides,
  );
  const { collision: steps } = useCollision(loader, tileset.id, edits.overrides);
  // Block 0 is shown as itself here, so that it can be edited.
  const artwork = useMemo(() => loaded && { ...loaded, borderBlock: 0 }, [loaded]);
  const count = Math.floor((artwork?.tileset.metatiles.length ?? 0) / 16);
  const block = Math.max(0, Math.min(selectedBlock, count - 1));
  const picture = useMemo(
    (): MapArtwork | undefined =>
      artwork && { ...artwork, width: 1, height: 1, blocks: Uint8Array.of(block) },
    [artwork, block],
  );

  const error = sourceError ?? drawError;
  if (error !== undefined || !source || !artwork || !picture) {
    return (
      <div className="map-viewport">
        <div className="screen">
          <h2>{tileset.name}</h2>
          {error === undefined ? (
            <p>Drawing tileset…</p>
          ) : (
            <>
              <p>This tileset cannot be drawn.</p>
              <p className="screen-error">{error}</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const { overrides } = edits;
  const metatiles = overrides.metatiles.get(source.metatilesPath) ?? source.metatiles;
  const collision = overrides.collisions.get(source.collisionPath) ?? source.collision;
  const paletteMap =
    overrides.paletteMaps.get(source.paletteMapPath) ?? source.paletteMap;
  const metatilesFile = {
    kind: 'metatiles',
    path: source.metatilesPath,
    original: source.metatiles,
  } as const;
  const collisionFile = source.collision && {
    kind: 'collisions' as const,
    path: source.collisionPath,
    original: source.collision,
  };
  const attribute = paletteMap[tile] ?? 0;
  const palette = attribute & 7;

  const change = (edit: (tilesets: TilesetEdits) => TilesetEdits, strokeId?: number) => {
    edits.dispatch({
      type: 'change',
      place: { kind: 'tileset', id: tileset.id },
      ...(strokeId !== undefined && { stroke: strokeId }),
      change: (current) => {
        const tilesets = edit(current.tilesets);
        return tilesets === current.tilesets ? current : { ...current, tilesets };
      },
    });
  };
  const place = (position: number) => {
    change(
      (tilesets) =>
        editTilesetFile(tilesets, metatilesFile, (current) =>
          withTile(current, block * 16 + position, tile),
        ),
      stroke.current,
    );
  };
  const addBlock = () => {
    change((tilesets) => {
      const added = editTilesetFile(tilesets, metatilesFile, (current) =>
        withNewBlock(current, block),
      );
      return collisionFile
        ? editTilesetFile(added, collisionFile, (current) =>
            withNewCollision(current, count, block),
          )
        : added;
    });
    setBlock(count);
  };

  const sharing = project.tilesets.filter(
    ({ id, metatilesPath, collisionPath, paletteMapPath }) =>
      id !== tileset.id &&
      (metatilesPath === source.metatilesPath ||
        collisionPath === source.collisionPath ||
        paletteMapPath === source.paletteMapPath),
  );

  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>{tileset.name}</h2>
        {users.length > 0 && (
          <label>
            Colors of
            <select
              className="cms-input"
              value={sampleMap.id}
              onChange={({ target }) => {
                setSampleId(target.value);
              }}
            >
              {users.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <TimeControl map={sampleMap} view={view} onViewChange={onViewChange} />
        <label>
          <input
            type="checkbox"
            checked={view.collision}
            onChange={({ target }) => {
              onViewChange({ ...view, collision: target.checked });
            }}
          />
          Collision
        </label>
        {users.length > 0 && (
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              onOpenMap(sampleMap.id);
            }}
          >
            Open {sampleMap.name}
          </button>
        )}
        <button
          type="button"
          className="cms-link"
          onClick={() => {
            onOpenAsset(tileset.imagePath);
          }}
        >
          Draw tiles
        </button>
        {tileset.basedOn === undefined ? (
          <button
            type="button"
            className="cms-button"
            onClick={() => {
              setCopying(true);
            }}
          >
            Copy as new tileset…
          </button>
        ) : (
          <button
            type="button"
            className="cms-link"
            disabled={users.length > 0}
            title={users.length > 0 ? 'Maps use it' : undefined}
            onClick={() => {
              onOpenTileset(undefined);
              edits.dispatch({
                type: 'change',
                place: { kind: 'tileset', id: tileset.id },
                change: (before) => removeTileset(before, tileset.id),
              });
            }}
          >
            Remove tileset
          </button>
        )}
      </div>
      {isCopying && (
        <NewTilesetDialog
          project={project}
          base={tileset}
          files={files}
          onCancel={() => {
            setCopying(false);
          }}
          onCreate={(id, apply) => {
            edits.dispatch({
              type: 'change',
              place: { kind: 'tileset', id },
              change: apply,
            });
            setCopying(false);
            onOpenTileset(id);
          }}
        />
      )}
      {artwork.notices.map((notice) => (
        <p key={notice} className="map-notice">
          {notice}
        </p>
      ))}
      <p className="map-notice">
        {users.length === 0
          ? 'No map uses this tileset, so its colors are a guess.'
          : `Changes here affect ${users.length === 1 ? '1 map' : `${users.length} maps`}.`}
        {sharing.length > 0 &&
          ` Some of its files are also used by ${sharing.map(({ name }) => name).join(', ')}.`}
      </p>
      <div className="map-area">
        <BlockPalette
          artwork={artwork}
          collision={view.collision ? steps : undefined}
          brush={{ width: 1, height: 1, blocks: [block] }}
          onSelect={setBlock}
        >
          <button
            type="button"
            className="cms-button"
            disabled={count >= source.maxBlocks}
            onClick={addBlock}
          >
            New block like {formatBlock(block)}
          </button>
          <p>
            {count} of {source.maxBlocks} blocks.
          </p>
        </BlockPalette>

        <div
          className="map-viewport studio"
          role="group"
          aria-label="Block editor"
          tabIndex={0}
        >
          <div>
            <h3>Block {formatBlock(block)}</h3>
            <div
              className="map-image block-editor"
              onPointerUp={() => {
                stroke.current = undefined;
              }}
              onPointerLeave={() => {
                stroke.current = undefined;
              }}
              onContextMenu={(event) => {
                event.preventDefault();
              }}
            >
              <ArtworkCanvas artwork={picture} />
              {view.collision && steps && (
                <CollisionCanvas
                  collision={steps}
                  blocks={picture.blocks}
                  width={1}
                  height={1}
                />
              )}
              {Array.from({ length: 16 }, (_, position) => {
                const current = metatiles[block * 16 + position] ?? 0;
                return (
                  <button
                    key={position}
                    type="button"
                    aria-label={`Row ${Math.floor(position / 4) + 1}, column ${(position % 4) + 1}: tile ${formatBlock(current)}`}
                    style={{
                      left: `${(position % 4) * 25}%`,
                      top: `${Math.floor(position / 4) * 25}%`,
                    }}
                    onPointerDown={(event) => {
                      if (event.button === 2) setTile(current);
                      if (event.button !== 0) return;
                      // Otherwise a finger could not move on to other tiles.
                      event.currentTarget.releasePointerCapture(event.pointerId);
                      stroke.current = nextStroke();
                      place(position);
                    }}
                    onPointerEnter={(event) => {
                      if (event.buttons === 1 && stroke.current !== undefined) {
                        place(position);
                      }
                    }}
                    onClick={(event) => {
                      // From the keyboard. Pointers have already placed the tile.
                      if (event.detail === 0) place(position);
                    }}
                  />
                );
              })}
            </div>
            <p>Click to place the selected tile. Right-click to select one.</p>

            <h3>Collision</h3>
            {block === 0 && <p>The game never shows block 0, and treats it as a wall.</p>}
            {!collision || !collisionFile ? (
              <p>
                It cannot be edited, because {source.collisionPath} contains something the
                editor does not understand.
              </p>
            ) : (
              <div className="quarters cms-form">
                {QUARTERS.map((label, quarter) => {
                  const index = block * 4 + quarter;
                  const value = collision[index];
                  return (
                    <label key={label}>
                      {label}
                      <select
                        className="cms-input"
                        value={value ?? ''}
                        disabled={value === undefined}
                        onChange={({ target }) => {
                          change((tilesets) =>
                            editTilesetFile(tilesets, collisionFile, (current) =>
                              withValue(current, index, target.value),
                            ),
                          );
                        }}
                      >
                        {value !== undefined &&
                          !source.collisionNames.includes(value) && (
                            <option>{value}</option>
                          )}
                        {value === undefined && <option value="">None</option>}
                        {source.collisionNames.map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <Panel title="Tiles" width={280}>
          <p>Tile: {formatBlock(tile)}</p>
          <div className="cms-form">
            <label>
              Palette
              <select
                className="cms-input"
                value={palette}
                disabled={paletteMap[tile] === undefined}
                onChange={({ target }) => {
                  const next = (attribute & 8) | Number(target.value);
                  change((tilesets) =>
                    editTilesetFile(
                      tilesets,
                      {
                        kind: 'paletteMaps',
                        path: source.paletteMapPath,
                        original: source.paletteMap,
                      },
                      (current) => withValue(current, tile, next),
                    ),
                  );
                }}
              >
                {Array.from({ length: 8 }, (_, number) => (
                  <option key={number} value={number}>
                    {source.paletteNames[number] ?? number}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="swatches" aria-hidden>
            {artwork.tileset.palettes[palette]?.map((color, index) => (
              <span key={index} style={{ background: css(color) }} />
            ))}
          </div>
          <p>A tile has the same palette in every block.</p>
          <TilePicker artwork={artwork} selected={tile} onSelect={setTile} />
        </Panel>
      </div>
    </div>
  );
}
