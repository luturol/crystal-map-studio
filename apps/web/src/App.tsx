import {
  ConfirmDialog,
  MenuBar,
  Panel,
  ResizeHandle,
  Tabs,
  type Menu,
} from '@crystal-map-studio/ui';
import { useEffect, useState } from 'react';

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
import { Stage } from './Stage';
import { usePreferences } from './usePreferences';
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
  const { project, artwork, loading, error, open, close, dismissError } =
    useProject(chooseFolder);
  const [mapId, setMapId] = useState<string>();
  const [tilesetId, setTilesetId] = useState<string>();

  const edits = useMapEdits();
  const unsaved = edits.modified.size;
  const [leaving, setLeaving] = useState<'open' | 'close'>();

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
      setMapId(undefined);
      setTilesetId(undefined);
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
  const mapCount = project?.mapGroups.flatMap(({ maps }) => maps).length;

  useShortcuts((id) => {
    if (leaving) return;
    if (id === 'openProject') openProject();
    else if (id === 'undo' || id === 'redo') {
      if (map) edits.dispatch({ type: id, path: map.blocksPath });
    } else togglePanel(id);
  });

  const document = map && edits.documents.get(map.blocksPath);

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
        disabled: !document?.[id === 'undo' ? 'undoable' : 'redoable'].length,
        onSelect: () => {
          if (map) edits.dispatch({ type: id, path: map.blocksPath });
        },
      })),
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
                  workspaceId={workspace.id}
                  selectedId={workspace.id === 'maps' ? mapId : tilesetId}
                  modified={edits.modified}
                  onSelect={workspace.id === 'maps' ? setMapId : setTilesetId}
                />
              </Panel>
              {handle('explorer', 'right')}
            </>
          )}

          <Stage
            workspace={workspace}
            project={project}
            artwork={artwork}
            edits={edits}
            map={map}
            tileset={tileset}
            loading={loading}
            error={error}
            onOpenProject={openProject}
            onDismissError={dismissError}
          />

          {panels.inspector && (
            <>
              {handle('inspector', 'left')}
              <Panel title={PANEL_LABELS.inspector} width={sizes.inspector}>
                <Inspector project={project} map={map} tileset={tileset} />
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
        {unsaved > 0 && (
          <span className="shell-unsaved">
            {unsaved === 1 ? '1 map file edited' : `${unsaved} map files edited`}, not
            saved. Saving is planned for CMS 1.9.
          </span>
        )}
        <span>
          {detectFolderAccess() === 'read-write'
            ? 'Direct folder access: supported by this browser'
            : 'Direct folder access: not supported by this browser'}
        </span>
      </footer>

      {leaving && (
        <ConfirmDialog
          title="Discard your edits?"
          message={`${unsaved === 1 ? '1 map file has' : `${unsaved} map files have`} edits that cannot be saved yet. They will be lost.`}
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
