// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AsmDocument } from './asm';
import {
  describeCollision,
  isPlainCollision,
  readCollisionNames,
  readEquates,
  readPermissions,
} from './collision';

const readCollision = (
  document: AsmDocument,
  ...rest: [ReadonlyMap<string, number>, (number | undefined)[]]
) => describeCollision(readCollisionNames(document), ...rest);
const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));

const CONSTANTS = readEquates(
  parse(`
DEF LAND_TILE EQU $00
DEF WATER_TILE EQU $01
DEF WALL_TILE EQU $0f
DEF TALK EQU $10
DEF COLL_FLOOR EQU $00
DEF COLL_WALL EQU $07
DEF COLL_TALL_GRASS EQU $18
DEF COLL_CUT_TREE EQU $12
DEF COLL_ICE EQU $23
DEF COLL_WATER EQU $29
DEF COLL_WATERFALL EQU $33
DEF COLL_BRAKE EQU $40
DEF COLL_WALK_UP EQU $43
DEF COLL_WALK_LEFT_ALT EQU $51
DEF COLL_PIT EQU $60
DEF COLL_DOOR EQU $71
DEF COLL_HOP_DOWN_LEFT EQU $a5
DEF COLL_UP_WALL EQU $b2
DEF COLL_RIGHT_BUOY EQU $c0
DEF NUM EQU const_value
`),
);

const table = (length = 256) =>
  readPermissions(
    parse(
      'CollisionPermissionTable::\n\ttable_width 1\n' +
        Array.from({ length }, (_, value) => {
          const wall = value === 0x07 || value === 0xff;
          const water = [0x2, 0x3, 0xc].includes(value >> 4) && value !== 0x23;
          if (value === 0x12) return '\tdb WALL_TILE | TALK\n';
          return `\tdb ${wall ? 'WALL_TILE' : water ? 'WATER_TILE' : 'LAND_TILE'} ; ${value}\n`;
        }).join(''),
    ),
    CONSTANTS,
  );

// The first block is block 0, which is special.
const read = (names: string, permissions = table()) =>
  readCollision(
    parse(`\ttilecoll FLOOR, FLOOR, FLOOR, FLOOR\n\ttilecoll ${names}\n`),
    CONSTANTS,
    permissions,
  ).slice(4);

describe('readEquates', () => {
  it('reads number literals and skips expressions', () => {
    expect(CONSTANTS.get('COLL_WALL')).toBe(7);
    expect(CONSTANTS.has('NUM')).toBe(false);
  });
});

describe('readCollision', () => {
  it.each([
    ['FLOOR', 'floor'],
    ['WALL', 'wall'],
    ['CUT_TREE', 'wall'],
    ['TALL_GRASS', 'grass'],
    ['ICE', 'ice'],
    ['WATER', 'water'],
    ['BRAKE', 'floor'],
    ['PIT', 'warp'],
    ['DOOR', 'warp'],
    ['NONSENSE', 'unknown'],
  ])('reads %s as %s', (name, kind) => {
    expect(read(`${name}, FLOOR, FLOOR, FLOOR`)[0]).toEqual({
      name: `COLL_${name}`,
      kind,
      directions: [],
      walls: [],
    });
  });

  it('keeps the order of steps, and fills in missing ones', () => {
    expect(read('FLOOR, WALL, WATER').map(({ kind }) => kind)).toEqual([
      'floor',
      'wall',
      'water',
      'unknown',
    ]);
  });

  it('reads directions', () => {
    const steps = read('HOP_DOWN_LEFT, WATERFALL, WALK_UP, WALK_LEFT_ALT');
    expect(steps.map(({ kind, directions }) => [kind, ...directions])).toEqual([
      ['ledge', 'down', 'left'],
      ['push', 'down'],
      ['push', 'up'],
      ['push', 'left'],
    ]);
  });

  it('reads walls along one side, on land and on water', () => {
    const steps = read('UP_WALL, RIGHT_BUOY, FLOOR, FLOOR');
    expect(steps.slice(0, 2).map(({ kind, walls }) => [kind, ...walls])).toEqual([
      ['floor', 'up'],
      ['water', 'right'],
    ]);
  });

  it('treats block 0 as a wall, as the game does', () => {
    const steps = readCollision(
      parse('\ttilecoll FLOOR, FLOOR, FLOOR, FLOOR\n'),
      CONSTANTS,
      table(),
    );
    expect(steps.map(({ name, kind }) => [name, kind])).toEqual(
      Array.from({ length: 4 }, () => ['COLL_FF', 'wall']),
    );
  });

  it('does not guess what a short permission table leaves out', () => {
    expect(read('DOOR, FLOOR, FLOOR, FLOOR', table(16)).map((s) => s.kind)).toEqual([
      'unknown',
      'floor',
      'floor',
      'floor',
    ]);
  });
});

describe('isPlainCollision', () => {
  it.each([
    ['\ttilecoll A, B, C, D ; 00\n\n; more\n\ttilecoll A, B, C, D\n', true],
    ['\ttilecoll A, B, C\n', false],
    ['\tdb 1, 2, 3, 4\n', false],
    ['IF X\n\ttilecoll A, B, C, D\nENDC\n', false],
  ])('of %j is %s', (text, expected) => {
    expect(isPlainCollision(parse(text))).toBe(expected);
  });
});
