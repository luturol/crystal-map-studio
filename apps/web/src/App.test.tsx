import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { DEFAULT_PREFERENCES } from './platform/preferences';

const PROJECT: Readonly<Record<string, string>> = {
  'constants/map_constants.asm':
    '\tnewgroup BAY\n\tmap_const COVE, 1, 1\n\tmap_const DOCK, 2, 1\n',
  'data/maps/maps.asm':
    '\tmap Cove, TILESET_SEA, TOWN, L, M\n\tmap Dock, TILESET_SEA, TOWN, L, M\n',
  'data/maps/attributes.asm':
    '\tmap_attributes Cove, COVE, 0\n\tmap_attributes Dock, DOCK, 0\n',
  'data/maps/blocks.asm': 'Cove_Blocks:\nDock_Blocks:\n\tINCBIN "a.blk"\n',
  'constants/tileset_constants.asm': '\tconst_def\n\tconst TILESET_SEA\n',
  'data/tilesets.asm': '\ttileset Sea\n',
  'gfx/tilesets.asm':
    'SeaGFX:\nINCBIN "a.png"\nSeaMeta:\nINCBIN "a.bin"\nSeaColl:\nINCLUDE "a.asm"\n',
  'a.blk': '\0',
  'a.png': '',
  'a.bin': '0123456789abcdef',
  'a.asm': '',
};

const projectFolder = (files = PROJECT) => ({
  name: 'harbor',
  files: {
    read: (path: string) => {
      const text = files[path];
      return Promise.resolve(
        text === undefined ? undefined : new TextEncoder().encode(text),
      );
    },
  },
});

const openProject = () =>
  userEvent.click(screen.getByRole('button', { name: 'Open project folder…' }));

describe('App', () => {
  it('opens on the Maps workspace with every panel visible', () => {
    render(<App />);
    expect(screen.getByRole('tabpanel', { name: 'Maps' })).toBeTruthy();
    for (const name of ['Project explorer', 'Inspector', 'Validation']) {
      expect(screen.getByRole('region', { name })).toBeTruthy();
    }
  });

  it('says when an unavailable workspace is planned', async () => {
    render(<App chooseFolder={() => Promise.resolve(projectFolder())} />);
    await openProject();
    await userEvent.click(screen.getByRole('tab', { name: 'Characters' }));
    expect(screen.getByRole('tabpanel', { name: 'Characters' }).textContent).toContain(
      'Planned for CMS 2.4',
    );
  });

  it('toggles a panel from the keyboard, but not while typing', () => {
    render(
      <>
        <App />
        <input aria-label="Field" />
      </>,
    );
    const explorer = () => screen.queryByRole('region', { name: 'Project explorer' });
    fireEvent.keyDown(screen.getByLabelText('Field'), { key: 'b', ctrlKey: true });
    expect(explorer()).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'b', ctrlKey: true });
    expect(explorer()).toBeNull();
  });

  it('reports a theme change so that it can be saved', async () => {
    const onChange = vi.fn();
    render(<App onPreferencesChange={onChange} />);
    await userEvent.click(screen.getByRole('menuitem', { name: 'View' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Light theme' }));
    expect(document.documentElement.dataset['theme']).toBe('light');
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalledExactlyOnceWith({
        ...DEFAULT_PREFERENCES,
        theme: 'light',
      });
    });
  });

  it('opens a project, then lists and describes its maps', async () => {
    render(<App chooseFolder={() => Promise.resolve(projectFolder())} />);
    await openProject();
    expect((await screen.findByText('harbor: 2 maps, 1 tilesets')).role).toBe('status');

    await userEvent.type(screen.getByRole('searchbox'), 'dock');
    expect(screen.queryByRole('treeitem', { name: 'Cove' })).toBeNull();
    await userEvent.click(screen.getByText('Dock'));
    const inspector = screen.getByRole('region', { name: 'Inspector' });
    expect(inspector.textContent).toContain('2 × 1 blocks');
    expect(inspector.textContent).toContain('1 other map');
  });

  it('explains why a map cannot be drawn', async () => {
    render(<App chooseFolder={() => Promise.resolve(projectFolder())} />);
    await openProject();
    await userEvent.type(screen.getByRole('searchbox'), 'dock');
    await userEvent.click(screen.getByText('Dock'));
    expect(await screen.findByText('This map cannot be drawn.')).toBeTruthy();
    expect(screen.getByRole('tabpanel').textContent).toMatch(/\.(asm|pal) is missing/);
  });

  it('lists problems in the validation panel', async () => {
    render(<App chooseFolder={() => Promise.resolve(projectFolder())} />);
    await openProject();
    expect(screen.getByRole('region', { name: 'Validation' }).textContent).toContain(
      'needs 2 bytes but has 1',
    );
  });

  it('explains why a folder cannot be opened', async () => {
    render(<App chooseFolder={() => Promise.resolve(projectFolder({}))} />);
    await openProject();
    expect(screen.getByRole('tabpanel').textContent).toContain('Missing: constants/');
  });

  it('keeps the current project if the next one is cancelled', async () => {
    const chooseFolder = vi
      .fn<() => Promise<ReturnType<typeof projectFolder> | undefined>>()
      .mockResolvedValueOnce(projectFolder())
      .mockResolvedValue(undefined);
    render(<App chooseFolder={chooseFolder} />);
    await openProject();
    fireEvent.keyDown(document.body, { key: 'o', ctrlKey: true });
    await vi.waitFor(() => {
      expect(chooseFolder).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByRole('tree', { name: 'Maps' })).toBeTruthy();
  });

  it('can return to the current project after another fails to open', async () => {
    const chooseFolder = vi
      .fn<() => Promise<ReturnType<typeof projectFolder>>>()
      .mockResolvedValueOnce(projectFolder())
      .mockResolvedValue(projectFolder({}));
    render(<App chooseFolder={chooseFolder} />);
    await openProject();
    fireEvent.keyDown(document.body, { key: 'o', ctrlKey: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Back to harbor' }));
    expect(screen.getByText('Choose one from', { exact: false })).toBeTruthy();
  });

  it('closes the project', async () => {
    render(<App chooseFolder={() => Promise.resolve(projectFolder())} />);
    await openProject();
    await userEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Close project' }));
    expect(screen.getByRole('status').textContent).toBe('No project open');
  });
});
