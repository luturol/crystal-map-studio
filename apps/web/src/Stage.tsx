import type { GameMap, Project, Tileset } from '@crystal-map-studio/core';
import type { ArtworkLoader } from '@crystal-map-studio/pokecrystal';
import { useState } from 'react';

import { MapView } from './MapView';
import { DEFAULT_MAP_VIEW } from './mapViewOptions';
import type { MapEdits } from './useMapEdits';
import type { Workspace } from './workspaces';

export interface StageProps {
  readonly workspace: Workspace;
  readonly project: Project | undefined;
  readonly artwork: ArtworkLoader | undefined;
  readonly edits: MapEdits;
  readonly map: GameMap | undefined;
  /** The same map before any resizing. */
  readonly sourceMap: GameMap | undefined;
  readonly tileset: Tileset | undefined;
  readonly loading: boolean;
  readonly error: string | undefined;
  readonly onOpenMap: (id: string) => void;
  readonly onOpenProject: () => void;
  readonly onDismissError: () => void;
}

function StageContent({
  workspace,
  project,
  tileset,
  loading,
  error,
  onOpenProject,
  onDismissError,
}: StageProps) {
  if (loading) {
    return (
      <>
        <h2>Opening project</h2>
        <p>Reading maps and tilesets…</p>
      </>
    );
  }
  if (error !== undefined) {
    return (
      <>
        <h2>Project not opened</h2>
        <p className="screen-error">{error}</p>
        <button type="button" className="cms-button" onClick={onOpenProject}>
          Open another folder…
        </button>
        {project && (
          <button type="button" className="cms-link" onClick={onDismissError}>
            Back to {project.name}
          </button>
        )}
      </>
    );
  }
  if (!project) {
    return (
      <>
        <h2>Open a project</h2>
        <p>
          Choose the folder of a pokecrystal project to browse its maps and tilesets. Its
          files stay on this computer, and nothing is changed.
        </p>
        <button type="button" className="cms-button" onClick={onOpenProject}>
          Open project folder…
        </button>
      </>
    );
  }
  if (tileset) {
    return (
      <>
        <h2>{tileset.name}</h2>
        <p>{tileset.metatileCount} metatiles</p>
        <p className="screen-phase">
          Tilesets cannot be edited yet. Planned for {workspace.phase}.
        </p>
      </>
    );
  }
  if (workspace.id === 'maps' || workspace.id === 'tilesets') {
    return (
      <>
        <h2>{workspace.label}</h2>
        <p>Choose one from the project explorer to see its details.</p>
      </>
    );
  }
  return (
    <>
      <h2>{workspace.label}</h2>
      <p>{workspace.summary}</p>
      <p className="screen-phase">Not available yet. Planned for {workspace.phase}.</p>
    </>
  );
}

export function Stage(props: StageProps) {
  // Kept here so that it survives choosing another map.
  const [view, setView] = useState(DEFAULT_MAP_VIEW);
  const { workspace, project, artwork, edits, map, sourceMap, loading, error } = props;
  const drawn = !loading && error === undefined && artwork && map;
  return (
    <div
      className={drawn ? 'stage stage-map' : 'stage'}
      id="workspace"
      role="tabpanel"
      aria-labelledby={`tab-${workspace.id}`}
      tabIndex={0}
    >
      {drawn ? (
        <MapView
          key={map.id}
          map={map}
          group={
            (project?.mapGroups.findIndex(({ maps }) =>
              maps.some(({ id }) => id === map.id),
            ) ?? -1) + 1
          }
          source={sourceMap ?? map}
          sharedWith={
            project?.mapGroups
              .flatMap(({ maps }) => maps)
              .filter(
                ({ id, blocksPath }) => blocksPath === map.blocksPath && id !== map.id,
              ).length ?? 0
          }
          artwork={artwork}
          edits={edits}
          onOpenMap={props.onOpenMap}
          view={view}
          onViewChange={setView}
        />
      ) : (
        // One Game Boy Color screen: 160×144 px at 3×, on a 32 px block grid.
        <div className="screen">
          <StageContent {...props} />
        </div>
      )}
    </div>
  );
}
