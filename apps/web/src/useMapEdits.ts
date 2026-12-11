import type { Project } from '@crystal-map-studio/core';
import type { ArtworkOverrides } from '@crystal-map-studio/pokecrystal';
import { useMemo, useReducer } from 'react';

import {
  findUnsaved,
  NO_EDITS,
  NEW_HISTORY,
  reduceHistory,
  withEdits,
  type Edits,
  type Unsaved,
} from './mapEdits';
import { tilesetOverrides } from './tilesetEdits';

const NOTHING_UNSAVED: Unsaved = { files: new Set(), maps: new Set() };

/** The characters that look different from how the files have them. */
function changedSprites(
  source: Project | undefined,
  edits: Pick<Edits, 'newCharacters' | 'characterPalettes'>,
) {
  if (!source) return [];
  const added = new Set(edits.newCharacters.map(({ sprite }) => sprite.id));
  return withEdits(source, { ...NO_EDITS, ...edits }).sprites.filter(
    ({ id }) => added.has(id) || edits.characterPalettes.has(id),
  );
}

/** Edits, kept in memory until they are saved. */
export function useMapEdits(source: Project | undefined) {
  const [history, dispatch] = useReducer(reduceHistory, NEW_HISTORY);
  const { edits, past, future } = history;
  const project = useMemo(() => source && withEdits(source, edits), [source, edits]);
  const unsaved = useMemo(
    () => (source ? findUnsaved(source, edits) : NOTHING_UNSAVED),
    [source, edits],
  );
  // What colors depend on, apart from what else is drawn, which changes more often.
  const colorOverrides = useMemo(
    (): ArtworkOverrides => ({
      ...tilesetOverrides(edits.tilesets),
      images: new Map(),
      palettes: new Map(
        Array.from(edits.palettes, ([path, { current }]) => [path, current] as const),
      ),
    }),
    [edits.tilesets, edits.palettes],
  );
  const { images, newCharacters, characterPalettes } = edits;
  const overrides = useMemo(
    (): ArtworkOverrides => ({
      ...colorOverrides,
      sprites: new Map(
        changedSprites(source, { newCharacters, characterPalettes }).map((one) => [
          one.id,
          one,
        ]),
      ),
      images: new Map([
        ...newCharacters.map(({ sprite, image }) => [sprite.imagePath, image] as const),
        ...Array.from(images, ([path, { current }]) => [path, current] as const),
      ]),
    }),
    [colorOverrides, source, images, newCharacters, characterPalettes],
  );
  return {
    ...edits,
    edits,
    /** Files with the edits, for drawing. */
    overrides,
    colorOverrides,
    /** As the files have it. */
    source,
    /** With the edits. */
    project,
    unsaved,
    /** Where undoing or redoing would change something. */
    undoPlace: past.at(-1)?.place,
    redoPlace: future.at(-1)?.place,
    dispatch,
  };
}

export type MapEdits = ReturnType<typeof useMapEdits>;
