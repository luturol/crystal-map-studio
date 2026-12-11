export type FolderAccess = 'read-write' | 'import-export';

/**
 * How this browser can work with a project folder. Tested by feature, never by
 * user agent: only Chromium-based browsers offer the directory picker.
 */
export function detectFolderAccess(scope: object = globalThis): FolderAccess {
  return 'showDirectoryPicker' in scope ? 'read-write' : 'import-export';
}
