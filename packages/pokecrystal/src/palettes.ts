import type { Color, TimeOfDay } from '@crystal-map-studio/core';

import { parseNumber, type AsmDocument, type AsmStatement } from './asm';
import { statementsAfter } from './asmData';

const COLORS = 4;
const PALETTES = 8;

/** Row order in `data/maps/environment_colors.asm`. */
export const TIMES: readonly TimeOfDay[] = ['morning', 'day', 'night', 'dark'];

/** The Game Boy Color has 5 bits per channel. */
const to8Bits = (channel: number) => (channel << 3) | (channel >> 2);

/** Reads every color in a `.pal` file. */
export function readColors(document: AsmDocument): Color[] {
  const colors: Color[] = [];
  for (const { name, args } of document.statements) {
    if (name !== 'RGB') continue;
    const channels = args.map(({ text }) => to8Bits((parseNumber(text) ?? 0) & 31));
    for (let at = 0; at + 3 <= channels.length; at += 3) {
      const [red = 0, green = 0, blue = 0] = channels.slice(at, at + 3);
      colors.push([red, green, blue]);
    }
  }
  return colors;
}

/** The colors a map has before roofs and special cases. See `LoadMapPals`. */
export function environmentColors(
  document: AsmDocument,
  environment: number,
  time: TimeOfDay,
  colors: readonly Color[],
): Color[] | undefined {
  const pointers = statementsAfter(document, 'EnvironmentColorsPointers').filter(
    ({ name }) => name === 'dw',
  );
  const label = pointers[environment]?.args[0]?.text;
  if (label === undefined) return undefined;
  const indexes = statementsAfter(document, label)
    .filter(({ name }) => name === 'db')
    .flatMap(({ args }) => args.map(({ text }) => parseNumber(text)));
  const row = TIMES.indexOf(time) * PALETTES;
  const result = indexes
    .slice(row, row + PALETTES)
    .flatMap((index) =>
      index === undefined ? [] : colors.slice(index * COLORS, (index + 1) * COLORS),
    );
  return result.length === PALETTES * COLORS ? result : undefined;
}

/** A special palette's copy: from a label, in palettes, to the map's palettes. */
export interface PaletteCopy {
  readonly label: string;
  readonly from: number;
  readonly to: string | undefined;
  readonly count: number;
}

/**
 * Follows `LoadSpecialMapPalette`, the routine that gives some tilesets palettes of their
 * own, for one map. Only the few instructions it needs are understood.
 *
 * @returns no copies if the map has no special palette, or `undefined` if the routine
 * contains something else.
 */
export function followSpecialPalettes(
  document: AsmDocument,
  tilesetId: string,
  environment: string,
): PaletteCopy[] | undefined {
  const { statements } = document;
  const targets = new Map<string, number>();
  const scopes: string[] = [];
  let scope = '';
  statements.forEach(({ labels }, index) => {
    for (const label of labels) {
      if (label.startsWith('.')) targets.set(scope + label, index);
      else {
        scope = label;
        targets.set(label, index);
      }
    }
    scopes.push(scope);
  });

  const copies: PaletteCopy[] = [];
  const registers = new Map<string, string>();
  const returns: number[] = [];
  let next = targets.get('LoadSpecialMapPalette');
  let equal: boolean | undefined;
  let carry: boolean | undefined;

  // `true` to act, `false` to skip, `undefined` if unknown.
  const test = (condition: string): boolean | undefined => {
    const negated = condition.startsWith('n');
    const flag = condition.endsWith('c') ? carry : equal;
    return flag === undefined ? undefined : flag !== negated;
  };

  for (let step = 0; step < 1000; step++) {
    const statement: AsmStatement | undefined =
      next === undefined ? undefined : statements[next];
    if (!statement || next === undefined) return undefined;
    const here = next++;
    const args = statement.args.map(({ text }) => text);
    const [first = '', second = ''] = args;

    switch (statement.name) {
      case 'ld': {
        const value =
          second === '[wMapTileset]'
            ? tilesetId
            : second === '[wEnvironment]'
              ? environment
              : second;
        registers.set(first, value);
        break;
      }
      case 'and':
        carry = false;
        break;
      case 'scf':
        carry = true;
        break;
      case 'cp':
        equal = registers.get('a') === first;
        carry = undefined;
        break;
      case 'jr':
      case 'jp': {
        const taken = args.length > 1 ? test(first) : true;
        if (taken === undefined) return undefined;
        const label = args.at(-1) ?? '';
        if (taken)
          next = targets.get(
            label.startsWith('.') ? (scopes[here] ?? '') + label : label,
          );
        break;
      }
      case 'call': {
        if (args.length !== 1) return undefined;
        if (first !== 'FarCopyWRAM') {
          returns.push(next);
          next = targets.get(first);
          break;
        }
        const from = /^(\w+)(?:\s+palette\s+(\d+))?$/.exec(registers.get('hl') ?? '');
        const to = /^wBGPals1(?:\s+palette\s+(\w+))?$/.exec(registers.get('de') ?? '');
        const count = /^(\d+)\s+palettes$/.exec(registers.get('bc') ?? '');
        if (!from?.[1] || !to || !count) return undefined;
        copies.push({
          label: from[1],
          from: Number(from[2] ?? 0),
          to: to[1],
          count: Number(count[1]),
        });
        break;
      }
      case 'ret': {
        if (args.length > 0) return undefined;
        const caller = returns.pop();
        if (caller !== undefined) next = caller;
        else if (carry === undefined) return undefined;
        else return carry ? copies : [];
        break;
      }
      default:
        return undefined;
    }
  }
  return undefined;
}
