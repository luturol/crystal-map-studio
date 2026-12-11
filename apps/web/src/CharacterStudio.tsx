import {
  arrangeSprites,
  type CharacterSprite,
  type MapGroup,
  type Project,
} from '@crystal-map-studio/core';
import type {
  ArtworkLoader,
  ArtworkOverrides,
  Asset,
  ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useState } from 'react';

import { Frame, WalkPlayer } from './Animation';
import { useEventOptions } from './EventsPanel';
import { readable } from './format';
import {
  allMaps,
  createCharacter,
  editCharacterPalette,
  editOutdoorSprites,
  removeCharacter,
  type Edits,
} from './mapEdits';
import { NewCharacterDialog } from './NewCharacterDialog';
import { Sprite } from './Sprite';
import { useGameColors, useImages } from './spriteImages';
import type { MapEdits } from './useMapEdits';

const KIND_LABELS = {
  walking: 'Walks, with pictures of its steps',
  standing: 'Turns, but has no pictures of steps',
  still: 'Stays still, with one picture',
} as const;

const FRAME_SCALE = 6;
const WALKING_FRAMES = 6;
const SPRITE_NONE = 'SPRITE_NONE';

export const spriteName = (id: string) => readable(id.replace(/^SPRITE_/, ''));

interface StudioProps {
  /** With the edits. */
  readonly project: Project;
  /** As the files have it. */
  readonly source: Project;
  readonly loader: ArtworkLoader;
  readonly files: ProjectFiles;
  readonly assets: readonly Asset[];
  readonly edits: MapEdits;
  readonly onSelect: (id: string | undefined) => void;
  readonly onOpenAsset: (path: string) => void;
  readonly onOpenMap: (id: string) => void;
}

function Look({
  sprite,
  loader,
  overrides,
}: {
  readonly sprite: string;
  readonly loader: ArtworkLoader;
  readonly overrides: ArtworkOverrides;
}) {
  return (
    <span className="character-look">
      <Sprite
        loader={loader}
        character={{ sprite, movement: '', palette: '0' }}
        time="day"
        overrides={overrides}
      />
    </span>
  );
}

