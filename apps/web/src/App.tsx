import {
  createArtworkLoader,
  libraryAsset,
  parseNumber,
} from '@crystal-map-studio/pokecrystal';

const CHARACTER_PALETTES = 'gfx/overworld/npc_sprites.pal';
import {
  ConfirmDialog,
  MenuBar,
  Panel,
  ResizeHandle,
  Tabs,
  type Menu,
} from '@crystal-map-studio/ui';
import { useEffect, useMemo, useState } from 'react';

import { useAssets } from './Assets';
import { BuildDialog } from './BuildDialog';
import { listChanges } from './changes';
import { ChangesDialog } from './ChangesDialog';
import { withCharacters, withNewImages, withPictures, withTilesets } from './newImages';
import { withTilesetFiles } from './newTilesets';
import { Explorer } from './Explorer';
import { Inspector } from './Inspector';
import { detectFolderAccess } from './platform/capabilities';
import {
  DEFAULT_PREFERENCES,
  PANEL_LIMITS,
  THEMES,
  type PanelId,
  type Preferences,
} from './platform/preferences';
import { chooseProjectFolder, type ProjectFolder } from './platform/projectFolder';
import { shortcutLabel, useShortcuts } from './shortcuts';
import { NewMapDialog } from './NewMapDialog';
import { ResizeMapDialog } from './ResizeMapDialog';
import { SaveDialog } from './SaveDialog';
import { Stage } from './Stage';
import { usePreferences } from './usePreferences';
import {
  allMaps,
  createMap,
  NO_EDITS,
  removeMap,
  resizeMaps,
  withEdits,
  type Place,
} from './mapEdits';
import { useMapEdits } from './useMapEdits';
import { useProject } from './useProject';
import { Validation } from './Validation';
import { WORKSPACES, type WorkspaceId } from './workspaces';

const PANEL_LABELS: Readonly<Record<PanelId, string>> = {
  explorer: 'Project explorer',
  inspector: 'Inspector',
  validation: 'Validation',
};

const THEME_LABELS = {
  system: 'Match system theme',
  light: 'Light theme',
  dark: 'Dark theme',
} as const;

const REPOSITORY = 'https://github.com/luturol/crystal-map-studio';

const openLink = (url: string) => {
  window.open(url, '_blank', 'noopener');
};

export interface AppProps {
  readonly initialPreferences?: Preferences;
  readonly onPreferencesChange?: (preferences: Preferences) => void;
  readonly chooseFolder?: () => Promise<ProjectFolder | undefined>;
}

