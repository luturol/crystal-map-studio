import type { Cell } from './blockEditing';
import type { GameMap } from './project';
import { STEPS_PER_BLOCK } from './resizing';

// Fields that are text are kept exactly as in the project's source.

export interface Character {
  /** In steps. */
  readonly position: Cell;
  /** The constant its map's scripts know it by. Absent if it has none. */
  readonly name: string | undefined;
  readonly sprite: string;
  readonly movement: string;
  readonly radiusX: string;
  readonly radiusY: string;
  /** If `-1`, `hourEnd` is a time of day, or `-1` for always. */
  readonly hourStart: string;
  readonly hourEnd: string;
  /** `0` for the sprite's own. */
  readonly palette: string;
  readonly type: string;
  readonly sightRange: string;
  readonly script: string;
  /** Hides the character once set. `-1` for none. */
  readonly flag: string;
}

export interface Sign {
  readonly position: Cell;
  readonly type: string;
  readonly script: string;
}

/** Runs a script when the player steps on it. */
export interface Trigger {
  readonly position: Cell;
  readonly scene: string;
  readonly script: string;
}

export interface MapEvents {
  readonly characters: readonly Character[];
  readonly signs: readonly Sign[];
  readonly triggers: readonly Trigger[];
}

export const NO_EVENTS: MapEvents = { characters: [], signs: [], triggers: [] };

export type EventKind = keyof MapEvents;
export const EVENT_KINDS = [
  'characters',
  'signs',
  'triggers',
] as const satisfies readonly EventKind[];

/** Colors are by number in `palette`; 0 is transparent. */
export interface SpriteArtwork {
  /** 16×16 color numbers, row by row. */
  readonly pixels: Uint8Array;
  readonly palette: readonly (readonly [number, number, number])[];
}

export interface EventProblem {
  readonly mapId: string;
  readonly kind: EventKind;
  /** Absent if it concerns all of them. */
  readonly index?: number;
  /** Errors would break the game or its build. */
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

const SINGULAR: Readonly<Record<EventKind, string>> = {
  characters: 'character',
  signs: 'sign',
  triggers: 'trigger',
};

export interface EventLimits {
  readonly maxCharacters: number;
  /** By map id, for maps that can show only some sprites. */
  readonly sprites: ReadonlyMap<string, readonly string[]>;
}

export function findEventProblems(
  maps: readonly GameMap[],
  { maxCharacters, sprites }: EventLimits,
): EventProblem[] {
  const problems: EventProblem[] = [];
  for (const map of maps) {
    const { events } = map;
    if (!events) continue;
    const add = (
      severity: EventProblem['severity'],
      kind: EventKind,
      message: string,
      index?: number,
    ) => {
      const subject = index === undefined ? '' : `${SINGULAR[kind]} ${index + 1} `;
      problems.push({
        mapId: map.id,
        kind,
        severity,
        message: `${map.id}: ${subject}${message}`,
        ...(index !== undefined && { index }),
      });
    };
    const count = events.characters.length;
    if (count > maxCharacters) {
      add(
        'error',
        'characters',
        `it has ${count} characters, but the game allows ${maxCharacters} on a map.`,
      );
    }
    for (const kind of EVENT_KINDS) {
      events[kind].forEach(({ position: { x, y }, script }, index) => {
        const inside =
          x >= 0 &&
          y >= 0 &&
          x < map.width * STEPS_PER_BLOCK &&
          y < map.height * STEPS_PER_BLOCK;
        if (!inside) add('warning', kind, 'is outside the map.', index);
        if (script.trim() === '') add('error', kind, 'has no script.', index);
      });
    }
    events.triggers.forEach(({ scene }, index) => {
      if (scene.trim() === '') add('error', 'triggers', 'has no scene.', index);
    });
    const allowed = sprites.get(map.id);
    events.characters.forEach(({ sprite }, index) => {
      if (allowed && !allowed.includes(sprite)) {
        add(
          'warning',
          'characters',
          `cannot look like ${sprite}, because the outdoor maps of its group do not load it.`,
          index,
        );
      }
    });
  }
  return problems;
}
