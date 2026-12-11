import type { Project } from '@crystal-map-studio/core';
import { Tree, type TreeNode } from '@crystal-map-studio/ui';
import { useState } from 'react';

import type { WorkspaceId } from './workspaces';

/** `LAKE_OF_RAGE` becomes `Lake Of Rage`. */
const readable = (constant: string) =>
  constant
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');

function buildNodes(
  project: Project,
  kind: 'maps' | 'tilesets',
  query: string,
): TreeNode[] {
  const matches = (...names: string[]) =>
    names.some((name) => name.toLowerCase().includes(query));
  if (kind === 'tilesets') {
    return project.tilesets
      .filter(({ id, name }) => matches(id, name))
      .map(({ id, name }) => ({ id, label: name }));
  }
  return project.mapGroups.flatMap((group) => {
    const children = group.maps
      .filter(({ id, name }) => matches(id, name))
      .map(({ id, name }) => ({ id, label: name }));
    // Prefixed because a group and a map may share a name.
    return children.length > 0
      ? [{ id: `group:${group.id}`, label: readable(group.id), children }]
      : [];
  });
}

export interface ExplorerProps {
  readonly project: Project | undefined;
  readonly workspaceId: WorkspaceId;
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string) => void;
}

export function Explorer({ project, workspaceId, selectedId, onSelect }: ExplorerProps) {
  const [filter, setFilter] = useState('');

  if (!project) return <p>No project open.</p>;
  if (workspaceId !== 'maps' && workspaceId !== 'tilesets') {
    return <p>Nothing to list for this workspace yet.</p>;
  }
  const query = filter.trim().toLowerCase();
  const nodes = buildNodes(project, workspaceId, query);
  return (
    <>
      <input
        className="cms-input"
        type="search"
        aria-label={`Filter ${workspaceId}`}
        placeholder="Filter"
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value);
        }}
      />
      {nodes.length === 0 ? (
        <p>No {workspaceId} match.</p>
      ) : (
        <Tree
          key={workspaceId}
          label={workspaceId === 'maps' ? 'Maps' : 'Tilesets'}
          nodes={nodes}
          selectedId={selectedId}
          expandAll={query !== ''}
          onSelect={onSelect}
        />
      )}
    </>
  );
}
