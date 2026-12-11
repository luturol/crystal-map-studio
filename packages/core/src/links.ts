import type { Cell, Size } from './blockEditing';
import type { EventKind, MapEvents } from './events';
import type { GameMap } from './project';
import { STEPS_PER_BLOCK, type Margins } from './resizing';

/** `destinationWarp` for a warp that leads back to wherever the player came from. */
export const PREVIOUS_WARP = -1;
/** `destinationWarp` for a warp whose destination was deleted. Never valid in a game. */
export const NO_WARP = 0;

export interface Warp {
  /** In steps. */
  readonly position: Cell;
  /** The id of a map. */
  readonly destination: string;
  /** Counted from 1, in the order of the destination's warps. */
  readonly destinationWarp: number;
}

/** In the order the game needs them. */
export const COMPASS = ['north', 'south', 'west', 'east'] as const;
export type Compass = (typeof COMPASS)[number];

export const OPPOSITE: Readonly<Record<Compass, Compass>> = {
  north: 'south',
  south: 'north',
  west: 'east',
  east: 'west',
};

export interface Connection {
  readonly direction: Compass;
  /** The id of a map. */
  readonly mapId: string;
  /** How far right (or, to the west and east, down) the other map begins, in blocks. */
  readonly offset: number;
}

/** A script that uses a warp by its number, as elevators do. */
export interface ScriptedWarp {
  readonly mapId: string;
  readonly warp: number;
  readonly path: string;
  readonly line: number;
}

/** `undefined` where the source is not understood, which makes it read-only. */
export interface Links {
  readonly warps: readonly Warp[] | undefined;
  readonly connections: readonly Connection[] | undefined;
  readonly events: MapEvents | undefined;
}

export type LinkChanges = ReadonlyMap<string, Links>;

/** Collects changes to several maps' links. */
class Changes {
  readonly result = new Map<string, Links>();
  readonly #maps: ReadonlyMap<string, Links>;

  constructor(maps: readonly GameMap[]) {
    this.#maps = new Map(maps.map((map) => [map.id, map]));
  }

  get(id: string): Links {
    const links = this.result.get(id) ?? this.#maps.get(id);
    return {
      warps: links?.warps,
      connections: links?.connections,
      events: links?.events,
    };
  }

  editWarps(id: string, edit: (warps: readonly Warp[]) => readonly Warp[]): void {
    const links = this.get(id);
    if (links.warps) this.result.set(id, { ...links, warps: edit(links.warps) });
  }

  editEvents<K extends EventKind>(
    id: string,
    kind: K,
    edit: (events: MapEvents[K]) => readonly MapEvents[K][number][],
  ): void {
    const links = this.get(id);
    if (!links.events) return;
    const events = { ...links.events, [kind]: edit(links.events[kind]) };
    this.result.set(id, { ...links, events });
  }

  editConnections(
    id: string,
    edit: (connections: readonly Connection[]) => readonly Connection[],
  ): void {
    const links = this.get(id);
    if (!links.connections) return;
    const connections = edit(links.connections).toSorted(
      (a, b) => COMPASS.indexOf(a.direction) - COMPASS.indexOf(b.direction),
    );
    this.result.set(id, { ...links, connections });
  }

  connection(id: string, direction: Compass): Connection | undefined {
    return this.get(id).connections?.find((found) => found.direction === direction);
  }

  /** The other map's side of a connection, if it has one. */
  reverse(id: string, { direction, mapId }: Connection): Connection | undefined {
    const back = this.connection(mapId, OPPOSITE[direction]);
    return back?.mapId === id ? back : undefined;
  }

  disconnect(id: string, direction: Compass): void {
    const connection = this.connection(id, direction);
    if (!connection) return;
    const remove = (from: string, side: Compass) => {
      this.editConnections(from, (list) =>
        list.filter((candidate) => candidate.direction !== side),
      );
    };
    if (this.reverse(id, connection)) remove(connection.mapId, OPPOSITE[direction]);
    remove(id, direction);
  }
}

export function addWarp(maps: readonly GameMap[], id: string, warp: Warp): LinkChanges {
  const changes = new Changes(maps);
  changes.editWarps(id, (warps) => [...warps, warp]);
  return changes.result;
}

export function changeWarp(
  maps: readonly GameMap[],
  id: string,
  index: number,
  change: Partial<Warp>,
): LinkChanges {
  const changes = new Changes(maps);
  changes.editWarps(id, (warps) =>
    warps.map((warp, at) => (at === index ? { ...warp, ...change } : warp)),
  );
  return changes.result;
}

