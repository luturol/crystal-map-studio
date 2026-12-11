/** What a picture in the library is made to be, which decides its size and colors. */
export type LibraryKind =
  | 'character-walking'
  | 'character-turning'
  | 'character-still'
  | 'pokemon-front'
  | 'pokemon-back'
  | 'icon'
  | 'trainer'
  | 'other';

/** A picture that belongs to nothing in the game yet. */
export interface LibraryItem {
  /** The name of its folder, unique in the library. */
  readonly id: string;
  /** For people. */
  readonly name: string;
  /** Where people put it, such as `Fakemon/Pyrrhoth`. Empty for none. */
  readonly folder: string;
  readonly kind: LibraryKind;
}

export interface KindRules {
  readonly label: string;
  /** In pixels. Fronts of Pokémon can also be 40 or 48 wide. */
  readonly width: number;
  /** For one frame. Some have several, one below the other. */
  readonly height: number;
  readonly frames: number;
  /** Gray ones are colored by the game's palettes. */
  readonly colors: 'gray' | 'color';
}

/**
 * The sizes that the game expects: see `data/sprites/sprites.asm`, `gfx/icons`,
 * `gfx/trainers` and `gfx/pokemon`.
 */
export const LIBRARY_KINDS: Readonly<Record<LibraryKind, KindRules>> = {
  'character-walking': {
    label: 'Character that walks',
    width: 16,
    height: 16,
    frames: 6,
    colors: 'gray',
  },
  'character-turning': {
    label: 'Character that turns',
    width: 16,
    height: 16,
    frames: 3,
    colors: 'gray',
  },
  'character-still': {
    label: 'Character or object that stays still',
    width: 16,
    height: 16,
    frames: 1,
    colors: 'gray',
  },
  'pokemon-front': {
    label: 'Pokémon, front',
    width: 56,
    height: 56,
    frames: 2,
    colors: 'color',
  },
  'pokemon-back': {
    label: 'Pokémon, back',
    width: 48,
    height: 48,
    frames: 1,
    colors: 'color',
  },
  icon: { label: 'Pokémon icon', width: 16, height: 16, frames: 2, colors: 'gray' },
  trainer: { label: 'Trainer', width: 56, height: 56, frames: 1, colors: 'color' },
  other: { label: 'Other', width: 32, height: 32, frames: 1, colors: 'color' },
};

/** Widths that fronts of Pokémon can have: 5, 6 or 7 tiles. See `PadFrontpic`. */
export const FRONT_WIDTHS: readonly number[] = [40, 48, 56];

/** The largest picture of another kind: the screen. */
export const MAX_OTHER = { width: 160, height: 144 } as const;

/**
 * Why a picture cannot be of a kind, for the user, or `undefined` if it can.
 */
export function librarySizeProblem(
  kind: LibraryKind,
  width: number,
  height: number,
): string | undefined {
  const rules = LIBRARY_KINDS[kind];
  if (kind === 'pokemon-front') {
    if (!FRONT_WIDTHS.includes(width) || height % width !== 0) {
      return `A front must be 40, 48 or 56 pixels wide, with square frames below each other, but it is ${width} × ${height}.`;
    }
    return undefined;
  }
  if (kind === 'other') {
    const fits =
      width % 8 === 0 &&
      height % 8 === 0 &&
      width > 0 &&
      height > 0 &&
      width <= MAX_OTHER.width &&
      height <= MAX_OTHER.height;
    return fits
      ? undefined
      : `It must be made of whole tiles of 8 pixels, and at most ${MAX_OTHER.width} × ${MAX_OTHER.height}, but it is ${width} × ${height}.`;
  }
  const expected = { width: rules.width, height: rules.height * rules.frames };
  return width === expected.width && height === expected.height
    ? undefined
    : `${rules.label} must be ${expected.width} × ${expected.height} pixels, but it is ${width} × ${height}.`;
}
