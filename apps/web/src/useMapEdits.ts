import type { Project } from '@crystal-map-studio/core';
import { useMemo, useReducer } from 'react';

import {
  findUnsaved,
  NEW_HISTORY,
  reduceHistory,
  withEdits,
  type Unsaved,
} from './mapEdits';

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
  return {
    ...edits,
    /** As the files have it. */
    source,
    /** With the edits. */
    project,
    unsaved,
    /** The maps where undoing or redoing would change something. */
    undoMapId: past.at(-1)?.mapId,
    redoMapId: future.at(-1)?.mapId,
    dispatch,
  };
}

export type MapEdits = ReturnType<typeof useMapEdits>;
