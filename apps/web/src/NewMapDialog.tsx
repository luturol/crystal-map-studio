import { NO_EVENTS, type GameMap, type Project } from '@crystal-map-studio/core';
import {
  constantFromName,
  mapNameProblem,
  mapSizeProblem,
  tilesetNameProblem,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useId, useState } from 'react';

import type { Edits, NewMap } from './mapEdits';
import { prepareTileset } from './newTilesets';

/** Until it is painted, a new map is all this block, if its tileset has it. */
const FIRST_BLOCK = 1;

export interface NewMapDialogProps {
  readonly project: Project;
  /** Suggests how the new map should be. */
  readonly basedOn: GameMap | undefined;
  /** With the edits' new files. */
  readonly files: ProjectFiles;
  /** `apply` adds the tileset that the map is to have, if that is new. */
  readonly onCreate: (map: NewMap, apply: (edits: Edits) => Edits) => void;
  readonly onCancel: () => void;
}

interface FieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options?: readonly string[];
  readonly number?: boolean;
}

function Field({ label, value, onChange, options, number = false }: FieldProps) {
  return (
    <label>
      {label}
      {options ? (
        <select
          className="cms-input"
          value={value}
          onChange={({ target }) => {
            onChange(target.value);
          }}
        >
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : (
        <input
          className="cms-input"
          type={number ? 'number' : 'text'}
          min={number ? 1 : undefined}
          value={value}
          onChange={({ target }) => {
            onChange(target.value);
          }}
        />
      )}
    </label>
  );
}

export function NewMapDialog({
  project,
  basedOn,
  files,
  onCreate,
  onCancel,
}: NewMapDialogProps) {
  const id = useId();
  const maps = project.mapGroups.flatMap((group) => group.maps);
  const model = basedOn ?? maps[0];
  const [name, setName] = useState('');
  const [group, setGroup] = useState(
    () =>
      (
        project.mapGroups.find((candidate) =>
          candidate.maps.some((map) => map.id === model?.id),
        ) ?? project.mapGroups[0]
      )?.id ?? '',
  );
  const [tileset, setTileset] = useState(model?.tilesetId ?? '');
  const [newTileset, setNewTileset] = useState('');
  const [failure, setFailure] = useState<string>();
  const [width, setWidth] = useState('10');
  const [height, setHeight] = useState('9');
  const [environment, setEnvironment] = useState(model?.environment ?? '');
  const [landmark, setLandmark] = useState(model?.landmark ?? '');
  const [music, setMusic] = useState(model?.music ?? '');
  const used = (value: (map: GameMap) => string) =>
    [...new Set(maps.map(value))].toSorted();

  const size = { width: Number(width), height: Number(height) };
  const nameProblem = mapNameProblem(name, project);
  const problem =
    nameProblem ??
    mapSizeProblem(size, project) ??
    (newTileset === '' ? undefined : tilesetNameProblem(newTileset, project));

  const create = async () => {
    if (problem !== undefined) return;
    let tilesetId = tileset;
    let apply = (edits: Edits) => edits;
    const base = project.tilesets.find((one) => one.id === tileset);
    if (newTileset !== '' && base) {
      try {
        const prepared = await prepareTileset(files, base, newTileset);
        tilesetId = prepared.added.tileset.id;
        ({ apply } = prepared);
      } catch (reason) {
        setFailure(reason instanceof Error ? reason.message : String(reason));
        return;
      }
    }
    const similar =
      model?.tilesetId === tileset
        ? model
        : maps.find(({ tilesetId }) => tilesetId === tileset);
    const metatiles =
      project.tilesets.find((candidate) => candidate.id === tileset)?.metatileCount ?? 0;
    const fixedTime = similar?.fixedTime;
    onCreate(
      {
        groupId: group,
        blocks: new Uint8Array(size.width * size.height).fill(
          metatiles > FIRST_BLOCK ? FIRST_BLOCK : 0,
        ),
        map: {
          id: constantFromName(name),
          name,
          ...size,
          tilesetId,
          environment,
          landmark,
          music,
          borderBlock: similar?.borderBlock ?? '$00',
          blocksPath: `maps/${name}.blk`,
          warps: [],
          connections: [],
          events: NO_EVENTS,
          script: undefined,
          ...(fixedTime && { fixedTime }),
        },
      },
      apply,
    );
  };

  return (
    <Dialog title="New map" onCancel={onCancel}>
      <form
        className="cms-form"
        aria-describedby={id}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <Field label="Name" value={name} onChange={setName} />
        <Field
          label="Group"
          value={group}
          onChange={setGroup}
          options={project.mapGroups.map((candidate) => candidate.id)}
        />
        <Field
          label="Tileset"
          value={tileset}
          onChange={setTileset}
          options={project.tilesets.map((candidate) => candidate.id)}
        />
        <Field
          label="Name of a new tileset, copied from it (optional)"
          value={newTileset}
          onChange={(value) => {
            setNewTileset(value);
            setFailure(undefined);
          }}
        />
        <div className="cms-form-row">
          <Field label="Width" value={width} onChange={setWidth} number />
          <Field label="Height" value={height} onChange={setHeight} number />
        </div>
        <Field
          label="Environment"
          value={environment}
          onChange={setEnvironment}
          options={used((map) => map.environment)}
        />
        <Field
          label="Landmark"
          value={landmark}
          onChange={setLandmark}
          options={used((map) => map.landmark)}
        />
        <Field
          label="Music"
          value={music}
          onChange={setMusic}
          options={used((map) => map.music)}
        />
        <p id={id} className="cms-form-message" aria-live="polite">
          {failure ??
            (name === ''
              ? 'Sizes are in blocks. Nothing is written until you save.'
              : (problem ??
                `It will be called ${constantFromName(name)} in the source.`))}
        </p>
        <div className="cms-dialog-actions">
          <button type="submit" className="cms-button" disabled={problem !== undefined}>
            Create map
          </button>
          <button type="button" className="cms-link" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
