import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ProjectFiles } from '@crystal-map-studio/pokecrystal';

export const FIXTURE = join(import.meta.dirname, '../fixtures/pokecrystal');

/** Reads a folder on disk, with some files replaced (or, if `null`, removed). */
export function diskFiles(
  root: string,
  replaced: Readonly<Record<string, string | Uint8Array | null>> = {},
): ProjectFiles {
  return {
    async read(path) {
      const replacement = replaced[path];
      if (replacement === null) return undefined;
      if (typeof replacement === 'string') return new TextEncoder().encode(replacement);
      if (replacement) return replacement;
      try {
        return new Uint8Array(await readFile(join(root, path)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw error;
      }
    },
  };
}
