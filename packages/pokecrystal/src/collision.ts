import type {
  Collision,
  CollisionKind,
  Direction,
  TilesetCollision,
} from '@crystal-map-studio/core';

import { parseNumber, type AsmDocument } from './asm';
import { statementsAfter } from './asmData';

const STEPS = 4;

/** By the low 3 bits of ledges (`.ledge_table`) and side walls (`.MovementPermissionsData`). */
const SIDES: readonly (readonly Direction[])[] = [
  ['right'],
  ['left'],
  ['up'],
  ['down'],
  ['right', 'down'],
  ['down', 'left'],
  ['up', 'right'],
  ['up', 'left'],
];
const ONE_WAY: readonly Direction[] = ['right', 'left', 'up', 'down'];

// The game looks these up by constant, so they follow a project that renumbers them.
/** The land tiles in `CheckGrassCollision`. */
const GRASS = [
  'COLL_CUT_08',
  'COLL_TALL_GRASS',
  'COLL_LONG_GRASS',
  'COLL_GRASS_48',
  'COLL_GRASS_49',
  'COLL_GRASS_4A',
  'COLL_GRASS_4B',
  'COLL_GRASS_4C',
];
const ICE = ['COLL_ICE', 'COLL_ICE_2B'];
const PITS = ['COLL_PIT', 'COLL_PIT_68'];

/** Reads `DEF NAME EQU value`, where the value is a number literal. */
export function readEquates(document: AsmDocument): Map<string, number> {
  const values = new Map<string, number>();
  for (const { name, args } of document.statements) {
    if (!/^DEF$/i.test(name)) continue;
    const [, constant, text] = /^(\w+)\s+EQU\s+(\S+)$/i.exec(args[0]?.text ?? '') ?? [];
    const value = parseNumber(text ?? '');
    if (constant !== undefined && value !== undefined) values.set(constant, value);
  }
  return values;
}

/** Reads `CollisionPermissionTable`: whether each collision value is land, water or wall. */
export function readPermissions(
  document: AsmDocument,
  constants: ReadonlyMap<string, number>,
): (number | undefined)[] {
  return statementsAfter(document, 'CollisionPermissionTable')
    .filter(({ name }) => name === 'db')
    .flatMap(({ args }) =>
      args.map(({ text }) => {
        let total = 0;
        for (const part of text.split('|')) {
          const value = constants.get(part.trim()) ?? parseNumber(part.trim());
          if (value === undefined) return undefined;
          total |= value;
        }
        return total & 0x0f; // As in GetTilePermission.
      }),
    );
}

function pushDirection(value: number): Direction | undefined {
  // As in .CheckTile, in engine/overworld/player_movement.asm.
  const low = value & 7;
  switch (value & 0xf0) {
    case 0x30:
      return ONE_WAY[value & 3];
    case 0x40:
      return ONE_WAY[low - 1];
    case 0x50:
      return ONE_WAY[low];
    default:
      return undefined;
  }
}

/** The constants of a tileset's `tilecoll` entries, four for each block. */
export const readCollisionNames = (document: AsmDocument): string[] =>
  document.statements
    .filter(({ name }) => name === 'tilecoll')
    .flatMap(({ args }) =>
      Array.from({ length: STEPS }, (_, index) => `COLL_${args[index]?.text ?? ''}`),
    );

/** Whether a collision file has nothing but entries that can be rewritten one by one. */
export const isPlainCollision = (document: AsmDocument): boolean =>
  document.statements.every(
    ({ name, args, conditional }) =>
      name === 'tilecoll' && args.length === STEPS && !conditional,
  );

/** Finds out what each step of a tileset does. */
export function describeCollision(
  names: readonly string[],
  constants: ReadonlyMap<string, number>,
  permissions: readonly (number | undefined)[],
): TilesetCollision {
  const isOneOf = (value: number, names: readonly string[]) =>
    names.some((name) => constants.get(name) === value);

  const describe = (name: string, value: number | undefined): Collision => {
    const permission = value === undefined ? undefined : permissions[value];
    const make = (
      kind: CollisionKind,
      directions: readonly Direction[] = [],
      walls: readonly Direction[] = [],
    ): Collision => ({ name, kind, directions, walls });

    if (value === undefined || permission === undefined) return make('unknown');
    const land = permission === constants.get('LAND_TILE');
    const water = permission === constants.get('WATER_TILE');
    if (!land && !water) return make('wall');
    const group = value & 0xf0;
    const sides = SIDES[value & 7] ?? [];
    if (group === 0xb0 || group === 0xc0)
      return make(land ? 'floor' : 'water', [], sides);
    const push = pushDirection(value);
    if (push) return make('push', [push]);
    if (water) return make('water');
    if (group === 0xa0) return make('ledge', sides);
    if (group === 0x70 || isOneOf(value, PITS)) return make('warp');
    if (isOneOf(value, GRASS)) return make('grass');
    if (isOneOf(value, ICE)) return make('ice');
    return make('floor');
  };

  const steps = names.map((name) => describe(name, constants.get(name)));
  // GetCoordTileCollision returns -1 for block 0, whatever the tileset says.
  return steps.map((step, index) => (index < STEPS ? describe('COLL_FF', 0xff) : step));
}
