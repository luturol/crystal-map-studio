// @vitest-environment node
import type { GameMap } from '@crystal-map-studio/core';
import { describe, expect, it } from 'vitest';

import { constantFromName, mapNameProblem, mapSizeProblem } from './mapRules';

describe('mapSizeProblem', () => {
  const problem = (width: number, height: number) =>
    mapSizeProblem({ width, height }, { blockBufferSize: 1300 });

  it.each([
    [1, 1],
    [20, 44],
    [30, 30],
    [4, 124],
  ])('accepts %d × %d', (width, height) => {
    expect(problem(width, height)).toBeUndefined();
  });

  it.each([
    [0, 5, 'above zero'],
    [2.5, 5, 'whole numbers'],
    [NaN, 5, 'whole numbers'],
    [20, 45, 'too large'],
    [127, 1, 'at most 126'],
  ])('refuses %d × %d', (width, height, message) => {
    expect(problem(width, height)).toContain(message);
  });
});

describe('constantFromName', () => {
  it.each([
    ['NewBarkTown', 'NEW_BARK_TOWN'],
    ['Route30BerryHouse', 'ROUTE_30_BERRY_HOUSE'],
    ['OlivinePokecenter1F', 'OLIVINE_POKECENTER_1F'],
    ['IcePathB1F', 'ICE_PATH_B1F'],
    ['GoldenrodPPSpeechHouse', 'GOLDENROD_PP_SPEECH_HOUSE'],
  ])('converts %s', (name, constant) => {
    expect(constantFromName(name)).toBe(constant);
  });
});

describe('mapNameProblem', () => {
  const map = { id: 'PINE_GROVE', name: 'PineGrove' } as GameMap;
  const problem = (name: string) =>
    mapNameProblem(name, { mapGroups: [{ id: 'A', maps: [map] }] });

  it('accepts a new name', () => {
    expect(problem('PineForest2')).toBeUndefined();
  });

  it.each(['', 'pineForest', 'Pine Forest', 'Pine_Forest', '2Pines', 'Pinhão'])(
    'refuses "%s"',
    (name) => {
      expect(problem(name)).toContain('capital letter');
    },
  );

  it.each(['PineGrove', 'Pinegrove'])('refuses %s, which is taken', (name) => {
    expect(problem(name)).toContain('already has PineGrove');
  });
});
