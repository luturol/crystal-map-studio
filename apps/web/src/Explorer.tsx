import type { Project } from '@crystal-map-studio/core';
import { ASSET_CATEGORIES, type Asset } from '@crystal-map-studio/pokecrystal';
import { Tree, type TreeNode } from '@crystal-map-studio/ui';
import { useState } from 'react';

import { ASSET_LABELS } from './Assets';
import { isPokemonEdited, listPokemon } from './pokemon';
import { readable } from './format';
import { type Edits, type Unsaved } from './mapEdits';
import type { WorkspaceId } from './workspaces';

const TREE_LABELS = {
  maps: 'Maps',
  tilesets: 'Tilesets',
  assets: 'Images',
  characters: 'Characters',
  trainers: 'Trainers',
  pokemon: 'Pokémon',
  library: 'Library',
} as const;

function buildNodes(
  project: Project,
  assets: readonly Asset[],
  kind:
    'maps' | 'tilesets' | 'assets' | 'characters' | 'trainers' | 'pokemon' | 'library',
  query: string,
  modified: Unsaved,
  edits: Edits,
): TreeNode[] {
  const newMaps = new Set(edits.newMaps.map(({ map }) => map.id));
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
  if (kind === 'library') {
    const items = (project.library ?? []).filter(({ name, folder }) =>
      matches(name, folder),
    );
    const folders = [...new Set(items.map(({ folder }) => folder || 'No folder'))];
    return folders.toSorted().map((folder) => ({
      id: `folder:${folder}`,
      label: folder,
      children: items
        .filter((item) => (item.folder || 'No folder') === folder)
        .map(({ id, name }) => {
          const isNew = edits.newLibraryItems.some(({ item }) => item.id === id);
          const isEdited =
            edits.libraryNames.has(id) || modified.files.has(`library/${id}/image.png`);
          return {
            id,
            label: name,
            ...(isNew ? { note: 'new' } : isEdited && { note: 'edited' }),
          };
        }),
    }));
  }
  if (kind === 'pokemon') {
    return listPokemon(assets)
      .filter(({ name, species }) => matches(name, species ?? ''))
      .map((one) => ({
        id: one.folder,
        label: one.name,
        ...(isPokemonEdited(one, edits) && { note: 'edited' }),
      }));
  }
  if (kind === 'trainers') {
    return project.trainers
      .filter(({ id, name, trainers }) =>
        matches(id, readable(id), name ?? '', ...trainers),
      )
      .map(({ id, imagePath }) => ({
        id,
        label: readable(id),
        ...((edits.trainerNames.has(id) ||
          edits.trainerPictures.has(id) ||
          modified.files.has(imagePath ?? '')) && { note: 'edited' }),
      }));
  }
  if (kind === 'characters') {
    const added = new Set(edits.newCharacters.map(({ sprite }) => sprite.id));
    const sprites = project.sprites
      .filter(({ id }) => matches(id, readable(id)))
      .map(({ id, imagePath }) => ({
        id,
        label: readable(id.replace(/^SPRITE_/, '')),
        ...(added.has(id)
          ? { note: 'new' }
          : (edits.characterPalettes.has(id) || modified.files.has(imagePath ?? '')) && {
              note: 'edited',
            }),
      }));
    const groups = project.mapGroups
      .filter(({ id, outdoorSprites }) => outdoorSprites && matches(id, readable(id)))
      .map(({ id, outdoorLabel }) => ({
        id,
        label: readable(id),
        ...(edits.outdoorSprites.has(outdoorLabel ?? '') && { note: 'edited' }),
      }));
    return [
      { id: 'list:characters', label: 'Characters', children: sprites },
      { id: 'list:outdoors', label: 'Towns and routes', children: groups },
    ].filter(({ children }) => children.length > 0);
  }
  if (kind === 'assets') {
    return ASSET_CATEGORIES.flatMap((category) => {
      const children = assets
        .filter(
          (asset) =>
            asset.category === category &&
            !asset.isLibrary &&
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
  readonly edits: Edits;
  readonly onSelect: (id: string) => void;
}

export function Explorer({
  project,
  assets,
  workspaceId,
  selectedId,
  modified,
  edits,
  onSelect,
}: ExplorerProps) {
  const [filter, setFilter] = useState('');

  if (!project) return <p>No project open.</p>;
  const query = filter.trim().toLowerCase();
  const nodes = buildNodes(project, assets, workspaceId, query, modified, edits);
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
