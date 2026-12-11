import type { CharacterKind, Direction } from '@crystal-map-studio/core';

import type { AsmDocument } from './asm';
import { statementsAfter } from './asmData';
import type { ColorNumbers } from './png';

const SIZE = 16;
/** Fields of each entry in `SpriteMovementData`. The second is the facing. */
const MOVEMENT_FIELDS = 6;

const KINDS: Readonly<Record<string, CharacterKind>> = {
  STANDING_SPRITE: 'standing',
  STILL_SPRITE: 'still',
};

export interface SpriteEntry {
  readonly graphics: string;
  readonly tiles: string;
  readonly kind: CharacterKind;
  readonly palette: string;
}

/** Reads `OverworldSprites`. The first entry is for sprite 1. */
export function readSpriteEntries(document: AsmDocument): SpriteEntry[] {
  return statementsAfter(document, 'OverworldSprites')
    .filter(({ name }) => name === 'overworld_sprite')
    .map(({ args }) => ({
      graphics: args[0]?.text ?? '',
      tiles: args[1]?.text ?? '',
      kind: KINDS[args[2]?.text ?? ''] ?? 'walking',
      palette: args[3]?.text ?? '',
    }));
}

/** Reads the first argument of each entry of a table, such as `db ICON_FISH`. */
export const readTable = (
  document: AsmDocument,
  label: string,
  macro: 'db' | 'dw',
): string[] =>
  statementsAfter(document, label)
    .filter(({ name }) => name === macro)
    .map(({ args }) => args[0]?.text ?? '');

/** Which way a movement faces at first. */
export function initialFacing(document: AsmDocument, movement: number): Direction {
  const fields = readTable(document, 'SpriteMovementData', 'db');
  switch (fields[movement * MOVEMENT_FIELDS + 1]) {
    case 'UP':
      return 'up';
    case 'LEFT':
      return 'left';
    case 'RIGHT':
      return 'right';
    default:
      return 'down';
  }
}

/** Cuts a standing frame from a sprite sheet: down, up, then left, one below the other. */
export function standingFrame(
  { width, height, pixels }: ColorNumbers,
  facing: Direction,
): Uint8Array | undefined {
  if (width < SIZE || height < SIZE) return undefined;
  // Smaller sheets have only one standing frame.
  const hasFacings = height >= SIZE * 3;
  const frame = !hasFacings || facing === 'down' ? 0 : facing === 'up' ? 1 : 2;
  const mirrored = hasFacings && facing === 'right';
  return Uint8Array.from({ length: SIZE * SIZE }, (_, index) => {
    const x = index % SIZE;
    const y = Math.floor(index / SIZE) + frame * SIZE;
    return pixels[y * width + (mirrored ? SIZE - 1 - x : x)] ?? 0;
  });
}

/** Reads the sprites that each group's outdoor maps load, or `undefined` if unknown. */
export function readOutdoorSprites(
  document: AsmDocument,
  group: number,
): { label: string; sprites: string[] } | undefined {
  const label = readTable(document, 'OutdoorSprites', 'dw')[group - 1];
  if (label === undefined) return undefined;
  const sprites = readTable(document, label, 'db');
  return sprites.length > 0 ? { label, sprites } : undefined;
}
