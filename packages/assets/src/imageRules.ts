import type { Color } from '@crystal-map-studio/core';

import { decodePng, encodePng, type IndexedImage, type RgbaImage } from './png';

/**
 * - `gray`: the four grays, which the game colors with palettes.
 * - `color`: white, black, and up to two others, which become its palette.
 */
export type ImageColors = 'gray' | 'color';

export interface ImageRules {
  readonly width: number;
  readonly height: number;
  readonly colors: ImageColors;
}

const GRAYS = [255, 170, 85, 0];
const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];

const hex = (color: Color) =>
  `#${color.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
const key = (color: Color) => color.join();
/** What the build keeps of a color: 5 bits for each channel. */
const inGame = ([red, green, blue]: Color): Color => [red >> 3, green >> 3, blue >> 3];
const luminance = ([red, green, blue]: Color) =>
  0.299 * red + 0.587 * green + 0.114 * blue;

/** A few examples of something there may be many of. */
const some = (list: readonly string[]) =>
  list.length > 4 ? `${list.slice(0, 4).join(', ')} and others` : list.join(', ');

/** Each pixel's color, with transparent ones white. */
function opaqueColors({ data }: RgbaImage): Color[] {
  return Array.from({ length: data.length / 4 }, (_, pixel): Color => {
    const [red = 0, green = 0, blue = 0, alpha = 255] = data.subarray(
      pixel * 4,
      pixel * 4 + 4,
    );
    if (alpha === 0) return WHITE;
    if (alpha !== 255) {
      throw new Error(
        'Some of its pixels are partly transparent, which the game cannot show.',
      );
    }
    return [red, green, blue];
  });
}

/** The colors, other than white and black, that an image gives the game. One of each. */
function middleColors(colors: readonly Color[]): Map<string, Color> {
  const found = new Map<string, Color>();
  const ends = [WHITE, BLACK].map((color) => key(inGame(color)));
  for (const color of colors) {
    const id = key(inGame(color));
    if (!ends.includes(id) && !found.has(id)) found.set(id, color);
  }
  return found;
}

/**
 * Makes a PNG that a project can use from one that a person chose.
 *
 * @throws Error with a message for the user if it does not follow the rules.
 */
export async function prepareImage(
  bytes: Uint8Array,
  { width, height, colors: kind }: ImageRules,
): Promise<Uint8Array> {
  const image = await decodePng(bytes).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`The image cannot be read: ${reason}.`);
  });
  if (image.width !== width || image.height !== height) {
    throw new Error(
      `The image must be ${width} × ${height} pixels, but it is ${image.width} × ${image.height}.`,
    );
  }
  const colors = opaqueColors(image);

  if (kind === 'gray') {
    const wrong = new Set<string>();
    const pixels = Uint8Array.from(colors, (color) => {
      const [red, green, blue] = color;
      const number = red === green && green === blue ? GRAYS.indexOf(red) : -1;
      if (number < 0) wrong.add(hex(color));
      return Math.max(0, number);
    });
    if (wrong.size > 0) {
      throw new Error(
        `The image may only use ${GRAYS.map((gray) => hex([gray, gray, gray])).join(', ')}, since the game colors it with palettes. It also uses ${some([...wrong])}.`,
      );
    }
    return encodePng({ width, height, pixels });
  }

  const middle = middleColors(colors);
  if (middle.size > 2) {
    throw new Error(
      `The image may only use white, black and two other colors. It uses ${middle.size}: ${some(Array.from(middle.values(), hex))}.`,
    );
  }
  const others = [...middle.values()].toSorted((a, b) => luminance(b) - luminance(a));
  const palette = [WHITE, ...others, BLACK];
  const numbers = new Map(palette.map((color, number) => [key(inGame(color)), number]));
  const pixels = Uint8Array.from(colors, (color) => numbers.get(key(inGame(color))) ?? 0);
  return encodePng({ width, height, pixels, palette });
}

/** Reads an image's size, and the colors other than white and black that it uses. */
export async function describeImage(
  bytes: Uint8Array,
): Promise<{ width: number; height: number; middleColors: Color[] }> {
  const image = await decodePng(bytes);
  const colors = middleColors(opaqueColors(image));
  return { width: image.width, height: image.height, middleColors: [...colors.values()] };
}

/**
 * Why images that share a palette cannot be built together, for the user, or `undefined`
 * if they can.
 */
export async function findPaletteProblem(
  images: ReadonlyMap<string, Uint8Array>,
): Promise<string | undefined> {
  const all = new Map<string, string>();
  const parts: string[] = [];
  for (const [path, bytes] of images) {
    const { middleColors: colors } = await describeImage(bytes);
    for (const color of colors) all.set(key(inGame(color)), hex(color));
    parts.push(`${path} uses ${colors.map(hex).join(' and ') || 'none'}`);
  }
  if (all.size <= 2) return undefined;
  return `These images share a palette, so besides white and black they may only use two colors in all, but they use ${all.size}: ${some([...all.values()])}. ${parts.length > 4 ? '' : `${parts.join('; ')}.`}`.trim();
}

/** For images that use fewer colors, so that there are always two to draw with. */
const SPARE_COLORS: readonly Color[] = [
  [173, 173, 173],
  [82, 82, 82],
];

/** White, the two other colors from light to dark, and black. */
function fullPalette(middle: readonly Color[]): Color[] {
  const taken = new Set(middle.map((color) => key(inGame(color))));
  const spare = SPARE_COLORS.filter((color) => !taken.has(key(inGame(color))));
  const colors = [...middle, ...spare].slice(0, 2);
  return [WHITE, ...colors.toSorted((a, b) => luminance(b) - luminance(a)), BLACK];
}

/**
 * Reads images to draw on. Those with color get the same palette, if they suit each
 * other.
 *
 * @throws Error with a message for the user if they do not follow the rules.
 */
export async function readImages(
  images: readonly Uint8Array[],
  kind: ImageColors,
): Promise<IndexedImage[]> {
  const decoded = await Promise.all(
    images.map(async (bytes) => {
      const image = await decodePng(bytes);
      return { image, colors: opaqueColors(image) };
    }),
  );
  if (kind === 'gray') {
    return decoded.map(({ image: { width, height }, colors }) => {
      const pixels = Uint8Array.from(colors, ([red, green, blue]) => {
        const number = red === green && green === blue ? GRAYS.indexOf(red) : -1;
        if (number < 0) throw new Error('It uses colors other than the four grays.');
        return number;
      });
      return { width, height, pixels };
    });
  }
  const shared = middleColors(decoded.flatMap(({ colors }) => colors));
  return decoded.map(({ image: { width, height }, colors }) => {
    const middle = shared.size <= 2 ? shared : middleColors(colors);
    if (middle.size > 2) {
      throw new Error('It uses more than two colors besides white and black.');
    }
    const palette = fullPalette([...middle.values()]);
    const numbers = new Map(palette.map((color, number) => [key(inGame(color)), number]));
    const pixels = Uint8Array.from(
      colors,
      (color) => numbers.get(key(inGame(color))) ?? 0,
    );
    return { width, height, pixels, palette };
  });
}

/** Whether the game would show two colors the same. */
export const isSameColor = (a: Color, b: Color): boolean =>
  key(inGame(a)) === key(inGame(b));
