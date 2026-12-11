import {
  applyChanges,
  createBlockDocument,
  isModified,
  redo,
  undo,
  type BlockChanges,
  type BlockDocument,
} from '@crystal-map-studio/core';
import { useReducer } from 'react';

/** By block file, because maps that share one are edited together. */
type Documents = ReadonlyMap<string, BlockDocument>;

type Action =
  | {
      readonly type: 'apply';
      readonly path: string;
      readonly original: Uint8Array;
      readonly changes: BlockChanges;
      readonly stroke: number;
    }
  | { readonly type: 'undo' | 'redo'; readonly path: string }
  | { readonly type: 'reset' };

function reduce(documents: Documents, action: Action): Documents {
  if (action.type === 'reset') return new Map();
  const { path } = action;
  const current =
    documents.get(path) ??
    (action.type === 'apply' ? createBlockDocument(action.original) : undefined);
  if (!current) return documents;
  const next =
    action.type === 'apply'
      ? applyChanges(current, action.changes, action.stroke)
      : action.type === 'undo'
        ? undo(current)
        : redo(current);
  return next === current ? documents : new Map(documents).set(path, next);
}

/** Edits to block files, kept in memory. Saving them is planned for CMS 1.9. */
export function useMapEdits() {
  const [documents, dispatch] = useReducer(reduce, new Map());
  const modified: ReadonlySet<string> = new Set(
    Array.from(documents)
      .filter(([, document]) => isModified(document))
      .map(([path]) => path),
  );
  return { documents, modified, dispatch };
}

export type MapEdits = ReturnType<typeof useMapEdits>;
