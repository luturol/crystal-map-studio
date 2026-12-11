// @vitest-environment node
import type { Color } from '@crystal-map-studio/core';
import { describe, expect, it } from 'vitest';

import {
  describeImage,
  findPaletteProblem,
  isSameColor,
  prepareImage,
  readImages,
} from './imageRules';
import { decodePng, encodePng } from './png';

const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];
const RED: Color = [248, 80, 48];
const BLUE: Color = [40, 60, 248];

/** A one-pixel-high image of up to four colors. */
const image = (...colors: Color[]) =>
  encodePng({
    width: colors.length,
    height: 1,
    pixels: Uint8Array.from(colors, (_, index) => index),
    palette: colors,
  });
const rgb = async (bytes: Uint8Array) => {
  const { data } = await decodePng(bytes);
  return Array.from({ length: data.length / 4 }, (_, i) => [
    ...data.subarray(i * 4, i * 4 + 3),
  ]);
};
const grays = (...values: number[]) =>
  values.map((value): Color => [value, value, value]);

describe('prepareImage', () => {
  const rules = (colors: 'gray' | 'color', width = 4) => ({ width, height: 1, colors });

  it('accepts the four grays, and stores them as the project does', async () => {
    const png = await image(...grays(0, 255, 85, 170));
    const prepared = await prepareImage(png, rules('gray'));
    expect(await rgb(prepared)).toEqual(grays(0, 255, 85, 170));
    // Grayscale, with 2 bits for each pixel.
    expect([...prepared.subarray(24, 26)]).toEqual([2, 0]);
  });

  it('accepts white, black and two colors', async () => {
    const png = await image(BLUE, WHITE, BLACK, RED);
    expect(await rgb(await prepareImage(png, rules('color')))).toEqual([
      BLUE,
      WHITE,
      BLACK,
      RED,
    ]);
  });

  it('treats colors the game cannot tell apart as one', async () => {
    const png = await image(RED, [255, 81, 49], [250, 251, 252], [3, 3, 3]);
    expect(await rgb(await prepareImage(png, rules('color')))).toEqual([
      RED,
      RED,
      WHITE,
      BLACK,
    ]);
  });

  it.each([
    [
      'another size',
      image(WHITE),
      rules('gray'),
      'must be 4 × 1 pixels, but it is 1 × 1',
    ],
    ['colors in place of grays', image(RED), rules('gray', 1), 'also uses #f85030'],
    ['other grays', image(...grays(10)), rules('gray', 1), 'also uses #0a0a0a'],
    [
      'three colors',
      image(RED, BLUE, [0, 200, 0]),
      rules('color', 3),
      'It uses 3: #f85030, #283cf8, #00c800',
    ],
    [
      'something else',
      Promise.resolve(Uint8Array.of(1)),
      rules('gray'),
      'it is not a PNG',
    ],
  ])('refuses %s', async (_, png, rule, message) => {
    await expect(prepareImage(await png, rule)).rejects.toThrow(message);
  });
});

describe('describeImage', () => {
  it('gives the size, and the colors apart from white and black', async () => {
    expect(await describeImage(await image(WHITE, RED, BLACK))).toEqual({
      width: 3,
      height: 1,
      middleColors: [RED],
    });
  });
});

describe('findPaletteProblem', () => {
  const check = async (...images: [string, Promise<Uint8Array>][]) =>
    findPaletteProblem(
      new Map(
        await Promise.all(images.map(async ([path, png]) => [path, await png] as const)),
      ),
    );

  it('accepts images with the same two colors', async () => {
    expect(
      await check(['a', image(WHITE, RED)], ['b', image(BLUE, RED, BLACK)]),
    ).toBeUndefined();
  });

  it('names the colors of images that need more', async () => {
    const problem = await check(['a', image(RED, BLUE)], ['b', image([0, 200, 0])]);
    expect(problem).toContain('they use 3: #f85030, #283cf8, #00c800');
    expect(problem).toContain('a uses #f85030 and #283cf8; b uses #00c800');
  });
});

describe('readImages', () => {
  it('reads grays as color numbers', async () => {
    const [read] = await readImages([await image(...grays(0, 255, 85, 170))], 'gray');
    expect(read).toEqual({ width: 4, height: 1, pixels: Uint8Array.of(3, 0, 2, 1) });
  });

  it('gives images one palette, from light to dark', async () => {
    const images = [await image(BLUE, WHITE), await image(RED, BLACK)];
    const read = await readImages(images, 'color');
    expect(read.map(({ palette }) => palette)).toEqual(
      [0, 1].map(() => [WHITE, RED, BLUE, BLACK]),
    );
    expect(read.map(({ pixels }) => [...pixels])).toEqual([
      [2, 0],
      [1, 3],
    ]);
  });

  it('always has two colors to draw with', async () => {
    const [read] = await readImages([await image(WHITE, RED)], 'color');
    expect(read?.palette).toHaveLength(4);
    expect(read?.palette).toContainEqual(RED);
  });

  it('reads images whose colors do not suit each other on their own', async () => {
    const green: Color = [0, 200, 0];
    const images = [await image(RED, BLUE), await image(green)];
    const read = await readImages(images, 'color');
    expect(read[0]?.palette).toContainEqual(BLUE);
    expect(read[1]?.palette).toContainEqual(green);
  });

  it.each([
    ['gray' as const, [RED]],
    ['color' as const, [RED, BLUE, [0, 200, 0] as Color]],
  ])('refuses others in %s', async (kind, colors) => {
    await expect(readImages([await image(...colors)], kind)).rejects.toThrow('It uses');
  });
});

describe('isSameColor', () => {
  it('compares what the game keeps', () => {
    expect(isSameColor(RED, [255, 87, 55])).toBe(true);
    expect(isSameColor(RED, [247, 80, 48])).toBe(false);
  });
});
