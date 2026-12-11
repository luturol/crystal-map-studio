import {
  countExtraTiles,
  readImages,
  type IndexedImage,
} from '@crystal-map-studio/assets';

import type { AsmDocument, AsmStatement } from './asm';
import { includedPath } from './asmData';

/** The PNG that a built file is made from. */
export const pngPath = (path: string) =>
  path.replace(/\.lz$/, '').replace(/(\.animated)?\.2bpp$/, '.png');

interface Room {
  readonly name: string;
  /** About how many bytes it can have. */
  readonly capacity: number;
  /** What to expect of the pictures that are there: see `COMPRESSION`. */
  readonly compression: number;
}

/**
 * The sections with room. Upstream leaves the first four empty, apart from what else is
 * in their banks, and the others a third empty. Every other one is full to within a few
 * bytes.
 */
const ROOMS: readonly Room[] = [
  { name: 'Pics 20', capacity: 10_000, compression: 0.9 },
  { name: 'Pics 22', capacity: 2_700, compression: 0.9 },
  { name: 'Pics 23', capacity: 2_500, compression: 0.9 },
  { name: 'Pics 21', capacity: 2_400, compression: 0.9 },
  // Of many pictures, the average is 0.62.
  { name: 'Pics 18', capacity: 16_000, compression: 0.7 },
  { name: 'Pics 19', capacity: 16_000, compression: 0.7 },
];

const BYTES_PER_TILE = 16;
/** The least that compressing saves. Of upstream's pictures, none keeps more than 0.87. */
const COMPRESSION = 0.9;
/** The most that it saves, or nearly so. */
const BEST_COMPRESSION = 0.45;

const readPicture = async (png: Uint8Array): Promise<IndexedImage | undefined> =>
  (await readImages([png], 'color').catch(() => []))[0];

async function estimateSize(
  path: string,
  png: Uint8Array,
  compression: number,
): Promise<number> {
  const image = await readPicture(png);
  if (!image) return 0;
  const { width, height } = image;
  const isAnimated = path.endsWith('/front.png');
  const tiles = isAnimated
    ? (width / 8) ** 2 + countExtraTiles(image)
    : (width / 8) * (height / 8);
  return Math.ceil(tiles * BYTES_PER_TILE * compression);
}

/** Whether a picture's drawing differs, and not only its colors. */
export async function isRedrawn(before: Uint8Array, after: Uint8Array): Promise<boolean> {
  const [a, b] = await Promise.all([readPicture(before), readPicture(after)]);
  if (!a || !b) return true;
  return a.height !== b.height || a.pixels.some((pixel, at) => pixel !== b.pixels[at]);
}

interface Section extends Room {
  readonly statement: AsmStatement;
  readonly pictures: readonly string[];
  /** Absent until it matters, since finding it takes time. */
  room?: number;
}

/** Finds room for pictures that may be too big for where they are. */
export class PictureSpace {
  readonly #sections: Section[] = [];
  readonly #vacated = new Map<AsmStatement, number>();
  readonly #roomy = new Set<AsmStatement>();
  readonly #read: (path: string) => Promise<Uint8Array | undefined>;

  /** @param read A picture as it is going to be. */
  constructor(
    { statements }: AsmDocument,
    read: (path: string) => Promise<Uint8Array | undefined>,
  ) {
    this.#read = read;
    for (const room of ROOMS) {
      const start = statements.findIndex(
        ({ name, args }) => name === 'SECTION' && args[0]?.text === `"${room.name}"`,
      );
      const statement = statements[start];
      if (!statement) continue;
      const rest = statements.slice(start + 1);
      const end = rest.findIndex(({ name }) => name === 'SECTION');
      const pictures = rest.slice(0, end < 0 ? undefined : end).flatMap((one) => {
        const built = includedPath(one);
        if (built === undefined) return [];
        this.#roomy.add(one);
        return [pngPath(built)];
      });
      this.#sections.push({ ...room, statement, pictures });
    }
  }

  /** Whether a picture is already where there is room. */
  has(statement: AsmStatement): boolean {
    return this.#roomy.has(statement);
  }

  /** The section to put a picture in, or `undefined` if none has room. */
  async take(path: string, png: Uint8Array): Promise<AsmStatement | undefined> {
    const size = await estimateSize(path, png, COMPRESSION);
    for (const section of this.#sections) {
      section.room ??= await this.#measure(section);
      if (section.room < size) continue;
      section.room -= size;
      return section.statement;
    }
    return undefined;
  }

  /** Notes that a picture is leaving a section. */
  async leave(section: AsmStatement, path: string, png: Uint8Array): Promise<void> {
    const size = await estimateSize(path, png, BEST_COMPRESSION);
    this.#vacated.set(section, (this.#vacated.get(section) ?? 0) + size);
  }

  /** Whether pictures have left a section, so that others can grow there. */
  wasLeft(section: AsmStatement): boolean {
    return this.#vacated.has(section);
  }

  /** A section to put a picture in because others have left it, if any has room. */
  async takeVacated(path: string, png: Uint8Array): Promise<AsmStatement | undefined> {
    const size = await estimateSize(path, png, COMPRESSION);
    for (const [section, room] of this.#vacated) {
      if (room < size) continue;
      this.#vacated.set(section, room - size);
      return section;
    }
    return undefined;
  }

  async #measure({ capacity, compression, pictures }: Section): Promise<number> {
    const sizes = await Promise.all(
      pictures.map(async (path) => {
        const png = await this.#read(path);
        return png ? estimateSize(path, png, compression) : 0;
      }),
    );
    return sizes.reduce((room, size) => room - size, capacity);
  }
}
