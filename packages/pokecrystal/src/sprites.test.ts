// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AsmDocument } from './asm';
import {
  initialFacing,
  readOutdoorSprites,
  readSpriteEntries,
  standingFrame,
} from './sprites';

const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));

describe('readSpriteEntries', () => {
  it('reads each sprite', () => {
    const text =
      'OverworldSprites:\n\ttable_width 6\n\toverworld_sprite LassGFX, 12, WALKING_SPRITE, PAL_OW_RED\n\toverworld_sprite BallGFX, 4, STILL_SPRITE, PAL_OW_BLUE\n';
    expect(readSpriteEntries(parse(text))).toEqual([
      { graphics: 'LassGFX', tiles: '12', kind: 'walking', palette: 'PAL_OW_RED' },
      { graphics: 'BallGFX', tiles: '4', kind: 'still', palette: 'PAL_OW_BLUE' },
    ]);
  });
});

describe('initialFacing', () => {
  it('reads the second field of an entry', () => {
    const entry = (facing: string) =>
      `\tdb A\n\tdb ${facing}\n\tdb B\n\tdb C | D\n\tdb 0\n\tdb 0\n`;
    const document = parse(
      `SpriteMovementData::\n\ttable_width 6\n${entry('DOWN')}${entry('RIGHT')}`,
    );
    expect(initialFacing(document, 0)).toBe('down');
    expect(initialFacing(document, 1)).toBe('right');
    expect(initialFacing(document, 9)).toBe('down');
  });
});

describe('standingFrame', () => {
  // Each frame's left half has its own number; the right half is 3.
  const sheet = (frames: number) => ({
    width: 16,
    height: 16 * frames,
    pixels: Uint8Array.from({ length: 256 * frames }, (_, i) =>
      i % 16 < 8 ? Math.floor(i / 256) : 3,
    ),
  });
  const ends = (frame: Uint8Array | undefined) => [frame?.[0], frame?.[15]];

  it('finds each direction, mirroring left for right', () => {
    expect(ends(standingFrame(sheet(6), 'down'))).toEqual([0, 3]);
    expect(ends(standingFrame(sheet(6), 'up'))).toEqual([1, 3]);
    expect(ends(standingFrame(sheet(6), 'left'))).toEqual([2, 3]);
    expect(ends(standingFrame(sheet(3), 'right'))).toEqual([3, 2]);
  });

  it('uses the only frame of a still sprite', () => {
    expect(ends(standingFrame(sheet(1), 'right'))).toEqual([0, 3]);
    expect(
      standingFrame({ width: 8, height: 8, pixels: new Uint8Array(64) }, 'up'),
    ).toBeUndefined();
  });
});

describe('readOutdoorSprites', () => {
  it('reads a group’s list', () => {
    const document = parse(
      'OutdoorSprites:\n\tdw One\n\tdw Two\n\tassert_table_length 2\n\nOne:\n\tdb SPRITE_A\n\tdb SPRITE_B\nTwo:\nThree:\n\tdb SPRITE_C\n',
    );
    expect(readOutdoorSprites(document, 1)).toEqual({
      label: 'One',
      sprites: ['SPRITE_A', 'SPRITE_B'],
    });
    expect(readOutdoorSprites(document, 2)).toEqual({
      label: 'Two',
      sprites: ['SPRITE_C'],
    });
    expect(readOutdoorSprites(document, 3)).toBeUndefined();
  });
});
