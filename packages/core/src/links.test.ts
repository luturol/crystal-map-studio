// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  addWarp,
  changeWarp,
  connectMaps,
  deleteWarp,
  disconnectMaps,
  findLinkProblems,
  shiftLinks,
  surroundedBlocks,
  type Connection,
  type LinkChanges,
  type Warp,
} from './links';
import type { GameMap } from './project';

const warp = (destination: string, destinationWarp: number, x = 0, y = 0): Warp => ({
  position: { x, y },
  destination,
  destinationWarp,
});
const connection = (
  direction: Connection['direction'],
  mapId: string,
  offset = 0,
): Connection => ({ direction, mapId, offset });
const map = (id: string, links: Partial<GameMap> = {}): GameMap => ({
  id,
  name: id,
  width: 5,
  height: 5,
  tilesetId: 'T',
  environment: 'TOWN',
  landmark: 'L',
  music: 'M',
  borderBlock: '$00',
  blocksPath: `${id}.blk`,
  warps: [],
  connections: [],
  events: undefined,
  script: undefined,
  ...links,
});
const apply = (maps: readonly GameMap[], changes: LinkChanges) =>
  maps.map((item) => ({ ...item, ...changes.get(item.id) }));
const problems = (maps: readonly GameMap[]) =>
  findLinkProblems(maps).map(({ message }) => message);

describe('warps', () => {
  const maps = [
    map('A', { warps: [warp('B', 1), warp('B', 2, 1), warp('B', 3, 2)] }),
    map('B', { warps: [warp('A', 1), warp('A', 2, 1), warp('A', -1, 2)] }),
    map('C', { warps: undefined }),
  ];

  it('are added at the end and changed in place', () => {
    const added = addWarp(maps, 'B', warp('C', 1)).get('B')?.warps;
    expect(added?.at(-1)).toEqual(warp('C', 1));
    const changed = changeWarp(maps, 'A', 1, { destination: 'C' }).get('A')?.warps;
    expect(changed?.map(({ destination }) => destination)).toEqual(['B', 'C', 'B']);
  });

  it('keep leading to the same places when one is deleted', () => {
    const after = apply(maps, deleteWarp(maps, 'B', 1));
    expect(after[0]?.warps?.map((w) => w.destinationWarp)).toEqual([1, 0, 2]);
    expect(after[1]?.warps?.map((w) => w.destinationWarp)).toEqual([1, -1]);
    expect(problems(after)).toEqual(['A: warp 2 leads to B, but to none of its warps.']);
  });

  it('are corrected when a map leads to itself', () => {
    const own = [map('A', { warps: [warp('A', 2), warp('A', 1, 1), warp('A', 3, 2)] })];
    expect(
      deleteWarp(own, 'A', 0)
        .get('A')
        ?.warps?.map((w) => w.destinationWarp),
    ).toEqual([0, 2]);
  });

  it('are left alone where they could not be read', () => {
    expect(addWarp(maps, 'C', warp('A', 1)).size).toBe(0);
  });

  it.each([
    [warp('X', 1), 'leads to X, which is not a map'],
    [warp('B', 2), 'leads to warp 2 of B, which does not exist'],
    [warp('B', 1, 10, 0), 'is outside the map'],
  ])('are reported when wrong: %j', (bad, message) => {
    expect(
      problems([map('A', { warps: [bad] }), map('B', { warps: [warp('A', 1)] })]),
    ).toEqual([expect.stringContaining(message)]);
  });

  it('are reported when hidden by another', () => {
    expect(problems([map('A', { warps: [warp('A', 1), warp('A', 1)] })])).toEqual([
      'A: warp 2 can never be used, because warp 1 is in the same place.',
    ]);
  });

  it('may lead back or to maps whose warps are unknown', () => {
    expect(
      problems([
        map('A', { warps: [warp('A', -1), warp('C', 9, 1)] }),
        maps[2] ?? map('C'),
      ]),
    ).toEqual([]);
  });
});