/** Deletes a warp. Warps of any map that lead to it or to later ones are corrected. */
export function deleteWarp(
  maps: readonly GameMap[],
  id: string,
  index: number,
): LinkChanges {
  const changes = new Changes(maps);
  const number = index + 1;
  changes.editWarps(id, (warps) => warps.filter((_, at) => at !== index));
  for (const map of maps) {
    const affected = changes
      .get(map.id)
      .warps?.some((warp) => warp.destination === id && warp.destinationWarp >= number);
    if (!affected) continue;
    changes.editWarps(map.id, (warps) =>
      warps.map((warp) => {
        if (warp.destination !== id || warp.destinationWarp < number) return warp;
        const destinationWarp =
          warp.destinationWarp === number ? NO_WARP : warp.destinationWarp - 1;
        return { ...warp, destinationWarp };
      }),
    );
  }
  return changes.result;
}

export function addEvent<K extends EventKind>(
  maps: readonly GameMap[],
  id: string,
  kind: K,
  event: MapEvents[K][number],
): LinkChanges {
  const changes = new Changes(maps);
  changes.editEvents(id, kind, (events) => [...events, event]);
  return changes.result;
}

export function changeEvent<K extends EventKind>(
  maps: readonly GameMap[],
  id: string,
  kind: K,
  index: number,
  change: Partial<MapEvents[K][number]>,
): LinkChanges {
  const changes = new Changes(maps);
  changes.editEvents(id, kind, (events) =>
    events.map((event, at) => (at === index ? { ...event, ...change } : event)),
  );
  return changes.result;
}

export function deleteEvent(
  maps: readonly GameMap[],
  id: string,
  kind: EventKind,
  index: number,
): LinkChanges {
  const changes = new Changes(maps);
  changes.editEvents(id, kind, (events) => events.filter((_, at) => at !== index));
  return changes.result;
}

/** Connects two maps, both ways, in place of any other connections on those sides. */
export function connectMaps(
  maps: readonly GameMap[],
  id: string,
  connection: Connection,
): LinkChanges {
  const { direction, mapId, offset } = connection;
  const changes = new Changes(maps);
  const back = OPPOSITE[direction];
  changes.disconnect(id, direction);
  changes.disconnect(mapId, back);
  changes.editConnections(id, (list) => [...list, connection]);
  changes.editConnections(mapId, (list) => [
    ...list,
    { direction: back, mapId: id, offset: offset === 0 ? 0 : -offset },
  ]);
  return changes.result;
}

export function disconnectMaps(
  maps: readonly GameMap[],
  id: string,
  direction: Compass,
): LinkChanges {
  const changes = new Changes(maps);
  changes.disconnect(id, direction);
  return changes.result;
}

/** Keeps links where they are on the ground when maps are resized. */
export function shiftLinks(
  maps: readonly GameMap[],
  ids: readonly string[],
  { left, top }: Margins,
): LinkChanges {
  const changes = new Changes(maps);
  if (left === 0 && top === 0) return changes.result;
  const move = <T extends { readonly position: Cell }>(items: readonly T[]): T[] =>
    items.map((item) => ({
      ...item,
      position: {
        x: item.position.x + left * STEPS_PER_BLOCK,
        y: item.position.y + top * STEPS_PER_BLOCK,
      },
    }));
  for (const id of ids) {
    changes.editWarps(id, move);
    changes.editEvents(id, 'characters', move);
    changes.editEvents(id, 'signs', move);
    changes.editEvents(id, 'triggers', move);
    for (const connection of changes.get(id).connections ?? []) {
      const { direction, mapId } = connection;
      const moved = direction === 'north' || direction === 'south' ? left : top;
      if (moved === 0) continue;
      const shift = (from: string, side: Compass, by: number) => {
        changes.editConnections(from, (list) =>
          list.map((candidate) =>
            candidate.direction === side
              ? { ...candidate, offset: candidate.offset + by }
              : candidate,
          ),
        );
      };
      const reverse = changes.reverse(id, connection);
      shift(id, direction, moved);
      if (reverse) shift(mapId, reverse.direction, -moved);
    }
  }
  return changes.result;
}

/** The game shows this many blocks of its surroundings on every side of a map. */
export const SURROUNDING_BLOCKS = 3;

