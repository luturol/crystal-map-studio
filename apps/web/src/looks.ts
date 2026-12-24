import { readImages } from '@crystal-map-studio/assets';
import type { AnimationCommand, Color, PokemonVariant } from '@crystal-map-studio/core';
import {
  lookPaths,
  readLook,
  type Look,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useEffect, useState } from 'react';

import { replaceAnimation, replaceImage, replacePalette, type Edits } from './mapEdits';

export const MAX_LOOK_NAME = 40;

/** Something a look replaces, as the project's files have it. */
interface Target<T> {
  readonly path: string;
  readonly original: T;
}

/** What a look replaces. */
export interface LookTargets {
  readonly front: Target<Uint8Array>;
  readonly back: Target<Uint8Array> | undefined;
  readonly shiny: Target<readonly Color[]> | undefined;
  readonly entrance: Target<readonly AnimationCommand[]> | undefined;
  readonly idle: Target<readonly AnimationCommand[]> | undefined;
}

const drawing = async (png: Uint8Array | undefined) => {
  if (!png) return null;
  const [image] = await readImages([png], 'color');
  return image && { ...image, pixels: image.pixels.join('') };
};

/** Text that is the same for looks that the game would show the same. */
export async function describeLook(look: Look): Promise<string> {
  const { front, back, shiny, entrance, idle } = look;
  return JSON.stringify([
    await drawing(front),
    await drawing(back),
    shiny ?? null,
    entrance ?? null,
    idle ?? null,
  ]);
}

const isSameDrawing = async (a: Uint8Array, b: Uint8Array) =>
  JSON.stringify(await drawing(a)) === JSON.stringify(await drawing(b));

/** Prepares an edit that puts a look in the place of the current one. */
export async function prepareLook(
  look: Look,
  targets: LookTargets,
): Promise<(edits: Edits) => Edits> {
  const images: (readonly [Target<Uint8Array>, Uint8Array])[] = [];
  for (const [target, png] of [
    [targets.front, look.front],
    [targets.back, look.back],
  ] as const) {
    if (!target || !png) continue;
    // So that it is not an edit to go back to what the files have.
    const isOriginal = await isSameDrawing(target.original, png);
    images.push([target, isOriginal ? target.original : png]);
  }
  return (edits) => {
    let next = edits;
    for (const [{ path, original }, png] of images) {
      next = replaceImage(next, path, original, png);
    }
    const { shiny, entrance, idle } = targets;
    if (shiny && look.shiny) {
      next = replacePalette(next, shiny.path, shiny.original, look.shiny);
    }
    if (entrance && look.entrance) {
      next = replaceAnimation(next, entrance.path, entrance.original, look.entrance);
    }
    if (idle && look.idle) {
      next = replaceAnimation(next, idle.path, idle.original, look.idle);
    }
    return next;
  };
}

export interface ShownVariant {
  readonly variant: PokemonVariant;
  /** Absent if it could not be read. */
  readonly look: Look | undefined;
  readonly description: string | undefined;
}

/** Reads the looks of a Pokémon. `undefined` until they are known. */
export function useVariants(
  files: ProjectFiles,
  variants: readonly PokemonVariant[],
  added: Edits['newVariants'],
): readonly ShownVariant[] | undefined {
  const [shown, setShown] = useState<readonly ShownVariant[]>();
  useEffect(() => {
    let current = true;
    const load = (variant: PokemonVariant) => {
      const own = added.find(
        ({ folder, id }) => folder === variant.folder && id === variant.id,
      );
      return own ? Promise.resolve(own.look) : readLook(files, variant);
    };
    const describe = async (variant: PokemonVariant): Promise<ShownVariant> => {
      try {
        const look = await load(variant);
        return { variant, look, description: look && (await describeLook(look)) };
      } catch {
        return { variant, look: undefined, description: undefined };
      }
    };
    Promise.all(variants.map(describe)).then(
      (list) => {
        if (current) setShown(list);
      },
      (error: unknown) => {
        console.error(error);
      },
    );
    return () => {
      current = false;
    };
  }, [files, variants, added]);
  return shown;
}

/** Describes a look, once it is known. */
export function useDescription(look: Look | undefined): string | undefined {
  const [found, setFound] = useState<{ look: Look; text: string }>();
  useEffect(() => {
    if (!look) return;
    let current = true;
    describeLook(look).then(
      (text) => {
        if (current) setFound({ look, text });
      },
      () => undefined, // An image that cannot be read is reported on its own.
    );
    return () => {
      current = false;
    };
  }, [look]);
  return found && found.look === look ? found.text : undefined;
}

/** Why a look cannot have a name, or `undefined` if it can. */
export function lookNameProblem(
  name: string,
  variants: readonly PokemonVariant[],
): string | undefined {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give it a name.';
  if (trimmed.length > MAX_LOOK_NAME) {
    return `The name can have at most ${MAX_LOOK_NAME} letters.`;
  }
  const isTaken = variants.some(
    (one) => one.name.toLowerCase() === trimmed.toLowerCase(),
  );
  return isTaken ? 'It already has a look with this name.' : undefined;
}

/** A name that no look has yet. */
export function unusedName(base: string, variants: readonly PokemonVariant[]): string {
  let name = base.slice(0, MAX_LOOK_NAME - 4);
  for (let count = 2; lookNameProblem(name, variants) !== undefined; count++) {
    name = `${base.slice(0, MAX_LOOK_NAME - 4)} ${count}`;
  }
  return name;
}

/** A folder name that is not among those taken. */
function unusedId(name: string, taken: readonly string[]): string {
  const base =
    name
      .normalize('NFD')
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'look';
  let id = base;
  for (let count = 2; taken.includes(id); count++) id = `${base}_${count}`;
  return id;
}

/**
 * A folder name that nothing has yet, not even something that was removed: its files stay,
 * though no list has them any more.
 */
export async function freeId(
  name: string,
  taken: readonly string[],
  files: ProjectFiles,
  pathsOf: (id: string) => readonly string[],
): Promise<string> {
  const used = [...taken];
  for (;;) {
    const id = unusedId(name, used);
    const found = await Promise.all(pathsOf(id).map((path) => files.read(path)));
    if (found.every((bytes) => bytes === undefined)) return id;
    used.push(id);
  }
}

/** The same, for a look of a Pokémon. */
export const freeLookId = (
  name: string,
  folder: string,
  known: readonly PokemonVariant[],
  files: ProjectFiles,
): Promise<string> =>
  freeId(
    name,
    known.filter((one) => one.folder === folder).map(({ id }) => id),
    files,
    (id) => lookPaths({ folder, id, name }),
  );
