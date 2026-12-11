import {
  countRemovedBlocks,
  EVENT_KINDS,
  leftOutside,
  resizedSize,
  type BlockDocument,
  type Cell,
  type GameMap,
  type Margins,
  type Project,
} from '@crystal-map-studio/core';
import { mapSizeProblem, type ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { Dialog } from '@crystal-map-studio/ui';
import { useEffect, useState } from 'react';

const SIDES = ['top', 'left', 'right', 'bottom'] as const;
const LABELS = { top: 'Top', left: 'Left', right: 'Right', bottom: 'Bottom' } as const;

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

const EVENT_NOUNS = {
  characters: 'character',
  signs: 'sign',
  triggers: 'trigger',
} as const;

/** What resizing would affect, for the user. */
function describeEffects(
  map: GameMap,
  sharing: readonly GameMap[],
  margins: Margins,
): string[] {
  const effects: string[] = [];
  const removed = countRemovedBlocks(map, margins);
  if (removed > 0) effects.push(`${plural(removed, 'block')} will be removed.`);
  if (sharing.length > 0) {
    effects.push(
      `${plural(sharing.length, 'other map')} will also be resized: ${sharing.map(({ name }) => name).join(', ')}. They share ${map.blocksPath}.`,
    );
  }
  const shifts = margins.left !== 0 || margins.top !== 0;
  for (const affected of [map, ...sharing]) {
    if (affected.events === undefined) {
      effects.push(
        `${affected.name}: its events could not be read, so check them yourself.`,
      );
    } else {
      const outside = EVENT_KINDS.flatMap((kind) => {
        const { events } = affected;
        const count = leftOutside<{ readonly position: Cell }>(
          events?.[kind] ?? [],
          map,
          margins,
        ).length;
        return count > 0 ? [plural(count, EVENT_NOUNS[kind])] : [];
      });
      if (outside.length > 0) {
        effects.push(
          `${affected.name}: ${outside.join(', ')} would be outside the new size.`,
        );
      }
    }
    if (shifts && affected.script) {
      effects.push(
        `${affected.name}: positions in its scripts keep their old values. Check them in ${affected.script.path}.`,
      );
    }
    if (shifts && affected.warps === undefined) {
      effects.push(
        `${affected.name}: its warps could not be read, so they keep their old positions.`,
      );
    }
    if (shifts && affected.connections === undefined) {
      effects.push(
        `${affected.name}: its connections could not be read, so they may no longer line up.`,
      );
    }
    const warps = (affected.warps ?? []).map(({ position }, index) => ({
      position,
      number: index + 1,
    }));
    const lost = leftOutside(warps, map, margins).map(({ number }) => number);
    if (lost.length > 0) {
      effects.push(
        `${affected.name}: ${lost.length === 1 ? 'warp' : 'warps'} ${lost.join(', ')} would be outside the new size.`,
      );
    }
  }
  return effects;
}

export interface ResizeMapDialogProps {
  readonly project: Project;
  readonly map: GameMap;
  readonly files: ProjectFiles;
  readonly document: BlockDocument | undefined;
  readonly isNew: boolean;
  readonly onResize: (margins: Margins, original: Uint8Array) => void;
  readonly onCancel: () => void;
}

export function ResizeMapDialog({
  project,
  map,
  files,
  document,
  isNew,
  onResize,
  onCancel,
}: ResizeMapDialogProps) {
  const [values, setValues] = useState({ top: '0', left: '0', right: '0', bottom: '0' });
  const [loaded, setLoaded] = useState<Uint8Array | 'failed'>();
  const [sharing] = useState(() =>
    project.mapGroups
      .flatMap(({ maps }) => maps)
      .filter(({ id, blocksPath }) => blocksPath === map.blocksPath && id !== map.id),
  );
  const [target] = useState(map);

  useEffect(() => {
    let current = true;
    const load = async (): Promise<Uint8Array> => {
      const original = isNew ? undefined : await files.read(target.blocksPath);
      return original ?? new Uint8Array();
    };
    load().then(
      (result) => {
        if (current) setLoaded(result);
      },
      () => {
        if (current) setLoaded('failed');
      },
    );
    return () => {
      current = false;
    };
  }, [files, target, isNew]);

  const number = (text: string) => (/^-?\d+$/.test(text) ? Number(text) : NaN);
  const margins: Margins = {
    top: number(values.top),
    left: number(values.left),
    right: number(values.right),
    bottom: number(values.bottom),
  };
  const next = resizedSize(map, margins);
  const unchanged = SIDES.every((side) => margins[side] === 0);
  // Otherwise the two sides would cut the same blocks twice.
  const keepsSome =
    map.width + Math.min(0, margins.left) + Math.min(0, margins.right) > 0 &&
    map.height + Math.min(0, margins.top) + Math.min(0, margins.bottom) > 0;

  let problem: string | undefined;
  if (loaded === 'failed') problem = 'The map’s files could not be read.';
  else if (
    sharing.some(({ width, height }) => width !== map.width || height !== map.height)
  ) {
    problem = `This map shares ${map.blocksPath} with maps of other sizes, so it cannot be resized.`;
  } else if (loaded && !document && loaded.length < map.width * map.height) {
    problem = `This map cannot be resized, because ${map.blocksPath} is too short for it.`;
  } else if (Object.values(margins).some((margin) => Number.isNaN(margin))) {
    problem = 'Enter whole numbers. Negative numbers remove blocks.';
  } else {
    problem =
      mapSizeProblem(next, project) ??
      (keepsSome ? undefined : 'At least one of the current blocks must stay.');
  }
  const effects =
    problem === undefined && !unchanged && loaded && loaded !== 'failed'
      ? describeEffects(map, sharing, margins)
      : [];

  return (
    <Dialog title={`Resize ${map.name}`} onCancel={onCancel}>
      <form
        className="cms-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined && !unchanged && loaded && loaded !== 'failed') {
            onResize(margins, loaded);
          }
        }}
      >
        <p>Blocks to add on each side. Negative numbers remove them.</p>
        <div className="cms-form-row">
          {SIDES.map((side) => (
            <label key={side}>
              {LABELS[side]}
              <input
                className="cms-input"
                type="number"
                value={values[side]}
                onChange={({ target: { value } }) => {
                  setValues({ ...values, [side]: value });
                }}
              />
            </label>
          ))}
        </div>
        <div className="cms-form-message" aria-live="polite">
          <p>
            {problem ??
              (unchanged
                ? `The map is ${map.width} × ${map.height} blocks.`
                : `New size: ${next.width} × ${next.height} blocks, filled with the border block.`)}
          </p>
          {effects.length > 0 && (
            <ul>
              {effects.map((effect) => (
                <li key={effect}>{effect}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="cms-dialog-actions">
          <button
            type="submit"
            className="cms-button"
            disabled={problem !== undefined || unchanged || !loaded}
          >
            Resize map
          </button>
          <button type="button" className="cms-link" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
