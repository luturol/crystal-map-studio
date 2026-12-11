import type { Project } from '@crystal-map-studio/core';
import { ASSET_CATEGORIES, type Asset } from '@crystal-map-studio/pokecrystal';
import { Tree, type TreeNode } from '@crystal-map-studio/ui';
import { useState } from 'react';

import { ASSET_LABELS } from './Assets';
import type { Unsaved } from './mapEdits';
import type { WorkspaceId } from './workspaces';

const TREE_LABELS = { maps: 'Maps', tilesets: 'Tilesets', assets: 'Images' } as const;

/** `LAKE_OF_RAGE` becomes `Lake Of Rage`. */
const readable = (constant: string) =>
  constant
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');

function buildNodes(
  project: Project,
  assets: readonly Asset[],
  kind: 'maps' | 'tilesets' | 'assets',
  query: string,
  modified: Unsaved,
  newMaps: ReadonlySet<string>,
): TreeNode[] {
  const matches = (...names: string[]) =>
    names.some((name) => name.toLowerCase().includes(query));
  if (kind === 'tilesets') {
    return project.tilesets
      .filter(({ id, name }) => matches(id, name))
      .map(({ id, name, metatilesPath, collisionPath, paletteMapPath }) => ({
        id,
        label: name,
        ...([metatilesPath, collisionPath, paletteMapPath].some(
          (path) => path !== undefined && modified.files.has(path),
        ) && { note: 'edited' }),
      }));
  }
  if (kind === 'assets') {
    return ASSET_CATEGORIES.flatMap((category) => {
      const children = assets
        .filter(
          (asset) =>
            asset.category === category &&
            matches(asset.name, asset.path, ...asset.users),
        )
        .map(({ path, name, animationPaths }) => ({
          id: path,
          label: name,
          ...([path, animationPaths?.entrance, animationPaths?.idle].some(
            (one) => one !== undefined && modified.files.has(one),
          ) && { note: 'edited' }),
        }));
      return children.length > 0
        ? [{ id: `category:${category}`, label: ASSET_LABELS[category], children }]
        : [];
    });
  }
  return project.mapGroups.flatMap((group) => {
    const children = group.maps
      .filter(({ id, name }) => matches(id, name))
      .map(({ id, name }) => ({
        id,
        label: name,
        ...(newMaps.has(id)
          ? { note: 'new' }
          : modified.maps.has(id) && { note: 'edited' }),
      }));
    // Prefixed because a group and a map may share a name.
    return children.length > 0
      ? [{ id: `group:${group.id}`, label: readable(group.id), children }]
      : [];
  });
}

export interface ExplorerProps {
  readonly project: Project | undefined;
  readonly assets: readonly Asset[];
  readonly workspaceId: WorkspaceId;
  readonly selectedId: string | undefined;
  readonly modified: Unsaved;
  /** Maps that are not in the project's files yet. */
  readonly newMaps: ReadonlySet<string>;
  readonly onSelect: (id: string) => void;
}

export function Explorer({
  project,
  assets,
  workspaceId,
  selectedId,
  modified,
  newMaps,
  onSelect,
}: ExplorerProps) {
  const [filter, setFilter] = useState('');

  if (!project) return <p>No project open.</p>;
  if (workspaceId !== 'maps' && workspaceId !== 'tilesets' && workspaceId !== 'assets') {
    return <p>Nothing to list for this workspace yet.</p>;
  }
  const query = filter.trim().toLowerCase();
  const nodes = buildNodes(project, assets, workspaceId, query, modified, newMaps);
  return (
    <>
      <input
        className="cms-input"
        type="search"
        aria-label={`Filter ${workspaceId === 'assets' ? 'images' : workspaceId}`}
        placeholder="Filter"
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value);
        }}
      />
      {nodes.length === 0 ? (
        <p>No {workspaceId === 'assets' ? 'images' : workspaceId} match.</p>
      ) : (
        <Tree
          key={workspaceId}
          label={TREE_LABELS[workspaceId]}
          nodes={nodes}
          selectedId={selectedId}
          expandAll={query !== ''}
          onSelect={onSelect}
        />
      )}
    </>
  );
}
