import type { GameMap, Project, Tileset } from '@crystal-map-studio/core';
import type {
  ArtworkLoader,
  Asset,
  AssetCategory,
  ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useState } from 'react';

import { TilesetStudio } from './TilesetStudio';
import { LibraryStudio } from './LibraryStudio';
import { listPokemon } from './pokemon';
import { PokemonStudio } from './PokemonStudio';
import { TrainerStudio } from './TrainerStudio';
import { CharacterStudio } from './CharacterStudio';
import { AssetGallery } from './Assets';
import { AssetView } from './AssetView';
import { PaletteView } from './PaletteView';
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
  readonly files: ProjectFiles | undefined;
  readonly assets: readonly Asset[];
  readonly asset: Asset | undefined;
  readonly characterId: string | undefined;
  readonly onSelectCharacter: (id: string | undefined) => void;
  readonly onOpenTileset: (id: string | undefined) => void;
  readonly onOpenCharacter: (id: string) => void;
  readonly onOpenTrainer: (id: string) => void;
  readonly libraryId: string | undefined;
  readonly onSelectLibrary: (id: string | undefined) => void;
  readonly onOpenPokemon: (folder: string) => void;
  readonly pokemonFolder: string | undefined;
  readonly onSelectPokemon: (folder: string | undefined) => void;
  readonly trainerId: string | undefined;
  readonly onSelectTrainer: (id: string | undefined) => void;
  readonly onOpenAsset: (path: string | undefined) => void;
  readonly loading: boolean;
  readonly error: string | undefined;
  readonly onOpenMap: (id: string) => void;
  readonly onOpenProject: () => void;
  readonly onDismissError: () => void;
}

function StageContent({
  workspace,
  project,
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
  return (
    <>
      <h2>{workspace.label}</h2>
      <p>Choose one from the project explorer to see its details.</p>
    </>
  );
}

export function Stage(props: StageProps) {
  // Kept here so that it survives choosing another map.
  const [view, setView] = useState(DEFAULT_MAP_VIEW);
  const [assetCategory, setAssetCategory] = useState<AssetCategory>('characters');
  const { workspace, project, artwork, edits, map, sourceMap, loading, error } = props;
  const ready = !loading && error === undefined ? artwork : undefined;
  const drawn = ready !== undefined && map !== undefined;
  const studio = ready && project && props.files ? props.tileset : undefined;
  const gallery = ready && project && workspace.id === 'assets' && props.files;
  const characters =
    ready && project && workspace.id === 'characters' ? props.files : undefined;
  const trainers =
    ready && project && workspace.id === 'trainers' ? props.files : undefined;
  const libraryFiles =
    ready && project && workspace.id === 'library' ? props.files : undefined;
  const pokemonFiles =
    ready && project && workspace.id === 'pokemon' ? props.files : undefined;
  const closeAsset = () => {
    if (props.asset) setAssetCategory(props.asset.category);
    props.onOpenAsset(undefined);
  };
  return (
    <div
      className={
        drawn ||
        studio ||
        gallery ||
        characters ||
        trainers ||
        pokemonFiles ||
        libraryFiles
          ? 'stage stage-map'
          : 'stage'
      }
      id="workspace"
      role="tabpanel"
      aria-labelledby={`tab-${workspace.id}`}
      tabIndex={0}
    >
      {ready && map ? (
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
          artwork={ready}
          edits={edits}
          files={props.files}
          onOpenMap={props.onOpenMap}
          onOpenTileset={props.onOpenTileset}
          onOpenCharacter={props.onOpenCharacter}
          onOpenTrainer={props.onOpenTrainer}
          view={view}
          onViewChange={setView}
        />
      ) : ready && project && studio && props.files ? (
        <TilesetStudio
          key={studio.id}
          tileset={studio}
          project={project}
          loader={ready}
          edits={edits}
          view={view}
          onViewChange={setView}
          files={props.files}
          onOpenMap={props.onOpenMap}
          onOpenAsset={props.onOpenAsset}
          onOpenTileset={props.onOpenTileset}
        />
      ) : ready && project && edits.source && characters ? (
        <CharacterStudio
          project={project}
          source={edits.source}
          loader={ready}
          files={characters}
          assets={props.assets}
          edits={edits}
          selectedId={props.characterId}
          onSelect={props.onSelectCharacter}
          onOpenAsset={props.onOpenAsset}
          onOpenMap={props.onOpenMap}
        />
      ) : ready && project && edits.source && trainers ? (
        <TrainerStudio
          project={project}
          source={edits.source}
          files={trainers}
          assets={props.assets}
          edits={edits}
          selectedId={props.trainerId}
          onSelect={props.onSelectTrainer}
          onOpenAsset={props.onOpenAsset}
          onOpenMap={props.onOpenMap}
        />
      ) : ready && project && edits.source && libraryFiles ? (
        <LibraryStudio
          project={project}
          source={edits.source}
          loader={ready}
          files={libraryFiles}
          assets={props.assets}
          edits={edits}
          selectedId={props.libraryId}
          onSelect={props.onSelectLibrary}
          onOpenMap={props.onOpenMap}
          onOpenAsset={props.onOpenAsset}
          onOpenCharacter={props.onOpenCharacter}
          onOpenTrainer={props.onOpenTrainer}
          onOpenPokemon={props.onOpenPokemon}
        />
      ) : ready && project && edits.source && pokemonFiles ? (
        <PokemonStudio
          project={project}
          source={edits.source}
          files={pokemonFiles}
          assets={props.assets}
          pokemon={listPokemon(props.assets)}
          edits={edits}
          selectedFolder={props.pokemonFolder}
          onSelect={props.onSelectPokemon}
          onOpenAsset={props.onOpenAsset}
        />
      ) : ready && project && gallery ? (
        props.asset ? (
          props.asset.colors === 'palette' ? (
            <PaletteView
              key={props.asset.path}
              asset={props.asset}
              files={gallery}
              edits={edits}
              onBack={closeAsset}
            />
          ) : (
            <AssetView
              key={props.asset.path}
              asset={props.asset}
              assets={props.assets}
              project={project}
              loader={ready}
              files={gallery}
              edits={edits}
              onOpenMap={props.onOpenMap}
              onOpenAsset={props.onOpenAsset}
              onBack={closeAsset}
            />
          )
        ) : (
          <AssetGallery
            assets={props.assets}
            files={gallery}
            edits={edits}
            category={assetCategory}
            onCategoryChange={setAssetCategory}
            onOpen={props.onOpenAsset}
          />
        )
      ) : (
        // One Game Boy Color screen: 160×144 px at 3×, on a 32 px block grid.
        <div className="screen">
          <StageContent {...props} />
        </div>
      )}
    </div>
  );
}
