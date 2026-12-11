import {
  applyChanges,
  createBlockDocument,
  isModified,
  redo,
  resize,
  undo,
  type BlockChanges,
  type BlockDocument,
  type GameMap,
  type Margins,
  type Project,
  type Size,
} from '@crystal-map-studio/core';
import { useReducer } from 'react';

export interface NewMap {
  readonly groupId: string;
  readonly map: GameMap;
  readonly blocks: Uint8Array;
}

interface State {
  /** By block file, because maps that share one are edited together. */
  readonly documents: ReadonlyMap<string, BlockDocument>;
  readonly newMaps: readonly NewMap[];
}

interface Target {
  readonly path: string;
  /** Used if this is the file's first edit. */
  readonly original: Uint8Array;
  readonly size: Size;
}

type Action =
  | (Target & {
      readonly type: 'apply';
      readonly changes: BlockChanges;
      readonly stroke: number;
    })
  | (Target & {
      readonly type: 'resize';
      readonly margins: Margins;
      readonly fill: number;
    })
  | { readonly type: 'undo' | 'redo'; readonly path: string }
  | { readonly type: 'create'; readonly newMap: NewMap }
  | { readonly type: 'remove'; readonly path: string }
  | { readonly type: 'reset' };

const EMPTY: State = { documents: new Map(), newMaps: [] };

function edit(document: BlockDocument, action: Action): BlockDocument {
  switch (action.type) {
    case 'apply':
      return applyChanges(document, action.changes, action.stroke);
    case 'resize':
      return resize(document, action.margins, action.fill);
    case 'undo':
      return undo(document);
    case 'redo':
      return redo(document);
    default:
      return document;
  }
}

function reduce(state: State, action: Action): State {
  const { documents, newMaps } = state;
  if (action.type === 'reset') return EMPTY;
  if (action.type === 'create') {
    const { map, blocks } = action.newMap;
    return {
      documents: new Map(documents).set(
        map.blocksPath,
        createBlockDocument(blocks, { width: map.width, height: map.height }),
      ),
      newMaps: [...newMaps, action.newMap],
    };
  }
  const { path } = action;
  if (action.type === 'remove') {
    const rest = new Map(documents);
    rest.delete(path);
    return {
      documents: rest,
      newMaps: newMaps.filter(({ map }) => map.blocksPath !== path),
    };
  }
  const current =
    documents.get(path) ??
    ('original' in action
      ? createBlockDocument(action.original, action.size)
      : undefined);
  if (!current) return state;
  const next = edit(current, action);
  return next === current
    ? state
    : { ...state, documents: new Map(documents).set(path, next) };
}

/** Edits to maps, kept in memory. Saving them is planned for CMS 1.9. */
export function useMapEdits() {
  const [state, dispatch] = useReducer(reduce, EMPTY);
  const { documents, newMaps } = state;
  const unsaved: ReadonlySet<string> = new Set([
    ...newMaps.map(({ map }) => map.blocksPath),
    ...Array.from(documents)
      .filter(([, document]) => isModified(document))
      .map(([path]) => path),
  ]);
  return { documents, newMaps, unsaved, dispatch };
}

export type MapEdits = ReturnType<typeof useMapEdits>;

/** The project as it would be with the edits: with new maps and sizes. */
export function withEdits(
  project: Project,
  { documents, newMaps }: Pick<MapEdits, 'documents' | 'newMaps'>,
): Project {
  const resized = (map: GameMap): GameMap => {
    const document = documents.get(map.blocksPath);
    // Maps of different sizes can share a file, but then it is never resized.
    if (!document || document.size === document.originalSize) return map;
    return { ...map, width: document.size.width, height: document.size.height };
  };
  return {
    ...project,
    mapGroups: project.mapGroups.map(({ id, maps }) => ({
      id,
      maps: [
        ...maps,
        ...newMaps.filter(({ groupId }) => groupId === id).map(({ map }) => map),
      ].map(resized),
    })),
  };
}