describe('connections', () => {
  it('are made both ways, in the order the game needs', () => {
    const maps = [
      map('A', { connections: [connection('east', 'C')] }),
      map('B'),
      map('C'),
    ];
    const changes = connectMaps(maps, 'A', connection('north', 'B', 3));
    expect(changes.get('A')?.connections).toEqual([
      connection('north', 'B', 3),
      connection('east', 'C'),
    ]);
    expect(changes.get('B')?.connections).toEqual([connection('south', 'A', -3)]);
  });

  it('replace others on both sides', () => {
    const maps = [
      map('A', { connections: [connection('north', 'B')] }),
      map('B', { connections: [connection('south', 'A')] }),
      map('C', { connections: [connection('south', 'D')] }),
      map('D', { connections: [connection('north', 'C')] }),
    ];
    const after = apply(maps, connectMaps(maps, 'A', connection('north', 'C')));
    expect(after.map(({ connections }) => connections)).toEqual([
      [connection('north', 'C')],
      [],
      [connection('south', 'A')],
      [],
    ]);
  });

  it('are removed both ways, but only where they lead back', () => {
    const maps = [
      map('A', { connections: [connection('north', 'B'), connection('east', 'B')] }),
      map('B', { connections: [connection('south', 'A'), connection('west', 'C')] }),
    ];
    const north = disconnectMaps(maps, 'A', 'north');
    expect(north.get('B')?.connections).toEqual([connection('west', 'C')]);
    expect(disconnectMaps(maps, 'A', 'east').has('B')).toBe(false);
  });

  it.each([
    [connection('north', 'X'), 'which is not a map'],
    [connection('north', 'B', 5), 'does not touch it'],
    [connection('north', 'B', -5), 'does not touch it'],
    [connection('north', 'B', 1), 'does not line up'],
    [connection('east', 'B'), 'has no connection back'],
    [connection('north', 'C'), 'less than 3 blocks deep'],
  ])('are reported when wrong: %j', (bad, message) => {
    const found = problems([
      map('A', { connections: [bad] }),
      map('B', { connections: [connection('south', 'A')] }),
      map('C', { height: 2, connections: [connection('south', 'A')] }),
    ]);
    expect(found.filter((text) => text.startsWith('A:'))).toContainEqual(
      expect.stringContaining(message),
    );
  });

  it('stay on the same ground when a map is resized', () => {
    const maps = [
      map('A', {
        warps: [warp('B', 1, 4, 6)],
        connections: [connection('north', 'B', 2), connection('west', 'C', 0)],
      }),
      map('B', { connections: [connection('south', 'A', -2)] }),
      map('C'),
    ];
    const margins = { left: 1, top: -2, right: 9, bottom: 9 };
    const after = apply(maps, shiftLinks(maps, ['A'], margins));
    expect(after[0]?.warps?.[0]?.position).toEqual({ x: 6, y: 2 });
    expect(after[0]?.connections).toEqual([
      connection('north', 'B', 3),
      connection('west', 'C', -2),
    ]);
    expect(after[1]?.connections).toEqual([connection('south', 'A', -3)]);
    expect(after[2]?.connections).toEqual([]);
    expect(shiftLinks(maps, ['A'], { ...margins, left: 0, top: 0 }).size).toBe(0);
  });
});

describe('surroundedBlocks', () => {
  const size = { width: 2, height: 2 };
  const blocks = Uint8Array.from([1, 2, 3, 4]);

  it('surrounds a map with the border block', () => {
    const around = surroundedBlocks(size, blocks, []);
    expect([around.width, around.height]).toEqual([8, 8]);
    expect([...around.blocks.slice(3 * 8, 4 * 8)]).toEqual([0, 0, 0, 1, 2, 0, 0, 0]);
    expect([...around.blocks.slice(0, 8)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('shows the nearest edge of each connected map', () => {
    // Numbered by row: the first has 10, 11, 12; the next 20, 21, 22, and so on.
    const other = {
      width: 3,
      height: 4,
      blocks: Uint8Array.from(
        { length: 12 },
        (_, i) => 10 * (Math.floor(i / 3) + 1) + (i % 3),
      ),
    };
    const row = (direction: Connection['direction'], offset: number, y: number) => {
      const around = surroundedBlocks(size, blocks, [{ ...other, direction, offset }]);
      return [...around.blocks.slice((y + 3) * 8, (y + 4) * 8)];
    };
    expect(row('north', 1, -1)).toEqual([0, 0, 0, 0, 40, 41, 42, 0]);
    expect(row('north', -6, -3)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(row('north', -4, -3)).toEqual([21, 22, 0, 0, 0, 0, 0, 0]);
    expect(row('south', 0, 2)).toEqual([0, 0, 0, 10, 11, 12, 0, 0]);
    expect(row('west', -1, 0)).toEqual([20, 21, 22, 1, 2, 0, 0, 0]);
    expect(row('east', 1, 1)).toEqual([0, 0, 0, 3, 4, 10, 11, 12]);
  });
});
