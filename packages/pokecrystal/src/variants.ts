import type { AnimationCommand, Color, PokemonVariant } from '@crystal-map-studio/core';

import { readAnimation, writeAnimation } from './animations';
import { AsmDocument } from './asm';
import type { ProjectFiles } from './files';
import { readColors } from './palettes';

/**
 * Looks are kept outside `gfx`, so that building does not notice them. The list is in a
 * file, because folders cannot be listed.
 */
export const VARIANTS_PATH = 'variants/pokemon.json';

/** Everything that makes a Pokémon look as it does. Some have no more than a front. */
export interface Look {
  /** PNGs. */
  readonly front: Uint8Array;
  readonly back?: Uint8Array;
  readonly shiny?: readonly Color[];
  readonly entrance?: readonly AnimationCommand[];
  readonly idle?: readonly AnimationCommand[];
}

const FILES = {
  front: 'front.png',
  back: 'back.png',
  shiny: 'shiny.pal',
  entrance: 'anim.asm',
  idle: 'anim_idle.asm',
} as const;

const pathOf = ({ folder, id }: PokemonVariant, file: keyof typeof FILES) =>
  `variants/pokemon/${folder}/${id}/${FILES[file]}`;

/** Every file that a look can have. */
export const lookPaths = (variant: PokemonVariant): string[] =>
  (Object.keys(FILES) as (keyof typeof FILES)[]).map((file) => pathOf(variant, file));

export const isSameVariant = (a: PokemonVariant, b: PokemonVariant): boolean =>
  a.folder === b.folder && a.id === b.id;

const PLAIN = /^[a-z0-9_]+$/;

function isVariant(value: unknown): value is PokemonVariant {
  if (typeof value !== 'object' || value === null) return false;
  const { folder, id, name } = value as Record<string, unknown>;
  // They become parts of paths.
  const isPlain = (part: unknown) => typeof part === 'string' && PLAIN.test(part);
  return isPlain(folder) && isPlain(id) && typeof name === 'string';
}

/** Reads the list of looks. `undefined` if there is one that is not understood. */
export async function loadVariants(
  files: ProjectFiles,
): Promise<readonly PokemonVariant[] | undefined> {
  const bytes = await files.read(VARIANTS_PATH);
  if (!bytes) return [];
  try {
    const content: unknown = JSON.parse(new TextDecoder().decode(bytes));
    const { version, variants } = content as Record<string, unknown>;
    if (version !== 1 || !Array.isArray(variants) || !variants.every(isVariant)) {
      return undefined;
    }
    return variants.map(({ folder, id, name }) => ({ folder, id, name }));
  } catch {
    return undefined;
  }
}

const encode = (text: string) => new TextEncoder().encode(text);

export const writeVariants = (variants: readonly PokemonVariant[]): Uint8Array =>
  encode(
    `${JSON.stringify(
      {
        version: 1,
        variants: variants.map(({ folder, id, name }) => ({ folder, id, name })),
      },
      null,
      2,
    )}\n`,
  );

/** The files of a look, by path. */
export function lookFiles(variant: PokemonVariant, look: Look): [string, Uint8Array][] {
  const { front, back, shiny, entrance, idle } = look;
  const contents: [keyof typeof FILES, Uint8Array | undefined][] = [
    ['front', front],
    ['back', back],
    [
      'shiny',
      shiny &&
        encode(
          `\n${shiny
            .map((color) => {
              const parts = color.map((channel) => String(channel >> 3).padStart(2, '0'));
              return `\tRGB ${parts.join(', ')}\n`;
            })
            .join('')}`,
        ),
    ],
    ['entrance', entrance && encode(writeAnimation(entrance))],
    ['idle', idle && encode(writeAnimation(idle))],
  ];
  return contents.flatMap(([file, bytes]) =>
    bytes ? [[pathOf(variant, file), bytes] as [string, Uint8Array]] : [],
  );
}

/** Reads a look, or `undefined` if its files are not all there. */
export async function readLook(
  files: ProjectFiles,
  variant: PokemonVariant,
): Promise<Look | undefined> {
  const read = (file: keyof typeof FILES) => files.read(pathOf(variant, file));
  const [front, back, shiny, entrance, idle] = await Promise.all([
    read('front'),
    read('back'),
    read('shiny'),
    read('entrance'),
    read('idle'),
  ]);
  if (!front) return undefined;
  const commands = (bytes: Uint8Array | undefined) =>
    bytes && readAnimation(AsmDocument.fromBytes(bytes));
  const first = commands(entrance);
  const second = commands(idle);
  if ((entrance && !first) || (idle && !second)) return undefined;
  return {
    front,
    ...(back && { back }),
    ...(shiny && { shiny: readColors(AsmDocument.fromBytes(shiny)) }),
    ...(first && { entrance: first }),
    ...(second && { idle: second }),
  };
}
