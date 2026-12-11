import { playAnimation } from '@crystal-map-studio/animation';
import { encodePng, findPaletteProblem } from '@crystal-map-studio/assets';
import {
  findEventProblems,
  findLinkProblems,
  findOutdoorProblems,
  isModified,
  type Project,
} from '@crystal-map-studio/core';
import {
  planExport,
  type Asset,
  type FileChange,
  type ProjectFiles,
} from '@crystal-map-studio/pokecrystal';

import { knownImage } from './imageEdits';
import {
  allMaps,
  eventLimits,
  findUnsaved,
  usedPictures,
  withEdits,
  type Edits,
} from './mapEdits';
import { changedTilesetFiles, tilesetOverrides } from './tilesetEdits';

const only = <T>(files: ReadonlyMap<string, T>, paths: ReadonlySet<string>) =>
  new Map([...files].filter(([path]) => paths.has(path)));

/** Finds what saving would write. Throws a ProjectFormatError if it cannot be done. */
export async function planSave(
  files: ProjectFiles,
  project: Project,
  edits: Edits,
): Promise<FileChange[]> {
  const saved = findUnsaved(project, edits).files;
  const images = await Promise.all(
    Array.from(edits.images)
      .filter(([path]) => saved.has(path))
      .map(async ([path, { current }]) => {
        // While drawing they are not compressed, which would take time.
        const image = knownImage(current);
        return [path, image ? await encodePng(image) : current] as const;
      }),
  );
  const newImages = await Promise.all(
    [
      ...edits.newCharacters.map(
        ({ sprite, image }) => [sprite.imagePath, image] as const,
      ),
      ...usedPictures(edits).map(({ imagePath, image }) => [imagePath, image] as const),
    ].map(async ([path, image]) => {
      const known = knownImage(image);
      return [path, known ? await encodePng(known) : image] as const;
    }),
  );
  const newPaths = new Set(edits.newMaps.map(({ map }) => map.blocksPath));
  const changed = new Set(changedTilesetFiles(edits.tilesets));
  const { metatiles, collisions, paletteMaps } = tilesetOverrides(edits.tilesets);
  return planExport(files, {
    before: project,
    after: withEdits(project, edits),
    newMapIds: new Set(edits.newMaps.map(({ map }) => map.id)),
    binaries: new Map([
      ...Array.from(edits.documents)
        .filter(([path, document]) => newPaths.has(path) || isModified(document))
        .map(([path, document]) => [path, document.blocks] as const),
      ...only(metatiles, changed),
      ...newImages,
      ...images,
    ]),
    collisions: only(collisions, changed),
    paletteMaps: only(paletteMaps, changed),
    palettes: new Map(
      Array.from(edits.palettes, ([path, { current }]) => [path, current] as const),
    ),
    animations: new Map(
      Array.from(edits.animations, ([path, { current }]) => [path, current] as const),
    ),
  });
}

/** What would break the game or its build, and did not before the edits. */
export function findBlockers(project: Project, edits: Edits): string[] {
  const edited = withEdits(project, edits);
  const errors = (of: Project) => {
    const maps = allMaps(of);
    const problems = [
      ...findLinkProblems(maps),
      ...findEventProblems(maps, eventLimits(of)),
    ].filter(({ severity }) => severity === 'error');
    return [...problems.map(({ message }) => message), ...findOutdoorProblems(of)];
  };
  const old = new Set(errors(project));
  const maps = new Map(allMaps(edited).map((map) => [map.id, map]));
  const broken = allMaps(project).flatMap((map) => {
    const after = maps.get(map.id);
    return (map.events?.characters ?? []).flatMap(({ name }) => {
      const remains = after?.events?.characters.some((other) => other.name === name);
      const lines = map.script?.mentions.filter((mention) => mention.name === name) ?? [];
      if (name === undefined || remains || lines.length === 0) return [];
      return [
        `${map.id}: ${name} was deleted, but ${map.script?.path} still uses it in ${lines.length === 1 ? 'line' : 'lines'} ${lines.map(({ line }) => line).join(', ')}.`,
      ];
    });
  });
  const endless = Array.from(edits.animations)
    .filter(([, { current }]) => !playAnimation(current))
    .map(([path]) => `${path}: the animation never ends, so the game would stop there.`);
  return [
    ...errors(edited).filter((message) => !old.has(message)),
    ...broken,
    ...endless,
  ];
}

/** What would stop the build because replaced images no longer suit others. */
export async function findImageBlockers(
  files: ProjectFiles,
  edits: Edits,
  assets: readonly Asset[],
): Promise<string[]> {
  const groups = new Set(
    assets.flatMap(({ path, paletteGroup }) =>
      paletteGroup !== undefined && edits.images.has(path) ? [paletteGroup] : [],
    ),
  );
  const problems = await Promise.all(
    Array.from(groups, async (group) => {
      const images = new Map<string, Uint8Array>();
      for (const { path, paletteGroup } of assets) {
        if (paletteGroup !== group) continue;
        const bytes = edits.images.get(path)?.current ?? (await files.read(path));
        if (bytes) images.set(path, bytes);
      }
      return findPaletteProblem(images);
    }),
  );
  return problems.filter((problem) => problem !== undefined);
}

const same = (a: Uint8Array | undefined, b: Uint8Array | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.length === b.length &&
    a.every((byte, index) => byte === b[index]));

/** The files that something else changed since the project was opened. */
export async function findConflicts(
  disk: ProjectFiles,
  changes: readonly FileChange[],
): Promise<string[]> {
  const conflicts = await Promise.all(
    changes.map(async ({ path, before, after }) => {
      const current = await disk.read(path);
      // If it is already as it should be, an earlier attempt to save got that far.
      return same(current, before) || same(current, after) ? [] : [path];
    }),
  );
  return conflicts.flat();
}

/** Keeps files as they were when first read, so that they can be compared later. */
export function snapshotFiles(files: ProjectFiles): ProjectFiles {
  const known = new Map<string, Promise<Uint8Array | undefined>>();
  return {
    read: (path) => {
      const seen = known.get(path);
      if (seen) return seen;
      const reading = files.read(path);
      known.set(path, reading);
      // A failure may be temporary.
      reading.catch(() => known.delete(path));
      return reading;
    },
  };
}