export function App({
  initialPreferences = DEFAULT_PREFERENCES,
  onPreferencesChange,
  chooseFolder = chooseProjectFolder,
}: AppProps) {
  const [workspaceId, setWorkspaceId] = useState<WorkspaceId>('maps');
  const { preferences, setTheme, togglePanel, resizePanel } = usePreferences(
    initialPreferences,
    onPreferencesChange,
  );
  const {
    project: source,
    artwork,
    files,
    folder,
    loading,
    error,
    open,
    reload,
    close,
    dismissError,
  } = useProject(chooseFolder);
  const [mapId, setMapId] = useState<string>();
  const [tilesetId, setTilesetId] = useState<string>();
  const [assetPath, setAssetPath] = useState<string>();
  const [characterId, setCharacterId] = useState<string>();
  const [trainerId, setTrainerId] = useState<string>();
  const [pokemonFolder, setPokemonFolder] = useState<string>();
  const [libraryId, setLibraryId] = useState<string>();
  const sourceAssets = useAssets(files, source);

  const edits = useMapEdits(source);
  const { project, documents, newMaps, newTilesets, newLibraryItems } = edits;
  const { newCharacters, characterPalettes, newPictures, trainerPictures } = edits;
  const assets = useMemo(() => {
    const own = withCharacters(sourceAssets, newCharacters, characterPalettes);
    const withLibrary = [
      ...own,
      ...(project?.library ?? []).map((item) => libraryAsset(item, CHARACTER_PALETTES)),
    ];
    const list = project ? withTilesets(withLibrary, newTilesets, project) : withLibrary;
    if (!source || trainerPictures.size + newPictures.length === 0) return list;
    const { trainers } = withEdits(source, { ...NO_EDITS, trainerPictures });
    return withPictures(list, newPictures, trainers);
  }, [
    source,
    project,
    newTilesets,
    sourceAssets,
    newCharacters,
    characterPalettes,
    newPictures,
    trainerPictures,
  ]);
  const filesWithNew = useMemo(
    () =>
      files &&
      withTilesetFiles(
        withNewImages(files, newCharacters, newPictures),
        newTilesets,
        newLibraryItems,
      ),
    [files, newCharacters, newPictures, newTilesets, newLibraryItems],
  );
  // A loader remembers what it read, so this is made only if there are other tilesets.
  const loader = useMemo(
    () =>
      files && source && newTilesets.length > 0
        ? createArtworkLoader(
            withTilesetFiles(files, newTilesets),
            withEdits(source, { ...NO_EDITS, newTilesets }),
          )
        : artwork,
    [artwork, files, source, newTilesets],
  );
  const unsaved = edits.unsaved.files.size;
  const [leaving, setLeaving] = useState<'open' | 'close'>();
  const [dialog, setDialog] = useState<
    'create' | 'resize' | 'remove' | 'save' | 'changes' | 'build'
  >();
  const [hasSaved, setHasSaved] = useState(false);
  const closeDialog = () => {
    setDialog(undefined);
  };

  useEffect(() => {
    if (unsaved === 0) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [unsaved]);

  const openNow = () => {
    void open().then((opened) => {
      if (!opened) return;
      edits.dispatch({ type: 'reset' });
      setHasSaved(false);
      setMapId(undefined);
      setTilesetId(undefined);
      setAssetPath(undefined);
      setCharacterId(undefined);
      setTrainerId(undefined);
      setPokemonFolder(undefined);
      setLibraryId(undefined);
    });
  };
  const closeNow = () => {
    edits.dispatch({ type: 'reset' });
    close();
  };
  const openProject = () => {
    if (unsaved > 0) setLeaving('open');
    else openNow();
  };
  const closeProject = () => {
    if (unsaved > 0) setLeaving('close');
    else closeNow();
  };
  const { panels, sizes, theme } = preferences;
  const workspace = WORKSPACES.find(({ id }) => id === workspaceId) ?? WORKSPACES[0];
  const map =
    workspace.id === 'maps'
      ? project?.mapGroups.flatMap(({ maps }) => maps).find(({ id }) => id === mapId)
      : undefined;
  const tileset =
    workspace.id === 'tilesets'
      ? project?.tilesets.find(({ id }) => id === tilesetId)
      : undefined;
  const asset =
    workspace.id === 'assets' ? assets.find(({ path }) => path === assetPath) : undefined;
  const selection =
    workspace.id === 'maps'
      ? { id: mapId, select: setMapId }
      : workspace.id === 'assets'
        ? { id: assetPath, select: setAssetPath }
        : workspace.id === 'characters'
          ? { id: characterId, select: setCharacterId }
          : workspace.id === 'trainers'
            ? { id: trainerId, select: setTrainerId }
            : workspace.id === 'pokemon'
              ? { id: pokemonFolder, select: setPokemonFolder }
              : { id: tilesetId, select: setTilesetId };
  const mapCount = project?.mapGroups.flatMap(({ maps }) => maps).length;

  /** Shows what was edited. */
  const goTo = (place: Place) => {
    if (!project) return;
    if (place.kind === 'library') {
      setWorkspaceId('library');
      setLibraryId(place.id);
      return;
    }
    if (place.kind === 'pokemon') {
      setWorkspaceId('pokemon');
      setPokemonFolder(place.id);
      return;
    }
    if (place.kind === 'trainer') {
      setWorkspaceId('trainers');
      setTrainerId(place.id);
      return;
    }
    if (place.kind === 'character') {
      setWorkspaceId('characters');
      setCharacterId(place.id);
      return;
    }
    if (place.kind === 'asset') {
      setWorkspaceId('assets');
      setAssetPath(place.id);
      return;
    }
    if (place.kind === 'tileset') {
      setWorkspaceId('tilesets');
      setTilesetId(place.id);
      return;
    }
    const changed = allMaps(project).find(({ id }) => id === place.id);
    if (map && changed?.blocksPath === map.blocksPath) return;
    setWorkspaceId('maps');
    setMapId(place.id);
  };

  /** Undoes or redoes, showing the map where it happens. */
  const step = (type: 'undo' | 'redo') => {
    const place = type === 'undo' ? edits.undoPlace : edits.redoPlace;
    if (!place || !project) return;
    edits.dispatch({ type });
    goTo(place);
  };
  useShortcuts((id) => {
    if (leaving || dialog) return;
    if (id === 'openProject') openProject();
    else if (id === 'save') {
      if (unsaved > 0) setDialog('save');
    } else if (id === 'undo' || id === 'redo') step(id);
    else togglePanel(id);
  });

  const document = map && documents.get(map.blocksPath);
  const isNew = newMaps.some((newMap) => newMap.map.id === map?.id);
  const openId = map?.id;
  const openTileset = map?.tilesetId;
  const sourceMap = useMemo(() => {
    const found = [
      ...(source?.mapGroups.flatMap(({ maps }) => maps) ?? []),
      ...newMaps.map((newMap) => newMap.map),
    ].find(({ id }) => id === openId);
    if (!found || openTileset === undefined) return found;
    return found.tilesetId === openTileset ? found : { ...found, tilesetId: openTileset };
  }, [source, newMaps, openId, openTileset]);

  const panelItem = (id: PanelId) => ({
    kind: 'checkbox' as const,
    label: PANEL_LABELS[id],
    checked: panels[id],
    hint: shortcutLabel(id),
    onSelect: () => {
      togglePanel(id);
    },
  });

  const menus: Menu[] = [
    {
      label: 'File',
      items: [
        {
          kind: 'action',
          label: 'Open project folder…',
          hint: shortcutLabel('openProject'),
          onSelect: openProject,
        },
        {
          kind: 'action',
          label: 'Review edits…',
          disabled: unsaved === 0,
          onSelect: () => {
            setDialog('changes');
          },
        },
        {
          kind: 'action',
          label: 'Save changes…',
          hint: shortcutLabel('save'),
          disabled: unsaved === 0,
          onSelect: () => {
            setDialog('save');
          },
        },
        {
          kind: 'action',
          label: 'Close project',
          disabled: !project,
          onSelect: closeProject,
        },
      ],
    },
    {
      label: 'Edit',
      items: (['undo', 'redo'] as const).map((id) => ({
        kind: 'action',
        label: id === 'undo' ? 'Undo' : 'Redo',
        hint: shortcutLabel(id),
        disabled: (id === 'undo' ? edits.undoPlace : edits.redoPlace) === undefined,
        onSelect: () => {
          step(id);
        },
      })),
    },
    {
      label: 'Map',
      items: [
        {
          kind: 'action',
          label: 'New map…',
          disabled: !project,
          onSelect: () => {
            setDialog('create');
          },
        },
        {
          kind: 'action',
          label: 'Resize map…',
          disabled: !map,
          onSelect: () => {
            setDialog('resize');
          },
        },
        {
          kind: 'action',
          label: 'Remove new map…',
          disabled: !isNew,
          onSelect: () => {
            setDialog('remove');
          },
        },
      ],
    },
    {
      label: 'View',
      items: [
        panelItem('explorer'),
        panelItem('inspector'),
        panelItem('validation'),
        { kind: 'separator' },
        ...THEMES.map((id) => ({
          kind: 'radio' as const,
          label: THEME_LABELS[id],
          checked: theme === id,
          onSelect: () => {
            setTheme(id);
          },
        })),
      ],
    },
    {
      label: 'Help',
      items: [
        {
          kind: 'action',
          label: 'Build and test the game…',
          onSelect: () => {
            setDialog('build');
          },
        },
        {
          kind: 'action',
          label: 'Roadmap',
          onSelect: () => {
            openLink(`${REPOSITORY}/blob/main/docs/ROADMAP.md`);
          },
        },
        {
          kind: 'action',
          label: 'Source code',
          onSelect: () => {
            openLink(REPOSITORY);
          },
        },
      ],
    },
  ];

  const handle = (id: PanelId, edge: 'left' | 'right' | 'top') => (
    <ResizeHandle
      label={`Resize ${PANEL_LABELS[id].toLowerCase()}`}
      edge={edge}
      value={sizes[id]}
      min={PANEL_LIMITS[id].min}
      max={PANEL_LIMITS[id].max}
      onChange={(size) => {
        resizePanel(id, size);
      }}
    />
  );

  return (
    <div className="shell">
      <header className="shell-header">
        <img src="./icon.svg" alt="" width="16" height="16" />
        <h1>Crystal Map Studio</h1>
        <MenuBar label="Application" menus={menus} />
        <Tabs
          label="Workspaces"
          tabs={WORKSPACES}
          selectedId={workspace.id}
          panelId="workspace"
          onSelect={setWorkspaceId}
        />
      </header>

      <main className="shell-main">
        <div className="shell-body">
          {panels.explorer && (
            <>
              <Panel title={PANEL_LABELS.explorer} width={sizes.explorer}>
                <Explorer
                  project={project}
                  assets={assets}
                  workspaceId={workspace.id}
                  selectedId={selection.id}
                  modified={edits.unsaved}
                  edits={edits.edits}
                  onSelect={selection.select}
                />
              </Panel>
              {handle('explorer', 'right')}
            </>
          )}

          <Stage
            workspace={workspace}
            project={project}
            artwork={loader}
            edits={edits}
            map={map}
            onOpenTileset={(id) => {
              setWorkspaceId('tilesets');
              setTilesetId(id);
            }}
            onOpenCharacter={(id) => {
              setWorkspaceId('characters');
              setCharacterId(id);
            }}
            onOpenTrainer={(id) => {
              setWorkspaceId('trainers');
              setTrainerId(id);
            }}
            onOpenMap={(id) => {
              setWorkspaceId('maps');
              setMapId(id);
            }}
            sourceMap={sourceMap}
            tileset={tileset}
            files={filesWithNew}
            assets={assets}
            asset={asset}
            characterId={characterId}
            onSelectCharacter={setCharacterId}
            libraryId={libraryId}
            onSelectLibrary={setLibraryId}
            onOpenPokemon={(folder) => {
              setWorkspaceId('pokemon');
              setPokemonFolder(folder);
            }}
            pokemonFolder={pokemonFolder}
            onSelectPokemon={setPokemonFolder}
            trainerId={trainerId}
            onSelectTrainer={setTrainerId}
            onOpenAsset={(path) => {
              if (path !== undefined) setWorkspaceId('assets');
              setAssetPath(path);
            }}
            loading={loading}
            error={error}
            onOpenProject={openProject}
            onDismissError={dismissError}
          />

          {panels.inspector && (
            <>
              {handle('inspector', 'left')}
              <Panel title={PANEL_LABELS.inspector} width={sizes.inspector}>
                <Inspector project={project} map={map} tileset={tileset} asset={asset} />
              </Panel>
            </>
          )}
        </div>

        {panels.validation && (
          <>
            {handle('validation', 'top')}
            <Panel title={PANEL_LABELS.validation} height={sizes.validation}>
              <Validation project={project} />
            </Panel>
          </>
        )}
      </main>

      <footer className="shell-status">
        <span role="status">
          {loading
            ? 'Opening project…'
            : error !== undefined
              ? 'Project not opened'
              : project
                ? `${project.name}: ${mapCount} maps, ${project.tilesets.length} tilesets`
                : 'No project open'}
        </span>
        {unsaved > 0 ? (
          <button
            type="button"
            className="shell-unsaved"
            title="See what they are"
            onClick={() => {
              setDialog('changes');
            }}
          >
            Edits not saved.
          </button>
        ) : (
          hasSaved && (
            <button
              type="button"
              className="shell-unsaved"
              onClick={() => {
                setDialog('build');
              }}
            >
              Saved. Build and test the game…
            </button>
          )
        )}
        <span>
          {detectFolderAccess() === 'read-write'
            ? 'Direct folder access: supported by this browser'
            : 'Direct folder access: not supported by this browser'}
        </span>
      </footer>

      {dialog === 'save' && source && files && folder && (
        <SaveDialog
          project={source}
          files={files}
          folder={folder}
          edits={edits.edits}
          assets={assets}
          onCancel={closeDialog}
          onSaved={() => {
            // Open until then, since edits made meanwhile would be lost.
            void reload(() => {
              edits.dispatch({ type: 'reset' });
            }).then(() => {
              closeDialog();
              setHasSaved(true);
            });
          }}
        />
      )}
      {dialog === 'changes' && source && project && (
        <ChangesDialog
          project={source}
          edits={edits.edits}
          changes={listChanges(source, project, edits.edits, assets)}
          onOpen={(place) => {
            closeDialog();
            goTo(place);
          }}
          onSave={() => {
            setDialog('save');
          }}
          onCancel={closeDialog}
        />
      )}
      {dialog === 'build' && <BuildDialog folder={source?.name} onClose={closeDialog} />}
      {dialog === 'create' && project && (
        <NewMapDialog
          project={project}
          basedOn={map}
          onCancel={closeDialog}
          files={filesWithNew ?? { read: () => Promise.resolve(undefined) }}
          onCreate={(newMap, apply) => {
            edits.dispatch({
              type: 'change',
              place: { kind: 'map', id: newMap.map.id },
              change: (current) => createMap(apply(current), newMap),
            });
            setWorkspaceId('maps');
            setMapId(newMap.map.id);
            closeDialog();
          }}
        />
      )}
      {dialog === 'resize' && project && map && files && (
        <ResizeMapDialog
          project={project}
          map={map}
          files={files}
          document={document}
          isNew={isNew}
          onCancel={closeDialog}
          onResize={(margins, original) => {
            if (!source) return;
            const target = {
              path: map.blocksPath,
              original,
              size: { width: map.width, height: map.height },
            };
            const fill = parseNumber(map.borderBlock) ?? 0;
            edits.dispatch({
              type: 'change',
              place: { kind: 'map', id: map.id },
              change: (current) => resizeMaps(current, source, target, margins, fill),
            });
            closeDialog();
          }}
        />
      )}
      {dialog === 'remove' && map && (
        <ConfirmDialog
          title={`Remove ${map.name}?`}
          message="Warps of other maps that lead to it will lead nowhere. You can undo this."
          confirmLabel="Remove map"
          cancelLabel="Keep map"
          onCancel={closeDialog}
          onConfirm={() => {
            if (!source) return;
            edits.dispatch({
              type: 'change',
              place: { kind: 'map', id: map.id },
              change: (current) => removeMap(current, source, map),
            });
            setMapId(undefined);
            closeDialog();
          }}
        />
      )}
      {leaving && (
        <ConfirmDialog
          title="Discard your edits?"
          message="They have not been saved, and will be lost."
          confirmLabel="Discard edits"
          cancelLabel="Keep editing"
          onCancel={() => {
            setLeaving(undefined);
          }}
          onConfirm={() => {
            setLeaving(undefined);
            if (leaving === 'open') openNow();
            else closeNow();
          }}
        />
      )}
    </div>
  );
}
