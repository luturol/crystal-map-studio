import type { Project } from '@crystal-map-studio/core';
import {
  createArtworkLoader,
  loadProject,
  ProjectFormatError,
  type ArtworkLoader,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';
import { useRef, useState } from 'react';

import type { ProjectFolder } from './platform/projectFolder';
import { snapshotFiles } from './saving';

interface OpenProject {
  readonly project: Project;
  readonly artwork: ArtworkLoader;
  /** As they were when the project was opened. */
  readonly files: ProjectFiles;
  readonly folder: ProjectFolder;
}

interface ProjectState {
  readonly opened?: OpenProject;
  readonly loading: boolean;
  readonly error?: string;
}

async function load(folder: ProjectFolder): Promise<OpenProject> {
  const files = snapshotFiles(folder.files);
  const project = await loadProject(folder.name, files);
  return { project, artwork: createArtworkLoader(files, project), files, folder };
}

function describeError(error: unknown): string {
  if (error instanceof ProjectFormatError) return error.message;
  console.error(error);
  const detail = error instanceof Error ? ` (${error.message})` : '';
  return `The project could not be read${detail}. Check that the folder is still available, then try again.`;
}

export function useProject(choose: () => Promise<ProjectFolder | undefined>) {
  const [state, setState] = useState<ProjectState>({ loading: false });
  const busy = useRef(false);

  // Resolves to whether a project was opened. If not, the current one stays open.
  const open = async (): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    try {
      const folder = await choose();
      if (!folder) return false;
      setState(({ opened }) => ({ ...(opened && { opened }), loading: true }));
      setState({ opened: await load(folder), loading: false });
      return true;
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: describeError(error),
      }));
      return false;
    } finally {
      busy.current = false;
    }
  };

  /** Reads the open project again. `onLoaded` runs just before it is shown. */
  const reload = async (onLoaded: () => void): Promise<void> => {
    if (!state.opened) return;
    try {
      const opened = await load(state.opened.folder);
      onLoaded();
      setState({ opened, loading: false });
    } catch (error) {
      setState((current) => ({ ...current, error: describeError(error) }));
    }
  };

  const close = () => {
    setState({ loading: false });
  };

  const dismissError = () => {
    setState(({ opened }) => ({ ...(opened && { opened }), loading: false }));
  };

  const { opened, loading, error } = state;
  return { ...opened, loading, error, open, reload, close, dismissError };
}
