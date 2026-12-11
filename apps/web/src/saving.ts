import { findAnimationProblem, playAnimation } from '@crystal-map-studio/animation';
import {
  countExtraTiles,
  countFrames,
  encodePng,
  findPaletteProblem,
  maxExtraTiles,
  readImages,
} from '@crystal-map-studio/assets';
import {
  findEventProblems,
  findLinkProblems,
  findOutdoorProblems,
  isModified,
  type Project,
} from '@crystal-map-studio/core';
import {
  AsmDocument,
  lookFiles,
  LIBRARY_PATH,
  writeLibrary,
  planExport,
  readAnimation,
  VARIANTS_PATH,
  writeVariants,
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
  const encoded = async (png: Uint8Array) => {
    const known = knownImage(png);
    return known ? encodePng(known) : png;
  };
  const variantFiles: [string, Uint8Array][] = [];
  const libraryEdits =
    edits.newLibraryItems.length +
    edits.libraryNames.size +
    edits.removedLibraryItems.length;
  const library = withEdits(project, edits).library;
  // A list that was not understood is not to be lost.
  if (libraryEdits > 0 && library)
    variantFiles.push([LIBRARY_PATH, writeLibrary(library)]);
  if (edits.newVariants.length + edits.removedVariants.length > 0) {
    const list = withEdits(project, edits).variants;
    // A list that was not understood is not to be lost.
    if (list) variantFiles.push([VARIANTS_PATH, writeVariants(list)]);
  }
  for (const { look, ...variant } of edits.newVariants) {
    const { front, back, ...rest } = look;
    const pictures = {
      front: await encoded(front),
      ...(back && { back: await encoded(back) }),
    };
    variantFiles.push(...lookFiles(variant, { ...rest, ...pictures }));
  }
  const newPaths = new Set(edits.newMaps.map(({ map }) => map.blocksPath));
  const changed = new Set(changedTilesetFiles(edits.tilesets));
  const { metatiles, collisions, paletteMaps } = tilesetOverrides(edits.tilesets);
  return planExport(files, {
    before: project,
    after: withEdits(project, edits),
    newFiles: new Map([
      ...edits.newTilesets.flatMap((one) => [...one.files]),
      // Their images may have been drawn on since, which is in `images`.
      ...(await Promise.all(
        edits.newLibraryItems.flatMap(({ files: added }) =>
          [...added].map(async ([path, bytes]) => [path, await encoded(bytes)] as const),
        ),
      )),
    ]),
    newMapIds: new Set(edits.newMaps.map(({ map }) => map.id)),
    binaries: new Map([
      ...Array.from(edits.documents)
        .filter(([path, document]) => newPaths.has(path) || isModified(document))
        .map(([path, document]) => [path, document.blocks] as const),
      ...only(metatiles, changed),
      ...variantFiles,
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

/** Whether the game has room for a Pokémon's frames, and those it shows exist. */
async function findFrameProblems(
  files: ProjectFiles,
  edits: Edits,
  path: string,
  animations: readonly string[],
  redrawn: Uint8Array | undefined,
): Promise<string[]> {
  const png = redrawn ?? (await files.read(path));
  if (!png) return [];
  const image = knownImage(png) ?? (await readImages([png], 'color').catch(() => []))[0];
  if (!image) return [];
  const problems: string[] = [];
  const extra = countExtraTiles(image);
  const most = maxExtraTiles(image.width);
  if (redrawn && extra > most) {
    problems.push(
      `${path}: ${extra} tiles differ from frame 0, but the game has room for ${most}.`,
    );
  }
  for (const animation of animations) {
    const bytes = await files.read(animation);
    const commands =
      edits.animations.get(animation)?.current ??
      (bytes && readAnimation(AsmDocument.fromBytes(bytes)));
    const problem = commands && findAnimationProblem(commands, countFrames(image));
    // That it never ends is found on its own.
    if (problem !== undefined && playAnimation(commands ?? [])) {
      problems.push(`${animation}: ${problem}`);
    }
  }
  return problems;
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
  const animated = await Promise.all(
    assets.map(async ({ path, animationPaths }) => {
      if (!animationPaths) return [];
      const image = edits.images.get(path)?.current;
      const animations = Object.values(animationPaths);
      if (!image && !animations.some((one) => edits.animations.has(one))) return [];
      return findFrameProblems(files, edits, path, animations, image);
    }),
  );
  return [...problems.filter((problem) => problem !== undefined), ...animated.flat()];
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