export interface LinkProblem {
  readonly mapId: string;
  /** Index of the warp it concerns, if any. */
  readonly warp?: number;
  /** Errors would break the game or its build. */
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export function findLinkProblems(maps: readonly GameMap[]): LinkProblem[] {
  const byId = new Map(maps.map((map) => [map.id, map]));
  const problems: LinkProblem[] = [];
  for (const map of maps) {
    map.warps?.forEach(({ position, destination, destinationWarp }, warp) => {
      const add = (severity: LinkProblem['severity'], message: string) => {
        problems.push({
          mapId: map.id,
          warp,
          severity,
          message: `${map.id}: warp ${warp + 1} ${message}`,
        });
      };
      const target = byId.get(destination);
      if (!target) add('error', `leads to ${destination}, which is not a map.`);
      else if (
        destinationWarp !== PREVIOUS_WARP &&
        (destinationWarp < 1 || (target.warps && destinationWarp > target.warps.length))
      ) {
        add(
          'error',
          destinationWarp === NO_WARP
            ? `leads to ${destination}, but to none of its warps.`
            : `leads to warp ${destinationWarp} of ${destination}, which does not exist.`,
        );
      }
      const { x, y } = position;
      if (
        x < 0 ||
        y < 0 ||
        x >= map.width * STEPS_PER_BLOCK ||
        y >= map.height * STEPS_PER_BLOCK
      ) {
        add('warning', 'is outside the map.');
      }
      const same = map.warps?.findIndex(
        (other) => other.position.x === x && other.position.y === y,
      );
      if (same !== undefined && same < warp) {
        add(
          'warning',
          `can never be used, because warp ${same + 1} is in the same place.`,
        );
      }
    });

    for (const { direction, mapId, offset } of map.connections ?? []) {
      const add = (severity: LinkProblem['severity'], message: string) => {
        problems.push({ mapId: map.id, severity, message: `${map.id}: ${message}` });
      };
      const target = byId.get(mapId);
      if (!target) {
        add(
          'error',
          `the connection to the ${direction} leads to ${mapId}, which is not a map.`,
        );
        continue;
      }
      const across = direction === 'north' || direction === 'south';
      const depth = across ? target.height : target.width;
      if (depth < SURROUNDING_BLOCKS) {
        add(
          'error',
          `${mapId}, to the ${direction}, is less than ${SURROUNDING_BLOCKS} blocks deep, so the game would show garbage.`,
        );
      }
      const own = across ? map.width : map.height;
      const other = across ? target.width : target.height;
      if (offset >= own || offset + other <= 0) {
        add('error', `${mapId}, to the ${direction}, does not touch it.`);
      }
      if (target.connections) {
        const back = target.connections.find(
          (candidate) => candidate.direction === OPPOSITE[direction],
        );
        if (back?.mapId !== map.id) {
          add('warning', `${mapId}, to the ${direction}, has no connection back.`);
        } else if (back.offset !== -offset && map.id < mapId) {
          add(
            'warning',
            `its connection with ${mapId}, to the ${direction}, does not line up.`,
          );
        }
      }
    }
  }
  return problems;
}

export interface Neighbor extends Size {
  readonly direction: Compass;
  readonly offset: number;
  readonly blocks: Uint8Array;
}

/**
 * A map's blocks with its surroundings, as the game loads them: the edges of connected
 * maps, and otherwise 0, which it shows as the border block.
 */
export function surroundedBlocks(
  map: Size,
  blocks: Uint8Array,
  neighbors: readonly Neighbor[],
): Size & { readonly blocks: Uint8Array } {
  const width = map.width + SURROUNDING_BLOCKS * 2;
  const height = map.height + SURROUNDING_BLOCKS * 2;
  // Later directions cover earlier ones at the corners.
  const ordered = COMPASS.flatMap((direction) =>
    neighbors.filter((neighbor) => neighbor.direction === direction),
  );
  const at = (x: number, y: number): number => {
    if (x >= 0 && y >= 0 && x < map.width && y < map.height) {
      return blocks[y * map.width + x] ?? 0;
    }
    let block = 0;
    for (const { direction, offset, ...other } of ordered) {
      const beyond = {
        north: y < 0,
        south: y >= map.height,
        west: x < 0,
        east: x >= map.width,
      }[direction];
      if (!beyond) continue;
      const across = direction === 'north' || direction === 'south';
      const otherX = across
        ? x - offset
        : direction === 'west'
          ? other.width + x
          : x - map.width;
      const otherY = !across
        ? y - offset
        : direction === 'north'
          ? other.height + y
          : y - map.height;
      const inside =
        otherX >= 0 && otherY >= 0 && otherX < other.width && otherY < other.height;
      if (inside) block = other.blocks[otherY * other.width + otherX] ?? 0;
    }
    return block;
  };
  return {
    width,
    height,
    blocks: Uint8Array.from({ length: width * height }, (_, index) =>
      at(
        (index % width) - SURROUNDING_BLOCKS,
        Math.floor(index / width) - SURROUNDING_BLOCKS,
      ),
    ),
  };
}
