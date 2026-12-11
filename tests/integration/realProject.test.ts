// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { findLinkProblems } from '@crystal-map-studio/core';
import {
  AsmDocument,
  createArtworkLoader,
  loadMapReferences,
  loadProject,
  mapSizeProblem,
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
      const { events } = await loadMapReferences(files, map);
      if (!events) problems.push(`${map.id}: events`);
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

  it('understands the collision of every block', async () => {
    const files = diskFiles(directory);
    const project = await loadProject('real', files);
    const loader = createArtworkLoader(files, project);
    for (const { id, metatileCount } of project.tilesets) {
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
