import type { Project } from '@crystal-map-studio/core';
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

/** Edits, kept in memory. Saving them is planned for CMS 1.9. */
export function useMapEdits(source: Project | undefined) {
  const [history, dispatch] = useReducer(reduceHistory, NEW_HISTORY);
  const { edits, past, future } = history;
  const project = useMemo(() => source && withEdits(source, edits), [source, edits]);
  const unsaved = useMemo(
    () => (source ? findUnsaved(source, edits) : NOTHING_UNSAVED),
    [source, edits],
  );
  const overrides = useMemo(() => tilesetOverrides(edits.tilesets), [edits.tilesets]);
  return {
    ...edits,
    /** Tileset files with the edits, for drawing. */
    overrides,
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
