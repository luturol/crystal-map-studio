import { describe, expect, it, vi } from 'vitest';

import { detectFolderAccess } from './capabilities';
import { DEFAULT_PREFERENCES, loadPreferences, parsePreferences } from './preferences';

describe('detectFolderAccess', () => {
  it('reports read and write access when the directory picker exists', () => {
    expect(detectFolderAccess({ showDirectoryPicker: () => undefined })).toBe(
      'read-write',
    );
  });

  it('falls back to import and export otherwise', () => {
    expect(detectFolderAccess({})).toBe('import-export');
  });
});

describe('parsePreferences', () => {
  it.each([undefined, null, 'dark', 42, []])('uses defaults for %j', (stored) => {
    expect(parsePreferences(stored)).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps valid fields and replaces invalid ones', () => {
    const parsed = parsePreferences({
      theme: 'sepia',
      panels: { explorer: false, inspector: 'yes' },
      sizes: { explorer: 300, inspector: NaN, validation: 9999 },
    });
    expect(parsed).toEqual({
      theme: 'system',
      panels: { explorer: false, inspector: true, validation: true },
      sizes: { explorer: 300, inspector: 264, validation: 360 },
    });
  });
});

describe('loadPreferences', () => {
  // jsdom has no IndexedDB, which is the same situation as blocked storage.
  it('uses defaults when IndexedDB is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    await expect(loadPreferences()).resolves.toEqual(DEFAULT_PREFERENCES);
    expect(warn).toHaveBeenCalledOnce();
  });
});