function Gallery({ project, loader, edits, onSelect }: StudioProps) {
  return (
    <div className="gallery" role="group" aria-label="Characters" tabIndex={0}>
      <ul className="gallery-list">
        {project.sprites.map(({ id }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => {
                onSelect(id);
              }}
            >
              <Look sprite={id} loader={loader} overrides={edits.overrides} />
              <span>{spriteName(id)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Moving({
  sprite,
  asset,
  ...props
}: StudioProps & { readonly sprite: CharacterSprite; readonly asset: Asset }) {
  const { project, loader, files, assets, edits } = props;
  const { image, error, isMissing } = useImages(asset, assets, files, edits.edits);
  const { colorsAt } = useGameColors(
    asset,
    project,
    loader,
    edits.colorOverrides,
    'day',
    sprite.palette,
  );
  if (error !== undefined) return <p className="severity-error">{error}</p>;
  if (isMissing) return <p className="severity-error">{asset.path} is missing.</p>;
  if (!image || !colorsAt) return null;
  const look = { image, colorsAt, isTransparent: true, scale: FRAME_SCALE };
  return image.height / image.width === WALKING_FRAMES && sprite.kind === 'walking' ? (
    <WalkPlayer {...look} />
  ) : (
    <Frame {...look} frame={0} label={spriteName(sprite.id)} />
  );
}

function CharacterDetails(props: StudioProps & { readonly sprite: CharacterSprite }) {
  const { project, source, loader, assets, edits, sprite } = props;
  const { id, imagePath, kind, palette } = sprite;
  const options = useEventOptions(loader);
  const palettes = (options?.palettes ?? []).map((name) =>
    name.replace('PAL_NPC_', 'PAL_OW_'),
  );
  const asset = assets.find(({ path }) => path === imagePath);
  const maps = allMaps(project).filter(({ events }) =>
    events?.characters.some((one) => one.sprite === id),
  );
  const groups = project.mapGroups.filter(({ outdoorSprites }) =>
    outdoorSprites?.includes(id),
  );
  const isNew = edits.newCharacters.some((one) => one.sprite.id === id);
  const isUsed = maps.length > 0 || groups.length > 0;
  return (
    <div className="character-details">
      <div className="character-preview">
        {asset ? <Moving {...props} asset={asset} /> : <p>Its image was not found.</p>}
      </div>
      <div className="character-facts">
        <p>{KIND_LABELS[kind]}.</p>
        <div className="cms-form">
          <label>
            Palette
            <select
              className="cms-input"
              value={palette}
              onChange={({ target }) => {
                edits.dispatch({
                  type: 'change',
                  place: { kind: 'character', id },
                  change: (before) =>
                    editCharacterPalette(before, source, id, target.value),
                });
              }}
            >
              {[...new Set([palette, ...palettes])].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <p>Maps can give each character another palette.</p>
        {asset && (
          <button
            type="button"
            className="cms-button"
            onClick={() => {
              props.onOpenAsset(asset.path);
            }}
          >
            Draw
          </button>
        )}
        {isNew && (
          <>
            <button
              type="button"
              className="cms-link"
              disabled={isUsed}
              onClick={() => {
                props.onSelect(undefined);
                edits.dispatch({
                  type: 'change',
                  place: { kind: 'character', id },
                  change: (before) => removeCharacter(before, id),
                });
              }}
            >
              Remove character
            </button>
            {isUsed && <p>To remove it, first stop using it where it is listed below.</p>}
          </>
        )}
        <h3>Indoors</h3>
        <p>It can be on any map indoors.</p>
        <h3>Outdoors</h3>
        {groups.length === 0 ? (
          <p>No town or route loads it yet. Choose a group of maps to add it.</p>
        ) : (
          <ul className="asset-maps">
            {groups.map((group) => (
              <li key={group.id}>
                <button
                  type="button"
                  className="cms-link"
                  onClick={() => {
                    props.onSelect(group.id);
                  }}
                >
                  {readable(group.id)}
                </button>
              </li>
            ))}
          </ul>
        )}
        <h3>On maps</h3>
        {maps.length === 0 ? (
          <p>No map shows it yet.</p>
        ) : (
          <ul className="asset-maps">
            {maps.map((map) => (
              <li key={map.id}>
                <button
                  type="button"
                  className="cms-link"
                  onClick={() => {
                    props.onOpenMap(map.id);
                  }}
                >
                  {map.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function OutdoorList({
  group,
  project,
  source,
  loader,
  edits,
  onOpenMap,
}: StudioProps & { readonly group: MapGroup }) {
  const [place, setPlace] = useState<number>();
  const options = useEventOptions(loader);
  const { id, outdoorLabel: label, outdoorSprites: list = [] } = group;
  const { stepping, missing } = arrangeSprites(list, project.sprites);
  const kinds = new Map(project.sprites.map((sprite) => [sprite.id, sprite.kind]));
  const names = [
    ...new Set([
      ...(options?.sprites ?? []),
      ...edits.newCharacters.map(({ sprite }) => sprite.id),
    ]),
  ].filter((name) => name !== SPRITE_NONE);
  // Those on a map that the list no longer has.
  const absent = group.maps
    .filter(({ environment }) => /^(TOWN|ROUTE)$/.test(environment))
    .flatMap((map) =>
      (map.events?.characters ?? [])
        .filter(({ sprite }) => !list.includes(sprite))
        .map(({ sprite }) => ({ map, sprite })),
    );

  const note = (sprite: string) => {
    if (missing.has(sprite)) return 'no room';
    if (kinds.get(sprite) === 'walking' && !stepping.has(sprite)) return 'no steps';
    return undefined;
  };
  const set = (where: number, sprite: string) => {
    if (label === undefined) return;
    edits.dispatch({
      type: 'change',
      place: { kind: 'character', id },
      change: (before) => editOutdoorSprites(before, source, label, where, sprite),
    });
  };
  const canAdd = list.length < project.maxOutdoorSprites;
  const chosen = place === undefined ? undefined : list[place];
  const isAdding = place !== undefined && place === list.length;
  return (
    <div
      className="gallery outdoor-list"
      role="group"
      aria-label="Outdoor characters"
      tabIndex={0}
    >
      <p>
        Towns and routes of this group can show only these characters. Choose one to put
        another in its place.
      </p>
      <p>
        {list.length} of {project.maxOutdoorSprites} places are used. The player and nine
        others can show their steps; more than that glide.
      </p>
      <div aria-live="polite">
        {missing.size > 0 && (
          <p className="severity-error">
            There is no room to load {[...missing].map(spriteName).join(', ')}. Replace
            some characters that walk or turn with ones that stay still.
          </p>
        )}
        {absent.length > 0 && (
          <ul className="asset-maps severity-warning" aria-label="Missing characters">
            {absent.map(({ map, sprite }, index) => (
              <li key={index}>
                {spriteName(sprite)} is missing on{' '}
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
        )}
      </div>
      {place !== undefined && (chosen !== undefined || isAdding) && (
        <div className="cms-form">
          <label>
            {chosen === undefined ? 'Add' : `Replace ${spriteName(chosen)} with`}
            <select
              className="cms-input"
              value={chosen ?? ''}
              onChange={({ target }) => {
                set(place, target.value);
              }}
            >
              {[...new Set([chosen ?? '', ...names])].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <ol className="gallery-list" aria-label="Places">
        {list.map((sprite, index) => (
          <li key={index}>
            <button
              type="button"
              aria-pressed={index === place}
              onClick={() => {
                setPlace(index === place ? undefined : index);
              }}
            >
              <Look sprite={sprite} loader={loader} overrides={edits.overrides} />
              <span>
                {spriteName(sprite)}
                {note(sprite) !== undefined && ` (${note(sprite)})`}
              </span>
            </button>
          </li>
        ))}
        {canAdd && (
          <li>
            <button
              type="button"
              aria-pressed={isAdding}
              onClick={() => {
                setPlace(isAdding ? undefined : list.length);
              }}
            >
              Add character
            </button>
          </li>
        )}
      </ol>
    </div>
  );
}

/** Characters on maps, and which of them towns and routes load. */
export function CharacterStudio({
  selectedId,
  ...props
}: StudioProps & { readonly selectedId: string | undefined }) {
  const { project, loader, files, edits, onSelect } = props;
  const [isCreating, setCreating] = useState(false);
  const options = useEventOptions(loader);
  const sprite = project.sprites.find(({ id }) => id === selectedId);
  const group = project.mapGroups.find(
    ({ id, outdoorSprites }) => id === selectedId && outdoorSprites,
  );
  return (
    <div className="map-editor">
      <div className="map-toolbar">
        <h2>
          {sprite
            ? spriteName(sprite.id)
            : group
              ? `Outdoors in ${readable(group.id)}`
              : 'Characters'}
        </h2>
        {(sprite ?? group) && (
          <button
            type="button"
            className="cms-link"
            onClick={() => {
              onSelect(undefined);
            }}
          >
            All characters
          </button>
        )}
        {!group && project.sprites.length > 0 && (
          <button
            type="button"
            className="cms-button"
            onClick={() => {
              setCreating(true);
            }}
          >
            {sprite ? 'Copy as new character…' : 'New character…'}
          </button>
        )}
      </div>
      {sprite ? (
        <CharacterDetails key={sprite.id} {...props} sprite={sprite} />
      ) : group ? (
        <OutdoorList key={group.id} {...props} group={group} />
      ) : project.sprites.length === 0 ? (
        <p className="map-notice severity-warning">
          No characters could be read from data/sprites/sprites.asm.
        </p>
      ) : (
        <Gallery {...props} />
      )}
      {isCreating && options && (
        <NewCharacterDialog
          project={project}
          files={files}
          edits={edits.edits}
          basedOn={sprite}
          taken={[...options.sprites, ...project.sprites.map(({ id }) => id)]}
          onCancel={() => {
            setCreating(false);
          }}
          onCreate={(character) => {
            edits.dispatch({
              type: 'change',
              place: { kind: 'character', id: character.sprite.id },
              change: (before: Edits) => createCharacter(before, character),
            });
            setCreating(false);
            onSelect(character.sprite.id);
          }}
        />
      )}
    </div>
  );
}
