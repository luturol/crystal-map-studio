// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { findAnimationProblem } from '@crystal-map-studio/animation';
import {
  countExtraTiles,
  describeImage,
  maxExtraTiles,
  readImages,
  findPaletteProblem,
  prepareImage,
} from '@crystal-map-studio/assets';
import {
  classNameProblem,
  findOutdoorProblems,
  tooWide,
  findEventProblems,
  findLinkProblems,
  shiftLinks,
} from '@crystal-map-studio/core';
import {
  ASSET_CATEGORIES,
  AsmDocument,
  createArtworkLoader,
  loadAssets,
  loadProject,
  mapSizeProblem,
  planExport,
  readAnimation,
} from '@crystal-map-studio/pokecrystal';
import { countIncompleteBlocks, renderMap } from '@crystal-map-studio/renderer';
import { describe, expect, it } from 'vitest';

import { diskFiles } from './projectFiles';

// Game data cannot be committed, so this runs only where a checkout is available.
// See docs/DEVELOPMENT.md. It only reads.
const root = process.env['POKECRYSTAL_DIR'];

describe.skipIf(!root)('a real pokecrystal checkout', () => {
  const directory = root ?? '';

  it('opens with every map and no errors', async () => {
    const project = await loadProject('real', diskFiles(directory));
    const constants = await readFile(
      join(directory, 'constants/map_constants.asm'),
      'utf8',
    );
    const maps = project.mapGroups.flatMap((group) => group.maps);
    expect(project.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(maps).toHaveLength(constants.match(/^\tmap_const /gm)?.length ?? -1);
  });

  it('agrees with the size and events of every map', async () => {
    const files = diskFiles(directory);
    const project = await loadProject('real', files);
    expect(project.blockBufferSize).toBe(1300);
    const problems: string[] = [];
    for (const map of project.mapGroups.flatMap((group) => group.maps)) {
      const problem = mapSizeProblem(map, project);
      if (problem) problems.push(`${map.id}: ${problem}`);
      if (!map.events) problems.push(`${map.id}: events`);
    }
    expect(problems).toEqual([]);
  });

  it('understands every warp and connection, and finds nothing wrong', async () => {
    const { mapGroups } = await loadProject('real', diskFiles(directory));
    const maps = mapGroups.flatMap((group) => group.maps);
    expect(maps.filter((map) => !map.warps || !map.connections)).toEqual([]);
    expect(findLinkProblems(maps)).toEqual([]);
    expect(maps.flatMap((map) => map.connections ?? []).length).toBeGreaterThan(100);
    expect(maps.flatMap((map) => map.warps ?? []).length).toBeGreaterThan(500);
  });

  it('understands everything placed on every map, and finds nothing wrong', async () => {
    const files = diskFiles(directory);
    const project = await loadProject('real', files);
    const loader = createArtworkLoader(files, project);
    const maps = project.mapGroups.flatMap((group) => group.maps);
    const sprites = new Map(
      project.mapGroups.flatMap(({ maps: list, outdoorSprites }) =>
        list
          .filter(({ environment }) => /^(TOWN|ROUTE)$/.test(environment))
          .map(({ id }) => [id, outdoorSprites ?? []] as const),
      ),
    );
    const { maxCharacters } = project;
    // The game itself hides characters outside a few maps.
    const problems = findEventProblems(maps, { maxCharacters, sprites }).filter(
      ({ kind, message }) => kind !== 'characters' || !/is outside the map/.test(message),
    );
    expect(problems).toEqual([]);

    const characters = maps.flatMap(({ events }) => events?.characters ?? []);
    expect(characters.length).toBeGreaterThan(1000);
    expect(characters.filter(({ name }) => !name)).toEqual([]);
    const undrawn = new Set<string>();
    for (const character of characters) {
      const sprite = await loader.loadSprite(character, 'day');
      if (!sprite) undrawn.add(character.sprite);
    }
    // These look different from moment to moment while playing.
    const { sprites: all } = await loader.loadEventOptions();
    const special = all.slice(all.indexOf('SPRITE_DAY_CARE_MON_1'));
    expect([...undrawn].filter((sprite) => !special.includes(sprite))).toEqual([]);
  });

  it('finds every image, and can prepare each to be saved again', async () => {
    const files = diskFiles(directory);
    const assets = await loadAssets(files, await loadProject('real', files));
    const count = (category: string) =>
      assets.filter((asset) => asset.category === category).length;
    expect(ASSET_CATEGORIES.map((category) => [category, count(category) > 0])).toEqual(
      ASSET_CATEGORIES.map((category) => [category, true]),
    );
    expect(count('pokemon')).toBeGreaterThan(500);
    const problems: string[] = [];
    const groups = new Map<string, Map<string, Uint8Array>>();
    for (const { path, colors, paletteGroup } of assets) {
      if (colors === 'palette') continue;
      const bytes = await files.read(path);
      if (!bytes) {
        problems.push(`${path} is missing`);
        continue;
      }
      const { width, height } = await describeImage(bytes);
      // What is there already has to follow the rules for what replaces it.
      const prepared = await prepareImage(bytes, { width, height, colors }).catch(
        (error: unknown) => problems.push(`${path}: ${String(error)}`),
      );
      if (prepared instanceof Uint8Array && paletteGroup !== undefined) {
        const group = groups.get(paletteGroup) ?? new Map<string, Uint8Array>();
        groups.set(paletteGroup, group.set(path, prepared));
      }
    }
    for (const group of groups.values()) {
      const problem = await findPaletteProblem(group);
      if (problem) problems.push(problem);
    }
    expect(problems).toEqual([]);
  });

  it('reads every character, and agrees that outdoor lists fit', async () => {
    const project = await loadProject('real', diskFiles(directory));
    expect(project.sprites.length).toBeGreaterThan(90);
    expect(project.sprites.filter(({ imagePath }) => !imagePath)).toEqual([]);
    expect(findOutdoorProblems(project)).toEqual([]);
  });

  it('reads every class of trainer', async () => {
    const { trainers, glyphs } = await loadProject('real', diskFiles(directory));
    expect(trainers.length).toBeGreaterThan(60);
    for (const { id, name, imagePath, trainers: names } of trainers) {
      expect([id, imagePath, names.length > 0]).toEqual([
        id,
        expect.stringMatching(/^gfx\/trainers\/\w+\.png$/),
        true,
      ]);
      expect([id, classNameProblem(name ?? '', glyphs)]).toEqual([id, undefined]);
    }
    expect(
      trainers
        .map((one) => [one.id, tooWide(one, glyphs)])
        .filter(([, wide]) => wide?.length),
    ).toEqual([]);
  });

  it('understands every animation, and plays each to its end', async () => {
    const files = diskFiles(directory);
    const assets = await loadAssets(files, await loadProject('real', files));
    let count = 0;
    const problems: string[] = [];
    for (const { path, animationPaths } of assets) {
      if (!animationPaths) continue;
      const picture = await files.read(path);
      const { width, height } = await describeImage(picture ?? new Uint8Array());
      // The game's own pictures fit in the room there is for them.
      const [image] = await readImages([picture ?? new Uint8Array()], 'color');
      if (!image || countExtraTiles(image) > maxExtraTiles(width)) {
        problems.push(`${path}: too many tiles`);
      }
      for (const animation of Object.values(animationPaths)) {
        const bytes = await files.read(animation);
        const commands = bytes && readAnimation(AsmDocument.fromBytes(bytes));
        const problem = commands
          ? findAnimationProblem(commands, height / width)
          : 'it is not understood';
        if (problem) problems.push(`${animation}: ${problem}`);
        count++;
      }
    }
    expect(problems).toEqual([]);
    expect(count).toBeGreaterThan(500);
  });

  it('understands the collision of every block', async () => {
    const files = diskFiles(directory);
    const project = await loadProject('real', files);
    const loader = createArtworkLoader(files, project);
    for (const { id, metatileCount } of project.tilesets) {
      const tileset = await loader.loadTilesetSource(id);
      expect(tileset.collision?.length).toBeGreaterThanOrEqual(metatileCount * 4);
      expect(tileset.maxBlocks).toBeGreaterThanOrEqual(metatileCount);
      expect(tileset.paletteNames).toHaveLength(8);
      const steps = await loader.loadCollision(id);
      const unknown = steps.filter(({ kind }) => kind === 'unknown');
      expect([id, unknown]).toEqual([id, []]);
      expect(steps.length).toBeGreaterThanOrEqual(metatileCount * 4);
    }
  });

  it('draws every map completely, at every time', { timeout: 120_000 }, async () => {
    const files = diskFiles(directory);
    const project = await loadProject('real', files);
    const loader = createArtworkLoader(files, project);
    const problems: string[] = [];
    const maps = project.mapGroups.flatMap((group, index) =>
      group.maps.map((map) => ({ map, group: index + 1 })),
    );
    for (const { map, group } of maps) {
      for (const time of ['morning', 'day', 'night', 'dark'] as const) {
        const artwork = await loader.loadMap(map, group, time);
        const incompleteBlocks = countIncompleteBlocks(artwork);
        expect(renderMap(artwork).width).toBe(map.width * 32);
        if (incompleteBlocks > 0) problems.push(`${map.id}: ${incompleteBlocks} blocks`);
        problems.push(...artwork.notices);
      }
    }
    expect(problems).toEqual([]);
  });

  it('can rewrite every map at once, and read it back', { timeout: 60_000 }, async () => {
    const files = diskFiles(directory);
    const before = await loadProject('real', files);
    const maps = before.mapGroups.flatMap((group) => group.maps);
    const margins = { left: 1, top: 1, right: 0, bottom: 0 };
    const changes = shiftLinks(
      maps,
      maps.map(({ id }) => id),
      margins,
    );
    const after = {
      ...before,
      mapGroups: before.mapGroups.map((group) => ({
        ...group,
        maps: group.maps.map((map) => ({
          ...map,
          width: map.width + 1,
          height: map.height + 1,
          ...changes.get(map.id),
        })),
      })),
    };
    // Reads the result back itself, and refuses it if anything is different.
    const planned = await planExport(files, {
      before,
      after,
      newMapIds: new Set(),
      newFiles: new Map(),
      binaries: new Map(),
      collisions: new Map(),
      paletteMaps: new Map(),
      palettes: new Map(),
      animations: new Map(),
    });
    expect(planned.length).toBeGreaterThan(300);
  });

  it('restores every assembly file byte for byte', { timeout: 60_000 }, async () => {
    const paths = (await readdir(directory, { recursive: true })).filter((path) =>
      path.endsWith('.asm'),
    );
    expect(paths.length).toBeGreaterThan(500);
    const changed: string[] = [];
    for (const path of paths) {
      const bytes = await readFile(join(directory, path));
      const document = AsmDocument.fromBytes(bytes);
      const exact = document.statements.every(({ args }) =>
        args.every(
          ({ text, start, end }) =>
            document.text.slice(start, end).length === text.length,
        ),
      );
      if (!exact || !bytes.equals(document.toBytes())) changed.push(path);
    }
    expect(changed).toEqual([]);
  });
});
