import { encodePng, prepareImage, describeImage } from '@crystal-map-studio/assets';
import {
  LIBRARY_KINDS,
  librarySizeProblem,
  type LibraryItem,
  type LibraryKind,
} from '@crystal-map-studio/core';
import { libraryPaths, type ProjectFiles } from '@crystal-map-studio/pokecrystal';

import type { Edits, NewLibraryItem } from './mapEdits';
import { freeId } from './looks';

const GRAYS = [
  [255, 255, 255],
  [170, 170, 170],
  [85, 85, 85],
  [0, 0, 0],
] as const;

/** What an animation of one frame is written as, until there is more. */
const STILL_ANIMATION = new TextEncoder().encode('\tframe 0, 08\n\tendanim\n');

export const MAX_LIBRARY_NAME = 40;

export function libraryNameProblem(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give it a name.';
  if (trimmed.length > MAX_LIBRARY_NAME) {
    return `The name can have at most ${MAX_LIBRARY_NAME} letters.`;
  }
  return undefined;
}

/** A white picture of a kind. */
export async function blankImage(
  kind: LibraryKind,
  width: number,
  frames: number,
): Promise<Uint8Array> {
  const rules = LIBRARY_KINDS[kind];
  const height = kind === 'pokemon-front' ? width * frames : rules.height * rules.frames;
  const size =
    kind === 'pokemon-front' ? { width, height } : { width: rules.width, height };
  const pixels = new Uint8Array(size.width * size.height);
  return encodePng({
    ...size,
    pixels,
    ...(rules.colors === 'color' && {
      palette: GRAYS.map((color) => [...color] as const),
    }),
  });
}

/**
 * Makes a PNG that suits a kind from one that a person chose.
 *
 * @throws Error with a message for the user if it does not.
 */
export async function importImage(
  kind: LibraryKind,
  bytes: Uint8Array,
): Promise<Uint8Array> {
  const { width, height } = await describeImage(bytes).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`The image cannot be read: ${reason}.`);
  });
  const problem = librarySizeProblem(kind, width, height);
  if (problem !== undefined) throw new Error(problem);
  return prepareImage(bytes, { width, height, colors: LIBRARY_KINDS[kind].colors });
}

/** Prepares a new item, with its files. */
export async function makeLibraryItem(
  edits: Edits,
  files: ProjectFiles,
  taken: readonly string[],
  details: Omit<LibraryItem, 'id'>,
  image: Uint8Array,
): Promise<NewLibraryItem> {
  const id = await freeId(
    details.name,
    [...taken, ...edits.newLibraryItems.map(({ item }) => item.id)],
    files,
    (one) => {
      // Whatever its kind, since what was there may have had another.
      const { image: picture, animations } = libraryPaths({
        id: one,
        kind: 'pokemon-front',
      });
      return [picture, ...Object.values(animations ?? {})];
    },
  );
  const item = {
    ...details,
    id,
    name: details.name.trim(),
    folder: details.folder.trim(),
  };
  const { image: imagePath, animations } = libraryPaths(item);
  const contents = new Map<string, Uint8Array>([[imagePath, image]]);
  if (animations) {
    contents.set(animations.entrance, STILL_ANIMATION);
    contents.set(animations.idle, STILL_ANIMATION);
  }
  return { item, files: contents };
}
