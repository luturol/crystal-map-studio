import type { Project } from '@crystal-map-studio/core';
import type { ArtworkOverrides } from '@crystal-map-studio/pokecrystal';
import { useMemo, useReducer } from 'react';

import {
  findUnsaved,
  NEW_HISTORY,
  reduceHistory,
  withEdits,
  type Unsaved,
} from './mapEdits';
import { tilesetOverrides } from './tilesetEdits';

const NOTHING_UNSAVED: Unsaved = { files: new Set(), maps: new Set() };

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
  const overrides = useMemo(
    (): ArtworkOverrides => ({
      ...colorOverrides,
      images: new Map(
        Array.from(edits.images, ([path, { current }]) => [path, current] as const),
      ),
    }),
    [colorOverrides, edits.images],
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
