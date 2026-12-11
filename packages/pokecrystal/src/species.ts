import type { Icon, Project, Species } from '@crystal-map-studio/core';

import { AsmDocument } from './asm';
import { findIncludedFiles, readConstants } from './asmData';
import type { ProjectFiles } from './files';
import { pngPath } from './pictureSpace';
import { readTable } from './sprites';

export const SPECIES_ICONS = 'data/pokemon/menu_icons.asm';

/** Reads which icon each species has, as far as that can be read. */
export async function loadSpecies(
  files: ProjectFiles,
): Promise<Pick<Project, 'species' | 'icons'>> {
  const read = async (path: string) => {
    const bytes = await files.read(path);
    try {
      if (bytes) return AsmDocument.fromBytes(bytes);
    } catch {
      // Not text.
    }
    return AsmDocument.fromBytes(new Uint8Array());
  };
  const [speciesConstants, iconConstants, table, pointers, graphics] = await Promise.all([
    read('constants/pokemon_constants.asm'),
    read('constants/icon_constants.asm'),
    read(SPECIES_ICONS),
    read('data/icon_pointers.asm'),
    read('gfx/icons.asm'),
  ]);
  const choices = readTable(table, 'MonMenuIcons', 'db');
  const species = Array.from(readConstants(speciesConstants, '')).flatMap(
    ([id, number]): Species[] => {
      const icon = choices[number - 1];
      return icon === undefined ? [] : [{ id, number, icon }];
    },
  );
  const labels = readTable(pointers, 'IconPointers', 'dw');
  const paths = findIncludedFiles(graphics);
  const icons = Array.from(readConstants(iconConstants, 'ICON_')).flatMap(
    ([id, number]): Icon[] => {
      const path = paths.get(labels[number] ?? '');
      return id === 'ICON_NULL'
        ? []
        : [{ id, imagePath: path === undefined ? undefined : pngPath(path) }];
    },
  );
  return { species, icons };
}
